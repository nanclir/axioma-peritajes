import { PDFDocument, PDFPage, PDFFont, StandardFonts, rgb } from "pdf-lib";
import { CollectiveAhpResult, StudyRecord } from "../types";
import { pairKey } from "../math";
import { PajRepository } from "../storage/repository";
import { buildFallbackCvSummary } from "../cvSummarizer";

const ZINC_900 = rgb(0.094, 0.094, 0.106);
const ZINC_700 = rgb(0.247, 0.247, 0.275);
const ZINC_500 = rgb(0.443, 0.443, 0.478);
const SLATE_100 = rgb(0.945, 0.961, 0.976);
const SLATE_200 = rgb(0.886, 0.91, 0.941);
const GOLD = rgb(0.831, 0.686, 0.216);
const RED = rgb(0.75, 0.16, 0.16);
const WHITE = rgb(1, 1, 1);

/**
 * Sanitiza texto a caracteres seguros para fuentes estándar WinAnsi de pdf-lib.
 */
function safePdfText(input: string): string {
  return (input || "")
    .replace(/λ/g, "lambda")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/×/g, "x")
    .replace(/—/g, "-")
    .replace(/–/g, "-")
    .replace(/•/g, "*")
    .replace(/“|”/g, '"')
    .replace(/‘|’/g, "'")
    .replace(/→/g, "->")
    .replace(/←/g, "<-")
    .replace(/α/g, "alfa")
    .replace(/β/g, "beta")
    .replace(/∑/g, "Sum")
    .replace(/∏/g, "Prod")
    .replace(/√/g, "sqrt")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function formatDateCol(iso?: string): string {
  if (!iso) return "-";
  try {
    return safePdfText(
      new Intl.DateTimeFormat("es-CO", {
        timeZone: "America/Bogota",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(iso))
    );
  } catch {
    return safePdfText(iso);
  }
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = safePdfText(text).replace(/\r\n/g, "\n");
  const paragraphs = clean.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

class ReportPdfBuilder {
  doc: PDFDocument;
  fontRegular!: PDFFont;
  fontBold!: PDFFont;
  fontItalic!: PDFFont;
  page!: PDFPage;
  y = 0;
  pageWidth = 612; // Letter portrait
  pageHeight = 792;
  margin = 46;
  studyCode: string;

  constructor(doc: PDFDocument, studyCode: string) {
    this.doc = doc;
    this.studyCode = safePdfText(studyCode);
  }

  async init() {
    this.fontRegular = await this.doc.embedFont(StandardFonts.Helvetica);
    this.fontBold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.fontItalic = await this.doc.embedFont(StandardFonts.HelveticaOblique);
  }

  newPage(landscape = false) {
    this.pageWidth = landscape ? 792 : 612;
    this.pageHeight = landscape ? 612 : 792;
    this.page = this.doc.addPage([this.pageWidth, this.pageHeight]);
    this.y = this.pageHeight - this.margin - 18;
    // Encabezado sutil
    this.page.drawText(
      safePdfText(`${this.studyCode}  |  Informe PAJ/AHP (Software propiedad de ACUMEN INGENIERÍA S.A.S.)`),
      { x: this.margin, y: this.pageHeight - 28, size: 7.5, font: this.fontRegular, color: ZINC_500 }
    );
    this.page.drawLine({
      start: { x: this.margin, y: this.pageHeight - 34 },
      end: { x: this.pageWidth - this.margin, y: this.pageHeight - 34 },
      thickness: 0.6,
      color: SLATE_200,
    });
  }

  ensureSpace(needed: number, landscape = false) {
    if (!this.page || this.y - needed < this.margin + 24) {
      this.newPage(landscape);
    }
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(44);
    this.y -= 8;
    this.page.drawRectangle({
      x: this.margin,
      y: this.y - 4,
      width: 4,
      height: 18,
      color: GOLD,
    });
    this.page.drawText(safePdfText(title), {
      x: this.margin + 12,
      y: this.y,
      size: 13,
      font: this.fontBold,
      color: ZINC_900,
    });
    this.y -= 24;
  }

  drawSubTitle(title: string) {
    this.ensureSpace(28);
    this.y -= 4;
    this.page.drawText(safePdfText(title), {
      x: this.margin,
      y: this.y,
      size: 10.5,
      font: this.fontBold,
      color: ZINC_700,
    });
    this.y -= 16;
  }

  drawParagraph(text: string, opts?: { size?: number; bold?: boolean; italic?: boolean; color?: ReturnType<typeof rgb>; spaceAfter?: number }) {
    const size = opts?.size ?? 9.5;
    const font = opts?.bold ? this.fontBold : opts?.italic ? this.fontItalic : this.fontRegular;
    const maxW = this.pageWidth - 2 * this.margin;
    const lines = wrapLines(text, font, size, maxW);
    const lineH = size + 4;

    for (const line of lines) {
      this.ensureSpace(lineH + 4);
      if (line.length > 0) {
        this.page.drawText(line, {
          x: this.margin,
          y: this.y,
          size,
          font,
          color: opts?.color ?? ZINC_700,
        });
      }
      this.y -= lineH;
    }
    this.y -= opts?.spaceAfter ?? 6;
  }

  drawTable(headers: string[], rows: string[][], colWidths?: number[], fontSize = 8) {
    const availW = this.pageWidth - 2 * this.margin;
    const widths =
      colWidths && colWidths.length === headers.length
        ? colWidths
        : headers.map(() => availW / headers.length);

    const headerH = 20;
    const drawHeader = () => {
      this.ensureSpace(headerH + 18);
      let cx = this.margin;
      this.page.drawRectangle({
        x: this.margin,
        y: this.y - headerH + 4,
        width: availW,
        height: headerH,
        color: ZINC_900,
      });
      headers.forEach((h, i) => {
        const txt = safePdfText(h);
        const clipped = this.clipToWidth(txt, this.fontBold, fontSize, widths[i] - 6);
        this.page.drawText(clipped, {
          x: cx + 3,
          y: this.y - 10,
          size: fontSize,
          font: this.fontBold,
          color: WHITE,
        });
        cx += widths[i];
      });
      this.y -= headerH;
    };

    drawHeader();

    rows.forEach((row, rIdx) => {
      // Calcular altura requerida por la celda con más líneas
      const cellLines = row.map((cell, i) =>
        wrapLines(String(cell ?? ""), this.fontRegular, fontSize, Math.max(20, widths[i] - 6))
      );
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const rowH = maxLines * (fontSize + 3) + 8;

      if (this.y - rowH < this.margin + 24) {
        this.newPage(this.pageWidth > this.pageHeight);
        drawHeader();
      }

      if (rIdx % 2 === 1) {
        this.page.drawRectangle({
          x: this.margin,
          y: this.y - rowH + 4,
          width: availW,
          height: rowH,
          color: SLATE_100,
        });
      }

      let cx = this.margin;
      cellLines.forEach((lines, i) => {
        lines.forEach((line, lIdx) => {
          this.page.drawText(line, {
            x: cx + 3,
            y: this.y - 8 - lIdx * (fontSize + 3),
            size: fontSize,
            font: this.fontRegular,
            color: ZINC_900,
          });
        });
        cx += widths[i];
      });

      this.page.drawLine({
        start: { x: this.margin, y: this.y - rowH + 4 },
        end: { x: this.margin + availW, y: this.y - rowH + 4 },
        thickness: 0.4,
        color: SLATE_200,
      });
      this.y -= rowH;
    });
    this.y -= 10;
  }

  drawBarChart(items: { label: string; percent: number }[], title: string) {
    const chartH = 26 + items.length * 20;
    this.ensureSpace(chartH + 12);
    this.page.drawText(safePdfText(title), {
      x: this.margin,
      y: this.y,
      size: 9.5,
      font: this.fontBold,
      color: ZINC_900,
    });
    this.y -= 18;

    const labelW = 165;
    const valW = 48;
    const maxBarW = this.pageWidth - 2 * this.margin - labelW - valW - 10;
    const maxPct = Math.max(1, ...items.map((i) => i.percent));

    for (const item of items) {
      const label = this.clipToWidth(safePdfText(item.label), this.fontRegular, 8.5, labelW - 6);
      this.page.drawText(label, { x: this.margin, y: this.y, size: 8.5, font: this.fontRegular, color: ZINC_700 });

      // Fondo barra
      this.page.drawRectangle({
        x: this.margin + labelW,
        y: this.y - 2,
        width: maxBarW,
        height: 11,
        color: SLATE_100,
      });
      // Barra proporcional
      const barW = Math.max(2, (item.percent / maxPct) * maxBarW);
      this.page.drawRectangle({
        x: this.margin + labelW,
        y: this.y - 2,
        width: barW,
        height: 11,
        color: GOLD,
      });
      this.page.drawText(`${item.percent.toFixed(2)}%`, {
        x: this.margin + labelW + maxBarW + 6,
        y: this.y,
        size: 8.5,
        font: this.fontBold,
        color: ZINC_900,
      });
      this.y -= 19;
    }
    this.y -= 8;
  }

  private clipToWidth(text: string, font: PDFFont, size: number, maxW: number): string {
    if (font.widthOfTextAtSize(text, size) <= maxW) return text;
    let out = text;
    while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > maxW) {
      out = out.slice(0, -1);
    }
    return `${out}...`;
  }
}

export async function generateFullPdfReport(
  study: StudyRecord,
  collective: CollectiveAhpResult | null,
  repo: PajRepository
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle(safePdfText(`Informe PAJ/AHP - ${study.title}`));
  doc.setCreator("Plataforma PAJ/AHP — ACUMEN INGENIERÍA S.A.S.");
  doc.setProducer("ACUMEN Decision Intelligence Lab");

  const b = new ReportPdfBuilder(doc, study.code);
  await b.init();

  const approvedExperts = study.experts.filter((e) => e.status === "approved" && e.individualResult);

  // =========================================================================
  // PORTADA
  // =========================================================================
  const cover = doc.addPage([612, 792]);
  // Banda superior corporativa ACUMEN
  cover.drawRectangle({ x: 0, y: 615, width: 612, height: 177, color: ZINC_900 });
  cover.drawRectangle({ x: 0, y: 610, width: 612, height: 5, color: GOLD });

  cover.drawText("PLATAFORMA PAJ / AHP  |  DECISION INTELLIGENCE LAB", {
    x: 46,
    y: 745,
    size: 9.5,
    font: b.fontBold,
    color: GOLD,
  });
  cover.drawText("INFORME TÉCNICO DE VALORACIÓN MULTICRITERIO", {
    x: 46,
    y: 715,
    size: 16,
    font: b.fontBold,
    color: WHITE,
  });
  cover.drawText("Proceso Analítico Jerárquico (Método Subjetivo de T.L. Saaty)", {
    x: 46,
    y: 690,
    size: 11.5,
    font: b.fontRegular,
    color: SLATE_200,
  });
  cover.drawText(safePdfText(`Código de trazabilidad: ${study.code}`), {
    x: 46,
    y: 642,
    size: 9.5,
    font: b.fontRegular,
    color: GOLD,
  });

  // Título del estudio
  const titleLines = wrapLines(study.title, b.fontBold, 17, 520);
  let cy = 555;
  for (const line of titleLines) {
    cover.drawText(line, { x: 46, y: cy, size: 17, font: b.fontBold, color: ZINC_900 });
    cy -= 23;
  }

  // Ficha de control
  cy -= 18;
  cover.drawRectangle({ x: 46, y: cy - 110, width: 520, height: 120, color: SLATE_100, borderColor: SLATE_200, borderWidth: 1 });
  const metaItems = [
    ["Entidad / Usuario Responsable:", study.clientOrganization],
    ["Responsable Técnico del Estudio:", `${study.responsiblePerson} (${study.responsibleRole})`],
    ["Criterios / Expertos Aprobados:", `${study.criteria.length} criterios | ${approvedExperts.length} de ${study.experts.length} expertos aprobados`],
    ["Ponderación del Panel:", study.expertWeightMode === "equal" ? "Igualitaria" : "Diferenciada por experto"],
    ["Fecha de Generación (Colombia):", formatDateCol(new Date().toISOString())],
  ];
  let my = cy - 10;
  for (const [k, v] of metaItems) {
    cover.drawText(safePdfText(k), { x: 60, y: my, size: 9, font: b.fontBold, color: ZINC_700 });
    cover.drawText(safePdfText(v), { x: 225, y: my, size: 9, font: b.fontRegular, color: ZINC_900 });
    my -= 20;
  }

  // Cláusula obligatoria de Propiedad Intelectual y No Firma de ACUMEN
  cover.drawRectangle({ x: 46, y: 95, width: 520, height: 138, color: WHITE, borderColor: GOLD, borderWidth: 1.5 });
  cover.drawText("PROPIEDAD INTELECTUAL DEL SOFTWARE Y ALCANCE DE RESPONSABILIDAD", {
    x: 60,
    y: 214,
    size: 8.5,
    font: b.fontBold,
    color: ZINC_900,
  });
  const disclaimerLines = wrapLines(
    "Este informe ha sido generado mediante la Plataforma PAJ/AHP, software de propiedad intelectual de ACUMEN INGENIERÍA S.A.S. ACUMEN INGENIERÍA S.A.S. garantiza la exactitud del motor matemático conforme al método de T.L. Saaty, pero NO firma, suscribe ni asume responsabilidad técnica o jurídica sobre el contenido de este estudio. La definición del problema, los criterios, la selección e idoneidad del panel de expertos, la veracidad de las hojas de vida, los juicios emitidos y las decisiones derivadas son responsabilidad exclusiva de la entidad o persona usuaria del software.",
    b.fontRegular,
    8.5,
    492
  );
  let dy = 196;
  for (const line of disclaimerLines) {
    cover.drawText(line, { x: 60, y: dy, size: 8.5, font: b.fontRegular, color: ZINC_700 });
    dy -= 12.5;
  }

  // =========================================================================
  // SECCIÓN 1: RESUMEN EJECUTIVO
  // =========================================================================
  b.newPage(false);
  b.drawSectionTitle("1. Resumen Ejecutivo");

  if (collective) {
    b.drawParagraph(
      `Se aplicó el Proceso Analítico Jerárquico (PAJ/AHP) de T.L. Saaty sobre ${study.criteria.length} criterios con la participación de ${collective.approvedExpertCount} experto(s) validados (CR <= 10%). La agregación colectiva de juicios individuales (AIJ) por media geométrica arrojó un valor propio principal lambda_max = ${collective.lambdaMax.toFixed(
        6
      )}, un Índice de Consistencia CI = ${collective.ci.toFixed(6)} (RI = ${collective.ri}) y una Razón de Consistencia Colectiva CR = ${(
        collective.cr * 100
      ).toFixed(4)}%, resultado ${collective.isConsistent ? "ACEPTABLE (<= 10%)" : "NO ACEPTABLE (> 10%)"}.`
    );

    b.drawTable(
      ["Pos.", "Símbolo", "Criterio", "Peso PAJ (decimal)", "Peso PAJ (%)"],
      collective.ranking.map((r) => [
        String(r.rank),
        r.symbol,
        r.name,
        r.weight.toFixed(6),
        `${r.percent.toFixed(4)}%`,
      ]),
      [40, 58, 232, 100, 90]
    );

    b.drawBarChart(
      collective.ranking.map((r) => ({ label: `${r.symbol} - ${r.name}`, percent: r.percent })),
      "Distribución de Pesos Subjetivos Definitivos — w(PAJ)"
    );
  } else {
    b.drawParagraph("Aún no existen expertos con valoración aprobada (CR <= 10%) para calcular los pesos colectivos.");
  }

  // =========================================================================
  // SECCIÓN 2: MARCO METODOLÓGICO Y CRITERIOS
  // =========================================================================
  b.drawSectionTitle("2. Descripción del Problema, Criterios y Metodología Aplicada");
  b.drawSubTitle("2.1 Problema y alcance del estudio");
  b.drawParagraph(study.problemDescription);
  if (study.studyAreaContext) {
    b.drawParagraph(`Contexto del área de estudio: ${study.studyAreaContext}`);
  }
  b.drawSubTitle("2.2 Fundamento del método PAJ / AHP (T.L. Saaty)");
  b.drawParagraph(study.methodologyContext);
  b.drawParagraph(
    "Ecuaciones aplicadas: (1) Vector propio principal exacto A*v = lambda_max*v normalizado a suma unitaria; (2) Índice de Consistencia CI = (lambda_max - n)/(n - 1); (3) Razón de Consistencia CR = CI/RI con umbral de aceptación CR <= 0.10; (4) Integración colectiva AIJ mediante media geométrica preservando reciprocidad a_jk^G = Prod(a_jk^(e)^alpha_e)."
  );

  b.drawSubTitle(`2.3 Criterios parametrizados (n = ${study.criteria.length}; ${(study.criteria.length * (study.criteria.length - 1)) / 2} comparaciones por pares)`);
  b.drawTable(
    ["ID", "Criterio", "Escala / Unidad", "Sentido", "Descripción pedagógica"],
    study.criteria.map((c) => [
      c.symbol,
      c.name,
      c.unitOrScale,
      c.direction === "lower_better" ? "Menor (Inverso)" : "Mayor",
      c.shortDescription,
    ]),
    [35, 105, 95, 65, 220],
    7.5
  );

  // =========================================================================
  // SECCIÓN 3: PANEL DE EXPERTOS
  // =========================================================================
  b.drawSectionTitle("3. Conformación del Panel de Expertos");
  b.drawParagraph(
    `Modalidad de ponderación del panel: ${
      study.expertWeightMode === "equal"
        ? "Participación igualitaria entre los expertos aprobados."
        : "Participación diferenciada según ponderación configurada."
    } Las hojas de vida completas en formato PDF suministradas se adjuntan íntegramente en el Anexo A de este informe.`
  );
  b.drawTable(
    ["Cód.", "Experto", "Especialidad", "Peso (%)", "Perfil / Experiencia", "Hoja de Vida PDF"],
    study.experts.map((e) => {
      const w =
        collective?.normalizedExpertWeights[e.id] !== undefined
          ? `${(collective.normalizedExpertWeights[e.id] * 100).toFixed(1)}%`
          : `${e.weightPercent.toFixed(1)}%`;
      const perfil = [
        e.profile.profession,
        e.profile.postgraduate,
        e.profile.yearsExperience ? `${e.profile.yearsExperience} años` : "",
      ]
        .filter(Boolean)
        .join(" | ");
      return [e.code, e.name, e.specialty, w, perfil || e.expectedFocus || "-", e.cvFileName || "Sin adjuntar"];
    }),
    [34, 105, 92, 46, 155, 88],
    7.5
  );

  // =========================================================================
  // SECCIÓN 4: RESULTADOS INDIVIDUALES Y PANTALLAZOS POR EXPERTO
  // =========================================================================
  b.newPage(study.criteria.length > 7);
  b.drawSectionTitle("4. Resultados Individuales, Matrices y Evidencia por Experto");

  for (const exp of study.experts) {
    b.drawSubTitle(`${exp.code} — ${exp.name} (${exp.specialty})`);

    // Resumen ejecutivo de pertinencia de la Hoja de Vida ANTES de los resultados y matriz del experto
    const cvSummary =
      (exp.cvRelevanceSummary && exp.cvRelevanceSummary.trim()) ||
      (exp.cvStoragePath ||
      exp.profile?.profession ||
      exp.profile?.postgraduate ||
      exp.profile?.yearsExperience ||
      exp.profile?.bioSummary
        ? buildFallbackCvSummary(study, exp)
        : "");
    if (cvSummary) {
      const boxLines = wrapLines(cvSummary, b.fontRegular, 8.6, b.pageWidth - 2 * b.margin - 24);
      const boxH = 22 + boxLines.length * 11.5 + 10;
      b.ensureSpace(boxH + 10, b.pageWidth > b.pageHeight);
      const boxY = b.y - boxH;
      b.page.drawRectangle({
        x: b.margin,
        y: boxY,
        width: b.pageWidth - 2 * b.margin,
        height: boxH,
        color: SLATE_100,
        borderColor: SLATE_200,
        borderWidth: 0.6,
      });
      b.page.drawRectangle({
        x: b.margin,
        y: boxY,
        width: 3.5,
        height: boxH,
        color: GOLD,
      });
      const sourceNote =
        exp.cvSummarySource === "gemini"
          ? " (Síntesis pertinente de Hoja de Vida — Anexo A)"
          : exp.cvFileName
          ? ` (Soporte documental completo en Anexo A: ${exp.cvFileName})`
          : "";
      b.page.drawText(safePdfText(`Resumen de pertinencia de la Hoja de Vida${sourceNote}`), {
        x: b.margin + 12,
        y: b.y - 14,
        size: 8.5,
        font: b.fontBold,
        color: ZINC_900,
      });
      let ly = b.y - 28;
      for (const line of boxLines) {
        b.page.drawText(line, {
          x: b.margin + 12,
          y: ly,
          size: 8.6,
          font: b.fontRegular,
          color: ZINC_700,
        });
        ly -= 11.5;
      }
      b.y = boxY - 10;
    }

    if (!exp.individualResult) {
      b.drawParagraph(`Estado actual: ${exp.status}. Este experto aún no cuenta con una matriz aprobada.`, { italic: true });
      continue;
    }

    const r = exp.individualResult;
    const sorted = study.criteria
      .map((c, idx) => ({ c, pct: r.weights[idx] * 100 }))
      .sort((a, b2) => b2.pct - a.pct);

    b.drawParagraph(
      `Confirmada el ${formatDateCol(exp.submittedAt)} | Rondas de revisión: ${exp.revisionRounds} | Código de verificación: ${
        exp.confirmationHash || "-"
      }. Consistencia individual: lambda_max = ${r.lambdaMax.toFixed(6)}, CI = ${r.ci.toFixed(6)}, RI = ${r.ri}, CR = ${(
        r.cr * 100
      ).toFixed(4)}% (${r.isConsistent ? "ACEPTABLE <= 10%" : "NO ACEPTABLE > 10%"}). Prioridad principal asignada a ${
        sorted[0].c.name
      } (${sorted[0].pct.toFixed(2)}%) y ${sorted[1]?.c.name ?? "-"} (${sorted[1] ? sorted[1].pct.toFixed(2) + "%" : "-"}).`
    );

    const isWide = study.criteria.length > 7;
    if (isWide && b.pageWidth < b.pageHeight) {
      b.newPage(true);
    }

    const availW = b.pageWidth - 2 * b.margin;
    const firstCol = 55;
    const lastCol = 58;
    const cellW = (availW - firstCol - lastCol) / study.criteria.length;

    b.drawTable(
      ["Crit.", ...study.criteria.map((c) => c.symbol), "Peso (%)"],
      study.criteria.map((c, i) => [c.symbol, ...r.fractionMatrix[i], `${(r.weights[i] * 100).toFixed(2)}%`]),
      [firstCol, ...study.criteria.map(() => cellW), lastCol],
      study.criteria.length > 9 ? 6.5 : 7.5
    );

    // Justificaciones si el experto escribió notas
    const notes = Object.values(exp.judgments).filter((j) => j.justification && j.justification.trim().length > 0);
    if (notes.length > 0) {
      b.drawParagraph("Justificaciones técnicas registradas por el experto:", { bold: true, size: 8.5, spaceAfter: 2 });
      for (const nItem of notes) {
        b.drawParagraph(`* (${nItem.rowId}/${nItem.colId} = ${nItem.fractionLabel}): ${nItem.justification}`, {
          size: 8,
          spaceAfter: 2,
        });
      }
      b.y -= 4;
    }

    // Incrustar pantallazo PNG automático si está disponible
    if (exp.snapshotStoragePath) {
      const snap = await repo.getBinaryFile(exp.snapshotStoragePath);
      if (snap && snap.buffer.length > 0) {
        try {
          const pngImg = await doc.embedPng(snap.buffer);
          const maxImgW = b.pageWidth - 2 * b.margin;
          const scale = Math.min(maxImgW / pngImg.width, 320 / pngImg.height);
          const drawW = pngImg.width * scale;
          const drawH = pngImg.height * scale;

          b.ensureSpace(drawH + 26, b.pageWidth > b.pageHeight);
          b.drawParagraph(`Evidencia visual (pantallazo automático) — ${exp.code} (${formatDateCol(exp.snapshotCapturedAt)}):`, {
            italic: true,
            size: 8,
            spaceAfter: 4,
          });
          b.page.drawImage(pngImg, {
            x: b.margin + (maxImgW - drawW) / 2,
            y: b.y - drawH,
            width: drawW,
            height: drawH,
          });
          b.page.drawRectangle({
            x: b.margin + (maxImgW - drawW) / 2,
            y: b.y - drawH,
            width: drawW,
            height: drawH,
            borderColor: SLATE_200,
            borderWidth: 0.8,
          });
          b.y -= drawH + 14;
        } catch {
          b.drawParagraph("[Nota: pantallazo PNG archivado en el almacenamiento del estudio.]", { italic: true, size: 8 });
        }
      }
    }
  }

  // =========================================================================
  // SECCIÓN 5: INTEGRACIÓN COLECTIVA (AIJ) Y CONSISTENCIA GRUPAL
  // =========================================================================
  b.newPage(study.criteria.length > 7);
  b.drawSectionTitle("5. Integración Colectiva (AIJ) y Verificación de Consistencia Grupal");

  if (collective) {
    const availW = b.pageWidth - 2 * b.margin;
    const firstCol = 55;
    const lastCol = 62;
    const cellW = (availW - firstCol - lastCol) / study.criteria.length;

    b.drawSubTitle("5.1 Matriz colectiva de comparación por pares A(G) (Media Geométrica)");
    b.drawTable(
      ["Crit.", ...study.criteria.map((c) => c.symbol), "Peso PAJ (%)"],
      study.criteria.map((c, i) => [
        c.symbol,
        ...collective.collectiveMatrix[i].map((v) => v.toFixed(4)),
        `${(collective.weights[i] * 100).toFixed(2)}%`,
      ]),
      [firstCol, ...study.criteria.map(() => cellW), lastCol],
      study.criteria.length > 9 ? 6.5 : 7.5
    );

    b.drawSubTitle("5.2 Síntesis de comparaciones por pares entre expertos");
    const pairRows: string[][] = [];
    for (let i = 0; i < study.criteria.length; i++) {
      for (let j = i + 1; j < study.criteria.length; j++) {
        const key = pairKey(study.criteria[i].id, study.criteria[j].id);
        const div = collective.divergenceByPair.find((d) => d.rowIndex === i && d.colIndex === j);
        if (approvedExperts.length <= 7) {
          pairRows.push([
            `${study.criteria[i].symbol}/${study.criteria[j].symbol}`,
            ...approvedExperts.map((e) => e.judgments[key]?.fractionLabel || "1"),
            div ? div.geometricMean.toFixed(4) : "-",
          ]);
        } else {
          pairRows.push([
            `${study.criteria[i].symbol}/${study.criteria[j].symbol}`,
            div ? div.minVal.toFixed(3) : "-",
            div ? div.geometricMean.toFixed(4) : "-",
            div ? div.maxVal.toFixed(3) : "-",
            div ? div.geometricStdDev.toFixed(3) : "-",
          ]);
        }
      }
    }
    b.drawTable(
      approvedExperts.length <= 7
        ? ["Par", ...approvedExperts.map((e) => e.code), "Media Geom."]
        : ["Par", "Mínimo", "Media Geom.", "Máximo", "Desv. Geom."],
      pairRows,
      undefined,
      7.5
    );

    b.drawSubTitle("5.3 Cuadro consolidado de consistencia individual y colectiva");
    b.drawTable(
      ["Matriz evaluada", "lambda_max", "CI", "RI", "CR (%)", "Evaluación"],
      [
        ...approvedExperts.map((e) => [
          `${e.code} - ${e.name}`,
          e.individualResult!.lambdaMax.toFixed(6),
          e.individualResult!.ci.toFixed(6),
          String(e.individualResult!.ri),
          `${(e.individualResult!.cr * 100).toFixed(4)}%`,
          e.individualResult!.isConsistent ? "Aceptable" : "Revisar",
        ]),
        [
          "MATRIZ COLECTIVA (AIJ)",
          collective.lambdaMax.toFixed(6),
          collective.ci.toFixed(6),
          String(collective.ri),
          `${(collective.cr * 100).toFixed(4)}%`,
          collective.isConsistent ? "Aceptable (<= 10%)" : "Revisar divergencia (> 10%)",
        ],
      ],
      undefined,
      7.5
    );
  }

  // =========================================================================
  // SECCIÓN 6: CONCLUSIONES Y BLOQUE DE FIRMA DEL USUARIO (NO ACUMEN)
  // =========================================================================
  b.newPage(false);
  b.drawSectionTitle("6. Conclusiones, Trazabilidad y Responsabilidad del Estudio");
  b.drawParagraph(
    "Los pesos subjetivos definitivos w(PAJ) reportados en este documento cumplen con la rigurosidad matemática del Proceso Analítico Jerárquico de T.L. Saaty (vector propio principal y agregación AIJ por media geométrica) y se encuentran listos para su integración posterior con métodos objetivos (como CRITIC) y su aplicación en Sistemas de Información Geográfica (SIG) o cruces de bases de datos mediante los archivos Excel, CSV y JSON adjuntos."
  );

  b.drawParagraph(
    "CLÁUSULA DE PROPIEDAD INTELECTUAL Y RESPONSABILIDAD: Este documento ha sido generado mediante la Plataforma PAJ/AHP, software propiedad de ACUMEN INGENIERÍA S.A.S. Este informe NO va firmado por ACUMEN INGENIERÍA S.A.S. La entidad o persona usuaria que ejecutó el estudio asume la responsabilidad exclusiva sobre la selección de criterios, conformación del panel de expertos, autenticidad de las hojas de vida y aplicación técnica de los resultados.",
    { bold: true, size: 8.5, color: ZINC_900, spaceAfter: 18 }
  );

  b.ensureSpace(95);
  b.page.drawLine({
    start: { x: b.margin, y: b.y - 35 },
    end: { x: b.margin + 260, y: b.y - 35 },
    thickness: 1,
    color: ZINC_900,
  });
  b.page.drawText(safePdfText(study.responsiblePerson), {
    x: b.margin,
    y: b.y - 50,
    size: 10,
    font: b.fontBold,
    color: ZINC_900,
  });
  b.page.drawText(safePdfText(`${study.responsibleRole} — ${study.clientOrganization}`), {
    x: b.margin,
    y: b.y - 64,
    size: 9,
    font: b.fontRegular,
    color: ZINC_700,
  });
  b.page.drawText("Responsable del Estudio / Usuario del Software (No firmado por ACUMEN INGENIERÍA S.A.S.)", {
    x: b.margin,
    y: b.y - 78,
    size: 7.5,
    font: b.fontItalic,
    color: ZINC_500,
  });
  b.y -= 105;

  // =========================================================================
  // ANEXO B: BITÁCORA DE AUDITORÍA
  // =========================================================================
  b.drawSectionTitle("Anexo B. Bitácora de Auditoría y Trazabilidad");
  b.drawTable(
    ["Fecha / Hora (Colombia)", "Actor", "Evento", "Detalle"],
    study.auditLog.slice(-40).map((ev) => [formatDateCol(ev.timestamp), ev.actor, ev.action, ev.details || "-"]),
    [115, 65, 130, 210],
    7.2
  );

  // =========================================================================
  // ANEXO A: FUSIÓN AUTOMÁTICA DE HOJAS DE VIDA (PDF) DE LOS EXPERTOS
  // =========================================================================
  const expertsWithCv = study.experts.filter((e) => e.cvStoragePath);
  if (expertsWithCv.length > 0) {
    for (const exp of expertsWithCv) {
      const cvFile = await repo.getBinaryFile(exp.cvStoragePath!);
      if (!cvFile || cvFile.buffer.length === 0) continue;

      // Separador del Anexo A por experto
      const sep = doc.addPage([612, 792]);
      sep.drawRectangle({ x: 0, y: 360, width: 612, height: 110, color: ZINC_900 });
      sep.drawRectangle({ x: 0, y: 356, width: 612, height: 4, color: GOLD });
      sep.drawText("ANEXO A — HOJA DE VIDA DEL PANEL DE EXPERTOS", {
        x: 46,
        y: 438,
        size: 10,
        font: b.fontBold,
        color: GOLD,
      });
      sep.drawText(safePdfText(`${exp.code}: ${exp.name}`), {
        x: 46,
        y: 408,
        size: 16,
        font: b.fontBold,
        color: WHITE,
      });
      sep.drawText(safePdfText(`Especialidad: ${exp.specialty} | Archivo: ${exp.cvFileName || "CV.pdf"}`), {
        x: 46,
        y: 382,
        size: 9.5,
        font: b.fontRegular,
        color: SLATE_200,
      });

      try {
        const srcPdf = await PDFDocument.load(cvFile.buffer, { ignoreEncryption: true });
        const copiedPages = await doc.copyPages(srcPdf, srcPdf.getPageIndices());
        copiedPages.forEach((p) => doc.addPage(p));
      } catch {
        sep.drawText("Nota: El archivo PDF original no pudo fusionarse (posible restricción de cifrado).", {
          x: 46,
          y: 310,
          size: 9.5,
          font: b.fontItalic,
          color: RED,
        });
      }
    }
  } else {
    b.newPage(false);
    b.drawSectionTitle("Anexo A. Hojas de Vida de los Expertos");
    b.drawParagraph(
      "No se cargaron archivos PDF de hojas de vida en este estudio al momento de generar el informe. Cuando se adjunten (por el administrador o por cada experto), sus páginas se fusionan automáticamente en este anexo.",
      { italic: true }
    );
  }

  // Numeración de pie de página en las páginas generadas por el reporte
  const pages = doc.getPages();
  pages.forEach((p, idx) => {
    if (idx === 0) return; // portada sin pie de número
    const { width } = p.getSize();
    p.drawText(
      safePdfText(`Página ${idx + 1} de ${pages.length}  |  Software propiedad de ACUMEN INGENIERÍA S.A.S. (Sin firma de ACUMEN)`),
      {
        x: 46,
        y: 18,
        size: 7.2,
        font: b.fontRegular,
        color: ZINC_500,
      }
    );
    p.drawLine({
      start: { x: 46, y: 28 },
      end: { x: width - 46, y: 28 },
      thickness: 0.4,
      color: SLATE_200,
    });
  });

  const pdfBytes = await doc.save();
  return Buffer.from(pdfBytes);
}
