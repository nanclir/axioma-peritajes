import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { generateCvRelevanceSummary } from "@/lib/paj/cvSummarizer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_CV_BYTES = 15 * 1024 * 1024; // 15 MB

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

    // Protección estricta Ley 1581/2012: solo administrador autenticado o el propio experto con su token
    if (!isAdmin && (!providedToken || providedToken !== expert.token)) {
      return NextResponse.json({ error: "No autorizado para consultar esta hoja de vida." }, { status: 401 });
    }

    if (!expert.cvStoragePath) {
      return NextResponse.json({ error: "Hoja de vida no encontrada." }, { status: 404 });
    }

    const file = await repo.getBinaryFile(expert.cvStoragePath);
    if (!file) return NextResponse.json({ error: "Archivo no disponible." }, { status: 404 });

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${(expert.cvFileName || `${expert.code}_HV.pdf`).replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("GET CV error:", err);
    return NextResponse.json({ error: "Error al descargar la hoja de vida." }, { status: 500 });
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string; expertId: string }> }) {
  try {
    const { id, expertId } = await context.params;
    const isAdmin = isAdminRequest(req);

    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });

    const idx = study.experts.findIndex((e) => e.id === expertId);
    if (idx === -1) return NextResponse.json({ error: "Experto no encontrado." }, { status: 404 });

    const formData = await req.formData();
    const file = formData.get("file");
    const providedToken = typeof formData.get("token") === "string" ? String(formData.get("token")) : "";

    // Solo puede cargar la hoja de vida el administrador autenticado o el propio experto con su token
    if (!isAdmin && (!providedToken || providedToken !== study.experts[idx].token)) {
      return NextResponse.json({ error: "No autorizado para cargar esta hoja de vida." }, { status: 401 });
    }

    const uploadedBy = isAdmin && formData.get("uploadedBy") !== "expert" ? "admin" : "expert";

    // Si es el experto y ya venció plazo o ya aprobó, bloquear cambios
    if (!isAdmin) {
      const effDeadline = study.experts[idx].deadlineOverride || study.deadlineIso;
      if (study.experts[idx].status === "approved" || Date.now() > new Date(effDeadline).getTime()) {
        return NextResponse.json({ error: "La entrevista está cerrada o ya fue confirmada." }, { status: 403 });
      }
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Debe adjuntar un archivo PDF válido." }, { status: 400 });
    }
    if (file.size > MAX_CV_BYTES) {
      return NextResponse.json({ error: "El archivo PDF supera el límite de 15 MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const isPdf = buffer.subarray(0, 4).toString("utf-8") === "%PDF" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      return NextResponse.json({ error: "Solo se aceptan hojas de vida en formato PDF (.pdf)." }, { status: 400 });
    }

    const storagePath = `estudios/${study.id}/hojas_de_vida/${expertId}.pdf`;
    await repo.saveBinaryFile(storagePath, buffer, "application/pdf");

    const now = new Date().toISOString();
    const updatedExpert = {
      ...study.experts[idx],
      cvFileName: file.name,
      cvStoragePath: storagePath,
      cvUploadedBy: uploadedBy as "admin" | "expert",
      cvUploadedAt: now,
    };

    // Generar automáticamente el resumen de pertinencia de la HV frente al estudio (Gemini IA + respaldo)
    const summaryResult = await generateCvRelevanceSummary({
      pdfBuffer: buffer,
      study,
      expert: updatedExpert,
    });

    study.experts[idx] = {
      ...updatedExpert,
      cvRelevanceSummary: summaryResult.summary,
      cvSummarySource: summaryResult.source,
      cvSummaryGeneratedAt: summaryResult.generatedAt,
    };
    study.auditLog.push({
      timestamp: now,
      actor: uploadedBy === "expert" ? study.experts[idx].code : "admin",
      action: `Hoja de vida PDF cargada (${study.experts[idx].code})`,
      details: `${file.name} (${Math.round(file.size / 1024)} KB) | Resumen pertinencia: ${
        summaryResult.source === "gemini" ? "Gemini IA" : "Automático"
      }`,
    });
    study.updatedAt = now;

    await repo.saveStudy(study);
    return NextResponse.json({
      ok: true,
      cvFileName: file.name,
      cvUploadedAt: now,
      cvUploadedBy: uploadedBy,
      cvRelevanceSummary: summaryResult.summary,
      cvSummarySource: summaryResult.source,
    });
  } catch (err) {
    console.error("POST CV error:", err);
    return NextResponse.json({ error: "Error al cargar la hoja de vida." }, { status: 500 });
  }
}
