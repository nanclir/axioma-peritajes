import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { evaluateIndividualAhp, getPairsCount, pairKey, parseFractionInput } from "@/lib/paj/math";
import { PairwiseJudgment } from "@/lib/paj/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const repo = await getPajRepository();
    const found = await repo.findStudyByExpertToken(token);
    if (!found) {
      return NextResponse.json({ error: "Enlace de entrevista inválido o estudio no encontrado." }, { status: 404 });
    }

    const { study, expertId } = found;
    const expert = study.experts.find((e) => e.id === expertId)!;
    const effectiveDeadline = expert.deadlineOverride || study.deadlineIso;
    const isExpired = Date.now() > new Date(effectiveDeadline).getTime() && expert.status !== "approved";

    // Devolver solo la información del estudio y de ESTE experto (sin exponer tokens ni datos de otros expertos)
    return NextResponse.json({
      study: {
        id: study.id,
        code: study.code,
        title: study.title,
        clientOrganization: study.clientOrganization,
        problemDescription: study.problemDescription,
        methodologyContext: study.methodologyContext,
        studyAreaContext: study.studyAreaContext,
        deadlineIso: effectiveDeadline,
        estimatedMinutes: study.estimatedMinutes,
        expertWeightMode: study.expertWeightMode,
        showExpertWeightToExpert: study.showExpertWeightToExpert,
        totalExpertsCount: study.experts.length,
        videoUrl: study.videoUrl.startsWith("/api/paj/studies/")
          ? `${study.videoUrl}${study.videoUrl.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`
          : study.videoUrl,
        criteria: study.criteria,
      },
      expert,
      isExpired,
    });
  } catch (err) {
    console.error("GET interview error:", err);
    return NextResponse.json({ error: "Error al cargar la entrevista." }, { status: 500 });
  }
}

