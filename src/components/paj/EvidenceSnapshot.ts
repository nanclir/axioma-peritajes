import { Criterion, IndividualAhpResult, PairwiseJudgment } from "@/lib/paj/types";
import { pairKey } from "@/lib/paj/math";

export interface SnapshotInput {
  studyCode: string;
  studyTitle: string;
  clientOrganization: string;
  expertCode: string;
  expertName: string;
  expertSpecialty: string;
  expertWeightPercent: number;
  criteria: Criterion[];
  judgments: Record<string, PairwiseJudgment>;
  result: IndividualAhpResult;
  capturedAtIso: string;
}

/**
 * Genera de forma 100% determinística y compatible con iOS/Android/Desktop
 * una imagen PNG de alta resolución (pantallazo/comprobante visual) de la
 * valoración confirmada por el experto para archivar en Storage e incrustar en el informe final.
 */
export function renderEvidenceSnapshotPng(input: SnapshotInput): string {
  const { criteria, judgments, result } = input;
  const pairs: { label: string; frac: string; dec: string; note: string }[] = [];

  for (let i = 0; i < criteria.length; i++) {
    for (let j = i + 1; j < criteria.length; j++) {
      const cA = criteria[i];
      const cB = criteria[j];
      const jud = judgments[pairKey(cA.id, cB.id)];
      pairs.push({
        label: `${cA.symbol} (${cA.name.slice(0, 18)}) / ${cB.symbol} (${cB.name.slice(0, 18)})`,
        frac: jud?.fractionLabel || "1",
        dec: (jud?.numericValue ?? 1).toFixed(3),
        note: (jud?.justification || "").slice(0, 45),
      });
    }
  }

  const width = 1200;
  const pairRowsHeight = Math.ceil(pairs.length / 2) * 24 + 40;
  const weightsHeight = criteria.length * 26 + 50;
  const height = Math.max(880, 290 + pairRowsHeight + weightsHeight + 90);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // Fondo blanco limpio
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  // Encabezado corporativo
  ctx.fillStyle = "#18181B";
  ctx.fillRect(0, 0, width, 118);
  ctx.fillStyle = "#D4AF37";
  ctx.fillRect(0, 118, width, 5);

  ctx.fillStyle = "#D4AF37";
  ctx.font = "bold 14px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${input.clientOrganization.toUpperCase().slice(0, 56)}  |  COMPROBANTE DE VALORACIÓN EXPERTO (PAJ / AHP)`,
    40,
    36
  );

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.studyTitle.slice(0, 82), 40, 68);

  const dateCol = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(input.capturedAtIso));

  ctx.fillStyle = "#D4D4D8";
  ctx.font = "13px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(
    `Código: ${input.studyCode}  |  Entidad: ${input.clientOrganization.slice(0, 40)}  |  Confirmado: ${dateCol} (CO)`,
    40,
    98
  );

  // Ficha del experto y consistencia
  let y = 148;
  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(40, y, width - 80, 88);
  ctx.strokeStyle = "#CBD5E1";
  ctx.lineWidth = 1;
  ctx.strokeRect(40, y, width - 80, 88);

  ctx.fillStyle = "#18181B";
  ctx.font = "bold 17px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${input.expertCode}: ${input.expertName}`, 58, y + 30);
  ctx.fillStyle = "#52525B";
  ctx.font = "14px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Especialidad: ${input.expertSpecialty}  |  Participación configurada en panel: ${input.expertWeightPercent.toFixed(1)}%`,
    58,
    y + 56
  );

  // Badge de consistencia a la derecha
  ctx.fillStyle = result.isConsistent ? "#047857" : "#B91C1C";
  ctx.fillRect(width - 335, y + 14, 275, 60);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 14px ui-monospace, monospace";
  ctx.fillText(
    result.isConsistent ? "CONSISTENCIA APROBADA (<= 10%)" : "INCONSISTENTE (> 10%)",
    width - 322,
    y + 38
  );
  ctx.font = "13px ui-monospace, monospace";
  ctx.fillText(
    `CR = ${(result.cr * 100).toFixed(4)}%  |  λmax = ${result.lambdaMax.toFixed(4)}`,
    width - 322,
    y + 60
  );

  // Bloque de Comparaciones por Pares (2 columnas limpias)
  y += 116;
  ctx.fillStyle = "#18181B";
  ctx.font = "bold 15px system-ui, -apple-system, sans-serif";
  ctx.fillText(`1. Comparaciones por Pares Registradas (${pairs.length} pares — Escala de Saaty con Fracciones)`, 40, y);
  y += 16;

  const colW = (width - 100) / 2;
  const half = Math.ceil(pairs.length / 2);

  pairs.forEach((p, idx) => {
    const isRight = idx >= half;
    const row = isRight ? idx - half : idx;
    const cx = isRight ? 40 + colW + 20 : 40;
    const cy = y + row * 24;

    ctx.fillStyle = row % 2 === 0 ? "#F8FAFC" : "#FFFFFF";
    ctx.fillRect(cx, cy, colW, 22);

    ctx.fillStyle = "#27272A";
    ctx.font = "12px system-ui, -apple-system, sans-serif";
    ctx.fillText(p.label, cx + 8, cy + 15);

    ctx.fillStyle = "#18181B";
    ctx.font = "bold 12px ui-monospace, monospace";
    ctx.fillText(`${p.frac} (${p.dec})`, cx + colW - 108, cy + 15);
  });

  // Bloque de Pesos Individuales (barras)
  y += half * 24 + 34;
  ctx.fillStyle = "#18181B";
  ctx.font = "bold 15px system-ui, -apple-system, sans-serif";
  ctx.fillText("2. Vector de Pesos Individuales Resultantes (Método Exacto del Vector Propio Principal)", 40, y);
  y += 20;

  const maxWeight = Math.max(0.01, ...result.weights);
  criteria.forEach((c, idx) => {
    const w = result.weights[idx] ?? 0;
    const pct = w * 100;
    const ry = y + idx * 26;

    ctx.fillStyle = "#18181B";
    ctx.font = "bold 12px ui-monospace, monospace";
    ctx.fillText(c.symbol, 40, ry + 14);

    ctx.fillStyle = "#3F3F46";
    ctx.font = "12px system-ui, -apple-system, sans-serif";
    ctx.fillText(c.name.slice(0, 32), 78, ry + 14);

    const barX = 320;
    const barMaxW = 680;
    ctx.fillStyle = "#F1F5F9";
    ctx.fillRect(barX, ry + 2, barMaxW, 15);
    ctx.fillStyle = "#D4AF37";
    ctx.fillRect(barX, ry + 2, Math.max(4, (w / maxWeight) * barMaxW), 15);

    ctx.fillStyle = "#18181B";
    ctx.font = "bold 12px ui-monospace, monospace";
    ctx.fillText(`${pct.toFixed(2)}%  (${w.toFixed(6)})`, barX + barMaxW + 14, ry + 14);
  });

  // Pie de página legal / propiedad intelectual
  ctx.strokeStyle = "#E2E8F0";
  ctx.beginPath();
  ctx.moveTo(40, height - 48);
  ctx.lineTo(width - 40, height - 48);
  ctx.stroke();

  ctx.fillStyle = "#71717A";
  ctx.font = "11px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Comprobante generado automáticamente • Procesado con software PAJ/AHP de ACUMEN • Estudio bajo responsabilidad de ${input.clientOrganization}.`,
    40,
    height - 24
  );

  return canvas.toDataURL("image/png");
}
