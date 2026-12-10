import { PDFDocument } from "pdf-lib";
import { ExpertRecord, StudyRecord } from "./types";
import { PajRepository } from "./storage/repository";

export interface CvSummaryOutput {
  summary: string;
  source: "gemini" | "fallback";
  generatedAt: string;
  diagnostic?: string;
}

const FALLBACK_GEMINI_MODELS = [
  "gemini-flash-latest",
  "gemini-3-flash-preview",
  "gemini-2.5-flash",
];
const MAX_INLINE_PDF_BYTES = 14 * 1024 * 1024;
const MAX_PDF_PAGES_FOR_AI = 8;

/**
 * Recorta PDFs extensos (ej. hojas de vida académicas de 30–50 páginas) a sus primeras 8 páginas
 * con pdf-lib (~90 ms), donde se concentran perfil, títulos, trayectoria y experiencia principal,
 * evitando timeouts en funciones serverless al procesarlos con Gemini.
 */
async function trimPdfForGemini(pdfBuffer: Buffer): Promise<{ buffer: Buffer; totalPages: number; keptPages: number }> {
  try {
    const src = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const totalPages = src.getPageCount();
    if (totalPages <= MAX_PDF_PAGES_FOR_AI) {
      return { buffer: pdfBuffer, totalPages, keptPages: totalPages };
    }
    const out = await PDFDocument.create();
    const indices = Array.from({ length: MAX_PDF_PAGES_FOR_AI }, (_, i) => i);
    const copied = await out.copyPages(src, indices);
    copied.forEach((p) => out.addPage(p));
    const bytes = await out.save();
    return { buffer: Buffer.from(bytes), totalPages, keptPages: MAX_PDF_PAGES_FOR_AI };
  } catch {
    return { buffer: pdfBuffer, totalPages: 0, keptPages: 0 };
  }
}

/**
 * Consulta dinámicamente los modelos Flash activos en la cuenta de Gemini API para evitar errores
 * cuando Google retira versiones anteriores (ej. transición 2.5 -> 3.x).
 */
async function resolveAvailableGeminiModels(apiKey: string): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(apiKey)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return FALLBACK_GEMINI_MODELS;

    const data = await res.json();
    const rawModels: { name?: string; supportedGenerationMethods?: string[] }[] = data?.models || [];
    const excluded = /(embedding|imagen|veo|tts|audio|live|aqa|robotics|computer-use|vision|exp-image|gemma|thinking)/i;

    const usable = rawModels
      .filter(
        (m) =>
          typeof m.name === "string" &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent")
      )
      .map((m) => m.name!.replace(/^models\//, ""))
      .filter((id) => /^gemini-/i.test(id) && !excluded.test(id));

    if (usable.length === 0) return FALLBACK_GEMINI_MODELS;

    const scoreModel = (id: string): number => {
      let score = 0;
      if (id === "gemini-flash-latest") score += 1200;
      const verMatch = id.match(/^gemini-(\d+)(?:\.(\d+))?/i);
      if (verMatch) {
        score += Number(verMatch[1]) * 100 + Number(verMatch[2] || 0) * 10;
      }
      if (/flash/i.test(id)) score += 300;
      if (/lite/i.test(id)) score += 10; // flash-lite es muy rápido en serverless
      if (/pro/i.test(id)) score -= 50; // pro suele ser más lento y puede agotar tiempo
      if (/preview/i.test(id)) score -= 5;
      return score;
    };

    const sorted = [...new Set(usable)].sort((a, b) => scoreModel(b) - scoreModel(a));
    return sorted.slice(0, 3);
  } catch {
    return FALLBACK_GEMINI_MODELS;
  }
}

