"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Video,
} from "lucide-react";
import { CollectiveAhpResult, Criterion, StudyRecord } from "@/lib/paj/types";
import { getPairsCount } from "@/lib/paj/math";

interface StudySummary extends StudyRecord {
  collectiveSummary?: {
    approvedExpertCount: number;
    cr: number;
    isConsistent: boolean;
    topCriterion: { symbol: string; name: string; percent: number } | null;
  } | null;
}

type AdminTab = "context" | "criteria" | "pedagogy" | "experts" | "results";

function toLocalDatetimeInput(iso: string): string {
  try {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return "";
  }
}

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

export default function AdminDashboard() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [storageMode, setStorageMode] = useState<"local" | "firebase">("local");
  const [studies, setStudies] = useState<StudySummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [study, setStudy] = useState<StudyRecord | null>(null);
  const [collective, setCollective] = useState<CollectiveAhpResult | null>(null);

  const [tab, setTab] = useState<AdminTab>("results");
  const [loadingList, setLoadingList] = useState(true);
  const [savingStudy, setSavingStudy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Nuevo estudio modal inline
  const [showNewForm, setShowNewForm] = useState(false);
  const [newMode, setNewMode] = useState<"acuiferos_guia" | "acuiferos_demo_5" | "general">("acuiferos_guia");
  const [newTitle, setNewTitle] = useState("");
  const [newClient, setNewClient] = useState("");
  const [newRespPerson, setNewRespPerson] = useState("");
  const [newDeadlineDays, setNewDeadlineDays] = useState(7);

  // Nuevo experto form
  const [expName, setExpName] = useState("");
  const [expSpecialty, setExpSpecialty] = useState("");
  const [expFocus, setExpFocus] = useState("");
  const [expEmail, setExpEmail] = useState("");
  const [expWeight, setExpWeight] = useState(20);

  // Estado de copiado y envío automático de invitación
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendingInviteId, setSendingInviteId] = useState<string | null>(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Estado de resúmenes de Hoja de Vida (Gemini IA) y enlace compartible de resultados
  const [regeneratingCvId, setRegeneratingCvId] = useState<string | null>(null);
  const [savingCvSummaryId, setSavingCvSummaryId] = useState<string | null>(null);
  const [cvSummaryDrafts, setCvSummaryDrafts] = useState<Record<string, string>>({});
  const [updatingShare, setUpdatingShare] = useState(false);
  const [copiedShareMode, setCopiedShareMode] = useState<"link" | "message" | null>(null);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5500);
  };

  const fetchStudies = useCallback(async (preferredId?: string) => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/paj/studies", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      setStorageMode(data.mode || "local");
      const list: StudySummary[] = data.studies || [];
      setStudies(list);
      const nextId = preferredId || selectedId || list[0]?.id || null;
      setSelectedId(nextId);
    } finally {
      setLoadingList(false);
    }
  }, [selectedId]);

  const fetchStudyDetail = useCallback(async (id: string) => {
    const res = await fetch(`/api/paj/studies/${id}`, { cache: "no-store" });
    if (res.status === 401) {
      setAuthenticated(false);
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    setStudy(data.study);
    setCollective(data.collective);
  }, []);

  useEffect(() => {
    let active = true;
    async function checkAuth() {
      try {
        const res = await fetch("/api/paj/auth", { cache: "no-store" });
        const data = await res.json();
        if (!active) return;
        const ok = Boolean(data.authenticated);
        setAuthenticated(ok);
        if (ok) {
          fetchStudies();
        }
      } finally {
        if (active) setAuthChecked(true);
      }
    }
    checkAuth();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (authenticated && selectedId) fetchStudyDetail(selectedId);
  }, [authenticated, selectedId, fetchStudyDetail]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch("/api/paj/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Clave incorrecta.");
        return;
      }
      setPasscode("");
      setAuthenticated(true);
      await fetchStudies();
    } catch {
      setAuthError("Error de conexión al validar el acceso.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/paj/auth", { method: "DELETE" });
    setAuthenticated(false);
    setStudies([]);
    setStudy(null);
    setCollective(null);
  };

  const handleCreateStudy = async () => {
    const res = await fetch("/api/paj/studies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: newMode,
        title: newTitle || undefined,
        clientOrganization: newClient || undefined,
        responsiblePerson: newRespPerson || undefined,
        deadlineDays: newDeadlineDays,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showNotice(data.error || "Error al crear estudio.");
      return;
    }
    setShowNewForm(false);
    setNewTitle("");
    setNewClient("");
    setNewRespPerson("");
    await fetchStudies(data.study.id);
    setTab(newMode === "acuiferos_demo_5" ? "results" : "context");
    showNotice(`Estudio "${data.study.code}" creado correctamente.`);
  };

  const handleSaveStudy = async (overrideStudy?: StudyRecord) => {
    const target = overrideStudy || study;
    if (!target) return;
    setSavingStudy(true);
    try {
      const res = await fetch(`/api/paj/studies/${target.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(target),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setStudy(data.study);
      setCollective(data.collective);
      fetchStudies(target.id);
      showNotice("Cambios guardados.");
    } catch {
      showNotice("No se pudieron guardar los cambios.");
    } finally {
      setSavingStudy(false);
    }
  };

  const handleDeleteStudy = async (id: string) => {
    if (!confirm("¿Eliminar este estudio y todos sus archivos asociados?")) return;
    await fetch(`/api/paj/studies/${id}`, { method: "DELETE" });
    setStudy(null);
    setSelectedId(null);
    await fetchStudies();
    showNotice("Estudio eliminado.");
  };

  const handleAddExpert = async () => {
    if (!study || !expName.trim()) return;
    const res = await fetch(`/api/paj/studies/${study.id}/experts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: expName,
        specialty: expSpecialty || "Especialista",
        expectedFocus: expFocus,
        email: expEmail,
        weightPercent: expWeight,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showNotice(data.error || "Error al agregar experto.");
      return;
    }
    setStudy(data.study);
    setCollective(data.collective);
    setExpName("");
    setExpSpecialty("");
    setExpFocus("");
    setExpEmail("");
    showNotice(`Experto ${data.expert.code} agregado con enlace único.`);
  };

  const handleDeleteExpert = async (expertId: string) => {
    if (!study || !confirm("¿Eliminar este experto del panel?")) return;
    const res = await fetch(`/api/paj/studies/${study.id}/experts/${expertId}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      setStudy(data.study);
      setCollective(data.collective);
      showNotice("Experto eliminado del panel.");
    }
  };

  const handleExtendExpertDeadline = async (expertId: string, hours = 48) => {
    if (!study) return;
    const res = await fetch(`/api/paj/studies/${study.id}/experts/${expertId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ extendHours: hours }),
    });
    const data = await res.json();
    if (res.ok) {
      setStudy(data.study);
      showNotice(`Plazo extendido +${hours} horas.`);
    }
  };

  const handleReopenExpert = async (expertId: string) => {
    if (!study) return;
    const res = await fetch(`/api/paj/studies/${study.id}/experts/${expertId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reopenForRevision: true }),
    });
    const data = await res.json();
    if (res.ok) {
      setStudy(data.study);
      setCollective(data.collective);
      showNotice("Entrevista reabierta para revisión del experto.");
    }
  };

  const handleAdminUploadCv = async (expertId: string, file: File) => {
    if (!study) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("uploadedBy", "admin");
    const res = await fetch(`/api/paj/studies/${study.id}/experts/${expertId}/cv`, {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) {
      showNotice(data.error || "Error al subir hoja de vida.");
      return;
    }
    await fetchStudyDetail(study.id);
    const srcLabel = data.cvSummarySource === "gemini" ? " + resumen de pertinencia generado con Gemini IA" : "";
    showNotice(`Hoja de vida "${data.cvFileName}" adjuntada${srcLabel}.`);
  };

  const handleRegenerateCvSummary = async (expertId: string) => {
    if (!study) return;
    setRegeneratingCvId(expertId);
    try {
      const res = await fetch(`/api/paj/studies/${study.id}/experts/${expertId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateCvSummary: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No fue posible generar el resumen.");
      setStudy(data.study);
      setCvSummaryDrafts((prev) => {
        const copy = { ...prev };
        delete copy[expertId];
        return copy;
      });
      showNotice(
        data.expert?.cvSummarySource === "gemini"
          ? "Resumen ejecutivo ampliado generado con Gemini IA."
          : `Resumen automático de respaldo (${data.summaryDiagnostic || "revisar GEMINI_API_KEY en Vercel"}).`
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Error generando resumen.");
    } finally {
      setRegeneratingCvId(null);
    }
  };

  const handleSaveCvSummary = async (expertId: string, summaryText: string) => {
    if (!study) return;
    setSavingCvSummaryId(expertId);
    try {
      const res = await fetch(`/api/paj/studies/${study.id}/experts/${expertId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cvRelevanceSummary: summaryText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No fue posible guardar el resumen.");
      setStudy(data.study);
      setCvSummaryDrafts((prev) => {
        const copy = { ...prev };
        delete copy[expertId];
        return copy;
      });
      showNotice("Resumen de pertinencia guardado para el informe PDF y Word.");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Error guardando resumen.");
    } finally {
      setSavingCvSummaryId(null);
    }
  };

  const handleShareAction = async (action: "enable" | "disable" | "regenerate") => {
    if (!study) return;
    if (
      action === "regenerate" &&
      !window.confirm("¿Regenerar el enlace? El enlace anterior dejará de funcionar inmediatamente.")
    ) {
      return;
    }
    setUpdatingShare(true);
    try {
      const res = await fetch(`/api/paj/studies/${study.id}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No fue posible actualizar el enlace.");
      setStudy(data.study);
      showNotice(
        action === "disable"
          ? "Enlace compartible desactivado."
          : action === "regenerate"
          ? "Nuevo enlace generado (el anterior fue revocado)."
          : "Enlace compartible de descarga activado."
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Error gestionando enlace.");
    } finally {
      setUpdatingShare(false);
    }
  };

  const getShareUrl = (token?: string) => {
    if (!token) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "https://www.acumeningenieria.com";
    return `${origin}/decision-intelligence-lab/paj/resultados/${token}`;
  };

  const handleCopyShare = (mode: "link" | "message") => {
    if (!study?.resultsShareToken) return;
    const url = getShareUrl(study.resultsShareToken);
    const payload =
      mode === "link"
        ? url
        : [
            `Compartimos el enlace privado de descarga de los resultados y entregables del estudio PAJ / AHP:`,
            `"${study.title}" (${study.code})`,
            ``,
            `Desde este enlace podrá descargar directamente el Informe PDF completo (con resúmenes ejecutivos de pertinencia de las Hojas de Vida), el Informe editable en Word (.docx), el libro Excel (8 hojas), CSV, JSON o el paquete completo (.zip):`,
            url,
          ].join("\n");
    navigator.clipboard?.writeText(payload);
    setCopiedShareMode(mode);
    setTimeout(() => setCopiedShareMode(null), 2500);
    showNotice(mode === "link" ? "Enlace de descarga copiado." : "Mensaje con enlace de descarga copiado.");
  };

  const handleUploadCustomVideo = async (file: File) => {
    if (!study) return;
    setUploadingVideo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/paj/studies/${study.id}/video`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await fetchStudyDetail(study.id);
      showNotice(`Video tutorial "${data.fileName}" cargado.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Error al cargar video.");
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleSendEmailInvite = async (
    expertId: string,
    expertName: string,
    currentEmail?: string,
    lastInvitedAt?: string
  ) => {
    if (!study) return;
    let targetEmail = (currentEmail || "").trim();

    if (!targetEmail) {
      const entered = window.prompt(
        `Ingrese el correo electrónico de ${expertName} para enviar la invitación automática con el Tutorial PDF adjunto:`,
        ""
      );
      if (!entered || !entered.trim()) return;
      targetEmail = entered.trim();
    } else if (lastInvitedAt) {
      const ok = window.confirm(
        `Ya se envió una invitación a ${expertName} (${targetEmail}) el ${formatDateCol(lastInvitedAt)}.\n\n¿Desea reenviarle el correo de invitación ahora?`
      );
      if (!ok) return;
    }

    setSendingInviteId(expertId);
    try {
      const res = await fetch(`/api/paj/studies/${study.id}/experts/${expertId}/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(data.error || "No se pudo enviar el correo de invitación.");
        return;
      }
      setStudy(data.study);
      setCollective(data.collective);
      showNotice(
        `Invitación enviada a ${data.sentTo}${data.attachedTutorial ? " (con Tutorial PDF adjunto)" : ""}.`
      );
    } catch {
      showNotice("Error de conexión al intentar enviar el correo de invitación.");
    } finally {
      setSendingInviteId(null);
    }
  };

  const handleEditExpertEmail = async (expertId: string, expertName: string, currentEmail?: string) => {
    if (!study) return;
    const entered = window.prompt(`Correo electrónico de ${expertName}:`, currentEmail || "");
    if (entered === null) return;
    const cleaned = entered.trim();
    const res = await fetch(`/api/paj/studies/${study.id}/experts/${expertId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: cleaned }),
    });
    const data = await res.json();
    if (res.ok) {
      setStudy(data.study);
      setCollective(data.collective);
      showNotice(cleaned ? `Correo de ${expertName} actualizado.` : `Correo de ${expertName} eliminado.`);
    } else {
      showNotice(data.error || "No se pudo actualizar el correo.");
    }
  };

  const handleCopyInvite = (expertId: string, token: string, expertName: string, deadlineIso: string) => {
    if (!study) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "https://www.acumeningenieria.com";
    const link = `${origin}/decision-intelligence-lab/paj/entrevista/${token}`;
    const msg = [
      `Hola ${expertName},`,
      `Le invitamos a participar como experto(a) en el estudio "${study.title}" (${study.code}) mediante la metodología Proceso Analítico Jerárquico (PAJ / AHP de T.L. Saaty).`,
      ``,
      `⏱ PLAZO LÍMITE PARA TERMINAR LA VALORACIÓN: ${formatDateCol(deadlineIso)} (hora Colombia).`,
      `🕒 Tiempo estimado de dedicación: ~${study.estimatedMinutes} minutos (${getPairsCount(study.criteria.length)} comparaciones por pares + video tutorial breve). Puede responder desde computador o smartphone y su avance se guarda automáticamente.`,
      ``,
      `Acceda desde su enlace personal aquí:`,
      link,
    ].join("\n");

    navigator.clipboard?.writeText(msg);
    setCopiedId(expertId);
    setTimeout(() => setCopiedId(null), 2500);
    showNotice("Invitación con enlace y alerta de plazo copiada al portapapeles.");
  };

  const updateCriterion = (index: number, patch: Partial<Criterion>) => {
    if (!study) return;
    const next = [...study.criteria];
    next[index] = { ...next[index], ...patch };
    setStudy({ ...study, criteria: next });
  };

  const addCriterion = () => {
    if (!study) return;
    const n = study.criteria.length + 1;
    const sym = `X${n}`;
    setStudy({
      ...study,
      criteria: [
        ...study.criteria,
        {
          id: sym,
          symbol: sym,
          name: `Criterio ${n}`,
          unitOrScale: "Escala 1 a 5",
          direction: "higher_better",
          shortDescription: "Descripción del criterio.",
          pedagogicalDetail: "Detalle pedagógico para el experto.",
        },
      ],
    });
  };

  const removeCriterion = (idx: number) => {
    if (!study || study.criteria.length <= 2) return;
    const next = study.criteria.filter((_, i) => i !== idx);
    setStudy({ ...study, criteria: next });
  };

  const totalExpertWeight = study
    ? study.experts.reduce((acc, e) => acc + (Number(e.weightPercent) || 0), 0)
    : 0;

  if (!authChecked) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center pt-28 pb-16 px-4 bg-slate-50">
        <div className="flex items-center gap-3 text-zinc-600 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-gold-600" />
          <span>Verificando credenciales de administración…</span>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-slate-50 pt-28 sm:pt-36 pb-24 px-4">
        <div className="max-w-md mx-auto bg-white border border-zinc-200 rounded-2xl shadow-lg overflow-hidden">
          <div className="bg-zinc-900 text-white p-6 border-b-4 border-gold-500 space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-gold-400">
              <Lock className="h-3.5 w-3.5" />
              <span>Acceso Restringido • Administrador</span>
            </div>
            <h1 className="font-heading font-bold text-xl">
              Consola de Administración PAJ / AHP
            </h1>
            <p className="text-xs text-zinc-300">
              Área exclusiva para el coordinador del estudio. Los expertos invitados no tienen acceso a esta consola.
            </p>
          </div>

          <form onSubmit={handleLogin} className="p-6 space-y-4">
            <div>
              <label htmlFor="paj-admin-pass" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Clave de acceso de administrador
              </label>
              <input
                id="paj-admin-pass"
                type="password"
                autoComplete="current-password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Ingrese la clave de administrador"
                className="w-full min-h-[44px] px-3.5 py-2 border border-zinc-300 rounded-lg text-sm focus:border-zinc-900 focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 font-medium">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting || !passcode.trim()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-900 text-white font-semibold text-sm hover:bg-zinc-800 disabled:opacity-50"
            >
              {authSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4 text-gold-400" />}
              Ingresar a la Consola
            </button>

            <div className="pt-3 border-t border-zinc-100 text-xs text-zinc-600 leading-relaxed">
              <strong className="text-zinc-900">¿Es usted un experto invitado?</strong> Ingrese directamente mediante el{" "}
              <span className="font-mono text-zinc-800">enlace personal</span> que recibió por correo o WhatsApp; no requiere contraseña de administrador.
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pt-24 sm:pt-28 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Banner superior */}
        <div className="bg-zinc-900 text-white rounded-2xl p-6 sm:p-8 border border-zinc-800 relative overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-gold-400 mb-2">
                <span>ACUMEN Decision Intelligence Lab®</span>
                <span>•</span>
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-200">
                  Almacenamiento: {storageMode === "firebase" ? "Firebase Cloud" : "Modo Pruebas Local"}
                </span>
              </div>
              <h1 className="font-heading font-bold text-2xl sm:text-3xl tracking-tight">
                Plataforma PAJ / AHP — Método Subjetivo de T.L. Saaty
              </h1>
              <p className="text-zinc-300 text-sm mt-1.5 max-w-3xl">
                Motor general parametrizable para entrevistas de valoración experta con fracciones, control exacto de consistencia (CR ≤ 10%), agregación AIJ e informes técnicos auditables.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href="/paj/tutorial-paj-ahp-acumen.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-600 text-zinc-100 text-xs sm:text-sm font-medium hover:bg-zinc-800"
              >
                <Download className="h-4 w-4 text-gold-400" />
                Tutorial PDF
              </a>
              <button
                type="button"
                onClick={() => setShowNewForm((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gold-500 text-zinc-950 text-xs sm:text-sm font-bold hover:bg-gold-400 transition-colors"
              >
                <FolderPlus className="h-4 w-4" />
                Nuevo Estudio
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Cerrar sesión de administrador"
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-zinc-700 text-zinc-300 text-xs font-medium hover:bg-zinc-800 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                Salir
              </button>
            </div>
          </div>
        </div>

        {/* Toast notificación */}
        {toast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-zinc-900 text-white border border-gold-500/60 px-4 py-2.5 rounded-lg shadow-xl text-xs sm:text-sm font-medium flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-gold-400" />
            <span>{toast}</span>
          </div>
        )}

        {/* Formulario Nuevo Estudio */}
        {showNewForm && (
          <div className="bg-white border-2 border-zinc-900 rounded-xl p-5 sm:p-6 space-y-4 shadow-md">
            <h2 className="font-heading font-bold text-lg text-zinc-900">Crear Nuevo Estudio PAJ / AHP</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              {[
                {
                  id: "acuiferos_guia" as const,
                  title: "Plantilla Acuíferos (7 criterios)",
                  desc: "Precarga los 7 criterios oficiales y pedagogía de la Guía MinAmbiente–IDEAM–SGC listo para agregar sus expertos.",
                },
                {
                  id: "acuiferos_demo_5" as const,
                  title: "Caso Demostrativo Completo (5 expertos)",
                  desc: "Clona los 7 criterios y las 5 matrices de expertos del ejemplo de la Guía para pruebas e informes inmediatos.",
                },
                {
                  id: "general" as const,
                  title: "Estudio General (Cualquier tema)",
                  desc: "Empieza con estructura libre parametrizable para cualquier problema multicriterio (n criterios, E expertos).",
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNewMode(opt.id)}
                  className={`p-4 rounded-lg border text-left transition-all ${
                    newMode === opt.id
                      ? "border-zinc-900 bg-amber-50/50 ring-2 ring-gold-500/40"
                      : "border-zinc-200 hover:border-zinc-400"
                  }`}
                >
                  <div className="font-bold text-sm text-zinc-900">{opt.title}</div>
                  <p className="text-xs text-zinc-600 mt-1">{opt.desc}</p>
                </button>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Título del estudio</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ej. Zonas Potenciales de Recarga — Cuenca Suratá y Tona"
                  className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Entidad usuaria responsable</label>
                <input
                  type="text"
                  value={newClient}
                  onChange={(e) => setNewClient(e.target.value)}
                  placeholder="Ej. UNAL / Autoridad Ambiental"
                  className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Plazo inicial (días)</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={newDeadlineDays}
                  onChange={(e) => setNewDeadlineDays(Number(e.target.value) || 7)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-xs sm:text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreateStudy}
                className="px-5 py-2 rounded-lg bg-zinc-900 text-white text-xs sm:text-sm font-semibold hover:bg-zinc-800"
              >
                Crear Estudio
              </button>
            </div>
          </div>
        )}

        {/* Selector de estudios */}
        <div className="flex flex-wrap items-center gap-2">
          {loadingList ? (
            <span className="text-xs text-zinc-500 flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando estudios…
            </span>
          ) : (
            studies.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-all text-left ${
                  selectedId === s.id
                    ? "bg-zinc-900 text-white border-zinc-900"
                    : "bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400"
                }`}
              >
                <span className="font-mono text-gold-500 mr-1.5">{s.code}</span>
                <span className="max-w-[220px] inline-block truncate align-bottom">{s.title}</span>
              </button>
            ))
          )}
        </div>

        {/* Workspace del estudio activo */}
        {study && (
          <div className="space-y-5">
            {/* Pestañas */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "context" as AdminTab, label: "1. Contexto y Plazo", icon: Settings },
                  { id: "criteria" as AdminTab, label: `2. Criterios (${study.criteria.length})`, icon: BookOpen },
                  { id: "pedagogy" as AdminTab, label: "3. Video MP4 y Tutorial", icon: Video },
                  { id: "experts" as AdminTab, label: `4. Expertos (${study.experts.length})`, icon: Users },
                  { id: "results" as AdminTab, label: "5. Resultados e Informe (Paso 6–8)", icon: BarChart3 },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                        tab === t.id
                          ? "bg-zinc-900 text-white"
                          : "bg-white text-zinc-700 border border-zinc-200 hover:bg-slate-100"
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${tab === t.id ? "text-gold-400" : "text-zinc-500"}`} />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fetchStudyDetail(study.id)}
                  title="Refrescar datos"
                  className="p-2 rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-slate-100"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteStudy(study.id)}
                  title="Eliminar estudio"
                  className="p-2 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* TAB 1: CONTEXTO Y PLAZO */}
            {tab === "context" && (
              <div className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-4 shadow-xs">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">Título del estudio</label>
                    <input
                      type="text"
                      value={study.title}
                      onChange={(e) => setStudy({ ...study, title: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Entidad / Usuario Responsable (aparece en portada y firma del informe)
                    </label>
                    <input
                      type="text"
                      value={study.clientOrganization}
                      onChange={(e) => setStudy({ ...study, clientOrganization: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">Persona responsable</label>
                      <input
                        type="text"
                        value={study.responsiblePerson}
                        onChange={(e) => setStudy({ ...study, responsiblePerson: e.target.value })}
                        className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">Cargo</label>
                      <input
                        type="text"
                        value={study.responsibleRole}
                        onChange={(e) => setStudy({ ...study, responsibleRole: e.target.value })}
                        className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Fecha y hora límite de valoración (alerta al experto)
                    </label>
                    <input
                      type="datetime-local"
                      value={toLocalDatetimeInput(study.deadlineIso)}
                      onChange={(e) => {
                        if (e.target.value) {
                          setStudy({ ...study, deadlineIso: new Date(e.target.value).toISOString() });
                        }
                      }}
                      className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">Código de trazabilidad</label>
                    <input
                      type="text"
                      value={study.code}
                      onChange={(e) => setStudy({ ...study, code: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-300 rounded-md font-mono text-sm"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Descripción del problema (visible en el Paso 1 pedagógico y en el informe final)
                    </label>
                    <textarea
                      rows={3}
                      value={study.problemDescription}
                      onChange={(e) => setStudy({ ...study, problemDescription: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Metodología y alcance (Paso 1 e Informe)
                    </label>
                    <textarea
                      rows={3}
                      value={study.methodologyContext}
                      onChange={(e) => setStudy({ ...study, methodologyContext: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingStudy}
                    onClick={() => handleSaveStudy()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-900 text-white text-sm font-semibold hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {savingStudy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Guardar Configuración
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: CRITERIOS */}
            {tab === "criteria" && (
              <div className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-heading font-bold text-lg text-zinc-900">
                      Criterios del Estudio (n = {study.criteria.length} → {getPairsCount(study.criteria.length)} pares por experto)
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Edite los criterios y sus fichas pedagógicas. Si modifica los criterios, guarde los cambios antes de enviar invitaciones.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCriterion}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 text-white text-xs font-semibold"
                  >
                    <Plus className="h-4 w-4" /> Agregar Criterio
                  </button>
                </div>

                {study.criteria.length > 9 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Advertencia metodológica:</strong> Con {study.criteria.length} criterios cada experto debe evaluar{" "}
                      {getPairsCount(study.criteria.length)} pares. Por encima de 9 criterios aumenta la fatiga cognitiva y la probabilidad de inconsistencia (CR &gt; 10%). El motor soporta RI extendido (Alonso &amp; Lamata) hasta n = 15.
                    </span>
                  </div>
                )}

                <div className="space-y-3">
                  {study.criteria.map((c, idx) => (
                    <div key={`${c.id}-${idx}`} className="border border-zinc-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
                      <div className="grid sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Símbolo</label>
                          <input
                            type="text"
                            value={c.symbol}
                            onChange={(e) => updateCriterion(idx, { symbol: e.target.value, id: e.target.value || c.id })}
                            className="w-full px-2.5 py-1.5 border border-zinc-300 rounded font-mono text-xs bg-white"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Nombre del criterio</label>
                          <input
                            type="text"
                            value={c.name}
                            onChange={(e) => updateCriterion(idx, { name: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-zinc-300 rounded text-xs bg-white"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Unidad / Escala</label>
                          <input
                            type="text"
                            value={c.unitOrScale}
                            onChange={(e) => updateCriterion(idx, { unitOrScale: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-zinc-300 rounded text-xs bg-white"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Sentido</label>
                          <select
                            value={c.direction}
                            onChange={(e) =>
                              updateCriterion(idx, { direction: e.target.value as Criterion["direction"] })
                            }
                            className="w-full px-2 py-1.5 border border-zinc-300 rounded text-xs bg-white"
                          >
                            <option value="higher_better">Mayor (+)</option>
                            <option value="lower_better">Menor (- Inv.)</option>
                          </select>
                        </div>
                        <div className="sm:col-span-1 flex items-end justify-end">
                          <button
                            type="button"
                            disabled={study.criteria.length <= 2}
                            onClick={() => removeCriterion(idx)}
                            className="p-2 rounded border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Descripción breve (visible en tarjetas de pares)</label>
                          <textarea
                            rows={2}
                            value={c.shortDescription}
                            onChange={(e) => updateCriterion(idx, { shortDescription: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-zinc-300 rounded text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Detalle pedagógico ampliado (Paso 1)</label>
                          <textarea
                            rows={2}
                            value={c.pedagogicalDetail}
                            onChange={(e) => updateCriterion(idx, { pedagogicalDetail: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-zinc-300 rounded text-xs bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingStudy}
                    onClick={() => handleSaveStudy()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-900 text-white text-sm font-semibold hover:bg-zinc-800"
                  >
                    <Save className="h-4 w-4" /> Guardar Criterios
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: PEDAGOGÍA Y VIDEO MP4 */}
            {tab === "pedagogy" && (
              <div className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-5 shadow-xs">
                <div className="grid lg:grid-cols-2 gap-6 items-start">
                  <div className="space-y-3">
                    <h2 className="font-heading font-bold text-lg text-zinc-900">
                      Video Tutorial MP4 Ligero (Paso 1 del Experto)
                    </h2>
                    <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                      Por defecto el software incluye el video tutorial MP4 narrado en español con el ejemplo aplicado de los 7 criterios de la Guía de Acuíferos. Para estudios de otras temáticas puede cargar un video MP4 personalizado (máx. 40 MB).
                    </p>
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-900 text-white text-xs sm:text-sm font-semibold cursor-pointer hover:bg-zinc-800">
                      {uploadingVideo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4 text-gold-400" />}
                      <span>Subir video MP4 personalizado para este estudio</span>
                      <input
                        type="file"
                        accept="video/mp4,.mp4"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadCustomVideo(f);
                        }}
                      />
                    </label>
                    {study.customVideoFileName && (
                      <p className="text-xs text-emerald-700 font-medium">
                        Video activo personalizado: {study.customVideoFileName}
                      </p>
                    )}
                    <div className="pt-2">
                      <a
                        href="/paj/tutorial-paj-ahp-acumen.pdf"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-900 underline hover:text-gold-600"
                      >
                        <Download className="h-4 w-4" />
                        Ver / Descargar Tutorial Oficial en PDF (con Diagrama de Flujo)
                      </a>
                    </div>
                  </div>

                  <div className="rounded-xl overflow-hidden bg-black border border-zinc-800 aspect-video">
                    <video
                      key={study.videoUrl}
                      src={study.videoUrl || "/paj/tutorial-paj-ahp.mp4"}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: PANEL DE EXPERTOS Y PONDERACIÓN */}
            {tab === "experts" && (
              <div className="space-y-5">
                {/* Configuración de ponderación visible */}
                <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
                  <div className="space-y-1">
                    <h2 className="font-heading font-bold text-base text-zinc-900">
                      Ponderación de Participación del Panel de Expertos
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Por defecto los expertos tienen igual peso (ej. 20% c/u para 5 expertos). Puede activar pesos diferenciados (media geométrica ponderada) y mostrar este dato en la interfaz del experto.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex rounded-lg border border-zinc-300 overflow-hidden text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          const equalPct = study.experts.length > 0 ? Number((100 / study.experts.length).toFixed(2)) : 0;
                          const next: StudyRecord = {
                            ...study,
                            expertWeightMode: "equal",
                            experts: study.experts.map((e) => ({ ...e, weightPercent: equalPct })),
                          };
                          setStudy(next);
                          handleSaveStudy(next);
                        }}
                        className={`px-3 py-2 ${study.expertWeightMode === "equal" ? "bg-zinc-900 text-gold-400" : "bg-white text-zinc-700"}`}
                      >
                        Igualitaria
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next: StudyRecord = { ...study, expertWeightMode: "weighted" };
                          setStudy(next);
                          handleSaveStudy(next);
                        }}
                        className={`px-3 py-2 ${study.expertWeightMode === "weighted" ? "bg-zinc-900 text-gold-400" : "bg-white text-zinc-700"}`}
                      >
                        Diferenciada (%)
                      </button>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={study.showExpertWeightToExpert}
                        onChange={(e) => {
                          const next = { ...study, showExpertWeightToExpert: e.target.checked };
                          setStudy(next);
                          handleSaveStudy(next);
                        }}
                        className="accent-zinc-900"
                      />
                      Visible al experto
                    </label>
                  </div>
                </div>

                {/* Agregar nuevo experto */}
                <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3 shadow-xs">
                  <h3 className="font-heading font-bold text-sm text-zinc-900">Registrar Nuevo Experto en el Panel</h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <input
                      type="text"
                      value={expName}
                      onChange={(e) => setExpName(e.target.value)}
                      placeholder="Nombre del experto *"
                      className="px-3 py-2 border border-zinc-300 rounded-md text-xs sm:text-sm"
                    />
                    <input
                      type="text"
                      value={expSpecialty}
                      onChange={(e) => setExpSpecialty(e.target.value)}
                      placeholder="Especialidad (ej. Hidrogeología)"
                      className="px-3 py-2 border border-zinc-300 rounded-md text-xs sm:text-sm"
                    />
                    <input
                      type="text"
                      value={expFocus}
                      onChange={(e) => setExpFocus(e.target.value)}
                      placeholder="Énfasis esperado (opcional)"
                      className="px-3 py-2 border border-zinc-300 rounded-md text-xs sm:text-sm"
                    />
                    <input
                      type="email"
                      value={expEmail}
                      onChange={(e) => setExpEmail(e.target.value)}
                      placeholder="Correo electrónico (para envío)"
                      className="px-3 py-2 border border-zinc-300 rounded-md text-xs sm:text-sm"
                    />
                    <button
                      type="button"
                      disabled={!expName.trim()}
                      onClick={handleAddExpert}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-zinc-900 text-white text-xs sm:text-sm font-semibold hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" /> Agregar Experto
                    </button>
                  </div>
                </div>

                {/* Tabla de expertos */}
                <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
                  {study.expertWeightMode === "weighted" && study.experts.length > 0 && (
                    <div
                      className={`px-4 py-2 text-xs font-medium flex items-center justify-between ${
                        Math.abs(totalExpertWeight - 100) < 0.1
                          ? "bg-emerald-50 text-emerald-900 border-b border-emerald-200"
                          : "bg-amber-50 text-amber-900 border-b border-amber-200"
                      }`}
                    >
                      <span>Suma actual de participaciones del panel: {totalExpertWeight.toFixed(1)}%</span>
                      <button
                        type="button"
                        onClick={() => handleSaveStudy()}
                        className="underline font-bold"
                      >
                        Guardar pesos diferenciados
                      </button>
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left min-w-[780px]">
                      <thead className="bg-zinc-900 text-white">
                        <tr>
                          <th className="p-3">Experto</th>
                          <th className="p-3">Especialidad</th>
                          <th className="p-3 text-center">Peso Panel %</th>
                          <th className="p-3">Hoja de Vida (PDF)</th>
                          <th className="p-3 text-center">Estado / CR</th>
                          <th className="p-3 text-right">Enlace y Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200">
                        {study.experts.length === 0 && (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-zinc-500">
                              Aún no hay expertos registrados. Agregue expertos arriba para generar sus enlaces individuales de entrevista.
                            </td>
                          </tr>
                        )}
                        {study.experts.map((exp, idx) => {
                          const effDeadline = exp.deadlineOverride || study.deadlineIso;
                          return (
                            <tr key={exp.id} className="hover:bg-slate-50/70">
                              <td className="p-3">
                                <div className="font-bold text-zinc-900">
                                  <span className="font-mono text-gold-600 mr-1.5">{exp.code}</span>
                                  {exp.name}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => handleEditExpertEmail(exp.id, exp.name, exp.email)}
                                    title="Clic para editar el correo electrónico del experto"
                                    className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-900 underline decoration-dotted"
                                  >
                                    <Mail className="h-3 w-3 text-zinc-400" />
                                    <span>{exp.email || "Agregar correo"}</span>
                                  </button>
                                </div>
                                <div className="text-[11px] text-zinc-500 mt-0.5">
                                  Cierre: {formatDateCol(effDeadline)}
                                </div>
                                {exp.lastInvitedAt && (
                                  <div className="text-[10px] text-emerald-700 font-medium mt-0.5">
                                    ✓ Correo enviado: {formatDateCol(exp.lastInvitedAt)}
                                    {(exp.inviteCount || 0) > 1 ? ` (${exp.inviteCount}×)` : ""}
                                  </div>
                                )}
                              </td>
                              <td className="p-3 text-zinc-700">
                                <div>{exp.specialty}</div>
                                {exp.expectedFocus && (
                                  <div className="text-[11px] text-zinc-500">{exp.expectedFocus}</div>
                                )}
                              </td>
                              <td className="p-3 text-center">
                                {study.expertWeightMode === "weighted" ? (
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={0.5}
                                    value={exp.weightPercent}
                                    onChange={(e) => {
                                      const nextExps = [...study.experts];
                                      nextExps[idx] = { ...exp, weightPercent: Number(e.target.value) || 0 };
                                      setStudy({ ...study, experts: nextExps });
                                    }}
                                    className="w-20 px-2 py-1 border border-zinc-300 rounded font-mono text-center"
                                  />
                                ) : (
                                  <span className="font-mono font-bold text-zinc-900">
                                    {study.experts.length > 0 ? (100 / study.experts.length).toFixed(1) : "0"}%
                                  </span>
                                )}
                              </td>
                              <td className="p-3">
                                <div className="flex flex-col gap-1">
                                  {exp.cvFileName ? (
                                    <a
                                      href={`/api/paj/studies/${study.id}/experts/${exp.id}/cv`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-emerald-700 font-semibold underline"
                                    >
                                      <FileText className="h-3.5 w-3.5" />
                                      {exp.cvFileName.slice(0, 22)}
                                    </a>
                                  ) : (
                                    <span className="text-zinc-400">Sin adjuntar</span>
                                  )}
                                  <label className="inline-flex items-center gap-1 text-[11px] text-zinc-700 hover:text-zinc-900 cursor-pointer underline">
                                    <Upload className="h-3 w-3" />
                                    {exp.cvFileName ? "Cambiar PDF" : "Subir PDF"}
                                    <input
                                      type="file"
                                      accept="application/pdf,.pdf"
                                      className="sr-only"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleAdminUploadCv(exp.id, f);
                                      }}
                                    />
                                  </label>
                                </div>
                              </td>
                              <td className="p-3 text-center">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    exp.status === "approved"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : exp.status === "needs_revision"
                                      ? "bg-red-100 text-red-800"
                                      : exp.status === "in_progress"
                                      ? "bg-amber-100 text-amber-900"
                                      : "bg-zinc-100 text-zinc-600"
                                  }`}
                                >
                                  {exp.status === "approved"
                                    ? "Aprobado"
                                    : exp.status === "needs_revision"
                                    ? "Ajustar CR"
                                    : exp.status === "in_progress"
                                    ? "En curso"
                                    : "Invitado"}
                                </span>
                                {exp.individualResult && (
                                  <div className="font-mono text-[11px] text-zinc-700 mt-0.5">
                                    CR: {(exp.individualResult.cr * 100).toFixed(2)}%
                                  </div>
                                )}
                              </td>
                              <td className="p-3">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={sendingInviteId === exp.id}
                                    onClick={() =>
                                      handleSendEmailInvite(exp.id, exp.name, exp.email, exp.lastInvitedAt)
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-zinc-900 text-white font-semibold hover:bg-zinc-800 disabled:opacity-50"
                                    title={
                                      exp.email
                                        ? `Enviar invitación automática por correo a ${exp.email} (adjunta Tutorial PDF)`
                                        : "Ingresar correo y enviar invitación automática con Tutorial PDF"
                                    }
                                  >
                                    {sendingInviteId === exp.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-400" />
                                    ) : (
                                      <Send className="h-3.5 w-3.5 text-gold-400" />
                                    )}
                                    {sendingInviteId === exp.id
                                      ? "Enviando…"
                                      : exp.lastInvitedAt
                                      ? "Reenviar Correo"
                                      : "Enviar Correo"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyInvite(exp.id, exp.token, exp.name, effDeadline)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-300 text-zinc-800 hover:bg-slate-100 font-medium"
                                    title="Copiar texto de invitación y enlace personal (ideal para WhatsApp)"
                                  >
                                    {copiedId === exp.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                                    Copiar
                                  </button>
                                  <Link
                                    href={`/decision-intelligence-lab/paj/entrevista/${exp.token}`}
                                    target="_blank"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-300 text-zinc-800 hover:bg-slate-100 font-medium"
                                    title="Abrir entrevista"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    Abrir
                                  </Link>
                                  <button
                                    type="button"
                                    onClick={() => handleExtendExpertDeadline(exp.id, 48)}
                                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded border border-zinc-300 text-zinc-700 hover:bg-slate-100"
                                    title="Extender plazo +48h"
                                  >
                                    <Clock className="h-3.5 w-3.5" /> +48h
                                  </button>
                                  {exp.status === "approved" && (
                                    <button
                                      type="button"
                                      onClick={() => handleReopenExpert(exp.id)}
                                      className="px-2 py-1.5 rounded border border-amber-300 text-amber-900 hover:bg-amber-50"
                                      title="Reabrir para ajuste"
                                    >
                                      Reabrir
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteExpert(exp.id)}
                                    className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                                    title="Eliminar experto"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Resúmenes de Pertinencia de Hoja de Vida (Gemini IA — antes de la matriz en PDF y Word) */}
                {study.experts.length > 0 && (
                  <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-heading font-bold text-sm sm:text-base text-zinc-900 flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-gold-600" />
                          <span>Resumen de Pertinencia de Hojas de Vida (antes de la matriz en PDF y Word)</span>
                        </h3>
                        <p className="text-xs text-zinc-600 mt-0.5">
                          Al subir una Hoja de Vida PDF, <strong>Gemini IA</strong> redacta automáticamente un resumen ejecutivo ampliado (2 párrafos) enfocado en la pertinencia frente a este estudio, el cual se inserta antes de la matriz de cada experto tanto en el <strong>Informe PDF</strong> como en el <strong>Word (.docx)</strong>. El PDF original queda archivado como respaldo en la plataforma sin recargar el informe final.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {study.experts.map((exp) => {
                        const draftValue =
                          cvSummaryDrafts[exp.id] !== undefined
                            ? cvSummaryDrafts[exp.id]
                            : exp.cvRelevanceSummary || "";
                        const isDirty =
                          cvSummaryDrafts[exp.id] !== undefined &&
                          cvSummaryDrafts[exp.id] !== (exp.cvRelevanceSummary || "");
                        return (
                          <div
                            key={`cv-summary-${exp.id}`}
                            className="rounded-lg border border-zinc-200 bg-slate-50/70 p-3.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-bold text-gold-600">{exp.code}</span>
                                <span className="font-semibold text-zinc-900">{exp.name}</span>
                                {exp.cvFileName ? (
                                  <span className="text-[11px] text-emerald-700 font-medium">
                                    • PDF: {exp.cvFileName}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-zinc-400">• Sin PDF adjunto aún</span>
                                )}
                                {exp.cvSummarySource && (
                                  <span
                                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                      exp.cvSummarySource === "gemini"
                                        ? "bg-indigo-100 text-indigo-800"
                                        : exp.cvSummarySource === "manual"
                                        ? "bg-amber-100 text-amber-900"
                                        : "bg-zinc-200 text-zinc-700"
                                    }`}
                                  >
                                    {exp.cvSummarySource === "gemini"
                                      ? "Gemini IA"
                                      : exp.cvSummarySource === "manual"
                                      ? "Editado"
                                      : "Automático"}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={regeneratingCvId === exp.id}
                                  onClick={() => handleRegenerateCvSummary(exp.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-900 text-white text-[11px] font-semibold hover:bg-zinc-800 disabled:opacity-50"
                                >
                                  {regeneratingCvId === exp.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Sparkles className="h-3 w-3 text-gold-400" />
                                  )}
                                  {exp.cvRelevanceSummary ? "Regenerar con Gemini IA" : "Generar con Gemini IA"}
                                </button>
                                {isDirty && (
                                  <button
                                    type="button"
                                    disabled={savingCvSummaryId === exp.id}
                                    onClick={() => handleSaveCvSummary(exp.id, draftValue)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-600 disabled:opacity-50"
                                  >
                                    {savingCvSummaryId === exp.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Save className="h-3 w-3" />
                                    )}
                                    Guardar resumen
                                  </button>
                                )}
                              </div>
                            </div>

                            <textarea
                              rows={5}
                              value={draftValue}
                              onChange={(e) =>
                                setCvSummaryDrafts((prev) => ({ ...prev, [exp.id]: e.target.value }))
                              }
                              placeholder="Al subir la Hoja de Vida PDF (o pulsar 'Generar con Gemini IA') aparecerá aquí el resumen de pertinencia para el informe..."
                              className="w-full px-3 py-2 border border-zinc-300 rounded-md bg-white text-xs text-zinc-800 leading-relaxed"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: RESULTADOS COLECTIVOS (PASOS 6–8) */}
            {tab === "results" && (
              <div className="space-y-6">
                {/* Centro de Descargas — Paso 8 */}
                <div className="bg-zinc-900 text-white rounded-xl p-5 sm:p-6 border border-zinc-800 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-heading font-bold text-lg text-white">
                        Paso 8. Informe Detallado y Paquete de Datos Estándar
                      </h2>
                      <p className="text-xs text-zinc-300 mt-0.5">
                        El informe declara la propiedad intelectual del software de ACUMEN INGENIERÍA S.A.S. y se emite <strong>sin firma de ACUMEN</strong>, atribuyendo la responsabilidad técnica al usuario ejecutor ({study.clientOrganization}).
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <a
                      href={`/api/paj/studies/${study.id}/export?format=zip`}
                      className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg bg-gold-500 text-zinc-950 font-bold text-xs sm:text-sm hover:bg-gold-400 transition-colors"
                    >
                      <Archive className="h-4 w-4" /> Todo (.zip)
                    </a>
                    <a
                      href={`/api/paj/studies/${study.id}/export?format=pdf`}
                      className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg bg-white text-zinc-900 font-bold text-xs sm:text-sm hover:bg-slate-100 transition-colors"
                    >
                      <FileText className="h-4 w-4 text-red-700" /> Informe PDF
                    </a>
                    <a
                      href={`/api/paj/studies/${study.id}/export?format=docx`}
                      className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg bg-white text-zinc-900 font-bold text-xs sm:text-sm hover:bg-slate-100 transition-colors"
                    >
                      <FileText className="h-4 w-4 text-blue-700" /> Word (.docx)
                    </a>
                    <a
                      href={`/api/paj/studies/${study.id}/export?format=xlsx`}
                      className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg bg-white text-zinc-900 font-bold text-xs sm:text-sm hover:bg-slate-100 transition-colors"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-emerald-700" /> Excel (.xlsx)
                    </a>
                    <a
                      href={`/api/paj/studies/${study.id}/export?format=csv`}
                      className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg border border-zinc-600 text-white font-semibold text-xs sm:text-sm hover:bg-zinc-800 transition-colors"
                    >
                      <Download className="h-4 w-4 text-gold-400" /> CSV (BD/SIG)
                    </a>
                    <a
                      href={`/api/paj/studies/${study.id}/export?format=json`}
                      className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg border border-zinc-600 text-white font-semibold text-xs sm:text-sm hover:bg-zinc-800 transition-colors"
                    >
                      <Download className="h-4 w-4 text-gold-400" /> JSON
                    </a>
                  </div>

                  {/* Enlace compartible de descarga directa para clientes / revisores */}
                  <div className="pt-4 border-t border-zinc-800 space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white">
                          <Share2 className="h-4 w-4 text-gold-400" />
                          <span>Enviar Paquete de Resultados por Enlace de Descarga Directa</span>
                          <span
                            className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full ${
                              study.resultsShareEnabled
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                                : "bg-zinc-800 text-zinc-400 border border-zinc-700"
                            }`}
                          >
                            {study.resultsShareEnabled ? "Enlace Activo" : "Desactivado"}
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-zinc-400">
                          Genere un enlace privado de solo lectura para que un cliente o revisor descargue PDF, Word, Excel, CSV, JSON o el paquete completo (.zip) directamente a su computador sin acceso a su consola.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {study.resultsShareEnabled ? (
                          <>
                            <button
                              type="button"
                              disabled={updatingShare}
                              onClick={() => handleShareAction("regenerate")}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-600 text-zinc-200 text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Regenerar
                            </button>
                            <button
                              type="button"
                              disabled={updatingShare}
                              onClick={() => handleShareAction("disable")}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-400/50 text-red-300 text-xs font-semibold hover:bg-red-950/60 disabled:opacity-50"
                            >
                              Desactivar enlace
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={updatingShare}
                            onClick={() => handleShareAction("enable")}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 disabled:opacity-50"
                          >
                            {updatingShare ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Link2 className="h-3.5 w-3.5" />
                            )}
                            Generar Enlace de Descarga
                          </button>
                        )}
                      </div>
                    </div>

                    {study.resultsShareEnabled && study.resultsShareToken && (
                      <div className="rounded-lg bg-zinc-950/80 border border-zinc-700 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                        <code className="text-[11px] font-mono text-gold-300 break-all">
                          {getShareUrl(study.resultsShareToken)}
                        </code>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyShare("link")}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white text-zinc-900 text-xs font-bold hover:bg-slate-100"
                          >
                            {copiedShareMode === "link" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            Copiar enlace
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyShare("message")}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-gold-500 text-zinc-950 text-xs font-bold hover:bg-gold-400"
                          >
                            {copiedShareMode === "message" ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Share2 className="h-3.5 w-3.5" />
                            )}
                            Copiar mensaje para enviar
                          </button>
                          <Link
                            href={`/decision-intelligence-lab/paj/resultados/${study.resultsShareToken}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-zinc-600 text-zinc-200 text-xs font-semibold hover:bg-zinc-800"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Abrir
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {!collective ? (
                  <div className="bg-white border border-zinc-200 rounded-xl p-8 text-center space-y-2">
                    <ShieldCheck className="h-8 w-8 text-zinc-400 mx-auto" />
                    <h3 className="font-heading font-bold text-base text-zinc-900">
                      Esperando valoraciones aprobadas (CR ≤ 10%)
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-600">
                      A medida que los expertos completen y aprueben su entrevista en el Paso 5, aquí aparecerán automáticamente los pesos colectivos AIJ y la consistencia grupal.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Consistencia colectiva + Pesos definitivos */}
                    <div className="grid lg:grid-cols-3 gap-5">
                      <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-4 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-heading font-bold text-base text-zinc-900">
                            Pesos Subjetivos Definitivos — w(PAJ) ({collective.approvedExpertCount} expertos agregados)
                          </h3>
                          <span className="text-xs font-mono text-zinc-500">
                            Agregación AIJ ({study.expertWeightMode === "equal" ? "igualitaria" : "ponderada"})
                          </span>
                        </div>

                        <div className="space-y-3">
                          {collective.ranking.map((item) => {
                            const maxPct = Math.max(1, collective.ranking[0]?.percent || 1);
                            return (
                              <div key={item.criterionId} className="space-y-1">
                                <div className="flex items-center justify-between text-xs sm:text-sm">
                                  <span className="font-medium text-zinc-900">
                                    <span className="font-mono text-xs text-zinc-500 mr-1.5">#{item.rank}</span>
                                    <span className="font-mono font-bold mr-1.5">{item.symbol}</span>
                                    {item.name}
                                  </span>
                                  <span className="font-mono font-bold text-zinc-900">
                                    {item.percent.toFixed(2)}%{" "}
                                    <span className="text-zinc-400 font-normal text-xs">({item.weight.toFixed(6)})</span>
                                  </span>
                                </div>
                                <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gold-500 rounded-full"
                                    style={{ width: `${(item.percent / maxPct) * 100}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Tarjeta Consistencia Colectiva (Paso 7) */}
                      <div
                        className={`rounded-xl border-2 p-5 space-y-4 ${
                          collective.isConsistent
                            ? "border-emerald-300 bg-emerald-50/70"
                            : "border-red-300 bg-red-50/70"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {collective.isConsistent ? (
                            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="h-6 w-6 text-red-600" />
                          )}
                          <h3 className="font-heading font-bold text-base text-zinc-900">
                            Paso 7. Consistencia Colectiva
                          </h3>
                        </div>

                        <div
                          className={`rounded-lg p-3 text-center font-mono text-white ${
                            collective.isConsistent ? "bg-emerald-700" : "bg-red-700"
                          }`}
                        >
                          <div className="text-[10px] uppercase tracking-wider opacity-85">Razón CR Colectiva</div>
                          <div className="text-2xl font-bold">{(collective.cr * 100).toFixed(4)}%</div>
                          <div className="text-[11px]">
                            {collective.isConsistent ? "ACEPTABLE (≤ 10%)" : "REVISAR DIVERGENCIA (> 10%)"}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="bg-white rounded p-2 border border-zinc-200">
                            <div className="text-zinc-500">λmax (G)</div>
                            <div className="font-mono font-bold text-zinc-900">{collective.lambdaMax.toFixed(6)}</div>
                          </div>
                          <div className="bg-white rounded p-2 border border-zinc-200">
                            <div className="text-zinc-500">CI (G)</div>
                            <div className="font-mono font-bold text-zinc-900">{collective.ci.toFixed(6)}</div>
                          </div>
                          <div className="bg-white rounded p-2 border border-zinc-200">
                            <div className="text-zinc-500">RI (n={collective.n})</div>
                            <div className="font-mono font-bold text-zinc-900">{collective.ri}</div>
                          </div>
                          <div className="bg-white rounded p-2 border border-zinc-200">
                            <div className="text-zinc-500">Expertos</div>
                            <div className="font-mono font-bold text-zinc-900">
                              {collective.approvedExpertCount} / {study.experts.length}
                            </div>
                          </div>
                        </div>

                        {/* Pares con mayor divergencia entre expertos */}
                        {collective.approvedExpertCount > 1 && (
                          <div className="pt-2 border-t border-zinc-200/80 space-y-1.5">
                            <div className="text-[11px] font-bold uppercase text-zinc-700">
                              Pares con mayor divergencia grupal
                            </div>
                            {collective.divergenceByPair.slice(0, 3).map((d) => (
                              <div key={`${d.rowSymbol}-${d.colSymbol}`} className="text-xs flex items-center justify-between bg-white/90 px-2.5 py-1.5 rounded border border-zinc-200">
                                <span className="font-mono font-semibold">
                                  {d.rowSymbol}/{d.colSymbol}
                                </span>
                                <span className="text-zinc-600 font-mono">
                                  MediaG: {d.geometricMean.toFixed(2)} • σg: {d.geometricStdDev.toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Matriz Colectiva A^G */}
                    <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3 shadow-xs">
                      <h3 className="font-heading font-bold text-base text-zinc-900">
                        Matriz Colectiva de Comparación por Pares A(G) — Media Geométrica (AIJ)
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse min-w-[540px]">
                          <thead>
                            <tr className="bg-zinc-900 text-white">
                              <th className="p-2 text-left font-mono">Crit.</th>
                              {study.criteria.map((c) => (
                                <th key={c.id} className="p-2 text-center font-mono">
                                  {c.symbol}
                                </th>
                              ))}
                              <th className="p-2 text-right font-mono text-gold-400">Peso PAJ %</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-200">
                            {study.criteria.map((c, i) => (
                              <tr key={c.id} className={i % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                                <td className="p-2 font-mono font-bold text-zinc-900">{c.symbol}</td>
                                {collective.collectiveMatrix[i].map((v, j) => (
                                  <td
                                    key={`${i}-${j}`}
                                    className={`p-2 text-center font-mono ${
                                      i === j ? "bg-zinc-100 font-bold text-zinc-500" : "text-zinc-800"
                                    }`}
                                  >
                                    {v.toFixed(4)}
                                  </td>
                                ))}
                                <td className="p-2 text-right font-mono font-bold text-zinc-900">
                                  {(collective.weights[i] * 100).toFixed(2)}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Comparativa de pesos por experto vs consenso + evidencias PNG */}
                    <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3 shadow-xs">
                      <h3 className="font-heading font-bold text-base text-zinc-900">
                        Comparativa de Pesos Individuales vs. Consenso Colectivo (%)
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse min-w-[540px]">
                          <thead>
                            <tr className="bg-zinc-900 text-white">
                              <th className="p-2 text-left">Criterio</th>
                              {study.experts
                                .filter((e) => e.status === "approved" && e.individualResult)
                                .map((e) => (
                                  <th key={e.id} className="p-2 text-right font-mono">
                                    {e.code} ({(collective.normalizedExpertWeights[e.id] * 100).toFixed(0)}%)
                                  </th>
                                ))}
                              <th className="p-2 text-right font-mono text-gold-400">Consenso PAJ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-200">
                            {study.criteria.map((c, idx) => (
                              <tr key={c.id} className={idx % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                                <td className="p-2 font-medium text-zinc-900">
                                  <span className="font-mono font-bold mr-1.5">{c.symbol}</span>
                                  {c.name}
                                </td>
                                {study.experts
                                  .filter((e) => e.status === "approved" && e.individualResult)
                                  .map((e) => (
                                    <td key={e.id} className="p-2 text-right font-mono text-zinc-700">
                                      {(e.individualResult!.weights[idx] * 100).toFixed(2)}%
                                    </td>
                                  ))}
                                <td className="p-2 text-right font-mono font-bold text-zinc-900 bg-amber-50/60">
                                  {(collective.weights[idx] * 100).toFixed(2)}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
