import { PDFDocument } from "pdf-lib";
import { ExpertRecord, StudyRecord } from "./types";
import { PajRepository } from "./storage/repository";

export interface CvSummaryOutput {
  summary: string;
  source: "gemini" | "fallback";
  generatedAt: string;
  diagnostic?: string;
  modelUsed?: string;
}

const FALLBACK_GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-2.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-flash-latest",
  "gemini-2.5-flash",
];
const MAX_INLINE_PDF_BYTES = 14 * 1024 * 1024;
const MAX_PDF_PAGES_TEXT = 12;
const MAX_PDF_PAGES_VISION = 6;
const MAX_TEXT_CHARS_FOR_GEMINI = 14000;

function cleanSummaryText(raw: string): string {
  return raw
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*•]\s*/gm, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{2,}/g, "\n\n")
    .split("\n\n")
    .map((para) =>
      para
        // Evita cortes accidentales en medio de palabras por saltos de línea del LLM o PDF
        .replace(/([a-záéíóúñü])\n([a-záéíóúñü])/g, "$1$2")
        .replace(/\n+/g, " ")
        .replace(/[ \t]{2,}/g, " ")
        .trim()
    )
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

/**
 * Extrae el texto seleccionable de las primeras páginas del PDF (~100 ms) usando pdf-parse/lib/pdf-parse.js
 * (evitando el bug del entrypoint por defecto de pdf-parse). Así Gemini procesa texto plano en 2–4 s
 * en lugar de renderizar decenas de páginas como imágenes.
 */
async function extractPdfTextFast(pdfBuffer: Buffer): Promise<{ text: string; numPages: number }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
      buf: Buffer,
      opts?: { max?: number }
    ) => Promise<{ text?: string; numpages?: number }>;
    const parsed = await pdfParse(pdfBuffer, { max: MAX_PDF_PAGES_TEXT });
    const cleaned = (parsed.text || "")
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return { text: cleaned, numPages: parsed.numpages || 0 };
  } catch (err) {
    console.warn("pdf-parse extraction skipped:", err instanceof Error ? err.message : err);
    return { text: "", numPages: 0 };
  }
}

/**
 * Recorta PDFs escaneados sin texto seleccionable a sus primeras 6 páginas antes de enviarlos
 * como multimodal a Gemini.
 */
async function trimPdfForVision(pdfBuffer: Buffer): Promise<Buffer> {
  try {
    const src = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const totalPages = src.getPageCount();
    if (totalPages <= MAX_PDF_PAGES_VISION) return pdfBuffer;
    const out = await PDFDocument.create();
    const indices = Array.from({ length: MAX_PDF_PAGES_VISION }, (_, i) => i);
    const copied = await out.copyPages(src, indices);
    copied.forEach((p) => out.addPage(p));
    return Buffer.from(await out.save());
  } catch {
    return pdfBuffer;
  }
}

/**
 * Elimina datos sensibles de contacto (correos, teléfonos, cédulas) para cumplimiento Ley 1581/2012.
 */
