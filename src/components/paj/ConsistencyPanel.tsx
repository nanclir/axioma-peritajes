"use client";

import { AlertTriangle, ArrowRight, Check, CheckCircle2, Loader2, Table2 } from "lucide-react";
import { Criterion, IndividualAhpResult } from "@/lib/paj/types";

interface ConsistencyPanelProps {
  criteria: Criterion[];
  result: IndividualAhpResult;
  onJumpToPair?: (pairIndex: number) => void;
  canConfirm?: boolean;
  isApproved?: boolean;
  submitting?: boolean;
  onConfirmSubmit?: () => void;
}

export default function ConsistencyPanel({
  criteria,
  result,
  onJumpToPair,
  canConfirm,
  isApproved,
  submitting,
  onConfirmSubmit,
}: ConsistencyPanelProps) {
  const ranked = criteria
    .map((c, idx) => ({
      criterion: c,
      weight: result.weights[idx] ?? 0,
      percent: (result.weights[idx] ?? 0) * 100,
    }))
    .sort((a, b) => b.percent - a.percent);

  const maxPct = Math.max(1, ...ranked.map((r) => r.percent));

  return (
    <div className="space-y-6">
      {/* Tarjeta principal de Consistencia */}
      <div
        className={`rounded-xl border-2 p-5 ${
          result.isConsistent
            ? "border-emerald-300 bg-emerald-50/70"
            : "border-red-300 bg-red-50/70"
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-start gap-2.5">
            {result.isConsistent ? (
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-6 w-6 text-red-600 shrink-0 mt-0.5" />
            )}
            <div>
              <h3
                className={`font-heading font-bold text-base sm:text-lg ${
                  result.isConsistent ? "text-emerald-950" : "text-red-950"
                }`}
              >
                {result.isConsistent
                  ? "Matriz Consistente — Aprobada (CR ≤ 10%)"
                  : "Inconsistencia Detectada — Revisión Requerida (CR > 10%)"}
              </h3>
              <p className="text-xs sm:text-sm text-zinc-700">
                {result.isConsistent
                  ? "Sus comparaciones por pares son matemáticamente coherentes según el criterio de T.L. Saaty. Revise sus pesos resultantes y confirme su envío."
                  : "Sus juicios superan el umbral máximo de Razón de Consistencia (CR ≤ 0.10). Ajuste los pares con mayor contradicción para poder enviar su valoración."}
              </p>
            </div>
          </div>

          <div
            className={`px-4 py-2 rounded-lg font-mono text-center shrink-0 ${
              result.isConsistent ? "bg-emerald-700 text-white" : "bg-red-700 text-white"
            }`}
          >
            <div className="text-[10px] uppercase tracking-wider opacity-85">Razón CR</div>
            <div className="text-lg font-bold">{(result.cr * 100).toFixed(2)}%</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="bg-white/90 border border-zinc-200 rounded-lg p-2.5">
            <div className="text-zinc-500">Valor propio (λmax)</div>
            <div className="font-mono font-bold text-zinc-900 text-sm">{result.lambdaMax.toFixed(6)}</div>
          </div>
          <div className="bg-white/90 border border-zinc-200 rounded-lg p-2.5">
            <div className="text-zinc-500">Índice CI</div>
            <div className="font-mono font-bold text-zinc-900 text-sm">{result.ci.toFixed(6)}</div>
          </div>
          <div className="bg-white/90 border border-zinc-200 rounded-lg p-2.5">
            <div className="text-zinc-500">Índice Aleatorio (RI)</div>
            <div className="font-mono font-bold text-zinc-900 text-sm">{result.ri.toFixed(2)}</div>
          </div>
          <div className="bg-white/90 border border-zinc-200 rounded-lg p-2.5">
            <div className="text-zinc-500">Umbral Saaty</div>
            <div className="font-mono font-bold text-zinc-900 text-sm">CR ≤ 0.10 (10%)</div>
          </div>
        </div>

        {/* Acción destacada de confirmación visible inmediatamente arriba cuando CR <= 10% */}
        {result.isConsistent && canConfirm && !isApproved && onConfirmSubmit && (
          <div className="mt-4 rounded-xl border-2 border-emerald-500 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="text-xs sm:text-sm text-emerald-950">
              <div className="font-bold">¿Todo listo con sus pesos resultantes?</div>
              <p className="text-zinc-600 text-xs mt-0.5">
                Pulse el botón verde para confirmar y archivar su valoración (se generará automáticamente su comprobante visual PNG), o revise primero el gráfico y la matriz abajo.
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={onConfirmSubmit}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-600 shadow-xs shrink-0 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Confirmar y Guardar Valoración
            </button>
          </div>
        )}

        {/* Diagnóstico guiado cuando CR > 0.10 */}
        {!result.isConsistent && result.topInconsistencies.length > 0 && (
          <div className="mt-4 bg-white border border-red-200 rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wide text-red-800">
              Pares con mayor contradicción lógica detectados ({result.topInconsistencies.length} — guía de revisión)
            </div>
            <div className="space-y-2">
              {result.topInconsistencies.map((item, idx) => (
                <div
                  key={`${item.rowSymbol}-${item.colSymbol}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-md bg-red-50/60 border border-red-100 text-xs"
                >
                  <div>
                    <div className="font-semibold text-zinc-900">
                      <span className="inline-block font-mono text-[11px] bg-red-700 text-white px-1.5 py-0.5 rounded mr-1.5">
                        #{idx + 1}
                      </span>
                      {item.rowSymbol} ({item.rowName}) vs. {item.colSymbol} ({item.colName})
                    </div>
                    <p className="text-zinc-700 mt-0.5">{item.explanation}</p>
                  </div>
                  {onJumpToPair && (
                    <button
                      type="button"
                      onClick={() => onJumpToPair(item.pairIndex)}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-md bg-zinc-900 text-white font-medium hover:bg-zinc-800 shrink-0"
                    >
                      Ajustar este par
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Gráfico de pesos individuales resultantes */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3 shadow-xs">
        <h4 className="font-heading font-bold text-base text-zinc-900">
          Pesos Individuales Resultantes (Vector Propio Principal)
        </h4>
        <p className="text-xs text-zinc-600">
          Verifique si esta jerarquía refleja fielmente su criterio técnico sobre el sistema evaluado:
        </p>
        <div className="space-y-2.5">
          {ranked.map((item, idx) => (
            <div key={item.criterion.id} className="space-y-1">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="font-medium text-zinc-900">
                  <span className="font-mono text-xs text-zinc-500 mr-1.5">#{idx + 1}</span>
                  <span className="font-mono font-bold mr-1.5">{item.criterion.symbol}</span>
                  {item.criterion.name}
                </span>
                <span className="font-mono font-bold text-zinc-900">
                  {item.percent.toFixed(2)}%{" "}
                  <span className="text-zinc-400 font-normal text-xs">({item.weight.toFixed(4)})</span>
                </span>
              </div>
              <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gold-500 rounded-full transition-all duration-300"
                  style={{ width: `${(item.percent / maxPct) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Matriz individual completa n x n */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3 shadow-xs">
        <div className="flex items-center gap-2 font-heading font-bold text-base text-zinc-900">
          <Table2 className="h-4 w-4 text-gold-600" />
          <span>Matriz Individual de Comparación por Pares ({result.n} × {result.n})</span>
        </div>
        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full text-xs border-collapse min-w-[460px]">
            <thead>
              <tr className="bg-zinc-900 text-white">
                <th className="p-2 text-left font-mono">Crit.</th>
                {criteria.map((c) => (
                  <th key={c.id} className="p-2 text-center font-mono">
                    {c.symbol}
                  </th>
                ))}
                <th className="p-2 text-right font-mono text-gold-400">Peso %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {criteria.map((c, i) => (
                <tr key={c.id} className={i % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                  <td className="p-2 font-mono font-bold text-zinc-900 whitespace-nowrap">{c.symbol}</td>
                  {result.fractionMatrix[i].map((cell, j) => (
                    <td
                      key={`${i}-${j}`}
                      className={`p-2 text-center font-mono ${
                        i === j
                          ? "bg-zinc-100 font-bold text-zinc-500"
                          : j > i
                          ? "text-zinc-900 font-semibold"
                          : "text-zinc-500"
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                  <td className="p-2 text-right font-mono font-bold text-zinc-900">
                    {(result.weights[i] * 100).toFixed(2)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
