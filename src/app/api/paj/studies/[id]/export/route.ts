import { NextResponse } from "next/server";
import { requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { evaluateCollectiveAhp } from "@/lib/paj/math";
import { generateFullPdfReport } from "@/lib/paj/reports/pdfGenerator";
import { generateDocxReport } from "@/lib/paj/reports/docxGenerator";
import { generateCsvTidyExport, generateExcelReport, generateJsonExport } from "@/lib/paj/reports/excelGenerator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const format = (url.searchParams.get("format") || "pdf").toLowerCase();

    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });

    const collective = evaluateCollectiveAhp(study.criteria, study.experts, study.expertWeightMode);
    const safeCode = study.code.replace(/[^a-zA-Z0-9_-]/g, "_");

    if (format === "pdf") {
      const pdfBuf = await generateFullPdfReport(study, collective, repo);
      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="Informe_PAJ_AHP_${safeCode}.pdf"`,
        },
      });
    }

    if (format === "docx" || format === "word") {
      const docxBuf = await generateDocxReport(study, collective, repo);
      return new NextResponse(new Uint8Array(docxBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="Informe_PAJ_AHP_${safeCode}.docx"`,
        },
      });
    }

    if (format === "xlsx" || format === "excel") {
      const xlsxBuf = await generateExcelReport(study, collective);
      return new NextResponse(new Uint8Array(xlsxBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Datos_PAJ_AHP_${safeCode}.xlsx"`,
        },
      });
    }

    if (format === "csv") {
      const csv = generateCsvTidyExport(study, collective);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="Base_Plana_PAJ_AHP_${safeCode}.csv"`,
        },
      });
    }

    if (format === "json") {
      const jsonStr = generateJsonExport(study, collective);
      return new NextResponse(jsonStr, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="Estudio_PAJ_AHP_${safeCode}.json"`,
        },
      });
    }

    return NextResponse.json({ error: "Formato no soportado. Use pdf, docx, xlsx, csv o json." }, { status: 400 });
  } catch (err) {
    console.error("GET export error:", err);
    return NextResponse.json({ error: "Error al generar el entregable solicitado." }, { status: 500 });
  }
}
