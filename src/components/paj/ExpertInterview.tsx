"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Filter,
  Grid,
  Loader2,
  Save,
  ShieldCheck,
  Upload,
  User,
} from "lucide-react";
import {
  Criterion,
  ExpertProfile,
  ExpertRecord,
  InconsistentPairDiagnostic,
  PairwiseJudgment,
} from "@/lib/paj/types";
import { evaluateIndividualAhp, getPairsCount, pairKey } from "@/lib/paj/math";
import DeadlineBanner from "./DeadlineBanner";
import FractionSelector from "./FractionSelector";
import PedagogyModule from "./PedagogyModule";
import ConsistencyPanel from "./ConsistencyPanel";
import { renderEvidenceSnapshotPng } from "./EvidenceSnapshot";

interface InterviewStudyInfo {
  id: string;
  code: string;
  title: string;
  clientOrganization: string;
  problemDescription: string;
  methodologyContext: string;
  studyAreaContext?: string;
  deadlineIso: string;
  estimatedMinutes: number;
  expertWeightMode: "equal" | "weighted";
  showExpertWeightToExpert: boolean;
  totalExpertsCount: number;
  videoUrl: string;
  criteria: Criterion[];
}

interface ExpertInterviewProps {
  token: string;
}

type StepIndex = 0 | 1 | 2 | 3;

