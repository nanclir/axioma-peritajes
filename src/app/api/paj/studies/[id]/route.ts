import { NextResponse } from "next/server";
import { requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { estimateInterviewMinutes, evaluateCollectiveAhp, evaluateIndividualAhp } from "@/lib/paj/math";
import { StudyRecord } from "@/lib/paj/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) {
      return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });
    }
    const collective = evaluateCollectiveAhp(study.criteria, study.experts, study.expertWeightMode);
    return NextResponse.json({ mode: repo.mode, study, collective });
  } catch (err) {
    console.error("GET /api/paj/studies/[id] error:", err);
    return NextResponse.json({ error: "Error al cargar el estudio." }, { status: 500 });
  }
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const repo = await getPajRepository();
    const existing = await repo.getStudy(id);
    if (!existing) {
      return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });
    }

    const body = (await req.json()) as Partial<StudyRecord>;
    const now = new Date().toISOString();

    const nextCriteria = Array.isArray(body.criteria) && body.criteria.length >= 2 ? body.criteria : existing.criteria;
    const nextWeightMode = body.expertWeightMode || existing.expertWeightMode;

    // Recalcular resultados individuales si cambiaron criterios
    const nextExperts = (body.experts ?? existing.experts).map((exp) => {
      if (Object.keys(exp.judgments || {}).length > 0 && exp.individualResult) {
        const recalculated = evaluateIndividualAhp(nextCriteria, exp.judgments);
        return { ...exp, individualResult: recalculated };
      }
      return exp;
    });

    const updated: StudyRecord = {
      ...existing,
      title: body.title !== undefined ? body.title.trim() : existing.title,
      code: body.code !== undefined ? body.code.trim() : existing.code,
      clientOrganization:
        body.clientOrganization !== undefined ? body.clientOrganization.trim() : existing.clientOrganization,
      responsiblePerson:
        body.responsiblePerson !== undefined ? body.responsiblePerson.trim() : existing.responsiblePerson,
      responsibleRole: body.responsibleRole !== undefined ? body.responsibleRole.trim() : existing.responsibleRole,
      problemDescription:
        body.problemDescription !== undefined ? body.problemDescription : existing.problemDescription,
      methodologyContext:
        body.methodologyContext !== undefined ? body.methodologyContext : existing.methodologyContext,
      studyAreaContext: body.studyAreaContext !== undefined ? body.studyAreaContext : existing.studyAreaContext,
      deadlineIso: body.deadlineIso !== undefined ? body.deadlineIso : existing.deadlineIso,
      estimatedMinutes: estimateInterviewMinutes(nextCriteria.length),
      expertWeightMode: nextWeightMode,
      showExpertWeightToExpert:
        body.showExpertWeightToExpert !== undefined
          ? body.showExpertWeightToExpert
          : existing.showExpertWeightToExpert,
      videoUrl: body.videoUrl !== undefined ? body.videoUrl : existing.videoUrl,
      criteria: nextCriteria,
      experts: nextExperts,
      auditLog: [
        ...existing.auditLog,
        {
          timestamp: now,
          actor: "admin",
          action: "Actualización de configuración del estudio",
          details: `Criterios: ${nextCriteria.length} | Modo ponderación: ${nextWeightMode}`,
        },
      ],
      updatedAt: now,
    };

    await repo.saveStudy(updated);
    const collective = evaluateCollectiveAhp(updated.criteria, updated.experts, updated.expertWeightMode);
    return NextResponse.json({ study: updated, collective });
  } catch (err) {
    console.error("PUT /api/paj/studies/[id] error:", err);
    return NextResponse.json({ error: "Error al actualizar el estudio." }, { status: 500 });
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const repo = await getPajRepository();
    await repo.deleteStudy(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/paj/studies/[id] error:", err);
    return NextResponse.json({ error: "Error al eliminar el estudio." }, { status: 500 });
  }
}
