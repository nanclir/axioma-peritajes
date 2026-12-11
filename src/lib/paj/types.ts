export type CriterionDirection = "higher_better" | "lower_better";

export interface Criterion {
  id: string; // e.g. "X1"
  symbol: string; // e.g. "X1"
  name: string;
  unitOrScale: string;
  direction: CriterionDirection;
  shortDescription: string;
  pedagogicalDetail: string;
  component?: string; // e.g. "Geología" | "Suelo"
  subcomponent?: string;
}

export interface ExpertProfile {
  profession?: string;
  postgraduate?: string;
  yearsExperience?: number;
  professionalLicense?: string;
  organization?: string;
  bioSummary?: string;
}

export interface PairwiseJudgment {
  rowId: string; // criterion i id
  colId: string; // criterion j id (i < j)
  fractionLabel: string; // e.g. "1/3", "1", "5"
  numericValue: number; // e.g. 0.3333333333, 1, 5
  justification?: string;
  updatedAt?: string;
}

export interface InconsistentPairDiagnostic {
  pairIndex: number;
  rowIndex: number;
  colIndex: number;
  rowSymbol: string;
  colSymbol: string;
  rowName: string;
  colName: string;
  assignedLabel: string;
  assignedValue: number;
  consistentRatio: number; // w_i / w_j
  suggestedSaatyLabel: string;
  discrepancyFactor: number; // max(a_ij * w_j / w_i, w_i / (a_ij * w_j))
  explanation: string;
}

export interface IndividualAhpResult {
  n: number;
  matrix: number[][];
  fractionMatrix: string[][];
  weights: number[]; // eigenvector weights summing to 1
  approxWeights: number[]; // column-normalized average weights for reference
  lambdaMax: number;
  ci: number;
  ri: number;
  cr: number;
  isConsistent: boolean; // cr <= 0.10
  topInconsistencies: InconsistentPairDiagnostic[];
}

export interface GroupDivergenceItem {
  rowIndex: number;
  colIndex: number;
  rowSymbol: string;
  colSymbol: string;
  rowName: string;
  colName: string;
  geometricMean: number;
  geometricMeanLabel: string;
  minVal: number;
  maxVal: number;
  geometricStdDev: number; // >= 1.0 (1.0 = total agreement)
}

export interface CollectiveAhpResult {
  n: number;
  approvedExpertCount: number;
  approvedExpertIds: string[];
  normalizedExpertWeights: Record<string, number>;
  collectiveMatrix: number[][];
  weights: number[]; // w^PAJ
  lambdaMax: number;
  ci: number;
  ri: number;
  cr: number;
  isConsistent: boolean; // cr <= 0.10
  ranking: {
    criterionId: string;
    symbol: string;
    name: string;
    weight: number;
    percent: number;
    rank: number;
  }[];
  divergenceByPair: GroupDivergenceItem[];
}

export type ExpertStatus = "invited" | "in_progress" | "needs_revision" | "approved";

export interface AuditEvent {
  timestamp: string; // ISO string
  actor: string; // "admin" | expert code
  action: string;
  details?: string;
}

export interface ExpertRecord {
  id: string;
  code: string; // e.g. "E1"
  name: string;
  email?: string;
  specialty: string;
  expectedFocus?: string;
  weightPercent: number; // e.g. 20 for equal 5 experts
  token: string; // unique interview access token
  status: ExpertStatus;
  deadlineOverride?: string; // optional extended ISO deadline for this expert
  profile: ExpertProfile;
  cvFileName?: string;
  cvStoragePath?: string;
  cvUploadedBy?: "admin" | "expert";
  cvUploadedAt?: string;
  cvRelevanceSummary?: string;
  cvSummarySource?: "gemini" | "fallback" | "manual";
  cvSummaryGeneratedAt?: string;
  pedagogyConfirmedAt?: string;
  judgments: Record<string, PairwiseJudgment>; // key: `${rowId}__${colId}`
  revisionRounds: number;
  lastSavedAt?: string;
  lastInvitedAt?: string;
  inviteCount?: number;
  submittedAt?: string;
  confirmationHash?: string;
  snapshotStoragePath?: string;
  snapshotCapturedAt?: string;
  individualResult?: IndividualAhpResult;
}

export type ExpertWeightMode = "equal" | "weighted";

export interface StudyRecord {
  id: string;
  code: string; // traceability code e.g. "PAJ-2026-001"
  title: string;
  clientOrganization: string; // Responsible entity that signs the report (NOT ACUMEN)
  responsiblePerson: string; // Responsible coordinator name for signature block
  responsibleRole: string; // e.g. "Director del Estudio / Coordinador Hidrogeológico"
  templateId: "acuiferos_guia" | "general";
  problemDescription: string;
  methodologyContext: string;
  studyAreaContext?: string;
  deadlineIso: string; // ISO deadline in America/Bogota context
  estimatedMinutes: number;
  expertWeightMode: ExpertWeightMode;
  showExpertWeightToExpert: boolean;
  videoUrl: string; // defaults to "/paj/tutorial-paj-ahp.mp4"
  customVideoFileName?: string;
  criteria: Criterion[];
  experts: ExpertRecord[];
  auditLog: AuditEvent[];
  resultsShareToken?: string;
  resultsShareEnabled?: boolean;
  resultsShareUpdatedAt?: string;
  createdAt: string;
  updatedAt: string;
}
