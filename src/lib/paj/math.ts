import {
  CollectiveAhpResult,
  Criterion,
  ExpertRecord,
  GroupDivergenceItem,
  InconsistentPairDiagnostic,
  IndividualAhpResult,
  PairwiseJudgment,
} from "./types";

/**
 * Escala fundamental de T.L. Saaty (1987) incluyendo fracciones recíprocas.
 * Valores ordenados de 1/9 hasta 9.
 */
export interface SaatyOption {
  label: string;
  value: number;
  isFraction: boolean;
  intensityName: string;
  shortMeaning: string;
}

export const SAATY_FRACTION_OPTIONS: SaatyOption[] = [
  { label: "1/9", value: 1 / 9, isFraction: true, intensityName: "Recíproco de extrema", shortMeaning: "Columna extremadamente más importante (9×)" },
  { label: "1/8", value: 1 / 8, isFraction: true, intensityName: "Recíproco intermedio (8)", shortMeaning: "Entre muy fuerte y extrema a favor de columna (8×)" },
  { label: "1/7", value: 1 / 7, isFraction: true, intensityName: "Recíproco de muy fuerte", shortMeaning: "Columna muy fuertemente más importante (7×)" },
  { label: "1/6", value: 1 / 6, isFraction: true, intensityName: "Recíproco intermedio (6)", shortMeaning: "Entre fuerte y muy fuerte a favor de columna (6×)" },
  { label: "1/5", value: 1 / 5, isFraction: true, intensityName: "Recíproco de fuerte", shortMeaning: "Columna fuertemente más importante (5×)" },
  { label: "1/4", value: 1 / 4, isFraction: true, intensityName: "Recíproco intermedio (4)", shortMeaning: "Entre moderada y fuerte a favor de columna (4×)" },
  { label: "1/3", value: 1 / 3, isFraction: true, intensityName: "Recíproco de moderada", shortMeaning: "Columna moderadamente más importante (3×)" },
  { label: "1/2", value: 1 / 2, isFraction: true, intensityName: "Recíproco intermedio (2)", shortMeaning: "Entre igual y moderada a favor de columna (2×)" },
];

export const SAATY_INTEGER_OPTIONS: SaatyOption[] = [
  { label: "1", value: 1, isFraction: false, intensityName: "Igual importancia", shortMeaning: "Ambos criterios contribuyen por igual" },
  { label: "2", value: 2, isFraction: false, intensityName: "Intermedia (1–3)", shortMeaning: "Entre igual y moderada a favor de fila (2×)" },
  { label: "3", value: 3, isFraction: false, intensityName: "Importancia moderada", shortMeaning: "Fila moderadamente más importante (3×)" },
  { label: "4", value: 4, isFraction: false, intensityName: "Intermedia (3–5)", shortMeaning: "Entre moderada y fuerte a favor de fila (4×)" },
  { label: "5", value: 5, isFraction: false, intensityName: "Importancia fuerte", shortMeaning: "Fila fuertemente más importante (5×)" },
  { label: "6", value: 6, isFraction: false, intensityName: "Intermedia (5–7)", shortMeaning: "Entre fuerte y muy fuerte a favor de fila (6×)" },
  { label: "7", value: 7, isFraction: false, intensityName: "Importancia muy fuerte", shortMeaning: "Fila muy fuertemente más importante (7×)" },
  { label: "8", value: 8, isFraction: false, intensityName: "Intermedia (7–9)", shortMeaning: "Entre muy fuerte y extrema a favor de fila (8×)" },
  { label: "9", value: 9, isFraction: false, intensityName: "Importancia extrema", shortMeaning: "Fila extremadamente más importante (9×)" },
];

export const ALL_SAATY_OPTIONS: SaatyOption[] = [
  ...SAATY_FRACTION_OPTIONS,
  ...SAATY_INTEGER_OPTIONS,
];

/**
 * Índice de Consistencia Aleatoria (RI):
 * - n = 1..10: Saaty (1987) — Tabla 23 de la Guía Metodológica (corregido RI(10) = 1.49)
 * - n = 11..15: Alonso & Lamata (2006) para el modo general
 */
export const RI_TABLE: Record<number, number> = {
  1: 0.0,
  2: 0.0,
  3: 0.58,
  4: 0.90,
  5: 1.12,
  6: 1.24,
  7: 1.32,
  8: 1.41,
  9: 1.45,
  10: 1.49,
  11: 1.51,
  12: 1.535,
  13: 1.555,
  14: 1.571,
  15: 1.584,
};

export function getRandomIndex(n: number): number {
  if (n <= 2) return 0;
  if (RI_TABLE[n] !== undefined) return RI_TABLE[n];
  // Aproximación asintótica de Alonso & Lamata (2006) para n > 15
  return 1.7699 * ((n - 2.8113) / n);
}