function stripSensitiveContact(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "")
    .replace(/\b(?:\+?57[\s-]?)?(?:3\d{2}|60\d)[\s.-]?\d{3}[\s.-]?\d{4}\b/g, "")
    .replace(/\b(?:C\.?C\.?|Cédula|NIT)\s*[:.#]?\s*[\d.,-]+/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Respaldo determinístico enriquecido: si Gemini no está disponible (ej. caída 503 global),
 * aprovecha el texto real extraído del PDF (perfil ejecutivo, formación y experiencia) + la ficha del experto.
 */
export function buildFallbackCvSummary(study: StudyRecord, expert: ExpertRecord, extractedPdfText = ""): string {
  const p = expert.profile || {};
  const criteriaList = study.criteria.map((c) => `${c.symbol} (${c.name})`).join(", ");

  // Intentar rescatar párrafos sustantivos reales del PDF (perfil ejecutivo / trayectoria)
  if (extractedPdfText.length > 200) {
    const sanitized = stripSensitiveContact(extractedPdfText);
    const rawParas = sanitized
      .split(/\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 90 && !/^(HOJA DE VIDA|CURRICULUM|PÁGINA|\d+\s*$)/i.test(s));

    if (rawParas.length > 0) {
      const picked: string[] = [];
      let totalChars = 0;
      for (const para of rawParas) {
        if (totalChars + para.length > 1050 && picked.length >= 1) break;
        picked.push(para);
        totalChars += para.length;
        if (picked.length >= 2) break;
      }
      const p1 = picked.join(" ");
      const p2 = `La trayectoria académica y profesional documentada en la hoja de vida (${
        expert.cvFileName || "archivo PDF archivado"
      }) sustenta directamente la idoneidad técnica de ${expert.name} (${expert.code}, ${
        expert.specialty
      }) para emitir juicios expertos en el estudio "${
        study.title
      }", aportando criterio riguroso en la comparación por pares de los criterios ${criteriaList}.`;
      return `${p1}\n\n${p2}`;
    }
  }

  const parts: string[] = [];
  const degreeBits = [p.profession, p.postgraduate].filter(Boolean).join(", con formación de ");
  const expBit =
    typeof p.yearsExperience === "number" && p.yearsExperience > 0
      ? ` y ${p.yearsExperience} años de experiencia profesional`
      : "";
  const orgBit = p.organization ? `, vinculado(a) a ${p.organization}` : "";

  if (degreeBits || expBit || orgBit) {
    parts.push(
      `${expert.name} (${expert.code}) integra el panel como ${expert.specialty}${
        degreeBits ? ` (${degreeBits})` : ""
      }${expBit}${orgBit}.`
    );
  } else {
    parts.push(`${expert.name} (${expert.code}) integra el panel técnico como ${expert.specialty}.`);
  }

  if (p.bioSummary && p.bioSummary.trim().length > 0) {
    parts.push(p.bioSummary.trim());
  }

  const para2 = `Su hoja de vida archivada (${
    expert.cvFileName || "documento PDF de soporte"
  }) respalda la pertinencia técnica de su criterio para la ponderación multicriterio del estudio "${
    study.title
  }", particularmente en la evaluación comparativa de los criterios ${criteriaList}.`;

  return `${parts.join(" ")}\n\n${para2}`;
}

/**
 * Consulta dinámicamente los modelos activos de Gemini API priorizando los más rápidos y estables
 * (flash-lite -> flash concreto -> alias latest), evitando modelos lentos o retirados.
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
      const verMatch = id.match(/^gemini-(\d+)(?:\.(\d+))?/i);
      if (verMatch) {
        score += Number(verMatch[1]) * 100 + Number(verMatch[2] || 0) * 10;
      }
      if (/flash/i.test(id)) score += 300;
      // flash-lite tiene mayor cuota gratuita, responde en ~1.5s y casi nunca da 503
      if (/lite/i.test(id)) score += 80;
      // alias -latest suelen sufrir picos 503 en capa gratuita; los dejamos como respaldo tras modelos concretos
      if (id === "gemini-flash-lite-latest") score += 260;
      if (id === "gemini-flash-latest") score += 220;
      if (/pro/i.test(id)) score -= 120;
      if (/preview/i.test(id)) score -= 5;
      return score;
    };

    const sorted = [...new Set(usable)].sort((a, b) => scoreModel(b) - scoreModel(a));
    return sorted.slice(0, 6);
  } catch {
    return FALLBACK_GEMINI_MODELS;
  }
}

async function callGeminiOnce(params: {
  apiKey: string;
  model: string;
  parts: Record<string, unknown>[];
  timeoutMs: number;
  withLowThinking: boolean;
}): Promise<{ ok: boolean; status: number; text: string; errorDetail: string }> {
  const { apiKey, model, parts, timeoutMs, withLowThinking } = params;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const generationConfig: Record<string, unknown> = {
    temperature: 0.25,
    maxOutputTokens: 1600,
  };
  if (withLowThinking) {
    if (/^gemini-2\.5/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    } else if (/^gemini-3/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingLevel: "MINIMAL" };
    }
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig,
      }),
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        text: "",
        errorDetail: `HTTP ${res.status} ${errText.slice(0, 140).replace(/\s+/g, " ")}`,
      };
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
    return { ok: text.length >= 60, status: 200, text, errorDetail: text.length < 60 ? "respuesta vacía" : "" };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      status: 0,
      text: "",
      errorDetail: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Genera un resumen ejecutivo ampliado (2 párrafos, 250–340 palabras) de la Hoja de Vida (PDF)
 * enfocado en la pertinencia técnica frente al estudio PAJ/AHP.
 * 1) Extrae texto real del PDF localmente (~100 ms) para que Gemini responda en ~2–4 s.
 * 2) Solo usa lectura visual (máx. 6 páginas) si el PDF es escaneado sin texto seleccionable.
 * 3) Si todos los modelos Gemini reportan congestión 503, arma un respaldo real con el texto extraído del PDF.
 */
export async function generateCvRelevanceSummary(params: {
  pdfBuffer: Buffer;
  study: StudyRecord;
  expert: ExpertRecord;
}): Promise<CvSummaryOutput> {
  const { pdfBuffer, study, expert } = params;
  const now = new Date().toISOString();
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  // Paso 1: Extraer texto plano del PDF en ~100 ms
  const extracted = pdfBuffer.length > 0 ? await extractPdfTextFast(pdfBuffer) : { text: "", numPages: 0 };
  const cleanExtractedText = stripSensitiveContact(extracted.text);
  const hasSelectableText = cleanExtractedText.length >= 180;

  if (!apiKey) {
    return {
      summary: buildFallbackCvSummary(study, expert, cleanExtractedText),
      source: "fallback",
      generatedAt: now,
      diagnostic: "GEMINI_API_KEY no configurada en el entorno.",
    };
  }
  if (!hasSelectableText && (pdfBuffer.length === 0 || pdfBuffer.length > MAX_INLINE_PDF_BYTES)) {
    return {
      summary: buildFallbackCvSummary(study, expert, cleanExtractedText),
      source: "fallback",
      generatedAt: now,
      diagnostic: "PDF vacío o supera 14 MB sin texto seleccionable.",
    };
  }

  const criteriaSummary = study.criteria
    .map((c) => `- ${c.symbol} ${c.name}: ${c.shortDescription}`)
    .join("\n");

  const profileContext = [
    expert.name ? `Nombre registrado: ${expert.name}` : "",
    expert.specialty ? `Rol en el panel: ${expert.specialty}` : "",
    expert.profile?.profession ? `Profesión declarada: ${expert.profile.profession}` : "",
    expert.profile?.postgraduate ? `Posgrado declarado: ${expert.profile.postgraduate}` : "",
    expert.profile?.yearsExperience ? `Años de experiencia declarados: ${expert.profile.yearsExperience}` : "",
    expert.profile?.organization ? `Entidad/afiliación: ${expert.profile.organization}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const baseInstructions = [
    "Eres un consultor técnico senior redactando el resumen ejecutivo de hoja de vida para sustentar la idoneidad de un experto en un informe técnico oficial en español (Colombia) del método Proceso Analítico Jerárquico (PAJ/AHP). La hoja de vida completa NO se adjuntará al final del informe para evitar documentos extensos, por lo que este resumen debe ser sustancioso, detallado y autosuficiente.",
    "",
    "A partir del contenido de la hoja de vida suministrada, redacta DOS PÁRRAFOS ejecutivos completos y bien desarrollados (entre 250 y 340 palabras en total), en tercera persona, tono formal técnico, texto plano sin viñetas ni asteriscos ni encabezados Markdown, separados por una sola línea en blanco:",
    "Párrafo 1 (Formación académica y trayectoria profesional): detalla los títulos de pregrado y posgrado verificables (especializaciones, maestrías, doctorados e instituciones), años de experiencia, cargos académicos, directivos o de consultoría más relevantes y distinciones o membresías destacadas.",
    "Párrafo 2 (Experiencia temática y pertinencia directa frente al estudio): resume las líneas de investigación, proyectos, consultorías, asesorías o publicaciones verificables que se relacionan directamente con el objeto del estudio y con los criterios evaluados, sustentando con claridad por qué su criterio técnico resulta idóneo y pertinente para el panel PAJ/AHP.",
    "",
    "REGLAS ESTRICTAS:",
    "- NO inventes títulos, años de experiencia, universidades, cargos ni proyectos que no estén respaldados por la hoja de vida o los datos declarados.",
    "- No incluyas direcciones, teléfonos, correos personales, cédulas ni datos sensibles de contacto (Ley 1581 de 2012).",
    "- Entrega únicamente los dos párrafos redactados, sin títulos ni introducciones como 'Aquí tienes el resumen:'.",
    "",
    "CONTEXTO DEL ESTUDIO:",
    `Título: ${study.title}`,
    `Entidad responsable: ${study.clientOrganization}`,
    `Problema: ${study.problemDescription}`,
    "Criterios evaluados:",
    criteriaSummary,
    "",
    "DATOS DEL EXPERTO EN EL PANEL:",
    profileContext,
  ].join("\n");

  let requestParts: Record<string, unknown>[];
  if (hasSelectableText) {
    const truncated = cleanExtractedText.slice(0, MAX_TEXT_CHARS_FOR_GEMINI);
    requestParts = [
      {
        text: `${baseInstructions}\n\nTEXTO EXTRAÍDO DE LA HOJA DE VIDA (${extracted.numPages || "?"} páginas totales, primeros extractos ejecutivos):\n${truncated}`,
      },
    ];
  } else {
    const visionPdf = await trimPdfForVision(pdfBuffer);
    requestParts = [
      { text: baseInstructions },
      {
        inline_data: {
          mime_type: "application/pdf",
          data: visionPdf.toString("base64"),
        },
      },
    ];
  }

  const errors: string[] = [];
  const startedAt = Date.now();
  const candidateModels = await resolveAvailableGeminiModels(apiKey);

  for (const model of candidateModels) {
    const remainingMs = 42000 - (Date.now() - startedAt);
    if (remainingMs < 5000) {
      errors.push("Tiempo límite total alcanzado");
      break;
    }

    const attemptTimeout = Math.min(13000, remainingMs);
    let res = await callGeminiOnce({
      apiKey,
      model,
      parts: requestParts,
      timeoutMs: attemptTimeout,
      withLowThinking: true,
    });

    // Si el modelo rechazó thinkingConfig con 400, reintentar inmediatamente ese mismo modelo sin thinkingConfig
    if (!res.ok && res.status === 400 && /thinking/i.test(res.errorDetail)) {
      res = await callGeminiOnce({
        apiKey,
        model,
        parts: requestParts,
        timeoutMs: Math.min(13000, Math.max(5000, 42000 - (Date.now() - startedAt))),
        withLowThinking: false,
      });
    }

    if (res.ok) {
      return {
        summary: res.text,
        source: "gemini",
        generatedAt: now,
        modelUsed: model,
      };
    }

    errors.push(`${model}: ${res.errorDetail}`);
  }

  return {
    summary: buildFallbackCvSummary(study, expert, cleanExtractedText),
    source: "fallback",
    generatedAt: now,
    diagnostic: errors.slice(0, 3).join(" | ") || "No fue posible contactar a Gemini IA.",
  };
}

/**
 * Si un experto ya tiene Hoja de Vida PDF cargada pero aún no tiene resumen de pertinencia,
 * lo genera una sola vez y lo guarda en caché en el estudio.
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
