import { ExpertRecord, StudyRecord } from "./types";
import { PajRepository } from "./storage/repository";

export interface CvSummaryOutput {
  summary: string;
  source: "gemini" | "fallback";
  generatedAt: string;
}

const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash"];
const MAX_INLINE_PDF_BYTES = 14 * 1024 * 1024; // 14 MB (under Gemini 20 MB inline payload limit)

function cleanSummaryText(raw: string): string {
  return raw
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*•]\s*/gm, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export function buildFallbackCvSummary(study: StudyRecord, expert: ExpertRecord): string {
  const p = expert.profile || {};
  const parts: string[] = [];

  const degreeBits = [p.profession, p.postgraduate].filter(Boolean).join(", con formación de ");
  const expBit =
    typeof p.yearsExperience === "number" && p.yearsExperience > 0
      ? ` y ${p.yearsExperience} años de experiencia profesional`
      : "";
  const orgBit = p.organization ? `, vinculado(a) a ${p.organization}` : "";

  if (degreeBits || expBit || orgBit) {
    parts.push(
      `${expert.name} (${expert.code}) es especialista en ${expert.specialty}${
        degreeBits ? ` (${degreeBits})` : ""
      }${expBit}${orgBit}.`
    );
  } else {
    parts.push(
      `${expert.name} (${expert.code}) integra el panel técnico como especialista en ${expert.specialty}.`
    );
  }

  if (p.bioSummary && p.bioSummary.trim().length > 0) {
    parts.push(p.bioSummary.trim());
  }

  const criteriaList = study.criteria.map((c) => `${c.symbol} (${c.name})`).join(", ");
  parts.push(
    `Su hoja de vida adjunta (${
      expert.cvFileName || "documento PDF archivado en Anexo A"
    }) respalda la pertinencia técnica de su criterio para la ponderación multicriterio del estudio "${
      study.title
    }", particularmente en la evaluación comparativa de los criterios ${criteriaList}.`
  );

  return parts.join(" ");
}

/**
 * Genera un resumen ejecutivo de la Hoja de Vida (PDF) de un experto
 * enfocado específicamente en su pertinencia técnica para el estudio PAJ/AHP.
 * Usa Gemini IA con lectura multimodal nativa de PDF cuando GEMINI_API_KEY está configurada,
 * y un respaldo estructurado limpio si no hay clave o si la API no responde.
 */
export async function generateCvRelevanceSummary(params: {
  pdfBuffer: Buffer;
  study: StudyRecord;
  expert: ExpertRecord;
}): Promise<CvSummaryOutput> {
  const { pdfBuffer, study, expert } = params;
  const now = new Date().toISOString();
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey || pdfBuffer.length === 0 || pdfBuffer.length > MAX_INLINE_PDF_BYTES) {
    return {
      summary: buildFallbackCvSummary(study, expert),
      source: "fallback",
      generatedAt: now,
    };
  }

  const criteriaSummary = study.criteria
    .map((c) => `- ${c.symbol} ${c.name}: ${c.shortDescription}`)
    .join("\n");

  const profileContext = [
    expert.name ? `Nombre registrado: ${expert.name}` : "",
    expert.specialty ? `Especialidad declarada en el panel: ${expert.specialty}` : "",
    expert.profile?.profession ? `Profesión declarada: ${expert.profile.profession}` : "",
    expert.profile?.postgraduate ? `Posgrado declarado: ${expert.profile.postgraduate}` : "",
    expert.profile?.yearsExperience ? `Años de experiencia declarados: ${expert.profile.yearsExperience}` : "",
    expert.profile?.organization ? `Entidad/afiliación: ${expert.profile.organization}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const prompt = [
    "Eres un consultor técnico senior redactando la sección de idoneidad del panel de expertos para un informe técnico oficial en español (Colombia) del método Proceso Analítico Jerárquico (PAJ/AHP).",
    "",
    "Lee la hoja de vida en PDF adjunta y redacta UN SOLO PÁRRAFO ejecutivo (entre 100 y 165 palabras) en tercera persona, tono formal técnico, texto plano sin viñetas ni asteriscos ni encabezados Markdown, que incluya:",
    "1. Formación académica principal (pregrado y posgrados verificables en el PDF).",
    "2. Trayectoria y áreas principales de experiencia profesional, consultoría o investigación verificables en el PDF.",
    "3. Pertinencia e idoneidad directa de su experiencia frente al estudio específico y los criterios evaluados.",
    "",
    "REGLAS ESTRICTAS:",
    "- NO inventes títulos, años de experiencia, cargos ni proyectos que no estén respaldados por el PDF o los datos declarados abajo.",
    "- Si el PDF tiene poco texto o es un resumen corto, cíñete estrictamente a lo verificable.",
    "- No incluyas direcciones, teléfonos, cédulas ni datos sensibles de contacto (Ley 1581 de 2012).",
    "- Entrega únicamente el párrafo final redactado, sin introducciones como 'Aquí tienes el resumen:'.",
    "",
    "CONTEXTO DEL ESTUDIO:",
    `Título: ${study.title}`,
    `Problema: ${study.problemDescription}`,
    "Criterios evaluados:",
    criteriaSummary,
    "",
    "DATOS DEL EXPERTO EN EL PANEL:",
    profileContext,
  ].join("\n");

  const pdfBase64 = pdfBuffer.toString("base64");

  for (const model of GEMINI_MODELS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22000);
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: "application/pdf",
                    data: pdfBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 450,
          },
        }),
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.warn(`Gemini ${model} CV summary failed (${res.status}):`, errText.slice(0, 240));
        continue;
      }

      const data = await res.json();
      const candidateParts: { text?: string }[] = data?.candidates?.[0]?.content?.parts || [];
      const text = cleanSummaryText(candidateParts.map((p) => p.text || "").join(" "));
      if (text.length >= 40) {
        return {
          summary: text,
          source: "gemini",
          generatedAt: now,
        };
      }
    } catch (err) {
      console.warn(`Gemini ${model} CV summary error:`, err instanceof Error ? err.message : err);
    }
  }

  return {
    summary: buildFallbackCvSummary(study, expert),
    source: "fallback",
    generatedAt: now,
  };
}

/**
 * Si un experto ya tiene Hoja de Vida PDF cargada pero aún no tiene resumen de pertinencia
 * (ej. cargada antes de habilitar Gemini IA), lo genera una sola vez y lo guarda en caché en el estudio.
 */
export async function ensureExpertCvSummaries(study: StudyRecord, repo: PajRepository): Promise<boolean> {
  let changed = false;
  for (let i = 0; i < study.experts.length; i++) {
    const exp = study.experts[i];
    if (exp.cvStoragePath && (!exp.cvRelevanceSummary || exp.cvRelevanceSummary.trim().length < 20)) {
      const file = await repo.getBinaryFile(exp.cvStoragePath);
      if (file && file.buffer.length > 0) {
        const res = await generateCvRelevanceSummary({
          pdfBuffer: file.buffer,
          study,
          expert: exp,
        });
        study.experts[i] = {
          ...exp,
          cvRelevanceSummary: res.summary,
          cvSummarySource: res.source,
          cvSummaryGeneratedAt: res.generatedAt,
        };
        changed = true;
      }
    }
  }
  if (changed) {
    study.updatedAt = new Date().toISOString();
    await repo.saveStudy(study).catch(() => {});
  }
  return changed;
}
