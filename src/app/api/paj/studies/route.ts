import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";
import {
  ACUIFEROS_7_CRITERIA,
  ACUIFEROS_DEFAULT_METHODOLOGY,
  ACUIFEROS_DEFAULT_PROBLEM,
  buildDemoAcuiferosStudy,
} from "@/lib/paj/templates";
import { estimateInterviewMinutes, evaluateCollectiveAhp } from "@/lib/paj/math";
import { StudyRecord } from "@/lib/paj/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const repo = await getPajRepository();
    const studies = await repo.listStudies();
    const summaries = studies.map((s) => {
      const collective = evaluateCollectiveAhp(s.criteria, s.experts, s.expertWeightMode);
      return {
        ...s,
        collectiveSummary: collective
          ? {
              approvedExpertCount: collective.approvedExpertCount,
              cr: collective.cr,
              isConsistent: collective.isConsistent,
              topCriterion: collective.ranking[0] || null,
            }
          : null,
      };
    });
    return NextResponse.json({ mode: repo.mode, studies: summaries });
  } catch (err) {
    console.error("GET /api/paj/studies error:", err);
    return NextResponse.json({ error: "Error al listar los estudios." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = requireAdminOr401(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const mode: "acuiferos_guia" | "acuiferos_demo_5" | "general" = body.mode || "acuiferos_guia";
    const repo = await getPajRepository();

    const now = new Date();
    const id = `est-${crypto.randomBytes(4).toString("hex")}`;
    const year = now.getFullYear();
    const code = (body.code || `PAJ-${year}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`).trim();

    if (mode === "acuiferos_demo_5") {
      const demo = buildDemoAcuiferosStudy(id, code);
      if (body.title) demo.title = String(body.title).trim();
      if (body.clientOrganization) demo.clientOrganization = String(body.clientOrganization).trim();
      if (body.responsiblePerson) demo.responsiblePerson = String(body.responsiblePerson).trim();
      if (body.responsibleRole) demo.responsibleRole = String(body.responsibleRole).trim();
      await repo.saveStudy(demo);
      return NextResponse.json({ study: demo }, { status: 201 });
    }

    const isAcuiferos = mode === "acuiferos_guia";
    const criteria = isAcuiferos
      ? ACUIFEROS_7_CRITERIA.map((c) => ({ ...c }))
      : [
          {
            id: "X1",
            symbol: "X1",
            name: "Criterio 1",
            unitOrScale: "Escala definida por el estudio",
            direction: "higher_better" as const,
            shortDescription: "Descripción breve del criterio 1.",
            pedagogicalDetail: "Detalle pedagógico para orientar al experto durante la valoración del criterio 1.",
          },
          {
            id: "X2",
            symbol: "X2",
            name: "Criterio 2",
            unitOrScale: "Escala definida por el estudio",
            direction: "higher_better" as const,
            shortDescription: "Descripción breve del criterio 2.",
            pedagogicalDetail: "Detalle pedagógico para orientar al experto durante la valoración del criterio 2.",
          },
          {
            id: "X3",
            symbol: "X3",
            name: "Criterio 3",
            unitOrScale: "Escala definida por el estudio",
            direction: "higher_better" as const,
            shortDescription: "Descripción breve del criterio 3.",
            pedagogicalDetail: "Detalle pedagógico para orientar al experto durante la valoración del criterio 3.",
          },
        ];

    const deadlineDays = Number(body.deadlineDays) > 0 ? Number(body.deadlineDays) : 7;
    const deadlineIso = body.deadlineIso
      ? new Date(body.deadlineIso).toISOString()
      : new Date(now.getTime() + deadlineDays * 24 * 60 * 60 * 1000).toISOString();

    const study: StudyRecord = {
      id,
      code,
      title:
        (body.title || "").trim() ||
        (isAcuiferos
          ? "Identificación de Zonas Potenciales de Recarga de Acuíferos (PAJ/AHP)"
          : "Nuevo Estudio Multicriterio PAJ / AHP"),
      clientOrganization: (body.clientOrganization || "").trim() || "Entidad / Organización Usuaria del Software",
      responsiblePerson: (body.responsiblePerson || "").trim() || "Coordinador del Estudio",
      responsibleRole: (body.responsibleRole || "").trim() || "Responsable Técnico",
      templateId: isAcuiferos ? "acuiferos_guia" : "general",
      problemDescription:
        (body.problemDescription || "").trim() ||
        (isAcuiferos
          ? ACUIFEROS_DEFAULT_PROBLEM
          : "Describa aquí el problema de decisión multicriterio y el objetivo de la ponderación de criterios."),
      methodologyContext:
        (body.methodologyContext || "").trim() ||
        (isAcuiferos
          ? ACUIFEROS_DEFAULT_METHODOLOGY
          : "Aplicación del Proceso Analítico Jerárquico (PAJ/AHP) de T.L. Saaty mediante comparación por pares en escala 1/9 a 9, cálculo exacto por vector propio principal, validación de consistencia CR ≤ 0.10 e integración colectiva AIJ por media geométrica."),
      studyAreaContext: (body.studyAreaContext || "").trim(),
      deadlineIso,
      estimatedMinutes: estimateInterviewMinutes(criteria.length),
      expertWeightMode: "equal",
      showExpertWeightToExpert: true,
      videoUrl: "/paj/tutorial-paj-ahp.mp4",
      criteria,
      experts: [],
      auditLog: [
        {
          timestamp: now.toISOString(),
          actor: "admin",
          action: "Estudio creado",
          details: `Plantilla: ${mode} | Criterios iniciales: ${criteria.length}`,
        },
      ],
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    await repo.saveStudy(study);
    return NextResponse.json({ study }, { status: 201 });
  } catch (err) {
    console.error("POST /api/paj/studies error:", err);
    return NextResponse.json({ error: "No fue posible crear el estudio." }, { status: 500 });
  }
}
