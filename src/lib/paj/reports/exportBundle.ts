import JSZip from "jszip";
import { NextResponse } from "next/server";
import { StudyRecord } from "../types";
import { evaluateCollectiveAhp } from "../math";
import { PajRepository } from "../storage/repository";
import { ensureExpertCvSummaries } from "../cvSummarizer";
import { generateFullPdfReport } from "./pdfGenerator";
import { generateDocxReport } from "./docxGenerator";
import { generateCsvTidyExport, generateExcelReport, generateJsonExport } from "./excelGenerator";

export type ExportFormat = "pdf" | "docx" | "xlsx" | "csv" | "json" | "zip";

export function normalizeExportFormat(raw: string | null): ExportFormat | null {
  const f = (raw || "pdf").toLowerCase().trim();
  if (f === "pdf") return "pdf";
  if (f === "docx" || f === "word") return "docx";
  if (f === "xlsx" || f === "excel") return "xlsx";
  if (f === "csv") return "csv";
  if (f === "json") return "json";
  if (f === "zip" || f === "all" || f === "bundle") return "zip";
  return null;
}

export async function buildStudyExportResponse(
  study: StudyRecord,
  format: ExportFormat,
  repo: PajRepository
): Promise<NextResponse> {
  // Asegurar que cualquier HV PDF cargada tenga su resumen de pertinencia (Gemini IA / respaldo) antes de emitir informes
  if (format === "pdf" || format === "docx" || format === "zip") {
    await ensureExpertCvSummaries(study, repo);
  }

  const collective = evaluateCollectiveAhp(study.criteria, study.experts, study.expertWeightMode);
  const safeCode = study.code.replace(/[^a-zA-Z0-9_-]/g, "_");

  if (format === "pdf") {
    const pdfBuf = await generateFullPdfReport(study, collective, repo);
    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Informe_PAJ_AHP_${safeCode}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  if (format === "docx") {
    const docxBuf = await generateDocxReport(study, collective, repo);
    return new NextResponse(new Uint8Array(docxBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="Informe_PAJ_AHP_${safeCode}.docx"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  if (format === "xlsx") {
    const xlsxBuf = await generateExcelReport(study, collective);
    return new NextResponse(new Uint8Array(xlsxBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Datos_PAJ_AHP_${safeCode}.xlsx"`,
        "Cache-Control": "private, no-store",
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
        "Cache-Control": "private, no-store",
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
        "Cache-Control": "private, no-store",
      },
    });
  }

  // Formato ZIP: paquete completo con los 5 entregables
  const [pdfBuf, docxBuf, xlsxBuf] = await Promise.all([
    generateFullPdfReport(study, collective, repo),
    generateDocxReport(study, collective, repo),
    generateExcelReport(study, collective),
  ]);
  const csvStr = generateCsvTidyExport(study, collective);
  const jsonStr = generateJsonExport(study, collective);

  const zip = new JSZip();
  const folder = zip.folder(`Paquete_PAJ_AHP_${safeCode}`) || zip;
  folder.file(`01_Informe_PAJ_AHP_${safeCode}.pdf`, pdfBuf);
  folder.file(`02_Informe_Editable_PAJ_AHP_${safeCode}.docx`, docxBuf);
  folder.file(`03_Datos_Matrices_PAJ_AHP_${safeCode}.xlsx`, xlsxBuf);
  folder.file(`04_Base_Plana_SIG_PAJ_AHP_${safeCode}.csv`, csvStr);
  folder.file(`05_Estudio_Completo_PAJ_AHP_${safeCode}.json`, jsonStr);

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return new NextResponse(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="Paquete_Completo_PAJ_AHP_${safeCode}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
