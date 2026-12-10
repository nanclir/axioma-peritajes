"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  ShieldCheck,
  Users,
} from "lucide-react";

interface SharedResultsData {
  study: {
    code: string;
    title: string;
    clientOrganization: string;
    responsiblePerson: string;
    responsibleRole: string;
    expertWeightMode: "equal" | "weighted";
    criteriaCount: number;
    totalExpertsCount: number;
    updatedAt: string;
  };
  approvedExperts: {
    code: string;
    name: string;
    specialty: string;
    cr: number;
    submittedAt?: string;
    hasCv: boolean;
    hasSummary: boolean;
  }[];
  collective: {
    approvedExpertCount: number;
    lambdaMax: number;
    ci: number;
    ri: number;
    cr: number;
    isConsistent: boolean;
    ranking: {
      criterionId: string;
      symbol: string;
      name: string;
      weight: number;
      percent: number;
      rank: number;
    }[];
  } | null;
}

export default function SharedResultsPortal({ shareToken }: { shareToken: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SharedResultsData | null>(null);
  const [downloadingFormat, setDownloadingFormat] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const res = await fetch(`/api/paj/results/${encodeURIComponent(shareToken)}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "No fue posible cargar el paquete de resultados.");
        if (active) setData(json);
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
  }, [shareToken]);

  const handleDownload = (format: string) => {
    setDownloadingFormat(format);
    const url = `/api/paj/results/${encodeURIComponent(shareToken)}/download?format=${format}`;
    window.location.href = url;
    setTimeout(() => setDownloadingFormat(null), 4000);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-zinc-600 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-gold-600" />
          <span>Cargando paquete de resultados PAJ / AHP…</span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-red-200 bg-white p-6 text-center space-y-3 shadow-xs">
          <AlertCircle className="h-8 w-8 text-red-600 mx-auto" />
          <h1 className="font-heading font-bold text-lg text-zinc-900">Enlace de resultados no disponible</h1>
          <p className="text-xs sm:text-sm text-zinc-600">
            {error || "El enlace expiró o fue desactivado por el coordinador del estudio."}
          </p>
        </div>
      </div>
    );
  }

  const { study, approvedExperts, collective } = data;
  const maxPct = collective && collective.ranking.length > 0 ? Math.max(1, collective.ranking[0].percent) : 1;

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Barra superior privada de solo lectura */}
      <header className="bg-white border-b border-zinc-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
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
                Portal de Entrega de Resultados • PAJ / AHP
              </div>
            </div>
          </div>
          <span className="font-mono text-[11px] font-semibold px-2.5 py-1 rounded bg-zinc-900 text-gold-400 shrink-0">
            {study.code}
          </span>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* Cabecera del estudio */}
        <div className="bg-zinc-900 text-white rounded-2xl p-6 sm:p-7 border border-zinc-800 space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-gold-400">
            <ShieldCheck className="h-4 w-4" />
            <span>Paquete Oficial de Resultados y Trazabilidad • Solo Lectura</span>
          </div>
          <h1 className="font-heading font-bold text-xl sm:text-2xl leading-snug">{study.title}</h1>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-zinc-300 pt-2 border-t border-zinc-800">
            <span>
              Entidad responsable: <strong className="text-white">{study.clientOrganization}</strong>
            </span>
            <span>
              Coordinador: <strong className="text-white">{study.responsiblePerson}</strong> ({study.responsibleRole})
            </span>
            <span>
              Criterios: <strong className="text-white">{study.criteriaCount}</strong> • Expertos aprobados:{" "}
              <strong className="text-white">
                {approvedExperts.length} / {study.totalExpertsCount}
              </strong>
            </span>
          </div>
        </div>

        {/* Centro de Descargas */}
        <div className="bg-white border-2 border-zinc-900 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-heading font-bold text-lg text-zinc-900">
                Descarga Directa de Informes y Bases de Datos
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600 mt-0.5">
                Descargue todos los entregables en un solo archivo comprimido <strong>.zip</strong> o seleccione cada formato individualmente.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleDownload("zip")}
              disabled={downloadingFormat === "zip"}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gold-500 text-zinc-950 font-bold text-sm hover:bg-gold-400 transition-colors shrink-0 shadow-xs disabled:opacity-60"
            >
              {downloadingFormat === "zip" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Archive className="h-4 w-4" />
              )}
              Descargar Paquete Completo (.zip)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={() => handleDownload("pdf")}
              className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg bg-zinc-900 text-white font-semibold text-xs hover:bg-zinc-800 transition-colors"
            >
              <FileText className="h-4 w-4 text-gold-400" /> Informe PDF (+HVs)
            </button>
            <button
              type="button"
              onClick={() => handleDownload("docx")}
              className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg border border-zinc-300 bg-white text-zinc-900 font-semibold text-xs hover:bg-slate-50 transition-colors"
            >
              <FileText className="h-4 w-4 text-blue-700" /> Word Editable (.docx)
            </button>
            <button
              type="button"
              onClick={() => handleDownload("xlsx")}
              className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg border border-zinc-300 bg-white text-zinc-900 font-semibold text-xs hover:bg-slate-50 transition-colors"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" /> Excel 8 Hojas (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => handleDownload("csv")}
              className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg border border-zinc-300 bg-white text-zinc-900 font-semibold text-xs hover:bg-slate-50 transition-colors"
            >
              <Download className="h-4 w-4 text-zinc-700" /> CSV (BD / SIG)
            </button>
            <button
              type="button"
              onClick={() => handleDownload("json")}
              className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg border border-zinc-300 bg-white text-zinc-900 font-semibold text-xs hover:bg-slate-50 transition-colors"
            >
              <Download className="h-4 w-4 text-zinc-700" /> JSON Completo
            </button>
          </div>
          {downloadingFormat && (
            <p className="text-xs text-emerald-700 font-medium">
              Preparando descarga ({downloadingFormat.toUpperCase()})… si el estudio incluye hojas de vida PDF puede tomar unos segundos.
            </p>
          )}
        </div>

        {/* Resumen Ejecutivo de Resultados Colectivos */}
        {collective ? (
          <div className="grid lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-heading font-bold text-base text-zinc-900">
                  Pesos Subjetivos Definitivos — w(PAJ)
                </h3>
                <span className="text-xs font-mono text-zinc-500">
                  Agregación AIJ ({study.expertWeightMode === "equal" ? "igualitaria" : "ponderada"})
                </span>
              </div>

              <div className="space-y-3">
                {collective.ranking.map((item) => (
                  <div key={item.criterionId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="font-medium text-zinc-900">
                        <span className="font-mono text-xs text-zinc-500 mr-1.5">#{item.rank}</span>
                        <span className="font-mono font-bold mr-1.5">{item.symbol}</span>
                        {item.name}
                      </span>
                      <span className="font-mono font-bold text-zinc-900">
                        {item.percent.toFixed(2)}%{" "}
                        <span className="text-zinc-400 font-normal text-xs">({item.weight.toFixed(4)})</span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gold-500 rounded-full"
                        style={{ width: `${(item.percent / maxPct) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div
                className={`rounded-xl border-2 p-5 space-y-3 ${
                  collective.isConsistent ? "border-emerald-300 bg-emerald-50/70" : "border-amber-300 bg-amber-50/70"
                }`}
              >
                <div className="flex items-center gap-2 font-heading font-bold text-sm text-zinc-900">
                  <CheckCircle2
                    className={`h-5 w-5 ${collective.isConsistent ? "text-emerald-600" : "text-amber-600"}`}
                  />
                  <span>Consistencia Colectiva (Saaty)</span>
                </div>
                <div
                  className={`rounded-lg p-3 text-center font-mono text-white ${
                    collective.isConsistent ? "bg-emerald-700" : "bg-amber-700"
                  }`}
                >
                  <div className="text-[10px] uppercase tracking-wider opacity-85">Razón CR Colectiva</div>
                  <div className="text-2xl font-bold">{(collective.cr * 100).toFixed(4)}%</div>
                  <div className="text-[11px]">{collective.isConsistent ? "ACEPTABLE (≤ 10%)" : "REVISAR (> 10%)"}</div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white rounded p-2 border border-zinc-200">
                    <div className="text-zinc-500">λmax (G)</div>
                    <div className="font-mono font-bold text-zinc-900">{collective.lambdaMax.toFixed(4)}</div>
                  </div>
                  <div className="bg-white rounded p-2 border border-zinc-200">
                    <div className="text-zinc-500">CI (G)</div>
                    <div className="font-mono font-bold text-zinc-900">{collective.ci.toFixed(4)}</div>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-2.5 shadow-xs">
                <div className="flex items-center gap-2 font-heading font-bold text-sm text-zinc-900">
                  <Users className="h-4 w-4 text-gold-600" />
                  <span>Panel Evaluador Aprobado ({approvedExperts.length})</span>
                </div>
                <div className="space-y-1.5 text-xs">
                  {approvedExperts.map((exp) => (
                    <div
                      key={exp.code}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-zinc-100 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 truncate">
                          <span className="font-mono text-gold-600 mr-1">{exp.code}</span>
                          {exp.name}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate">{exp.specialty}</div>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded shrink-0">
                        CR {(exp.cr * 100).toFixed(2)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-zinc-200 rounded-xl p-6 text-center text-sm text-zinc-600">
            Este estudio aún no registra expertos aprobados, pero puede descargar los entregables preliminares arriba.
          </div>
        )}

        {/* Pie legal de plataforma */}
        <footer className="text-center text-[11px] text-zinc-500 pt-2">
          Plataforma PAJ / AHP — Software propiedad intelectual de <strong>ACUMEN INGENIERÍA S.A.S.</strong> • Los informes no llevan firma de ACUMEN; la responsabilidad técnica del estudio corresponde a {study.clientOrganization}.
        </footer>
      </div>
    </div>
  );
}
