"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Lock } from "lucide-react";

interface DeadlineBannerProps {
  deadlineIso: string;
  estimatedMinutes: number;
  pairsCount: number;
  isApproved?: boolean;
  compact?: boolean;
}

function formatBogotaDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function DeadlineBanner({
  deadlineIso,
  estimatedMinutes,
  pairsCount,
  isApproved = false,
  compact = false,
}: DeadlineBannerProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const targetMs = new Date(deadlineIso).getTime();
  const diffMs = targetMs - nowMs;
  const isExpired = diffMs <= 0;
  const isUrgent = !isExpired && diffMs < 24 * 60 * 60 * 1000;

  const totalMinutes = Math.max(0, Math.floor(diffMs / 60_000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  const remainingText = isExpired
    ? "Plazo vencido"
    : days > 0
    ? `${days} día${days === 1 ? "" : "s"} y ${hours} h`
    : hours > 0
    ? `${hours} h y ${mins} min`
    : `${mins} min`;

  if (isApproved) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>Valoración confirmada y aprobada (CR ≤ 10%). Su evidencia quedó registrada.</span>
        </div>
        <span className="text-emerald-700 font-mono text-xs">Cierre del estudio: {formatBogotaDate(deadlineIso)}</span>
      </div>
    );
  }

  if (isExpired) {
    return (
      <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-start sm:items-center gap-2 font-semibold">
          <Lock className="h-4 w-4 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            El plazo límite para esta valoración venció el {formatBogotaDate(deadlineIso)} (hora Colombia). Contacte al coordinador del estudio si requiere una extensión de plazo.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-lg border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm ${
        isUrgent
          ? "border-amber-300 bg-amber-50 text-amber-950"
          : "border-zinc-200 bg-slate-50 text-zinc-800"
      }`}
    >
      <div className="flex items-start sm:items-center gap-2.5">
        {isUrgent ? (
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
        ) : (
          <Clock className="h-4 w-4 text-gold-600 shrink-0 mt-0.5 sm:mt-0" />
        )}
        <div>
          <span className="font-semibold">
            Tiempo restante para terminar: <span className="font-mono">{remainingText}</span>
          </span>
          <span className="block sm:inline sm:ml-2 text-zinc-600">
            (Cierre: {formatBogotaDate(deadlineIso)}, hora Colombia)
          </span>
        </div>
      </div>

      {!compact && (
        <div className="flex items-center gap-2 text-xs text-zinc-600 bg-white border border-zinc-200 rounded-md px-2.5 py-1 self-start sm:self-auto shrink-0">
          <span className="font-medium text-zinc-900">Duración estimada: ~{estimatedMinutes} min</span>
          <span className="text-zinc-400">•</span>
          <span>{pairsCount} pares (autoguardado)</span>
        </div>
      )}
    </div>
  );
}
