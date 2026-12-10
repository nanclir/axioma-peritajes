import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;

  try {
    const { id } = await context.params;
    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const action: "enable" | "disable" | "regenerate" = body.action || "enable";
    const now = new Date().toISOString();

    if (action === "disable") {
      study.resultsShareEnabled = false;
      study.resultsShareUpdatedAt = now;
      study.auditLog.push({
        timestamp: now,
        actor: "admin",
        action: "Enlace compartible de resultados desactivado",
      });
    } else if (action === "regenerate") {
      study.resultsShareToken = crypto.randomBytes(14).toString("hex");
      study.resultsShareEnabled = true;
      study.resultsShareUpdatedAt = now;
      study.auditLog.push({
        timestamp: now,
        actor: "admin",
        action: "Enlace compartible de resultados regenerado (enlace anterior revocado)",
      });
    } else {
      if (!study.resultsShareToken) {
        study.resultsShareToken = crypto.randomBytes(14).toString("hex");
      }
      study.resultsShareEnabled = true;
      study.resultsShareUpdatedAt = now;
      study.auditLog.push({
        timestamp: now,
        actor: "admin",
        action: "Enlace compartible de resultados habilitado",
      });
    }

    study.updatedAt = now;
    await repo.saveStudy(study);

    return NextResponse.json({
      resultsShareToken: study.resultsShareToken || null,
      resultsShareEnabled: Boolean(study.resultsShareEnabled),
      resultsShareUpdatedAt: study.resultsShareUpdatedAt,
      study,
    });
  } catch (err) {
    console.error("POST share error:", err);
    return NextResponse.json({ error: "Error al gestionar el enlace compartible." }, { status: 500 });
  }
}
