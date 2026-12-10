import { NextResponse } from "next/server";
import { isAdminRequest, requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_VIDEO_BYTES = 40 * 1024 * 1024; // 40 MB

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const isAdmin = isAdminRequest(req);
    const url = new URL(req.url);
    const providedToken = url.searchParams.get("token") || "";

    const repo = await getPajRepository();
    if (!isAdmin) {
      const study = await repo.getStudy(id);
      const validExpert = study?.experts.some((e) => e.token === providedToken);
      if (!validExpert) {
        return NextResponse.json({ error: "No autorizado para reproducir este video." }, { status: 401 });
      }
    }

    const file = await repo.getBinaryFile(`estudios/${id}/videos/tutorial.mp4`);
    if (!file) {
      return NextResponse.json({ error: "Video personalizado no encontrado." }, { status: 404 });
    }
    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.error("GET video error:", err);
    return NextResponse.json({ error: "Error al leer el video." }, { status: 500 });
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Adjunte un video en formato MP4." }, { status: 400 });
    }
    if (file.size > MAX_VIDEO_BYTES) {
      return NextResponse.json({ error: "El video MP4 supera el máximo permitido de 40 MB." }, { status: 400 });
    }
    if (!file.name.toLowerCase().endsWith(".mp4") && file.type !== "video/mp4") {
      return NextResponse.json({ error: "Solo se permite formato de video ligero MP4 (.mp4)." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const storagePath = `estudios/${study.id}/videos/tutorial.mp4`;
    await repo.saveBinaryFile(storagePath, buffer, "video/mp4");

    const now = new Date().toISOString();
    study.videoUrl = `/api/paj/studies/${study.id}/video?v=${Date.now()}`;
    study.customVideoFileName = file.name;
    study.auditLog.push({
      timestamp: now,
      actor: "admin",
      action: "Video tutorial MP4 personalizado cargado",
      details: `${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`,
    });
    study.updatedAt = now;
    await repo.saveStudy(study);

    return NextResponse.json({ ok: true, videoUrl: study.videoUrl, fileName: file.name });
  } catch (err) {
    console.error("POST video error:", err);
    return NextResponse.json({ error: "Error al cargar el video MP4." }, { status: 500 });
  }
}