export async function PUT(req: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const repo = await getPajRepository();
    const found = await repo.findStudyByExpertToken(token);
    if (!found) {
      return NextResponse.json({ error: "Enlace de entrevista inválido." }, { status: 404 });
    }

    const { study, expertId } = found;
    const idx = study.experts.findIndex((e) => e.id === expertId);
    const expert = study.experts[idx];
    const effectiveDeadline = expert.deadlineOverride || study.deadlineIso;

    if (Date.now() > new Date(effectiveDeadline).getTime() && expert.status !== "approved") {
      return NextResponse.json(
        { error: "El plazo límite para esta entrevista ha vencido. Solicite al coordinador una extensión de plazo." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const action: "autosave" | "submit" = body.action === "submit" ? "submit" : "autosave";
    const now = new Date().toISOString();

    // Validar y normalizar juicios enviados
    const incomingJudgments: Record<string, PairwiseJudgment> = {};
    if (body.judgments && typeof body.judgments === "object") {
      for (const [k, rawJ] of Object.entries(body.judgments as Record<string, PairwiseJudgment>)) {
        const parsed = parseFractionInput(rawJ.fractionLabel || String(rawJ.numericValue));
        if (parsed.valid) {
          incomingJudgments[k] = {
            rowId: rawJ.rowId,
            colId: rawJ.colId,
            fractionLabel: parsed.label,
            numericValue: parsed.value,
            justification: (rawJ.justification || "").slice(0, 600),
            updatedAt: now,
          };
        }
      }
    }

    const mergedJudgments = { ...expert.judgments, ...incomingJudgments };
    const nextProfile = body.profile ? { ...expert.profile, ...body.profile } : expert.profile;
    const nextName = body.name ? String(body.name).trim() : expert.name;
    const pedagogyConfirmedAt = body.pedagogyConfirmed
      ? expert.pedagogyConfirmedAt || now
      : expert.pedagogyConfirmedAt;

    // Evaluar consistencia si ya están completos todos los pares
    const totalPairs = getPairsCount(study.criteria.length);
    let answeredCount = 0;
    for (let i = 0; i < study.criteria.length; i++) {
      for (let j = i + 1; j < study.criteria.length; j++) {
        if (mergedJudgments[pairKey(study.criteria[i].id, study.criteria[j].id)]) {
          answeredCount++;
        }
      }
    }

    const individualResult =
      answeredCount === totalPairs ? evaluateIndividualAhp(study.criteria, mergedJudgments) : undefined;

    if (action === "submit") {
      if (answeredCount < totalPairs || !individualResult) {
        return NextResponse.json(
          { error: `Faltan comparaciones por completar (${answeredCount} de ${totalPairs}).` },
          { status: 400 }
        );
      }

      const nextRounds = (expert.revisionRounds || 0) + 1;

      if (!individualResult.isConsistent) {
        study.experts[idx] = {
          ...expert,
          name: nextName,
          profile: nextProfile,
          pedagogyConfirmedAt,
          judgments: mergedJudgments,
          status: "needs_revision",
          revisionRounds: nextRounds,
          lastSavedAt: now,
          individualResult,
        };
        study.auditLog.push({
          timestamp: now,
          actor: expert.code,
          action: `Intento de envío con CR > 10% (${(individualResult.cr * 100).toFixed(2)}%)`,
          details: `Ronda ${nextRounds}: regresado al Paso 2 para ajuste de consistencia.`,
        });
        study.updatedAt = now;
        await repo.saveStudy(study);

        return NextResponse.json(
          {
            error: `La matriz presenta una Razón de Consistencia CR = ${(individualResult.cr * 100).toFixed(
              2
            )}%, superior al umbral permitido (≤ 10%). Revise los pares señalados y vuelva a intentarlo.`,
            expert: study.experts[idx],
          },
          { status: 422 }
        );
      }

      // Consistencia APROBADA (CR <= 0.10): guardar pantallazo PNG si vino en base64
      let snapshotStoragePath = expert.snapshotStoragePath;
      let snapshotCapturedAt = expert.snapshotCapturedAt;
      if (typeof body.snapshotDataUrl === "string" && body.snapshotDataUrl.startsWith("data:image/png;base64,")) {
        const base64Data = body.snapshotDataUrl.replace(/^data:image\/png;base64,/, "");
        const pngBuffer = Buffer.from(base64Data, "base64");
        if (pngBuffer.length > 0 && pngBuffer.length < 10 * 1024 * 1024) {
          snapshotStoragePath = `estudios/${study.id}/evidencias/${expert.id}_confirmado.png`;
          await repo.saveBinaryFile(snapshotStoragePath, pngBuffer, "image/png");
          snapshotCapturedAt = now;
        }
      }

      const confirmationHash = crypto
        .createHash("sha256")
        .update(`${study.code}|${expert.code}|${JSON.stringify(individualResult.weights)}|${now}`)
        .digest("hex")
        .slice(0, 12)
        .toUpperCase();

      study.experts[idx] = {
        ...expert,
        name: nextName,
        profile: nextProfile,
        pedagogyConfirmedAt: pedagogyConfirmedAt || now,
        judgments: mergedJudgments,
        status: "approved",
        revisionRounds: nextRounds,
        lastSavedAt: now,
        submittedAt: now,
        confirmationHash,
        snapshotStoragePath,
        snapshotCapturedAt,
        individualResult,
      };
      study.auditLog.push({
        timestamp: now,
        actor: expert.code,
        action: `Valoración confirmada y aprobada (CR = ${(individualResult.cr * 100).toFixed(4)}%)`,
        details: `Rondas: ${nextRounds} | Hash: ${confirmationHash} | Evidencia PNG: ${snapshotStoragePath ? "Sí" : "No"}`,
      });
      study.updatedAt = now;
      await repo.saveStudy(study);

      return NextResponse.json({ ok: true, expert: study.experts[idx] });
    }

    // Autosave
    study.experts[idx] = {
      ...expert,
      name: nextName,
      profile: nextProfile,
      pedagogyConfirmedAt,
      judgments: mergedJudgments,
      status: expert.status === "invited" ? "in_progress" : expert.status,
      lastSavedAt: now,
      individualResult,
    };
    study.updatedAt = now;
    await repo.saveStudy(study);

    return NextResponse.json({ ok: true, expert: study.experts[idx] });
  } catch (err) {
    console.error("PUT interview error:", err);
    return NextResponse.json({ error: "Error al guardar la entrevista." }, { status: 500 });
  }
}
