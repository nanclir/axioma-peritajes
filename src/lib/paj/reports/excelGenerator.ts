import ExcelJS from "exceljs";
import { CollectiveAhpResult, StudyRecord } from "../types";
import { pairKey } from "../math";

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF18181B" }, // ACUMEN Zinc 900
};

const GOLD_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF5E6B3" },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: "FFFFFFFF" },
  size: 10,
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF3F3F46" } },
      bottom: { style: "thin", color: { argb: "FFD4AF37" } },
      left: { style: "thin", color: { argb: "FF3F3F46" } },
      right: { style: "thin", color: { argb: "FF3F3F46" } },
    };
  });
  row.height = 24;
}

function autoWidth(sheet: ExcelJS.Worksheet, min = 12, max = 44) {
  sheet.columns.forEach((col) => {
    let best = min;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const text = String(cell.value ?? "");
      best = Math.max(best, Math.min(max, text.length + 3));
    });
    col.width = best;
  });
}

export async function generateExcelReport(
  study: StudyRecord,
  collective: CollectiveAhpResult | null
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Plataforma PAJ/AHP — ACUMEN INGENIERÍA S.A.S.";
  wb.created = new Date();

  const approvedExperts = study.experts.filter((e) => e.status === "approved" && e.individualResult);

  // =========================================================================
  // HOJA 1: 01_Resumen_Pesos_PAJ
  // =========================================================================
  const s1 = wb.addWorksheet("01_Resumen_Pesos_PAJ");
  s1.addRow(["PLATAFORMA PAJ / AHP — SOFTWARE PROPIEDAD DE ACUMEN INGENIERÍA S.A.S."]);
  s1.getRow(1).font = { bold: true, size: 12, color: { argb: "FF18181B" } };
  s1.addRow([`Estudio: ${study.title}`]);
  s1.addRow([`Código de trazabilidad: ${study.code} | Entidad ejecutora responsable: ${study.clientOrganization}`]);
  s1.addRow([
    "Nota de responsabilidad: Software propiedad de ACUMEN INGENIERÍA S.A.S. Este reporte no va firmado por ACUMEN; la responsabilidad de los datos y decisiones recae en el usuario del software.",
  ]);
  s1.addRow([]);

  const h1 = s1.addRow([
    "Símbolo",
    "Criterio",
    "Sentido favorable",
    "Peso PAJ (decimal)",
    "Peso PAJ (%)",
    "Orden de importancia",
    ...approvedExperts.map((e) => `${e.code} (${e.specialty}) %`),
  ]);
  styleHeaderRow(h1);

  if (collective) {
    study.criteria.forEach((crit, idx) => {
      const rankObj = collective.ranking.find((r) => r.criterionId === crit.id);
      const row = s1.addRow([
        crit.symbol,
        crit.name,
        crit.direction === "lower_better" ? "Menor es más favorable (Inverso)" : "Mayor es más favorable",
        Number(collective.weights[idx].toFixed(6)),
        Number((collective.weights[idx] * 100).toFixed(4)),
        rankObj?.rank ?? idx + 1,
        ...approvedExperts.map((e) => Number(((e.individualResult!.weights[idx] || 0) * 100).toFixed(4))),
      ]);
      row.getCell(4).numFmt = "0.000000";
      row.getCell(5).numFmt = "0.0000";
    });
    const totalRow = s1.addRow([
      "TOTAL",
      "",
      "",
      1,
      100,
      "",
      ...approvedExperts.map(() => 100),
    ]);
    totalRow.font = { bold: true };
    totalRow.eachCell((c) => {
      c.fill = GOLD_FILL;
    });
  } else {
    s1.addRow(["Sin expertos aprobados aún (CR <= 0.10) para calcular los pesos colectivos."]);
  }
  autoWidth(s1);

  // =========================================================================
  // HOJA 2: 02_Criterios_y_Parametros
  // =========================================================================
  const s2 = wb.addWorksheet("02_Criterios_y_Parametros");
  const h2 = s2.addRow([
    "Símbolo",
    "Criterio",
    "Componente",
    "Subcomponente",
    "Unidad / Escala",
    "Sentido favorable",
    "Descripción breve",
    "Definición pedagógica",
  ]);
  styleHeaderRow(h2);
  study.criteria.forEach((c) => {
    s2.addRow([
      c.symbol,
      c.name,
      c.component || "",
      c.subcomponent || "",
      c.unitOrScale,
      c.direction === "lower_better" ? "Menor (Inverso)" : "Mayor (Directo)",
      c.shortDescription,
      c.pedagogicalDetail,
    ]);
  });
  autoWidth(s2);

  // =========================================================================
  // HOJA 3: 03_Panel_Expertos
  // =========================================================================
  const s3 = wb.addWorksheet("03_Panel_Expertos");
  const h3 = s3.addRow([
    "Código",
    "Nombre",
    "Especialidad",
    "Énfasis esperado",
    "Ponderación en panel (%)",
    "Estado",
    "Profesión",
    "Posgrado",
    "Años experiencia",
    "Entidad / Organización",
    "Hoja de Vida PDF",
    "Rondas revisión",
    "Fecha confirmación",
    "Código verificación",
  ]);
  styleHeaderRow(h3);
  study.experts.forEach((e) => {
    const effectiveWeight =
      collective?.normalizedExpertWeights[e.id] !== undefined
        ? Number((collective.normalizedExpertWeights[e.id] * 100).toFixed(2))
        : study.expertWeightMode === "equal" && study.experts.length > 0
        ? Number((100 / study.experts.length).toFixed(2))
        : e.weightPercent;
    s3.addRow([
      e.code,
      e.name,
      e.specialty,
      e.expectedFocus || "",
      effectiveWeight,
      e.status,
      e.profile.profession || "",
      e.profile.postgraduate || "",
      e.profile.yearsExperience ?? "",
      e.profile.organization || "",
      e.cvFileName || "Sin adjuntar",
      e.revisionRounds,
      e.submittedAt || "",
      e.confirmationHash || "",
    ]);
  });
  autoWidth(s3);

  // =========================================================================
  // HOJA 4: 04_Comparaciones_Pares
  // =========================================================================
  const s4 = wb.addWorksheet("04_Comparaciones_Pares");
  const h4 = s4.addRow([
    "Par",
    "Criterio Fila",
    "Criterio Columna",
    ...study.experts.flatMap((e) => [`${e.code} (fracción)`, `${e.code} (decimal)`]),
    "Media Geométrica (AIJ)",
    "Desv. Estándar Geométrica",
  ]);
  styleHeaderRow(h4);

  const n = study.criteria.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const cRow = study.criteria[i];
      const cCol = study.criteria[j];
      const key = pairKey(cRow.id, cCol.id);
      const divItem = collective?.divergenceByPair.find((d) => d.rowIndex === i && d.colIndex === j);

      const expertCells: (string | number)[] = [];
      for (const exp of study.experts) {
        const jud = exp.judgments[key];
        expertCells.push(jud ? jud.fractionLabel : "");
        expertCells.push(jud ? Number(jud.numericValue.toFixed(6)) : "");
      }

      s4.addRow([
        `a(${i + 1},${j + 1})`,
        `${cRow.symbol}: ${cRow.name}`,
        `${cCol.symbol}: ${cCol.name}`,
        ...expertCells,
        divItem ? Number(divItem.geometricMean.toFixed(6)) : "",
        divItem ? Number(divItem.geometricStdDev.toFixed(4)) : "",
      ]);
    }
  }
  autoWidth(s4);

  // =========================================================================
  // HOJA 5: 05_Matrices_Individuales
  // =========================================================================
  const s5 = wb.addWorksheet("05_Matrices_Individuales");
  study.experts.forEach((exp) => {
    const titleRow = s5.addRow([
      `${exp.code} — ${exp.name} (${exp.specialty}) | Estado: ${exp.status} | CR: ${
        exp.individualResult ? `${(exp.individualResult.cr * 100).toFixed(4)}%` : "N/A"
      }`,
    ]);
    titleRow.font = { bold: true, size: 11 };

    const header = s5.addRow(["Criterio", ...study.criteria.map((c) => c.symbol), "Peso w(e)"]);
    styleHeaderRow(header);

    if (exp.individualResult) {
      study.criteria.forEach((crit, i) => {
        const vals = exp.individualResult!.matrix[i].map((v) => Number(v.toFixed(6)));
        s5.addRow([
          `${crit.symbol} - ${crit.name}`,
          ...vals,
          Number(exp.individualResult!.weights[i].toFixed(6)),
        ]);
      });
    } else {
      s5.addRow(["Pendiente de evaluación"]);
    }
    s5.addRow([]);
  });
  autoWidth(s5);

  // =========================================================================
  // HOJA 6: 06_Matriz_Colectiva_AIJ
  // =========================================================================
  const s6 = wb.addWorksheet("06_Matriz_Colectiva_AIJ");
  s6.addRow(["Matriz Colectiva de Comparación por Pares — Agregación de Juicios Individuales (AIJ, Media Geométrica)"]);
  s6.getRow(1).font = { bold: true, size: 11 };
  s6.addRow([]);

  const h6 = s6.addRow(["Criterio", ...study.criteria.map((c) => c.symbol), "Peso PAJ w(G)", "Peso (%)"]);
  styleHeaderRow(h6);
  if (collective) {
    study.criteria.forEach((crit, i) => {
      s6.addRow([
        `${crit.symbol} - ${crit.name}`,
        ...collective.collectiveMatrix[i].map((v) => Number(v.toFixed(6))),
        Number(collective.weights[i].toFixed(6)),
        Number((collective.weights[i] * 100).toFixed(4)),
      ]);
    });
  } else {
    s6.addRow(["No hay matriz colectiva disponible aún."]);
  }
  autoWidth(s6);

  // =========================================================================
  // HOJA 7: 07_Analisis_Consistencia
  // =========================================================================
  const s7 = wb.addWorksheet("07_Analisis_Consistencia");
  const h7 = s7.addRow([
    "Matriz",
    "Número criterios (n)",
    "Valor propio principal (λmax)",
    "Índice de Consistencia (CI)",
    "Índice Aleatorio (RI)",
    "Razón de Consistencia (CR)",
    "CR (%)",
    "Evaluación (Umbral CR <= 10%)",
  ]);
  styleHeaderRow(h7);

  study.experts.forEach((e) => {
    if (!e.individualResult) return;
    const r = e.individualResult;
    s7.addRow([
      `${e.code} - ${e.name}`,
      r.n,
      Number(r.lambdaMax.toFixed(6)),
      Number(r.ci.toFixed(6)),
      r.ri,
      Number(r.cr.toFixed(6)),
      Number((r.cr * 100).toFixed(4)),
      r.isConsistent ? "Aceptable (CR <= 10%)" : "Requiere revisión (CR > 10%)",
    ]);
  });
  if (collective) {
    const row = s7.addRow([
      "MATRIZ COLECTIVA (AIJ)",
      collective.n,
      Number(collective.lambdaMax.toFixed(6)),
      Number(collective.ci.toFixed(6)),
      collective.ri,
      Number(collective.cr.toFixed(6)),
      Number((collective.cr * 100).toFixed(4)),
      collective.isConsistent ? "Aceptable (CR <= 10%)" : "Revisar divergencia grupal (CR > 10%)",
    ]);
    row.font = { bold: true };
    row.eachCell((c) => {
      c.fill = GOLD_FILL;
    });
  }
  autoWidth(s7);

  // =========================================================================
  // HOJA 8: 08_Base_Plana_Tidy (para SQL / Python / R / SIG / CRITIC)
  // =========================================================================
  const s8 = wb.addWorksheet("08_Base_Plana_Tidy");
  const h8 = s8.addRow([
    "study_code",
    "criterion_symbol",
    "criterion_name",
    "direction",
    "source_type",
    "expert_code",
    "expert_specialty",
    "expert_panel_weight",
    "weight_decimal",
    "weight_percent",
    "lambda_max",
    "ci",
    "ri",
    "cr",
    "is_consistent",
  ]);
  styleHeaderRow(h8);

  approvedExperts.forEach((e) => {
    const res = e.individualResult!;
    const pW = collective?.normalizedExpertWeights[e.id] ?? e.weightPercent / 100;
    study.criteria.forEach((c, idx) => {
      s8.addRow([
        study.code,
        c.symbol,
        c.name,
        c.direction,
        "individual_expert",
        e.code,
        e.specialty,
        Number(pW.toFixed(6)),
        Number(res.weights[idx].toFixed(6)),
        Number((res.weights[idx] * 100).toFixed(4)),
        Number(res.lambdaMax.toFixed(6)),
        Number(res.ci.toFixed(6)),
        res.ri,
        Number(res.cr.toFixed(6)),
        res.isConsistent ? "TRUE" : "FALSE",
      ]);
    });
  });

  if (collective) {
    study.criteria.forEach((c, idx) => {
      s8.addRow([
        study.code,
        c.symbol,
        c.name,
        c.direction,
        "collective_aij_paj",
        "COLECTIVO",
        "Panel Agregado (AIJ)",
        1,
        Number(collective.weights[idx].toFixed(6)),
        Number((collective.weights[idx] * 100).toFixed(4)),
        Number(collective.lambdaMax.toFixed(6)),
        Number(collective.ci.toFixed(6)),
        collective.ri,
        Number(collective.cr.toFixed(6)),
        collective.isConsistent ? "TRUE" : "FALSE",
      ]);
    });
  }
  autoWidth(s8);

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function generateCsvTidyExport(
  study: StudyRecord,
  collective: CollectiveAhpResult | null
): string {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines: string[] = [
    [
      "study_code",
      "criterion_symbol",
      "criterion_name",
      "direction",
      "source_type",
      "expert_code",
      "expert_specialty",
      "expert_panel_weight",
      "weight_decimal",
      "weight_percent",
      "lambda_max",
      "ci",
      "ri",
      "cr",
      "is_consistent",
    ].join(","),
  ];

  const approvedExperts = study.experts.filter((e) => e.status === "approved" && e.individualResult);
  for (const e of approvedExperts) {
    const res = e.individualResult!;
    const pW = collective?.normalizedExpertWeights[e.id] ?? e.weightPercent / 100;
    study.criteria.forEach((c, idx) => {
      lines.push(
        [
          study.code,
          c.symbol,
          c.name,
          c.direction,
          "individual_expert",
          e.code,
          e.specialty,
          pW.toFixed(6),
          res.weights[idx].toFixed(6),
          (res.weights[idx] * 100).toFixed(4),
          res.lambdaMax.toFixed(6),
          res.ci.toFixed(6),
          res.ri,
          res.cr.toFixed(6),
          res.isConsistent ? "TRUE" : "FALSE",
        ]
          .map(esc)
          .join(",")
      );
    });
  }

  if (collective) {
    study.criteria.forEach((c, idx) => {
      lines.push(
        [
          study.code,
          c.symbol,
          c.name,
          c.direction,
          "collective_aij_paj",
          "COLECTIVO",
          "Panel Agregado (AIJ)",
          "1.000000",
          collective.weights[idx].toFixed(6),
          (collective.weights[idx] * 100).toFixed(4),
          collective.lambdaMax.toFixed(6),
          collective.ci.toFixed(6),
          collective.ri,
          collective.cr.toFixed(6),
          collective.isConsistent ? "TRUE" : "FALSE",
        ]
          .map(esc)
          .join(",")
      );
    });
  }

  return "\uFEFF" + lines.join("\n"); // UTF-8 BOM para apertura limpia en Excel en español
}