export function pairKey(rowId: string, colId: string): string {
  return `${rowId}__${colId}`;
}

export function getPairsCount(n: number): number {
  return (n * (n - 1)) / 2;
}

export function estimateInterviewMinutes(n: number): number {
  const pairs = getPairsCount(n);
  // 5 min inducción + video + ~0.5 min por par (mínimo 10 min)
  return Math.max(10, Math.round(5 + pairs * 0.55));
}

/**
 * Parsea una cadena de entrada del experto ("1/3", "5", "0.5", "2/1", etc.)
 * y la valida dentro de [1/9, 9].
 */
export function parseFractionInput(raw: string): { valid: boolean; value: number; label: string; error?: string } {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) {
    return { valid: false, value: 1, label: "1", error: "Ingrese un valor o fracción (ej. 1/3, 1, 5)." };
  }

  let numVal: number;
  if (cleaned.includes("/")) {
    const parts = cleaned.split("/").map((p) => p.trim());
    if (parts.length !== 2) {
      return { valid: false, value: 1, label: "1", error: "Formato de fracción inválido. Use ej. 1/3 o 1/5." };
    }
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (!Number.isFinite(num) || !Number.isFinite(den) || num <= 0 || den <= 0) {
      return { valid: false, value: 1, label: "1", error: "Numerador y denominador deben ser números positivos." };
    }
    numVal = num / den;
  } else {
    numVal = Number(cleaned);
    if (!Number.isFinite(numVal) || numVal <= 0) {
      return { valid: false, value: 1, label: "1", error: "Ingrese un número positivo o fracción (1/9 a 9)." };
    }
  }

  if (numVal < 1 / 9 - 1e-6 || numVal > 9 + 1e-6) {
    return {
      valid: false,
      value: 1,
      label: "1",
      error: "El valor debe estar dentro de la escala de Saaty: desde 1/9 hasta 9.",
    };
  }

  // Verificar si coincide exactamente con un valor estándar de Saaty
  const matched = ALL_SAATY_OPTIONS.find((opt) => Math.abs(opt.value - numVal) < 1e-4);
  if (matched) {
    return { valid: true, value: matched.value, label: matched.label };
  }

  // Si es una fracción personalizada válida dentro de [1/9, 9]
  const label = cleaned.includes("/") ? cleaned.replace(/\s+/g, "") : numVal.toFixed(3).replace(/\.?0+$/, "");
  return { valid: true, value: numVal, label };
}

export function closestSaatyLabel(val: number): string {
  let best = ALL_SAATY_OPTIONS[0];
  let bestDist = Infinity;
  const logV = Math.log(Math.max(1 / 9, Math.min(9, val)));
  for (const opt of ALL_SAATY_OPTIONS) {
    const dist = Math.abs(Math.log(opt.value) - logV);
    if (dist < bestDist) {
      bestDist = dist;
      best = opt;
    }
  }
  return best.label;
}

export function formatReciprocalLabel(val: number): string {
  const rec = 1 / val;
  const matched = ALL_SAATY_OPTIONS.find((opt) => Math.abs(opt.value - rec) < 1e-4);
  if (matched) return matched.label;
  return rec.toFixed(3);
}

export function formatMatrixCell(val: number): string {
  const matched = ALL_SAATY_OPTIONS.find((opt) => Math.abs(opt.value - val) < 1e-4);
  if (matched) return matched.label;
  return val.toFixed(3);
}

export function describePairwiseReading(
  rowName: string,
  colName: string,
  value: number,
  fractionLabel: string
): string {
  if (Math.abs(value - 1) < 1e-4) {
    return `"${rowName}" y "${colName}" tienen IGUAL importancia (1) en el objetivo evaluado.`;
  }
  if (value > 1) {
    const intensity = intensityAdverb(value);
    return `"${rowName}" es ${intensity} más importante (${fractionLabel}×) que "${colName}".`;
  }
  const inv = 1 / value;
  const invStr = Math.abs(inv - Math.round(inv)) < 1e-3 ? `${Math.round(inv)}` : inv.toFixed(2);
  const intensity = intensityAdverb(inv);
  return `"${rowName}" tiene ${fractionLabel} de la importancia de "${colName}" — es decir, "${colName}" es ${intensity} más importante (${invStr}×) que "${rowName}".`;
}

