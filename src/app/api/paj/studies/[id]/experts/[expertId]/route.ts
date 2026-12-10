import { NextResponse } from "next/server";
import { requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { evaluateCollectiveAhp } from "@/lib/paj/math";
import { buildFallbackCvSummary, generateCvRelevanceSummary } from "@/lib/paj/cvSummarizer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function PUT(req: Request, context: { params: Promise<{ id: string; expertId: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id, expertId } = await context.params;
    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });

    const idx = study.experts.findIndex((e) => e.id === expertId);
    if (idx === -1) return NextResponse.json({ error: "Experto no encontrado." }, { status: 404 });

    const body = await req.json();
    const now = new Date().toISOString();
    const cur = study.experts[idx];

    study.experts[idx] = {
      ...cur,
      code: body.code !== undefined ? String(body.code).trim() : cur.code,
      name: body.name !== undefined ? String(body.name).trim() : cur.name,
      email: body.email !== undefined ? String(body.email).trim() : cur.email,
      specialty: body.specialty !== undefined ? String(body.specialty).trim() : cur.specialty,
      expectedFocus: body.expectedFocus !== undefined ? String(body.expectedFocus).trim() : cur.expectedFocus,
      weightPercent: body.weightPercent !== undefined ? Number(body.weightPercent) : cur.weightPercent,
      deadlineOverride: body.deadlineOverride !== undefined ? body.deadlineOverride : cur.deadlineOverride,
      profile: body.profile ? { ...cur.profile, ...body.profile } : cur.profile,
      ...(body.cvRelevanceSummary !== undefined
        ? {
            cvRelevanceSummary: String(body.cvRelevanceSummary).trim(),
            cvSummarySource: "manual" as const,
            cvSummaryGeneratedAt: now,
          }
        : {}),
    };

    let summaryDiagnostic: string | undefined;
    if (body.regenerateCvSummary) {
      let summaryResult;
      if (cur.cvStoragePath) {
        const cvFile = await repo.getBinaryFile(cur.cvStoragePath);
        if (cvFile && cvFile.buffer.length > 0) {
          summaryResult = await generateCvRelevanceSummary({
            pdfBuffer: cvFile.buffer,
            study,
            expert: study.experts[idx],
          });
        }
      }
      if (!summaryResult) {
        summaryResult = {
          summary: buildFallbackCvSummary(study, study.experts[idx]),
          source: "fallback" as const,
          generatedAt: now,
          diagnostic: "No se encontró el archivo PDF en el almacenamiento.",
        };
      }
      summaryDiagnostic = summaryResult.diagnostic;
      study.experts[idx].cvRelevanceSummary = summaryResult.summary;
      study.experts[idx].cvSummarySource = summaryResult.source;
      study.experts[idx].cvSummaryGeneratedAt = summaryResult.generatedAt;
      study.auditLog.push({
        timestamp: now,
        actor: "admin",
        action: `Resumen de hoja de vida regenerado (${cur.code})`,
        details: summaryResult.source === "gemini" ? "Generado con Gemini IA" : "Generado desde ficha/respaldo",
      });
    } else if (body.extendHours && Number(body.extendHours) > 0) {
      const baseDate = new Date(
        Math.max(Date.now(), new Date(cur.deadlineOverride || study.deadlineIso).getTime())
      );
      const extended = new Date(baseDate.getTime() + Number(body.extendHours) * 60 * 60 * 1000).toISOString();
      study.experts[idx].deadlineOverride = extended;
      study.auditLog.push({
        timestamp: now,
        actor: "admin",
        action: `Plazo extendido (${cur.code})`,
        details: `+${body.extendHours} h -> nuevo cierre ${extended}`,
      });
    } else if (body.reopenForRevision) {
      study.experts[idx].status = "needs_revision";
      study.auditLog.push({
        timestamp: now,
        actor: "admin",
        action: `Entrevista reabierta para revisión (${cur.code})`,
        details: "Habilitada para ajuste por el experto.",
      });
    }

    study.updatedAt = now;
    await repo.saveStudy(study);
    const collective = evaluateCollectiveAhp(study.criteria, study.experts, study.expertWeightMode);
    return NextResponse.json({ expert: study.experts[idx], study, collective, summaryDiagnostic });
  } catch (err) {
    console.error("PUT expert error:", err);
    return NextResponse.json({ error: "Error al actualizar el experto." }, { status: 500 });
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string; expertId: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id, expertId } = await context.params;
    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });

    const removed = study.experts.find((e) => e.id === expertId);
    study.experts = study.experts.filter((e) => e.id !== expertId);

    if (study.expertWeightMode === "equal" && study.experts.length > 0) {
      const equalPct = Number((100 / study.experts.length).toFixed(2));
      study.experts = study.experts.map((e) => ({ ...e, weightPercent: equalPct }));
    }

    const now = new Date().toISOString();
    study.auditLog.push({
      timestamp: now,
      actor: "admin",
      action: `Experto eliminado (${removed?.code || expertId})`,
    });
    study.updatedAt = now;
    await repo.saveStudy(study);
    const collective = evaluateCollectiveAhp(study.criteria, study.experts, study.expertWeightMode);
    return NextResponse.json({ study, collective });
  } catch (err) {
    console.error("DELETE expert error:", err);
    return NextResponse.json({ error: "Error al eliminar el experto." }, { status: 500 });
  }
}
