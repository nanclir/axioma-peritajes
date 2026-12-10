"use client";

import { useEffect, useState } from "react";
import {
  describePairwiseReading,
  formatReciprocalLabel,
  parseFractionInput,
  SAATY_FRACTION_OPTIONS,
  SAATY_INTEGER_OPTIONS,
} from "@/lib/paj/math";
import { Criterion } from "@/lib/paj/types";

interface FractionSelectorProps {
  rowCriterion: Criterion;
  colCriterion: Criterion;
  rowIndex: number;
  colIndex: number;
  valueLabel?: string;
  numericValue?: number;
  disabled?: boolean;
  onChange: (label: string, numericValue: number) => void;
}

export default function FractionSelector({
  rowCriterion,
  colCriterion,
  rowIndex,
  colIndex,
  valueLabel,
  numericValue,
  disabled = false,
  onChange,
}: FractionSelectorProps) {
  const [customText, setCustomText] = useState(valueLabel || "");
  const [inputError, setInputError] = useState<string | null>(null);

  useEffect(() => {
    setCustomText(valueLabel || "");
    setInputError(null);
  }, [valueLabel, rowCriterion.id, colCriterion.id]);

  const handleSelectOption = (label: string, val: number) => {
    if (disabled) return;
    setCustomText(label);
    setInputError(null);
    onChange(label, val);
  };

  const handleCustomInput = (raw: string) => {
    setCustomText(raw);
    if (!raw.trim()) {
      setInputError(null);
      return;
    }
    const parsed = parseFractionInput(raw);
    if (!parsed.valid) {
      setInputError(parsed.error || "Valor fuera de escala (1/9 a 9).");
      return;
    }
    setInputError(null);
    onChange(parsed.label, parsed.value);
  };

  const hasValue = Boolean(valueLabel && numericValue && numericValue > 0);

  return (
    <div className="space-y-4">
      <div className="text-xs sm:text-sm text-zinc-700 bg-slate-50 border border-zinc-200 rounded-lg p-3">
        <span className="font-mono font-semibold text-zinc-900">
          a({rowIndex + 1},{colIndex + 1}) = {rowCriterion.symbol} / {colCriterion.symbol}
        </span>{" "}
        — Asigne un entero (<span className="font-mono font-semibold">2 a 9</span>) si{" "}
        <strong className="text-zinc-900">{rowCriterion.name}</strong> es más importante,{" "}
        <span className="font-mono font-semibold">1</span> si son iguales, o una{" "}
        <strong className="text-zinc-900">fracción (<span className="font-mono">1/2 a 1/9</span>)</strong> si{" "}
        <strong className="text-zinc-900">{colCriterion.name}</strong> es más importante.
      </div>

      {/* Grupo 1: Fracciones (Columna > Fila) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
            Fracciones ({colCriterion.symbol} más importante que {rowCriterion.symbol})
          </span>
          <span className="text-[11px] text-zinc-500 font-mono">1/9 … 1/2</span>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {SAATY_FRACTION_OPTIONS.map((opt) => {
            const active = valueLabel === opt.label;
            return (
              <button
                key={opt.label}
                type="button"
                disabled={disabled}
                onClick={() => handleSelectOption(opt.label, opt.value)}
                title={opt.shortMeaning}
                aria-pressed={active}
                className={`min-h-[44px] rounded-md border font-mono text-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 ${
                  active
                    ? "bg-zinc-900 text-gold-400 border-zinc-900 shadow-sm ring-2 ring-gold-500/40"
                    : "bg-white text-zinc-800 border-zinc-300 hover:border-zinc-900 hover:bg-slate-50"
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Grupo 2: Igualdad y Enteros (Fila >= Columna) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
            Igualdad y enteros ({rowCriterion.symbol} igual o más importante que {colCriterion.symbol})
          </span>
          <span className="text-[11px] text-zinc-500 font-mono">1 … 9</span>
        </div>
        <div className="grid grid-cols-5 sm:grid-cols-9 gap-2">
          {SAATY_INTEGER_OPTIONS.map((opt) => {
            const active = valueLabel === opt.label;
            return (
              <button
                key={opt.label}
                type="button"
                disabled={disabled}
                onClick={() => handleSelectOption(opt.label, opt.value)}
                title={opt.shortMeaning}
                aria-pressed={active}
                className={`min-h-[44px] rounded-md border font-mono text-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 ${
                  active
                    ? "bg-zinc-900 text-gold-400 border-zinc-900 shadow-sm ring-2 ring-gold-500/40"
                    : opt.label === "1"
                    ? "bg-amber-50/60 text-zinc-900 border-amber-300 hover:border-zinc-900"
                    : "bg-white text-zinc-800 border-zinc-300 hover:border-zinc-900 hover:bg-slate-50"
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Entrada directa opcional de fracción o entero */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
        <label
          htmlFor={`frac-input-${rowCriterion.id}-${colCriterion.id}`}
          className="text-xs font-medium text-zinc-600 shrink-0"
        >
          O digite la fracción / entero directamente:
        </label>
        <div className="flex items-center gap-2 flex-1 max-w-xs">
          <input
            id={`frac-input-${rowCriterion.id}-${colCriterion.id}`}
            type="text"
            inputMode="text"
            disabled={disabled}
            value={customText}
            onChange={(e) => handleCustomInput(e.target.value)}
            placeholder="Ej: 1/3, 1, 5"
            className="w-full min-h-[40px] px-3 py-1.5 rounded-md border border-zinc-300 font-mono text-sm text-zinc-900 bg-white focus:border-zinc-900 focus:outline-none disabled:bg-zinc-100"
          />
        </div>
        {inputError && <span className="text-xs text-red-600 font-medium">{inputError}</span>}
      </div>

      {/* Lectura verbal en vivo + vista de matriz */}
      {hasValue && numericValue ? (
        <div className="rounded-lg border-l-4 border-gold-500 bg-zinc-900 text-white p-3.5 space-y-1.5">
          <p className="text-xs sm:text-sm leading-relaxed">
            <span className="text-gold-400 font-semibold">Interpretación: </span>
            {describePairwiseReading(rowCriterion.name, colCriterion.name, numericValue, valueLabel!)}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-zinc-300 pt-1 border-t border-zinc-700/80">
            <span>
              Matriz a({rowIndex + 1},{colIndex + 1}) = <strong className="text-white">{valueLabel}</strong> ({numericValue.toFixed(4)})
            </span>
            <span>
              Recíproco automático a({colIndex + 1},{rowIndex + 1}) ={" "}
              <strong className="text-gold-400">{formatReciprocalLabel(numericValue)}</strong>
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-zinc-300 bg-slate-50 px-3.5 py-2.5 text-xs text-zinc-500">
          Seleccione una fracción (<span className="font-mono">1/9</span> a <span className="font-mono">1/2</span>) o un entero (<span className="font-mono">1</span> a <span className="font-mono">9</span>) para registrar su juicio en este par.
        </div>
      )}
    </div>
  );
}
