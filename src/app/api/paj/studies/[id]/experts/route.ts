import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { evaluateCollectiveAhp } from "@/lib/paj/math";
import { ExpertRecord } from "@/lib/paj/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) {
      return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });
    }

    const body = await req.json();
    const now = new Date().toISOString();
    const nextNum = study.experts.length + 1;
    const code = (body.code || `E${nextNum}`).trim();
    const expertId = `exp-${crypto.randomBytes(4).toString("hex")}`;
    const token = crypto.randomBytes(12).toString("hex");

    const newExpert: ExpertRecord = {
      id: expertId,
      code,
      name: (body.name || `Experto ${nextNum}`).trim(),
      email: (body.email || "").trim(),
      specialty: (body.specialty || "Especialista invitado").trim(),
      expectedFocus: (body.expectedFocus || "").trim(),
      weightPercent: Number(body.weightPercent) > 0 ? Number(body.weightPercent) : 0,
      token,
      status: "invited",
      profile: {
        profession: (body.profession || "").trim(),
        postgraduate: (body.postgraduate || "").trim(),
        yearsExperience: body.yearsExperience ? Number(body.yearsExperience) : undefined,
        organization: (body.organization || "").trim(),
        bioSummary: (body.bioSummary || "").trim(),
      },
      judgments: {},
      revisionRounds: 0,
    };

    study.experts.push(newExpert);

    // Si está en modo igualitario, recalcular automáticamente los porcentajes iguales
    if (study.expertWeightMode === "equal") {
      const equalPct = Number((100 / study.experts.length).toFixed(2));
      study.experts = study.experts.map((e) => ({ ...e, weightPercent: equalPct }));
    }

    study.auditLog.push({
      timestamp: now,
      actor: "admin",
      action: `Experto agregado (${newExpert.code})`,
      details: `${newExpert.name} — ${newExpert.specialty}`,
    });
    study.updatedAt = now;

    await repo.saveStudy(study);
    const collective = evaluateCollectiveAhp(study.criteria, study.experts, study.expertWeightMode);
    return NextResponse.json({ expert: newExpert, study, collective }, { status: 201 });
  } catch (err) {
    console.error("POST /api/paj/studies/[id]/experts error:", err);
    return NextResponse.json({ error: "No fue posible agregar el experto." }, { status: 500 });
  }
}