function intensityAdverb(ratio: number): string {
  if (ratio < 2.5) return "entre igual y moderadamente";
  if (ratio < 3.5) return "moderadamente";
  if (ratio < 4.5) return "entre moderada y fuertemente";
  if (ratio < 5.5) return "fuertemente";
  if (ratio < 6.5) return "entre fuerte y muy fuertemente";
  if (ratio < 7.5) return "muy fuertemente";
  if (ratio < 8.5) return "entre muy fuerte y extremadamente";
  return "extremadamente";
}

/**
 * Resuelve el vector propio principal normalizado de una matriz positiva recíproca A (n x n)
 * mediante el método exacto de iteración de potencias (Perron–Frobenius).
 */
export function computePrincipalEigenvector(matrix: number[][]): {
  weights: number[];
  approxWeights: number[];
  lambdaMax: number;
} {
  const n = matrix.length;
  if (n === 0) return { weights: [], approxWeights: [], lambdaMax: 0 };
  if (n === 1) return { weights: [1], approxWeights: [1], lambdaMax: 1 };

  // 1. Método aproximado (normalización por columnas y promedio por fila) como referencia y semilla
  const colSums = new Array<number>(n).fill(0);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      colSums[j] += matrix[i][j];
    }
  }
  const approxWeights = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let rowAvg = 0;
    for (let j = 0; j < n; j++) {
      rowAvg += matrix[i][j] / colSums[j];
    }
    approxWeights[i] = rowAvg / n;
  }

  // 2. Método exacto del vector propio principal (iteración de potencias)
  let v = [...approxWeights];
  const maxIter = 500;
  const tol = 1e-13;

  for (let iter = 0; iter < maxIter; iter++) {
    const next = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < n; j++) {
        sum += matrix[i][j] * v[j];
      }
      next[i] = sum;
    }
    const norm = next.reduce((acc, x) => acc + x, 0);
    for (let i = 0; i < n; i++) {
      next[i] /= norm;
    }
    let maxDiff = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(next[i] - v[i]);
      if (d > maxDiff) maxDiff = d;
    }
    v = next;
    if (maxDiff < tol) break;
  }

  // 3. Verificación de lambda_max: q = A * w, lambda_max = (1/n) * sum(q_i / w_i)
  let lambdaSum = 0;
  for (let i = 0; i < n; i++) {
    let qi = 0;
    for (let j = 0; j < n; j++) {
      qi += matrix[i][j] * v[j];
    }
    lambdaSum += qi / v[i];
  }
  const lambdaMax = lambdaSum / n;

  return { weights: v, approxWeights, lambdaMax };
}

/**
 * Construye la matriz individual de un experto y evalúa pesos y consistencia (Pasos 3, 4 y 5).
 */
export function evaluateIndividualAhp(
  criteria: Criterion[],
  judgments: Record<string, PairwiseJudgment>
): IndividualAhpResult {
  const n = criteria.length;
  const matrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(1));
  const fractionMatrix: string[][] = Array.from({ length: n }, () => new Array<string>(n).fill("1"));

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const key = pairKey(criteria[i].id, criteria[j].id);
      const judgment = judgments[key];
      const val = judgment && judgment.numericValue > 0 ? judgment.numericValue : 1;
      const label = judgment?.fractionLabel || formatMatrixCell(val);
      matrix[i][j] = val;
      matrix[j][i] = 1 / val;
      fractionMatrix[i][j] = label;
      fractionMatrix[j][i] = formatReciprocalLabel(val);
    }
  }

  const { weights, approxWeights, lambdaMax } = computePrincipalEigenvector(matrix);
  const ci = n > 1 ? Math.max(0, (lambdaMax - n) / (n - 1)) : 0;
  const ri = getRandomIndex(n);
  const cr = ri > 0 ? ci / ri : 0;
  const isConsistent = cr <= 0.10 + 1e-9;

  // Diagnóstico de los pares más contradictorios (error multiplicativo entre a_ij y w_i/w_j)
  const diagnostics: InconsistentPairDiagnostic[] = [];
  let pIdx = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const aij = matrix[i][j];
      const consistentRatio = weights[i] / weights[j];
      const discrepancyFactor = Math.max(aij / consistentRatio, consistentRatio / aij);
      const suggestedSaatyLabel = closestSaatyLabel(consistentRatio);
      const assignedLabel = fractionMatrix[i][j];

      diagnostics.push({
        pairIndex: pIdx,
        rowIndex: i,
        colIndex: j,
        rowSymbol: criteria[i].symbol,
        colSymbol: criteria[j].symbol,
        rowName: criteria[i].name,
        colName: criteria[j].name,
        assignedLabel,
        assignedValue: aij,
        consistentRatio,
        suggestedSaatyLabel,
        discrepancyFactor,
        explanation: `Usted asignó ${assignedLabel} a (${criteria[i].symbol}/${criteria[j].symbol}), pero el resto de sus juicios sugiere un valor cercano a ${suggestedSaatyLabel} (razón implícita ${consistentRatio.toFixed(2)}).`,
      });
      pIdx++;
    }
  }

  diagnostics.sort((a, b) => b.discrepancyFactor - a.discrepancyFactor);
  let topInconsistencies: InconsistentPairDiagnostic[] = [];
  if (!isConsistent) {
    const strong = diagnostics.filter((d) => d.discrepancyFactor > 1.5);
    const moderate = diagnostics.filter((d) => d.discrepancyFactor > 1.25);
    topInconsistencies = (strong.length > 0 ? strong : moderate.length > 0 ? moderate : diagnostics).slice(0, 5);
  }

  return {
    n,
    matrix,
    fractionMatrix,
    weights,
    approxWeights,
    lambdaMax,
    ci,
    ri,
    cr,
    isConsistent,
    topInconsistencies,
  };
}

