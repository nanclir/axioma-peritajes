import { NextResponse } from "next/server";
import { requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { buildStudyExportResponse, normalizeExportFormat } from "@/lib/paj/reports/exportBundle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const format = normalizeExportFormat(url.searchParams.get("format"));
    if (!format) {
      return NextResponse.json({ error: "Formato no soportado. Use pdf, docx, xlsx, csv, json o zip." }, { status: 400 });
    }

    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });

    return await buildStudyExportResponse(study, format, repo);
  } catch (err) {
    console.error("GET export error:", err);
    return NextResponse.json({ error: "Error al generar el entregable solicitado." }, { status: 500 });
  }
}