export default function ExpertInterview({ token }: ExpertInterviewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [study, setStudy] = useState<InterviewStudyInfo | null>(null);
  const [expert, setExpert] = useState<ExpertRecord | null>(null);
  const [isExpired, setIsExpired] = useState(false);

  const [step, setStep] = useState<StepIndex>(0);
  const [pairIdx, setPairIdx] = useState(0);
  const [showAllPairs, setShowAllPairs] = useState(false);
  const [showPairDefinitions, setShowPairDefinitions] = useState(false);
  const [reviewOnlyInconsistent, setReviewOnlyInconsistent] = useState(false);

  // Estado editable local
  const [expertName, setExpertName] = useState("");
  const [profile, setProfile] = useState<ExpertProfile>({});
  const [pedagogyConfirmed, setPedagogyConfirmed] = useState(false);
  const [judgments, setJudgments] = useState<Record<string, PairwiseJudgment>>({});

  // Estados de guardado y carga
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [uploadingCv, setUploadingCv] = useState(false);
  const [cvFeedback, setCvFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [snapshotPreviewUrl, setSnapshotPreviewUrl] = useState<string | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasMountedStepRef = useRef(false);
  const hasMountedPairRef = useRef(false);
  const pairSectionRef = useRef<HTMLDivElement | null>(null);

  // Mejora UX (PC, iPad y celular): al cambiar de paso llevar suavemente al inicio de la pantalla
  useEffect(() => {
    if (!hasMountedStepRef.current) {
      hasMountedStepRef.current = true;
      return;
    }
    if (typeof window !== "undefined") {
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }, [step]);

  // Al cambiar de par dentro del Paso 2, desplazar suavemente al encabezado del par (con margen por la barra fija)
  useEffect(() => {
    if (!hasMountedPairRef.current) {
      hasMountedPairRef.current = true;
      return;
    }
    if (step !== 2 || typeof window === "undefined") return;
    requestAnimationFrame(() => {
      if (pairSectionRef.current) {
        const top = pairSectionRef.current.getBoundingClientRect().top + window.scrollY - 68;
        window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }, [pairIdx, showAllPairs, step]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const res = await fetch(`/api/paj/interview/${encodeURIComponent(token)}`, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "No se pudo cargar la entrevista.");
        if (!active) return;

        setStudy(data.study);
        setExpert(data.expert);
        setIsExpired(Boolean(data.isExpired));
        setExpertName(data.expert.name || "");
        setProfile(data.expert.profile || {});
        setPedagogyConfirmed(Boolean(data.expert.pedagogyConfirmedAt));
        setJudgments(data.expert.judgments || {});

        if (data.expert.status === "approved") {
          setStep(3);
          if (data.expert.snapshotStoragePath) {
            setSnapshotPreviewUrl(
              `/api/paj/studies/${data.study.id}/experts/${data.expert.id}/snapshot?token=${encodeURIComponent(token)}`
            );
          }
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Error de conexión.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [token]);

  const pairs = useMemo(() => {
    if (!study) return [];
    const list: { index: number; rowIndex: number; colIndex: number; row: Criterion; col: Criterion; key: string }[] = [];
    let idx = 0;
    for (let i = 0; i < study.criteria.length; i++) {
      for (let j = i + 1; j < study.criteria.length; j++) {
        list.push({
          index: idx++,
          rowIndex: i,
          colIndex: j,
          row: study.criteria[i],
          col: study.criteria[j],
          key: pairKey(study.criteria[i].id, study.criteria[j].id),
        });
      }
    }
    return list;
  }, [study]);

  const answeredCount = useMemo(() => {
    return pairs.filter((p) => Boolean(judgments[p.key])).length;
  }, [pairs, judgments]);

  const liveResult = useMemo(() => {
    if (!study || answeredCount < pairs.length || pairs.length === 0) return null;
    return evaluateIndividualAhp(study.criteria, judgments);
  }, [study, answeredCount, pairs.length, judgments]);

  const inconsistencyByPairIndex = useMemo(() => {
    const map = new Map<number, { diagnostic: InconsistentPairDiagnostic; rank: number }>();
    if (liveResult && !liveResult.isConsistent) {
      liveResult.topInconsistencies.forEach((diag, idx) => {
        map.set(diag.pairIndex, { diagnostic: diag, rank: idx + 1 });
      });
    }
    return map;
  }, [liveResult]);

  const flaggedPairIndices = useMemo(() => {
    if (!liveResult || liveResult.isConsistent) return [];
    return liveResult.topInconsistencies.map((d) => d.pairIndex);
  }, [liveResult]);

  const openGuidedRevision = useCallback(
    (targetPairIndex?: number) => {
      if (liveResult && !liveResult.isConsistent && liveResult.topInconsistencies.length > 0) {
        setReviewOnlyInconsistent(true);
        setShowAllPairs(false);
        setPairIdx(
          typeof targetPairIndex === "number" ? targetPairIndex : liveResult.topInconsistencies[0].pairIndex
        );
        setStep(2);
      } else {
        setReviewOnlyInconsistent(false);
        if (typeof targetPairIndex === "number") setPairIdx(targetPairIndex);
        setShowAllPairs(false);
        setStep(2);
      }
    },
    [liveResult]
  );

  const triggerAutosave = useCallback(
    (nextJudgments: Record<string, PairwiseJudgment>, nextProfile: ExpertProfile, nextName: string, nextPed: boolean) => {
      if (isExpired || expert?.status === "approved") return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      setSaveState("saving");
      saveTimerRef.current = setTimeout(async () => {
        try {
          const res = await fetch(`/api/paj/interview/${encodeURIComponent(token)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "autosave",
              name: nextName,
              profile: nextProfile,
              pedagogyConfirmed: nextPed,
              judgments: nextJudgments,
            }),
          });
          if (!res.ok) throw new Error("save failed");
          const data = await res.json();
          if (data.expert) setExpert(data.expert);
          setSaveState("saved");
        } catch {
          setSaveState("error");
        }
      }, 650);
    },
    [token, isExpired, expert?.status]
  );

  const handleJudgmentChange = (key: string, rowId: string, colId: string, label: string, numericValue: number) => {
    const existing = judgments[key];
    const updated: Record<string, PairwiseJudgment> = {
      ...judgments,
      [key]: {
        rowId,
        colId,
        fractionLabel: label,
        numericValue,
        justification: existing?.justification || "",
        updatedAt: new Date().toISOString(),
      },
    };
    setJudgments(updated);
    triggerAutosave(updated, profile, expertName, pedagogyConfirmed);
  };

  const handleJustificationChange = (key: string, rowId: string, colId: string, text: string) => {
    const existing = judgments[key];
    const updated: Record<string, PairwiseJudgment> = {
      ...judgments,
      [key]: {
        rowId,
        colId,
        fractionLabel: existing?.fractionLabel || "1",
        numericValue: existing?.numericValue || 1,
        justification: text,
        updatedAt: new Date().toISOString(),
      },
    };
    setJudgments(updated);
    triggerAutosave(updated, profile, expertName, pedagogyConfirmed);
  };

  const handleCvUpload = async (file: File) => {
    if (!study || !expert) return;
    setUploadingCv(true);
    setCvFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("uploadedBy", "expert");
      fd.append("token", token);
      const res = await fetch(`/api/paj/studies/${study.id}/experts/${expert.id}/cv`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo subir el PDF.");
      setExpert((prev) =>
        prev
          ? {
              ...prev,
              cvFileName: data.cvFileName,
              cvUploadedAt: data.cvUploadedAt,
              cvUploadedBy: "expert",
              cvStoragePath: `estudios/${study.id}/hojas_de_vida/${expert.id}.pdf`,
            }
          : prev
      );
      setCvFeedback(`Hoja de vida "${data.cvFileName}" cargada correctamente.`);
    } catch (err) {
      setCvFeedback(err instanceof Error ? err.message : "Error cargando PDF.");
    } finally {
      setUploadingCv(false);
    }
  };

  const handleConfirmSubmit = async () => {
    if (!study || !expert || !liveResult) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const effectivePct =
        study.expertWeightMode === "equal" && study.totalExpertsCount > 0
          ? 100 / study.totalExpertsCount
          : expert.weightPercent;

      // Generar pantallazo PNG de evidencia de alta resolución si es consistente
      let snapshotDataUrl: string | undefined;
      if (liveResult.isConsistent) {
        snapshotDataUrl = renderEvidenceSnapshotPng({
          studyCode: study.code,
          studyTitle: study.title,
          clientOrganization: study.clientOrganization,
          expertCode: expert.code,
          expertName: expertName || expert.name,
          expertSpecialty: expert.specialty,
          expertWeightPercent: effectivePct,
          criteria: study.criteria,
          judgments,
          result: liveResult,
          capturedAtIso: nowIso,
        });
      }

      const res = await fetch(`/api/paj/interview/${encodeURIComponent(token)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          name: expertName,
          profile,
          pedagogyConfirmed: true,
          judgments,
          snapshotDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.expert) setExpert(data.expert);
        throw new Error(data.error || "No se pudo confirmar la valoración.");
      }
      setExpert(data.expert);
      if (snapshotDataUrl) setSnapshotPreviewUrl(snapshotDataUrl);
      if (typeof window !== "undefined") {
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Error al enviar la valoración.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center pt-28 pb-16 px-4">
        <div className="flex items-center gap-3 text-zinc-600 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-gold-600" />
          <span>Cargando entrevista de valoración PAJ / AHP…</span>
        </div>
      </div>
    );
  }

  if (error || !study || !expert) {
    return (
      <div className="max-w-xl mx-auto pt-32 pb-20 px-4">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900 space-y-2">
          <div className="flex items-center gap-2 font-heading font-bold text-lg">
            <AlertCircle className="h-5 w-5 text-red-600" />
            <span>No fue posible abrir la entrevista</span>
          </div>
          <p className="text-sm">{error || "Verifique el enlace enviado por el coordinador del estudio."}</p>
        </div>
      </div>
    );
  }

  const isLocked = isExpired || expert.status === "approved";
  const currentPair = pairs[pairIdx];
  const currentJudgment = currentPair ? judgments[currentPair.key] : undefined;
  const currentInconsistency = currentPair ? inconsistencyByPairIndex.get(currentPair.index) : undefined;
  const currentFlaggedPos = currentPair ? flaggedPairIndices.indexOf(currentPair.index) : -1;
  const prevFlaggedIdx =
    currentFlaggedPos > 0 ? flaggedPairIndices[currentFlaggedPos - 1] : null;
  const nextFlaggedIdx =
    currentFlaggedPos >= 0
      ? currentFlaggedPos < flaggedPairIndices.length - 1
        ? flaggedPairIndices[currentFlaggedPos + 1]
        : null
      : flaggedPairIndices[0] ?? null;
  const visibleSummaryPairs =
    reviewOnlyInconsistent && flaggedPairIndices.length > 0
      ? pairs.filter((p) => inconsistencyByPairIndex.has(p.index))
      : pairs;
  const effectiveWeightPct =
    study.expertWeightMode === "equal" && study.totalExpertsCount > 0
      ? 100 / study.totalExpertsCount
      : expert.weightPercent;

  const stepsMeta = [
    { id: 0 as StepIndex, label: "Perfil y HV", icon: User },
    { id: 1 as StepIndex, label: "Inducción", icon: BookOpen },
    { id: 2 as StepIndex, label: `Pares (${answeredCount}/${pairs.length})`, icon: Grid },
    { id: 3 as StepIndex, label: "Consistencia", icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Barra superior aislada exclusiva para el experto (sin enlaces a consola admin ni menús externos) */}
      <header className="bg-white border-b border-zinc-200 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <svg viewBox="0 0 36 36" className="h-7 w-7 shrink-0" aria-hidden="true">
              <polygon
                points="18,2 32,10 32,26 18,34 4,26 4,10"
                fill="none"
                stroke="#18181B"
                strokeWidth="2.8"
              />
            </svg>
            <div className="leading-tight truncate">
              <div className="font-heading font-bold text-sm text-zinc-900 tracking-wide">
                ACUMEN INGENIERÍA
              </div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                Portal Privado del Experto • PAJ / AHP
              </div>
            </div>
          </div>
          <span className="font-mono text-[11px] font-semibold px-2.5 py-1 rounded bg-zinc-900 text-gold-400 shrink-0">
            {study.code}
          </span>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-3 sm:px-6 pt-5 sm:pt-7 space-y-5">
        {/* Cabecera del estudio */}
        <div className="bg-zinc-900 text-white rounded-xl p-5 sm:p-6 border border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono uppercase tracking-widest text-gold-400">
              Entrevista Experta PAJ / AHP • {study.code}
            </span>
            <div className="flex items-center gap-2">
              {saveState === "saving" && (
                <span className="inline-flex items-center gap-1 text-zinc-300">
                  <Loader2 className="h-3 w-3 animate-spin" /> Guardando…
                </span>
              )}
              {saveState === "saved" && (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <Save className="h-3 w-3" /> Autoguardado
                </span>
              )}
            </div>
          </div>

          <h1 className="font-heading font-bold text-xl sm:text-2xl leading-snug">{study.title}</h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-300 pt-1 border-t border-zinc-800">
            <span>
              Experto: <strong className="text-white">{expert.code} — {expertName || expert.name}</strong>
            </span>
            <span>
              Especialidad: <strong className="text-white">{expert.specialty}</strong>
            </span>
            {study.showExpertWeightToExpert && (
              <span className="inline-flex items-center px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-gold-400 font-mono">
                Participación en panel: {effectiveWeightPct.toFixed(1)}% (
                {study.expertWeightMode === "equal" ? "igualitaria" : "diferenciada"})
              </span>
            )}
          </div>
        </div>

        {/* Alerta de tiempo restante y duración estimada */}
        <DeadlineBanner
          deadlineIso={study.deadlineIso}
          estimatedMinutes={study.estimatedMinutes}
          pairsCount={getPairsCount(study.criteria.length)}
          isApproved={expert.status === "approved"}
        />

        {/* Navegador de pasos (responsive para smartphone) */}
        <nav aria-label="Pasos de la entrevista" className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {stepsMeta.map((item) => {
            const Icon = item.icon;
            const active = step === item.id;
            const completed =
              (item.id === 0 && Boolean(expertName)) ||
              (item.id === 1 && pedagogyConfirmed) ||
              (item.id === 2 && answeredCount === pairs.length) ||
              (item.id === 3 && expert.status === "approved");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(item.id)}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 py-2.5 rounded-lg border text-[11px] sm:text-xs font-semibold transition-all ${
                  active
                    ? "bg-zinc-900 text-white border-zinc-900 shadow-xs"
                    : completed
                    ? "bg-white text-emerald-800 border-emerald-200 hover:border-zinc-400"
                    : "bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-gold-400" : completed ? "text-emerald-600" : "text-zinc-400"}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* ================================================================
            PASO 0: PERFIL DEL EXPERTO Y HOJA DE VIDA (PDF)
            ================================================================ */}
        {step === 0 && (
          <div className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-5 shadow-xs">
            <div>
              <h2 className="font-heading font-bold text-lg text-zinc-900">
                Paso 0. Ficha del Experto y Hoja de Vida (PDF)
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                Esta información respalda la idoneidad del panel en el informe final de trazabilidad. Puede adjuntar o actualizar su hoja de vida en PDF directamente desde su computador o celular.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Nombre completo</label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={expertName}
                  onChange={(e) => {
                    setExpertName(e.target.value);
                    triggerAutosave(judgments, profile, e.target.value, pedagogyConfirmed);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 border border-zinc-300 rounded-md text-sm disabled:bg-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Profesión / Pregrado</label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={profile.profession || ""}
                  onChange={(e) => {
                    const next = { ...profile, profession: e.target.value };
                    setProfile(next);
                    triggerAutosave(judgments, next, expertName, pedagogyConfirmed);
                  }}
                  placeholder="Ej. Geólogo / Ingeniero Civil"
                  className="w-full min-h-[42px] px-3 py-2 border border-zinc-300 rounded-md text-sm disabled:bg-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Posgrado / Formación avanzada</label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={profile.postgraduate || ""}
                  onChange={(e) => {
                    const next = { ...profile, postgraduate: e.target.value };
                    setProfile(next);
                    triggerAutosave(judgments, next, expertName, pedagogyConfirmed);
                  }}
                  placeholder="Ej. M.Sc. Hidrogeología / Ph.D."
                  className="w-full min-h-[42px] px-3 py-2 border border-zinc-300 rounded-md text-sm disabled:bg-zinc-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Años experiencia</label>
                  <input
                    type="number"
                    min={0}
                    max={70}
                    disabled={isLocked}
                    value={profile.yearsExperience ?? ""}
                    onChange={(e) => {
                      const next = {
                        ...profile,
                        yearsExperience: e.target.value ? Number(e.target.value) : undefined,
                      };
                      setProfile(next);
                      triggerAutosave(judgments, next, expertName, pedagogyConfirmed);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 border border-zinc-300 rounded-md text-sm disabled:bg-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Entidad / Afiliación</label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={profile.organization || ""}
                    onChange={(e) => {
                      const next = { ...profile, organization: e.target.value };
                      setProfile(next);
                      triggerAutosave(judgments, next, expertName, pedagogyConfirmed);
                    }}
                    placeholder="Universidad / Consultora"
                    className="w-full min-h-[42px] px-3 py-2 border border-zinc-300 rounded-md text-sm disabled:bg-zinc-100"
                  />
                </div>
              </div>
            </div>

            {/* Bloque carga de Hoja de Vida PDF */}
            <div className="rounded-lg border border-zinc-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
                  <FileText className="h-4 w-4 text-gold-600" />
                  <span>Hoja de Vida en PDF (Anexo A del informe final)</span>
                </div>
                {expert.cvFileName && (
                  <a
                    href={`/api/paj/studies/${study.id}/experts/${expert.id}/cv?token=${encodeURIComponent(token)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-zinc-900 underline hover:text-gold-600"
                  >
                    Ver PDF actual ({expert.cvFileName})
                  </a>
                )}
              </div>

              {!isLocked && (
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white border border-zinc-300 text-xs sm:text-sm font-medium text-zinc-800 hover:border-zinc-900 cursor-pointer transition-colors">
                  {uploadingCv ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 text-gold-600" />
                  )}
                  <span>{expert.cvFileName ? "Reemplazar Hoja de Vida (PDF)" : "Subir Hoja de Vida (PDF, máx. 15 MB)"}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCvUpload(f);
                    }}
                  />
                </label>
              )}
              {cvFeedback && <p className="text-xs font-medium text-emerald-700">{cvFeedback}</p>}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-zinc-900 text-white text-sm font-semibold hover:bg-zinc-800"
              >
                Continuar a Inducción Pedagógica
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* ================================================================
            PASO 1: INDUCCIÓN PEDAGÓGICA Y VIDEO TUTORIAL
            ================================================================ */}
        {step === 1 && (
          <div className="space-y-5">
            <PedagogyModule
              problemDescription={study.problemDescription}
              methodologyContext={study.methodologyContext}
              studyAreaContext={study.studyAreaContext}
              videoUrl={study.videoUrl}
              criteria={study.criteria}
            />

            <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <label className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isLocked}
                  checked={pedagogyConfirmed}
                  onChange={(e) => {
                    setPedagogyConfirmed(e.target.checked);
                    triggerAutosave(judgments, profile, expertName, e.target.checked);
                  }}
                  className="mt-1 h-4 w-4 rounded border-zinc-400 accent-zinc-900"
                />
                <span>
                  Confirmo que revisé la metodología PAJ/AHP (uso de enteros y fracciones) y las definiciones de los{" "}
                  <strong>{study.criteria.length} criterios</strong>.
                </span>
              </label>

              <button
                type="button"
                onClick={() => {
                  if (!pedagogyConfirmed && !isLocked) {
                    setPedagogyConfirmed(true);
                    triggerAutosave(judgments, profile, expertName, true);
                  }
                  setStep(2);
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-zinc-900 text-white text-sm font-semibold hover:bg-zinc-800 shrink-0"
              >
                Iniciar Valoración por Pares
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* ================================================================
            PASO 2: COMPARACIÓN POR PARES CON FRACCIONES
            ================================================================ */}
        {step === 2 && currentPair && (
          <div ref={pairSectionRef} className="space-y-4">
            {/* Barra de progreso + medidor de CR en tiempo real */}
            <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-zinc-900">
                    {reviewOnlyInconsistent && flaggedPairIndices.length > 0 && currentFlaggedPos >= 0 ? (
                      <>
                        Par conflictivo {currentFlaggedPos + 1} de {flaggedPairIndices.length}{" "}
                        <span className="text-zinc-500 font-normal">
                          (Par #{pairIdx + 1} de {pairs.length})
                        </span>
                      </>
                    ) : (
                      <>
                        Par {pairIdx + 1} de {pairs.length}{" "}
                        <span className="text-zinc-500 font-normal">
                          ({answeredCount} respondidos de {pairs.length})
                        </span>
                      </>
                    )}
                  </span>
                  {currentInconsistency && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-semibold text-[11px]">
                      <AlertTriangle className="h-3 w-3" />
                      Requiere revisión
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {flaggedPairIndices.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextMode = !reviewOnlyInconsistent;
                        setReviewOnlyInconsistent(nextMode);
                        if (nextMode && !inconsistencyByPairIndex.has(pairIdx)) {
                          setPairIdx(flaggedPairIndices[0]);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border font-semibold transition-colors ${
                        reviewOnlyInconsistent
                          ? "bg-red-700 text-white border-red-700 hover:bg-red-800"
                          : "border-red-300 text-red-800 bg-red-50 hover:bg-red-100"
                      }`}
                    >
                      <Filter className="h-3 w-3" />
                      {reviewOnlyInconsistent
                        ? `Solo conflictivos (${flaggedPairIndices.length})`
                        : `Filtrar conflictivos (${flaggedPairIndices.length})`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPairDefinitions((v) => !v)}
                    className="px-2.5 py-1 rounded border border-zinc-300 text-zinc-700 hover:border-zinc-900 font-medium"
                  >
                    {showPairDefinitions ? "Ocultar definiciones" : "Ver definiciones"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllPairs((v) => !v)}
                    className="px-2.5 py-1 rounded border border-zinc-300 text-zinc-700 hover:border-zinc-900 font-medium"
                  >
                    {showAllPairs ? "Vista tarjeta" : `Resumen (${pairs.length})`}
                  </button>
                </div>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gold-500 transition-all duration-300"
                  style={{ width: `${(answeredCount / Math.max(1, pairs.length)) * 100}%` }}
                />
              </div>

              {/* Medidor de Consistencia (CR) en tiempo real al completar los n(n-1)/2 pares */}
              {liveResult && (
                <div
                  className={`rounded-lg border p-3 space-y-2.5 text-xs ${
                    liveResult.isConsistent
                      ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                      : "bg-red-50 border-red-200 text-red-950"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {liveResult.isConsistent ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                      )}
                      <div>
                        <span className="font-mono font-bold">
                          CR actual: {(liveResult.cr * 100).toFixed(2)}%
                        </span>{" "}
                        {liveResult.isConsistent ? (
                          <span className="text-emerald-800 font-medium">
                            — ¡Consistente! Cumple la condición de Saaty (CR ≤ 10%).
                          </span>
                        ) : (
                          <span className="text-red-800 font-medium">
                            — Debe lograr CR ≤ 10%. Revise los {flaggedPairIndices.length} pares señalados abajo:
                          </span>
                        )}
                      </div>
                    </div>

                    {liveResult.isConsistent ? (
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-700 text-white font-semibold hover:bg-emerald-600 shrink-0"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Ir a Confirmar Valoración
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-md bg-white border border-red-300 text-red-900 font-semibold hover:bg-red-100 shrink-0"
                      >
                        Ver matriz y diagnóstico
                      </button>
                    )}
                  </div>

                  {/* Acceso rápido en 1 clic a cada par conflictivo */}
                  {!liveResult.isConsistent && liveResult.topInconsistencies.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-red-200/70">
                      <span className="text-[11px] font-semibold text-red-800 mr-1">Pares a revisar:</span>
                      {liveResult.topInconsistencies.map((item, idx) => {
                        const isCurrent = item.pairIndex === pairIdx && !showAllPairs;
                        return (
                          <button
                            key={`${item.rowSymbol}-${item.colSymbol}`}
                            type="button"
                            onClick={() => {
                              setReviewOnlyInconsistent(true);
                              setShowAllPairs(false);
                              setPairIdx(item.pairIndex);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-mono text-[11px] font-bold transition-colors ${
                              isCurrent
                                ? "bg-red-700 text-white shadow-xs ring-2 ring-red-300"
                                : "bg-white text-red-900 border border-red-300 hover:bg-red-100"
                            }`}
                          >
                            <span>#{idx + 1}</span>
                            <span>
                              {item.rowSymbol}/{item.colSymbol}
                            </span>
                            <span className={isCurrent ? "text-red-100" : "text-red-500"}>
                              ({item.assignedLabel})
                            </span>
                          </button>
                        );
                      })}
                      {reviewOnlyInconsistent && (
                        <button
                          type="button"
                          onClick={() => setReviewOnlyInconsistent(false)}
                          className="ml-auto text-[11px] font-medium text-zinc-700 underline hover:text-zinc-950"
                        >
                          Ver los {pairs.length} pares
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {showAllPairs ? (
              <div className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-heading font-bold text-base text-zinc-900">
                    {reviewOnlyInconsistent && flaggedPairIndices.length > 0
                      ? `Pares con Mayor Contradicción Lógica (${visibleSummaryPairs.length} de ${pairs.length})`
                      : `Mapa de las ${pairs.length} Comparaciones por Pares`}
                  </h3>
                  {flaggedPairIndices.length > 0 && (
                    <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 bg-slate-50 text-xs">
                      <button
                        type="button"
                        onClick={() => setReviewOnlyInconsistent(true)}
                        className={`px-2.5 py-1 rounded-md font-semibold ${
                          reviewOnlyInconsistent ? "bg-red-700 text-white" : "text-zinc-700 hover:text-zinc-950"
                        }`}
                      >
                        Solo conflictivos ({flaggedPairIndices.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewOnlyInconsistent(false)}
                        className={`px-2.5 py-1 rounded-md font-semibold ${
                          !reviewOnlyInconsistent ? "bg-zinc-900 text-white" : "text-zinc-700 hover:text-zinc-950"
                        }`}
                      >
                        Todos ({pairs.length})
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {visibleSummaryPairs.map((p) => {
                    const j = judgments[p.key];
                    const flag = inconsistencyByPairIndex.get(p.index);
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => {
                          setPairIdx(p.index);
                          setShowAllPairs(false);
                        }}
                        className={`flex items-center justify-between gap-2 p-3 rounded-lg border text-left text-xs transition-colors ${
                          flag
                            ? p.index === pairIdx
                              ? "border-red-600 bg-red-100/80 ring-1 ring-red-400"
                              : "border-red-300 bg-red-50/70 hover:border-red-500"
                            : p.index === pairIdx
                            ? "border-zinc-900 bg-slate-100"
                            : j
                            ? "border-emerald-200 bg-emerald-50/40 hover:border-zinc-400"
                            : "border-zinc-200 bg-white hover:border-zinc-400"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-mono font-bold text-zinc-900">
                            <span>
                              {p.index + 1}. {p.row.symbol} / {p.col.symbol}
                            </span>
                            {flag && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-700 text-white text-[10px] font-sans font-semibold">
                                Revisar #{flag.rank}
                              </span>
                            )}
                          </div>
                          <div className="text-zinc-600 truncate">
                            {p.row.name} vs. {p.col.name}
                          </div>
                        </div>
                        <span
                          className={`font-mono font-bold px-2.5 py-1 rounded shrink-0 ${
                            flag
                              ? "bg-red-700 text-white"
                              : j
                              ? "bg-zinc-900 text-gold-400"
                              : "bg-zinc-100 text-zinc-400"
                          }`}
                        >
                          {j ? j.fractionLabel : "Pend."}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div
                className={`bg-white border rounded-xl p-4 sm:p-6 space-y-5 shadow-xs ${
                  currentInconsistency ? "border-red-300 ring-1 ring-red-200" : "border-zinc-200"
                }`}
              >
                {/* Aviso contextual cuando el experto está revisando inconsistencias */}
                {currentInconsistency ? (
                  <div className="rounded-lg border border-red-200 bg-red-50/80 p-3.5 flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold text-red-950">
                        Par señalado por inconsistencia (#{currentInconsistency.rank} de {flaggedPairIndices.length})
                      </div>
                      <p className="text-red-900 leading-relaxed">{currentInconsistency.diagnostic.explanation}</p>
                      <p className="text-[11px] text-red-700">
                        Modifique la fracción o entero según su criterio técnico; el valor de CR arriba se recalculará automáticamente al instante.
                      </p>
                    </div>
                  </div>
                ) : reviewOnlyInconsistent && liveResult ? (
                  liveResult.isConsistent ? (
                    <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span className="text-emerald-950 font-medium">
                          ¡Con este ajuste su matriz ya es consistente (CR = {(liveResult.cr * 100).toFixed(2)}% ≤ 10%)! Ya puede pasar a confirmar su valoración.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="px-3 py-1.5 rounded-md bg-emerald-700 text-white font-semibold hover:bg-emerald-600 shrink-0"
                      >
                        Confirmar ahora →
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 flex items-center gap-2 text-xs text-emerald-950">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>
                        Este par ya es coherente con sus demás juicios. Continúe con los{" "}
                        <strong>{flaggedPairIndices.length} pares señalados restantes</strong> para lograr CR ≤ 10%.
                      </span>
                    </div>
                  )
                ) : null}

                {/* Tarjetas de los 2 criterios comparados */}
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-lg border-2 border-zinc-900 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-xs font-bold bg-zinc-900 text-gold-400 px-2 py-0.5 rounded">
                        FILA: {currentPair.row.symbol}
                      </span>
                      {currentPair.row.direction === "lower_better" && (
                        <span className="text-[10px] font-semibold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                          Sentido inverso
                        </span>
                      )}
                    </div>
                    <h3 className="font-heading font-bold text-base text-zinc-900">{currentPair.row.name}</h3>
                    <p className="text-xs text-zinc-600 mt-1">{currentPair.row.shortDescription}</p>
                    {showPairDefinitions && (
                      <p className="text-xs text-zinc-700 mt-2 pt-2 border-t border-zinc-200 leading-relaxed">
                        {currentPair.row.pedagogicalDetail}
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg border border-zinc-300 bg-white p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-xs font-bold bg-zinc-200 text-zinc-900 px-2 py-0.5 rounded">
                        COLUMNA: {currentPair.col.symbol}
                      </span>
                      {currentPair.col.direction === "lower_better" && (
                        <span className="text-[10px] font-semibold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                          Sentido inverso
                        </span>
                      )}
                    </div>
                    <h3 className="font-heading font-bold text-base text-zinc-900">{currentPair.col.name}</h3>
                    <p className="text-xs text-zinc-600 mt-1">{currentPair.col.shortDescription}</p>
                    {showPairDefinitions && (
                      <p className="text-xs text-zinc-700 mt-2 pt-2 border-t border-zinc-200 leading-relaxed">
                        {currentPair.col.pedagogicalDetail}
                      </p>
                    )}
                  </div>
                </div>

                {/* Selector directo con Fracciones y Enteros */}
                <FractionSelector
                  rowCriterion={currentPair.row}
                  colCriterion={currentPair.col}
                  rowIndex={currentPair.rowIndex}
                  colIndex={currentPair.colIndex}
                  valueLabel={currentJudgment?.fractionLabel}
                  numericValue={currentJudgment?.numericValue}
                  disabled={isLocked}
                  onChange={(label, numVal) =>
                    handleJudgmentChange(currentPair.key, currentPair.row.id, currentPair.col.id, label, numVal)
                  }
                />

                {/* Justificación técnica opcional */}
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">
                    Justificación técnica de este juicio (opcional — se incluye en el informe de trazabilidad):
                  </label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={currentJudgment?.justification || ""}
                    onChange={(e) =>
                      handleJustificationChange(currentPair.key, currentPair.row.id, currentPair.col.id, e.target.value)
                    }
                    placeholder="Ej. En esta cuenca fracturada los lineamientos controlan el flujo vertical..."
                    className="w-full min-h-[40px] px-3 py-2 rounded-md border border-zinc-300 text-xs sm:text-sm disabled:bg-zinc-100"
                  />
                </div>

                {/* Botones de navegación (adaptados a Modo Revisión Guiada o Recorrido Completo) */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100">
                  {reviewOnlyInconsistent && liveResult && !liveResult.isConsistent ? (
                    <>
                      <button
                        type="button"
                        disabled={prevFlaggedIdx === null}
                        onClick={() => {
                          if (prevFlaggedIdx !== null) setPairIdx(prevFlaggedIdx);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-zinc-300 text-xs sm:text-sm font-semibold text-zinc-800 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Conflictivo anterior
                      </button>

                      {nextFlaggedIdx !== null ? (
                        <button
                          type="button"
                          onClick={() => setPairIdx(nextFlaggedIdx)}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-red-700 text-white text-xs sm:text-sm font-semibold hover:bg-red-800"
                        >
                          Siguiente par conflictivo
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-zinc-900 text-white text-xs sm:text-sm font-semibold hover:bg-zinc-800"
                        >
                          Revisar Consistencia (Paso 3)
                          <ShieldCheck className="h-4 w-4" />
                        </button>
                      )}
                    </>
                  ) : reviewOnlyInconsistent && liveResult?.isConsistent ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setReviewOnlyInconsistent(false)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-zinc-300 text-xs sm:text-sm font-semibold text-zinc-800 hover:bg-slate-50"
                      >
                        Seguir viendo los {pairs.length} pares
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-600"
                      >
                        Ir a Confirmar Valoración (CR ≤ 10%)
                        <ShieldCheck className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={pairIdx === 0}
                        onClick={() => setPairIdx((i) => Math.max(0, i - 1))}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-zinc-300 text-xs sm:text-sm font-semibold text-zinc-800 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Anterior
                      </button>

                      {pairIdx < pairs.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => setPairIdx((i) => Math.min(pairs.length - 1, i + 1))}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-zinc-900 text-white text-xs sm:text-sm font-semibold hover:bg-zinc-800"
                        >
                          Siguiente par
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-gold-600 text-white text-xs sm:text-sm font-semibold hover:bg-gold-500"
                        >
                          Verificar Consistencia (Paso 3–5)
                          <ShieldCheck className="h-4 w-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================
            PASOS 3, 4 Y 5: MATRIZ, PESOS, CONSISTENCIA Y CONFIRMACIÓN
            ================================================================ */}
        {step === 3 && (
          <div className="space-y-5">
            {!liveResult ? (
              <div className="bg-white border border-amber-200 rounded-xl p-6 text-center space-y-3">
                <AlertCircle className="h-8 w-8 text-amber-600 mx-auto" />
                <h3 className="font-heading font-bold text-base text-zinc-900">
                  Aún faltan comparaciones por completar ({answeredCount} de {pairs.length})
                </h3>
                <p className="text-xs sm:text-sm text-zinc-600">
                  Complete todos los pares de criterios en el Paso 2 para construir su matriz y ejecutar la prueba de consistencia de Saaty.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const firstMissing = pairs.findIndex((p) => !judgments[p.key]);
                    if (firstMissing >= 0) setPairIdx(firstMissing);
                    setReviewOnlyInconsistent(false);
                    setStep(2);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-900 text-white text-sm font-semibold"
                >
                  Completar pares faltantes
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                {submitError && (
                  <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-xs sm:text-sm text-red-900 font-medium">
                    {submitError}
                  </div>
                )}

                {expert.status === "approved" && (
                  <div className="bg-emerald-900 text-white rounded-xl p-5 sm:p-6 space-y-3 shadow-xs">
                    <div className="flex items-center gap-2 font-heading font-bold text-lg">
                      <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                      <span>Valoración Confirmada y Archivada Exitosamente</span>
                    </div>
                    <p className="text-xs sm:text-sm text-emerald-100">
                      Gracias por su participación. Su matriz individual, pesos, prueba de consistencia y pantallazo de evidencia fueron registrados para la integración colectiva del estudio.
                    </p>
                    <div className="text-xs font-mono text-emerald-200">
                      Código de verificación: {expert.confirmationHash || "REGISTRADO"}
                    </div>
                    {snapshotPreviewUrl && (
                      <div className="pt-2">
                        <a
                          href={snapshotPreviewUrl}
                          download={`Evidencia_${study.code}_${expert.code}.png`}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-white text-emerald-950 text-xs font-semibold hover:bg-emerald-50"
                        >
                          <Eye className="h-4 w-4" />
                          Descargar mi comprobante visual (PNG)
                        </a>
                      </div>
                    )}
                  </div>
                )}

                <ConsistencyPanel
                  criteria={study.criteria}
                  result={liveResult}
                  onJumpToPair={isLocked ? undefined : (idx) => openGuidedRevision(idx)}
                  canConfirm={!isExpired}
                  isApproved={expert.status === "approved"}
                  submitting={submitting}
                  onConfirmSubmit={handleConfirmSubmit}
                />

                {expert.status !== "approved" && (
                  <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="text-xs sm:text-sm text-zinc-700">
                      {liveResult.isConsistent ? (
                        <span>
                          Al confirmar se generará automáticamente el <strong>comprobante visual (pantallazo PNG)</strong> con fecha y hora para el informe de auditoría.
                        </span>
                      ) : (
                        <span className="text-red-700 font-medium">
                          Debe lograr CR ≤ 10% para confirmar su valoración. Haga clic en{" "}
                          <strong>&ldquo;Revisar pares conflictivos&rdquo;</strong> para ir únicamente a los{" "}
                          {flaggedPairIndices.length} pares con mayor contradicción y ver el CR en tiempo real.
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openGuidedRevision()}
                        className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                          !liveResult.isConsistent && flaggedPairIndices.length > 0
                            ? "bg-red-700 text-white hover:bg-red-800"
                            : "border border-zinc-300 text-zinc-800 hover:bg-slate-50"
                        }`}
                      >
                        {!liveResult.isConsistent && flaggedPairIndices.length > 0
                          ? `Revisar pares conflictivos (${flaggedPairIndices.length})`
                          : "Revisar pares"}
                      </button>
                      <button
                        type="button"
                        disabled={submitting || isExpired || !liveResult.isConsistent}
                        onClick={handleConfirmSubmit}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {submitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                        Confirmar y Guardar Valoración
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Pie legal de plataforma */}
        <footer className="text-center text-[11px] text-zinc-500 pt-4">
          Plataforma PAJ / AHP — Software propiedad intelectual de <strong>ACUMEN INGENIERÍA S.A.S.</strong> • Responsabilidad técnica del estudio a cargo de {study.clientOrganization}.
        </footer>
      </div>
    </div>
  );
}