/**
 * Integración colectiva AIJ mediante media geométrica (igualitaria o ponderada)
 * y evaluación de consistencia colectiva (Pasos 6 y 7).
 */
export function evaluateCollectiveAhp(
  criteria: Criterion[],
  experts: ExpertRecord[],
  weightMode: "equal" | "weighted"
): CollectiveAhpResult | null {
  const approved = experts.filter((e) => e.status === "approved" && e.individualResult);
  if (approved.length === 0 || criteria.length === 0) return null;

  const n = criteria.length;

  // Normalizar los pesos de participación de los expertos aprobados para que sumen 1
  const normalizedExpertWeights: Record<string, number> = {};
  if (weightMode === "equal") {
    for (const exp of approved) {
      normalizedExpertWeights[exp.id] = 1 / approved.length;
    }
  } else {
    const rawSum = approved.reduce((acc, e) => acc + Math.max(0, e.weightPercent || 0), 0);
    for (const exp of approved) {
      normalizedExpertWeights[exp.id] = rawSum > 0 ? Math.max(0, exp.weightPercent) / rawSum : 1 / approved.length;
    }
  }

  // Matriz colectiva A^G mediante media geométrica ponderada: prod(a_jk^(e) ^ alpha_e)
  const collectiveMatrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(1));
  const divergenceByPair: GroupDivergenceItem[] = [];

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let logWeightedSum = 0;
      const vals: number[] = [];
      for (const exp of approved) {
        const aij = exp.individualResult!.matrix[i][j];
        vals.push(aij);
        logWeightedSum += normalizedExpertWeights[exp.id] * Math.log(aij);
      }
      const gMean = Math.exp(logWeightedSum);
      collectiveMatrix[i][j] = gMean;
      collectiveMatrix[j][i] = 1 / gMean; // reciprocidad exacta preservada

      // Desviación estándar geométrica para diagnosticar desacuerdo entre expertos
      let logVar = 0;
      for (const exp of approved) {
        const aij = exp.individualResult!.matrix[i][j];
        const diff = Math.log(aij) - logWeightedSum;
        logVar += normalizedExpertWeights[exp.id] * diff * diff;
      }
      const geometricStdDev = Math.exp(Math.sqrt(logVar));

      divergenceByPair.push({
        rowIndex: i,
        colIndex: j,
        rowSymbol: criteria[i].symbol,
        colSymbol: criteria[j].symbol,
        rowName: criteria[i].name,
        colName: criteria[j].name,
        geometricMean: gMean,
        geometricMeanLabel: gMean.toFixed(4),
        minVal: Math.min(...vals),
        maxVal: Math.max(...vals),
        geometricStdDev,
      });
    }
  }

  const { weights, lambdaMax } = computePrincipalEigenvector(collectiveMatrix);
  const ci = n > 1 ? Math.max(0, (lambdaMax - n) / (n - 1)) : 0;
  const ri = getRandomIndex(n);
  const cr = ri > 0 ? ci / ri : 0;
  const isConsistent = cr <= 0.10 + 1e-9;

  const ranking = criteria
    .map((c, idx) => ({
      criterionId: c.id,
      symbol: c.symbol,
      name: c.name,
      weight: weights[idx],
      percent: weights[idx] * 100,
      rank: 0,
    }))
    .sort((a, b) => b.weight - a.weight)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  divergenceByPair.sort((a, b) => b.geometricStdDev - a.geometricStdDev);

  return {
    n,
    approvedExpertCount: approved.length,
    approvedExpertIds: approved.map((e) => e.id),
    normalizedExpertWeights,
    collectiveMatrix,
    weights,
    lambdaMax,
    ci,
    ri,
    cr,
    isConsistent,
    ranking,
    divergenceByPair,
  };
}
