"use client";

import { useState } from "react";
import { BookOpen, ChevronDown, ChevronUp, Download, Info, PlayCircle, Scale } from "lucide-react";
import { Criterion } from "@/lib/paj/types";

interface PedagogyModuleProps {
  problemDescription: string;
  methodologyContext: string;
  studyAreaContext?: string;
  videoUrl: string;
  criteria: Criterion[];
}

const SAATY_GUIDE = [
  { val: "1", title: "Igual importancia", desc: "Ambos criterios contribuyen por igual al objetivo." },
  { val: "3  (o 1/3)", title: "Moderada importancia", desc: "La experiencia y el juicio favorecen moderadamente a un criterio sobre el otro." },
  { val: "5  (o 1/5)", title: "Importancia fuerte", desc: "Un criterio es fuertemente más importante que el otro." },
  { val: "7  (o 1/7)", title: "Importancia muy fuerte", desc: "Un criterio presenta una dominancia demostrada en la práctica." },
  { val: "9  (o 1/9)", title: "Importancia extrema", desc: "La evidencia favorece a un criterio en el mayor orden posible." },
  { val: "2, 4, 6, 8 (y 1/2…1/8)", title: "Valores intermedios", desc: "Cuando se requiere un punto de compromiso entre juicios adyacentes." },
];

export default function PedagogyModule({
  problemDescription,
  methodologyContext,
  studyAreaContext,
  videoUrl,
  criteria,
}: PedagogyModuleProps) {
  const [openCriterionId, setOpenCriterionId] = useState<string | null>(criteria[0]?.id || null);

  return (
    <div className="space-y-6">
      {/* Contexto del problema */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-zinc-900 font-heading font-bold text-lg">
            <BookOpen className="h-5 w-5 text-gold-600" />
            <span>Contexto del Estudio y Método PAJ / AHP</span>
          </div>
          <a
            href="/paj/tutorial-paj-ahp-acumen.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md border border-zinc-300 text-zinc-800 hover:bg-zinc-900 hover:text-white transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Tutorial y Diagrama (PDF)
          </a>
        </div>
        <p className="text-sm text-zinc-700 leading-relaxed">{problemDescription}</p>
        {studyAreaContext && (
          <p className="text-xs sm:text-sm text-zinc-600 bg-slate-50 border border-zinc-200 rounded-lg p-3">
            <strong className="text-zinc-900">Área / alcance de evaluación:</strong> {studyAreaContext}
          </p>
        )}
        <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">{methodologyContext}</p>
      </div>

      {/* Video tutorial MP4 + Guía de Escala de Saaty */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-zinc-900 text-white rounded-xl p-5 space-y-3 border border-zinc-800">
          <div className="flex items-center gap-2 font-heading font-bold text-base">
            <PlayCircle className="h-5 w-5 text-gold-400" />
            <span>Video Tutorial — Ejemplo Aplicado PAJ / AHP (MP4)</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Revise este video corto antes de iniciar: explica cómo comparar criterios con enteros y fracciones y cómo interpretar la prueba de consistencia (CR ≤ 10%).
          </p>
          <div className="rounded-lg overflow-hidden bg-black border border-zinc-700 aspect-video">
            <video
              src={videoUrl || "/paj/tutorial-paj-ahp.mp4"}
              controls
              playsInline
              preload="metadata"
              className="w-full h-full object-contain"
            >
              Su navegador no soporta reproducción de video MP4.
            </video>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3 shadow-xs">
          <div className="flex items-center gap-2 font-heading font-bold text-base text-zinc-900">
            <Scale className="h-5 w-5 text-gold-600" />
            <span>Escala Fundamental de Saaty (Enteros y Fracciones)</span>
          </div>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Al comparar <strong className="text-zinc-900">Criterio A / Criterio B</strong>: use enteros (<span className="font-mono font-semibold">2 a 9</span>) cuando A domina a B, <span className="font-mono font-semibold">1</span> si son iguales, y <strong className="text-zinc-900">fracciones (<span className="font-mono">1/2 a 1/9</span>)</strong> cuando B domina a A.
          </p>
          <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg overflow-hidden text-xs">
            {SAATY_GUIDE.map((item) => (
              <div key={item.val} className="p-2.5 flex items-start gap-3 bg-white">
                <span className="font-mono font-bold text-zinc-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded shrink-0 min-w-[78px] text-center">
                  {item.val}
                </span>
                <div>
                  <div className="font-semibold text-zinc-900">{item.title}</div>
                  <div className="text-zinc-600">{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Definiciones detalladas de los criterios */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-3 shadow-xs">
        <div className="flex items-center gap-2 font-heading font-bold text-base text-zinc-900">
          <Info className="h-5 w-5 text-gold-600" />
          <span>Definición de los {criteria.length} Criterios a Valorar</span>
        </div>
        <p className="text-xs text-zinc-600">
          Haga clic en cada criterio para revisar su definición completa, unidad y sentido físico. Podrá consultar estas fichas en cualquier momento durante la entrevista.
        </p>

        <div className="space-y-2">
          {criteria.map((c) => {
            const isOpen = openCriterionId === c.id;
            const isInverse = c.direction === "lower_better";
            return (
              <div key={c.id} className="border border-zinc-200 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenCriterionId(isOpen ? null : c.id)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left bg-slate-50/70 hover:bg-slate-100 transition-colors"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold bg-zinc-900 text-gold-400 px-2 py-0.5 rounded">
                      {c.symbol}
                    </span>
                    <span className="font-semibold text-sm text-zinc-900">{c.name}</span>
                    <span className="text-xs text-zinc-500">({c.unitOrScale})</span>
                    {isInverse && (
                      <span className="text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
                        Sentido inverso (menor = más favorable)
                      </span>
                    )}
                  </div>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 text-zinc-500 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-500 shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-4 py-3 bg-white text-xs sm:text-sm text-zinc-700 space-y-2 border-t border-zinc-200">
                    <p className="font-medium text-zinc-900">{c.shortDescription}</p>
                    <p className="leading-relaxed text-zinc-600">{c.pedagogicalDetail}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
