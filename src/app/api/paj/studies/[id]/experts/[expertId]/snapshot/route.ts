import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, context: { params: Promise<{ id: string; expertId: string }> }) {
  try {
    const { id, expertId } = await context.params;
    const url = new URL(req.url);
    const providedToken = url.searchParams.get("token") || "";
    const isAdmin = isAdminRequest(req);

    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });

    const expert = study.experts.find((e) => e.id === expertId);
    if (!expert) return NextResponse.json({ error: "Experto no encontrado." }, { status: 404 });

    if (!isAdmin && (!providedToken || providedToken !== expert.token)) {
      return NextResponse.json({ error: "No autorizado para ver esta evidencia." }, { status: 401 });
    }

    if (!expert.snapshotStoragePath) {
      return NextResponse.json({ error: "Pantallazo de evidencia no disponible." }, { status: 404 });
    }

    const file = await repo.getBinaryFile(expert.snapshotStoragePath);
    if (!file) return NextResponse.json({ error: "Archivo PNG no encontrado." }, { status: 404 });

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("GET snapshot error:", err);
    return NextResponse.json({ error: "Error al recuperar la evidencia visual." }, { status: 500 });
  }
}