function cleanSummaryText(raw: string): string {
  return raw
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*•]\s*/gm, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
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

  if (!apiKey) {
    return {
      summary: buildFallbackCvSummary(study, expert),
      source: "fallback",
      generatedAt: now,
      diagnostic: "GEMINI_API_KEY no configurada en el entorno.",
    };
  }
  if (pdfBuffer.length === 0 || pdfBuffer.length > MAX_INLINE_PDF_BYTES) {
    return {
      summary: buildFallbackCvSummary(study, expert),
      source: "fallback",
      generatedAt: now,
      diagnostic: "PDF vacío o supera 14 MB para lectura directa.",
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
    "Eres un consultor técnico senior redactando el resumen ejecutivo de hoja de vida para sustentar la idoneidad de un experto en un informe técnico oficial en español (Colombia) del método Proceso Analítico Jerárquico (PAJ/AHP). La hoja de vida completa NO se adjuntará al final del informe para evitar documentos extensos, por lo que este resumen debe ser sustancioso, detallado y autosuficiente.",
    "",
    "Lee la hoja de vida en PDF adjunta y redacta DOS PÁRRAFOS ejecutivos completos y bien desarrollados (entre 250 y 340 palabras en total), en tercera persona, tono formal técnico, texto plano sin viñetas ni asteriscos ni encabezados Markdown, separados por una sola línea en blanco:",
    "Párrafo 1 (Formación académica y trayectoria profesional): detalla los títulos de pregrado y posgrado verificables en el PDF (especializaciones, maestrías, doctorados e instituciones), años de experiencia, cargos académicos, directivos o de consultoría más relevantes y distinciones o membresías destacadas.",
    "Párrafo 2 (Experiencia temática y pertinencia directa frente al estudio): resume las líneas de investigación, proyectos, consultorías, asesorías o publicaciones verificables en el PDF que se relacionan directamente con el objeto del estudio y con los criterios evaluados, sustentando con claridad por qué su criterio técnico resulta idóneo y pertinente para el panel PAJ/AHP.",
    "",
    "REGLAS ESTRICTAS:",
    "- NO inventes títulos, años de experiencia, universidades, cargos ni proyectos que no estén respaldados por el PDF o los datos declarados abajo.",
    "- Si el PDF tiene poca información, cíñete estrictamente a lo verificable sin rellenar con suposiciones.",
    "- No incluyas direcciones, teléfonos, correos personales, cédulas ni datos sensibles de contacto (Ley 1581 de 2012).",
    "- Entrega únicamente los dos párrafos redactados, sin títulos ni introducciones como 'Aquí tienes el resumen:'.",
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

  const trimmed = await trimPdfForGemini(pdfBuffer);
  const pdfBase64 = trimmed.buffer.toString("base64");
  const errors: string[] = [];
  const startedAt = Date.now();
  const candidateModels = await resolveAvailableGeminiModels(apiKey);

  for (const model of candidateModels) {
    // Respetar presupuesto total <= 42 s para no agotar el límite de 60 s en Vercel
    const remainingMs = 42000 - (Date.now() - startedAt);
    if (remainingMs < 6000) {
      errors.push("Tiempo límite total alcanzado antes de probar más modelos");
      break;
    }

    try {
      const controller = new AbortController();
      const attemptTimeout = Math.min(18000, remainingMs);
      const timer = setTimeout(() => controller.abort(), attemptTimeout);
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;

      const generationConfig: Record<string, unknown> = {
        temperature: 0.25,
        maxOutputTokens: 2048,
      };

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
          generationConfig,
        }),
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const shortErr = `${model}: HTTP ${res.status} ${errText.slice(0, 120).replace(/\s+/g, " ")}`;
        console.warn("Gemini CV summary failed:", shortErr);
        errors.push(shortErr);
        continue;
      }

      const data = await res.json();
      const candidateParts: { text?: string; thought?: boolean }[] =
        data?.candidates?.[0]?.content?.parts || [];
      const text = cleanSummaryText(
        candidateParts
          .filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text || "")
          .join("\n")
      );
      if (text.length >= 60) {
        return {
          summary: text,
          source: "gemini",
          generatedAt: now,
        };
      }
      errors.push(`${model}: respuesta vacía o demasiado corta (${text.length} chars)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`Gemini ${model} CV summary error:`, msg);
      errors.push(`${model}: ${msg}`);
    }
  }

  return {
    summary: buildFallbackCvSummary(study, expert),
    source: "fallback",
    generatedAt: now,
    diagnostic: errors.slice(0, 2).join(" | ") || "No fue posible contactar a Gemini IA.",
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
