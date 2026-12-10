import { NextResponse } from "next/server";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { buildStudyExportResponse, normalizeExportFormat } from "@/lib/paj/reports/exportBundle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request, context: { params: Promise<{ shareToken: string }> }) {
  try {
    const { shareToken } = await context.params;
    const url = new URL(req.url);
    const format = normalizeExportFormat(url.searchParams.get("format"));
    if (!format) {
      return NextResponse.json({ error: "Formato no soportado. Use pdf, docx, xlsx, csv, json o zip." }, { status: 400 });
    }

    const repo = await getPajRepository();
    const study = await repo.findStudyByShareToken(shareToken);
    if (!study) {
      return NextResponse.json(
        { error: "Enlace de descarga inválido o desactivado por el coordinador del estudio." },
        { status: 404 }
      );
    }

    return await buildStudyExportResponse(study, format, repo);
  } catch (err) {
    console.error("GET public results download error:", err);
    return NextResponse.json({ error: "Error al generar el archivo solicitado." }, { status: 500 });
  }
}
