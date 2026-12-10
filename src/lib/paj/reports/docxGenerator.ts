import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { CollectiveAhpResult, StudyRecord } from "../types";
import { pairKey } from "../math";
import { PajRepository } from "../storage/repository";
import { buildFallbackCvSummary } from "../cvSummarizer";

function formatDateCol(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function makeCell(text: string, opts?: { bold?: boolean; shaded?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType] }) {
  return new TableCell({
    shading: opts?.shaded ? { type: ShadingType.CLEAR, color: "auto", fill: "18181B" } : undefined,
    margins: { top: 80, bottom: 80, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.LEFT,
        children: [
          new TextRun({
            text,
            bold: opts?.bold ?? false,
            color: opts?.shaded ? "FFFFFF" : "18181B",
            size: 18,
          }),
        ],
      }),
    ],
  });
}

function makeSimpleTable(headers: string[], rows: string[][]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      left: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      right: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "E2E8F0" },
      insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "E2E8F0" },
    },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h) => makeCell(h, { bold: true, shaded: true, align: AlignmentType.CENTER })),
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            children: r.map((val, idx) =>
              makeCell(val, { align: idx === 0 ? AlignmentType.LEFT : AlignmentType.CENTER })
            ),
          })
      ),
    ],
  });
}

export async function generateDocxReport(
  study: StudyRecord,
  collective: CollectiveAhpResult | null,
  repo: PajRepository
): Promise<Buffer> {
  const approvedExperts = study.experts.filter((e) => e.status === "approved" && e.individualResult);

  const children: (Paragraph | Table)[] = [
    // Portada
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: "INFORME TÉCNICO DE VALORACIÓN MULTICRITERIO — MÉTODO SUBJETIVO PAJ / AHP (T.L. SAATY)",
          bold: true,
          size: 20,
          color: "CA8A04",
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 200 },
      children: [new TextRun({ text: study.title, bold: true, size: 34, color: "18181B" })],
    }),
    new Paragraph({
      spacing: { after: 80 },
      children: [
        new TextRun({ text: "Entidad / Usuario Responsable del Estudio: ", bold: true }),
        new TextRun({ text: study.clientOrganization }),
      ],
    }),
    new Paragraph({
      spacing: { after: 80 },
      children: [
        new TextRun({ text: "Responsable Técnico: ", bold: true }),
        new TextRun({ text: `${study.responsiblePerson} (${study.responsibleRole})` }),
      ],
    }),
    new Paragraph({
      spacing: { after: 80 },
      children: [
        new TextRun({ text: "Código de Trazabilidad: ", bold: true }),
        new TextRun({ text: `${study.code}  |  Fecha de generación: ${formatDateCol(new Date().toISOString())}` }),
      ],
    }),
    new Paragraph({
      spacing: { before: 160, after: 260 },
      shading: { type: ShadingType.CLEAR, color: "auto", fill: "F8FAFC" },
      children: [
        new TextRun({
          text: "AVISO DE PROPIEDAD INTELECTUAL Y RESPONSABILIDAD: ",
          bold: true,
          size: 18,
          color: "18181B",
        }),
        new TextRun({
          text: "Este informe ha sido generado mediante la Plataforma PAJ/AHP, software de propiedad intelectual de ACUMEN INGENIERÍA S.A.S. ACUMEN INGENIERÍA S.A.S. no firma ni avala los juicios de valor ni las conclusiones del presente estudio. La definición del problema, los criterios evaluados, la conformación e idoneidad del panel de expertos, la veracidad de las hojas de vida adjuntas y las decisiones técnicas o jurídicas derivadas son responsabilidad exclusiva de la entidad o persona usuaria del software.",
          size: 18,
          italics: true,
          color: "3F3F46",
        }),
      ],
    }),

    // Sección 1: Resumen Ejecutivo
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
      children: [new TextRun({ text: "1. Resumen Ejecutivo", bold: true })],
    }),
    new Paragraph({
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: collective
            ? `El estudio evaluó ${study.criteria.length} criterios mediante el Proceso Analítico Jerárquico (PAJ/AHP) con la participación de ${collective.approvedExpertCount} experto(s) con consistencia individual verificada (CR ≤ 10%). Mediante Agregación de Juicios Individuales (AIJ) por media geométrica (${
                study.expertWeightMode === "equal" ? "participación igualitaria" : "participación diferenciada"
              }), la matriz colectiva obtuvo λmax = ${collective.lambdaMax.toFixed(6)}, CI = ${collective.ci.toFixed(
                6
              )} y una Razón de Consistencia Colectiva CR = ${(collective.cr * 100).toFixed(4)}% (${
                collective.isConsistent ? "ACEPTABLE, ≤ 10%" : "REQUIERE REVISIÓN, > 10%"
              }). El criterio con mayor ponderación subjetiva fue "${collective.ranking[0]?.name}" (${collective.ranking[0]?.percent.toFixed(
                2
              )}%), seguido de "${collective.ranking[1]?.name ?? "—"}" (${
                collective.ranking[1] ? collective.ranking[1].percent.toFixed(2) + "%" : "—"
              }).`
            : "El estudio aún no cuenta con expertos aprobados (CR ≤ 10%) para emitir el vector colectivo definitivo.",
        }),
      ],
    }),
  ];

  if (collective) {
    children.push(
      makeSimpleTable(
        ["Posición", "Símbolo", "Criterio", "Peso PAJ (decimal)", "Peso PAJ (%)"],
        collective.ranking.map((r) => [
          String(r.rank),
          r.symbol,
          r.name,
          r.weight.toFixed(6),
          `${r.percent.toFixed(4)}%`,
        ])
      )
    );
  }

  // Sección 2: Problema y Metodología
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 300, after: 120 },
      children: [new TextRun({ text: "2. Descripción del Problema, Criterios y Metodología PAJ / AHP", bold: true })],
    }),
    new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: study.problemDescription })] }),
    new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: study.methodologyContext })] }),
    makeSimpleTable(
      ["Símbolo", "Criterio", "Unidad / Escala", "Sentido favorable", "Definición entregada a los expertos"],
      study.criteria.map((c) => [
        c.symbol,
        c.name,
        c.unitOrScale,
        c.direction === "lower_better" ? "Menor (Inverso)" : "Mayor (Directo)",
        c.shortDescription,
      ])
    )
  );

  // Sección 3: Panel de Expertos
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 300, after: 120 },
      children: [new TextRun({ text: "3. Conformación del Panel de Expertos", bold: true })],
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: `El panel estuvo conformado por ${study.experts.length} especialista(s) bajo modalidad de ponderación ${
            study.expertWeightMode === "equal" ? "igualitaria" : "diferenciada"
          }. Las hojas de vida completas en formato PDF se consolidan en el Anexo A del informe PDF maestro.`,
        }),
      ],
    }),
    makeSimpleTable(
      ["Código", "Experto", "Especialidad", "Participación (%)", "Formación / Experiencia", "HV PDF"],
      study.experts.map((e) => {
        const w =
          collective?.normalizedExpertWeights[e.id] !== undefined
            ? `${(collective.normalizedExpertWeights[e.id] * 100).toFixed(2)}%`
            : `${e.weightPercent.toFixed(2)}%`;
        const form = [
          e.profile.profession,
          e.profile.postgraduate,
          e.profile.yearsExperience ? `${e.profile.yearsExperience} años exp.` : "",
        ]
          .filter(Boolean)
          .join(" • ");
        return [e.code, e.name, e.specialty, w, form || e.expectedFocus || "—", e.cvFileName || "No adjuntada"];
      })
    )
  );

  // Sección 4: Resultados individuales por experto
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 300, after: 120 },
      children: [new TextRun({ text: "4. Resultados Individuales, Consistencia y Evidencia por Experto", bold: true })],
    })
  );

  for (const exp of study.experts) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
        children: [new TextRun({ text: `${exp.code}: ${exp.name} — ${exp.specialty}`, bold: true })],
      })
    );

    // Resumen ejecutivo de pertinencia de la Hoja de Vida ANTES de la matriz individual del experto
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
      const sourceNote =
        exp.cvSummarySource === "gemini"
          ? " (Síntesis pertinente de Hoja de Vida — soporte completo en Anexo A del PDF)"
          : exp.cvFileName
          ? ` (Soporte documental completo en Anexo A del PDF: ${exp.cvFileName})`
          : "";
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { fill: "F8FAFC", type: ShadingType.CLEAR },
                  borders: {
                    left: { style: BorderStyle.SINGLE, size: 18, color: "D4AF37" },
                    top: { style: BorderStyle.SINGLE, size: 4, color: "E2E8F0" },
                    right: { style: BorderStyle.SINGLE, size: 4, color: "E2E8F0" },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: "E2E8F0" },
                  },
                  margins: { top: 100, bottom: 100, left: 160, right: 140 },
                  children: [
                    new Paragraph({
                      spacing: { after: 60 },
                      children: [
                        new TextRun({
                          text: `Resumen de pertinencia de la Hoja de Vida${sourceNote}`,
                          bold: true,
                          size: 19,
                          color: "18181B",
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 20 },
                      children: [
                        new TextRun({
                          text: cvSummary,
                          size: 19,
                          color: "3F3F46",
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 100 }, children: [] })
      );
    }

    if (!exp.individualResult) {
      children.push(
        new Paragraph({
          spacing: { after: 120 },
          children: [new TextRun({ text: `Estado actual: ${exp.status}. Aún no registra matriz aprobada.`, italics: true })],
        })
      );
      continue;
    }

    const r = exp.individualResult;
    const sortedWeights = study.criteria
      .map((c, idx) => ({ c, w: r.weights[idx] * 100 }))
      .sort((a, b) => b.w - a.w);

    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: `El experto ${exp.code} (${exp.specialty}) completó las ${(study.criteria.length * (study.criteria.length - 1)) / 2} comparaciones por pares en ${exp.revisionRounds} ronda(s) de evaluación, confirmada el ${formatDateCol(
              exp.submittedAt
            )} (código ${exp.confirmationHash || "—"}). Su matriz presentó λmax = ${r.lambdaMax.toFixed(6)}, CI = ${r.ci.toFixed(
              6
            )}, RI = ${r.ri} y una Razón de Consistencia CR = ${(r.cr * 100).toFixed(4)}% (${
              r.isConsistent ? "Aceptable, ≤ 10%" : "No aceptable, > 10%"
            }). Sus criterios de mayor prioridad fueron ${sortedWeights[0].c.name} (${sortedWeights[0].w.toFixed(
              2
            )}%) y ${sortedWeights[1]?.c.name ?? "—"} (${sortedWeights[1] ? sortedWeights[1].w.toFixed(2) + "%" : "—"}).`,
          }),
        ],
      })
    );

    // Matriz sintetizada
    children.push(
      makeSimpleTable(
        ["Criterio", ...study.criteria.map((c) => c.symbol), "Peso (%)"],
        study.criteria.map((crit, i) => [
          crit.symbol,
          ...r.fractionMatrix[i],
          `${(r.weights[i] * 100).toFixed(2)}%`,
        ])
      )
    );

    // Incrustar pantallazo PNG si existe
    if (exp.snapshotStoragePath) {
      const snap = await repo.getBinaryFile(exp.snapshotStoragePath);
      if (snap && snap.buffer.length > 0) {
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 60 },
            children: [
              new TextRun({
                text: `Evidencia visual (pantallazo automático) de la valoración confirmada por ${exp.code}:`,
                italics: true,
                size: 18,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 140 },
            children: [
              new ImageRun({
                data: snap.buffer,
                type: "png",
                transformation: { width: 520, height: 340 },
              }),
            ],
          })
        );
      }
    }
  }

  // Sección 5: Integración colectiva (AIJ) y Consistencia
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 300, after: 120 },
      children: [new TextRun({ text: "5. Integración Colectiva (AIJ) y Verificación de Consistencia", bold: true })],
    })
  );

  if (collective) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: "A continuación se presenta la matriz colectiva de comparación por pares obtenida mediante media geométrica (AIJ), preservando la propiedad de reciprocidad:",
          }),
        ],
      }),
      makeSimpleTable(
        ["Criterio", ...study.criteria.map((c) => c.symbol), "Peso PAJ (%)"],
        study.criteria.map((c, i) => [
          c.symbol,
          ...collective.collectiveMatrix[i].map((v) => v.toFixed(4)),
          `${(collective.weights[i] * 100).toFixed(2)}%`,
        ])
      ),
      new Paragraph({
        spacing: { before: 180, after: 100 },
        children: [new TextRun({ text: "Resumen comparativo de consistencia individual y colectiva:", bold: true })],
      }),
      makeSimpleTable(
        ["Matriz", "λmax", "CI", "RI", "CR (%)", "Resultado"],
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
            "Matriz Colectiva (AIJ)",
            collective.lambdaMax.toFixed(6),
            collective.ci.toFixed(6),
            String(collective.ri),
            `${(collective.cr * 100).toFixed(4)}%`,
            collective.isConsistent ? "Aceptable" : "Revisar divergencia",
          ],
        ]
      )
    );

    // Tabla de juicios por par (sintetizada si hay > 7 expertos)
    const pairRows: string[][] = [];
    for (let i = 0; i < study.criteria.length; i++) {
      for (let j = i + 1; j < study.criteria.length; j++) {
        const key = pairKey(study.criteria[i].id, study.criteria[j].id);
        const div = collective.divergenceByPair.find((d) => d.rowIndex === i && d.colIndex === j);
        if (approvedExperts.length <= 7) {
          pairRows.push([
            `${study.criteria[i].symbol}/${study.criteria[j].symbol}`,
            ...approvedExperts.map((e) => e.judgments[key]?.fractionLabel || "1"),
            div ? div.geometricMean.toFixed(4) : "—",
          ]);
        } else {
          pairRows.push([
            `${study.criteria[i].symbol}/${study.criteria[j].symbol}`,
            div ? div.minVal.toFixed(3) : "—",
            div ? div.geometricMean.toFixed(4) : "—",
            div ? div.maxVal.toFixed(3) : "—",
            div ? div.geometricStdDev.toFixed(3) : "—",
          ]);
        }
      }
    }
    children.push(
      new Paragraph({
        spacing: { before: 180, after: 100 },
        children: [new TextRun({ text: "Síntesis de comparaciones por pares y media geométrica:", bold: true })],
      }),
      makeSimpleTable(
        approvedExperts.length <= 7
          ? ["Par", ...approvedExperts.map((e) => e.code), "Media Geométrica"]
          : ["Par", "Mínimo", "Media Geométrica", "Máximo", "Desv. Geom."],
        pairRows
      )
    );
  }

  // Sección 6: Firma del Responsable (NO ACUMEN)
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 300, after: 120 },
      children: [new TextRun({ text: "6. Trazabilidad y Responsabilidad del Estudio", bold: true })],
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: "El presente reporte fue procesado mediante la Plataforma PAJ/AHP, software propiedad de ACUMEN INGENIERÍA S.A.S. Este documento NO lleva firma de ACUMEN INGENIERÍA S.A.S.; la validación y firma corresponde exclusivamente a la entidad o persona usuaria responsable del estudio:",
        }),
      ],
    }),
    new Paragraph({ spacing: { before: 300, after: 40 }, children: [new TextRun({ text: "____________________________________________________" })] }),
    new Paragraph({ children: [new TextRun({ text: study.responsiblePerson, bold: true })] }),
    new Paragraph({ children: [new TextRun({ text: `${study.responsibleRole} — ${study.clientOrganization}` })] })
  );

  const doc = new Document({
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${study.code} | Procesado con Plataforma PAJ/AHP (Software propiedad de ACUMEN INGENIERÍA S.A.S.)`,
                    size: 16,
                    color: "71717A",
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: "Página ", size: 16, color: "71717A" }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "71717A" }),
                  new TextRun({ text: " de ", size: 16, color: "71717A" }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: "71717A" }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