export function generateJsonExport(
  study: StudyRecord,
  collective: CollectiveAhpResult | null
): string {
  return JSON.stringify(
    {
      softwareMetadata: {
        product: "Plataforma PAJ / AHP (Método de T.L. Saaty)",
        intellectualProperty: "ACUMEN INGENIERÍA S.A.S.",
        responsibilityNotice:
          "Software propiedad de ACUMEN INGENIERÍA S.A.S. Este reporte no es firmado por ACUMEN; el responsable de los insumos, juicios y decisiones es el usuario ejecutor del estudio.",
        exportedAt: new Date().toISOString(),
      },
      study: {
        id: study.id,
        code: study.code,
        title: study.title,
        clientOrganization: study.clientOrganization,
        responsiblePerson: study.responsiblePerson,
        responsibleRole: study.responsibleRole,
        templateId: study.templateId,
        problemDescription: study.problemDescription,
        methodologyContext: study.methodologyContext,
        deadlineIso: study.deadlineIso,
        expertWeightMode: study.expertWeightMode,
        criteria: study.criteria,
      },
      experts: study.experts.map((e) => ({
        code: e.code,
        name: e.name,
        specialty: e.specialty,
        weightPercent: e.weightPercent,
        status: e.status,
        profile: e.profile,
        cvFileName: e.cvFileName,
        revisionRounds: e.revisionRounds,
        submittedAt: e.submittedAt,
        confirmationHash: e.confirmationHash,
        judgments: e.judgments,
        individualResult: e.individualResult,
      })),
      collectiveResult: collective,
      auditLog: study.auditLog,
    },
    null,
    2
  );
}
