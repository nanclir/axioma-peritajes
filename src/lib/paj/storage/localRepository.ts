import fs from "node:fs/promises";
import path from "node:path";
import { StudyRecord } from "../types";
import { buildDemoAcuiferosStudy } from "../templates";
import { PajRepository, StoredBinaryFile } from "./repository";

const BASE_DIR = path.join(process.cwd(), ".paj-local-data");
const STUDIES_DIR = path.join(BASE_DIR, "studies");
const FILES_DIR = path.join(BASE_DIR, "files");

async function ensureDirs() {
  await fs.mkdir(STUDIES_DIR, { recursive: true });
  await fs.mkdir(FILES_DIR, { recursive: true });
}

function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "");
}

function safeStoragePath(storagePath: string): string {
  const normalized = path.posix.normalize(storagePath).replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
  return path.join(FILES_DIR, ...normalized.split("/"));
}

function guessContentType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".mp4")) return "video/mp4";
  return "application/octet-stream";
}

export class LocalFilePajRepository implements PajRepository {
  mode: "local" = "local";
  private seeded = false;

  private async ensureSeeded() {
    await ensureDirs();
    if (this.seeded) return;
    const files = await fs.readdir(STUDIES_DIR);
    const jsonFiles = files.filter((f) => f.endsWith(".json"));
    if (jsonFiles.length === 0) {
      // Semilla inicial con el caso demostrativo oficial de la Guía Metodológica (7 criterios, 5 expertos)
      const demo = buildDemoAcuiferosStudy("demo-acuiferos-2026", "PAJ-2026-DEMO");
      await this.saveStudy(demo);
    }
    this.seeded = true;
  }

  async listStudies(): Promise<StudyRecord[]> {
    await this.ensureSeeded();
    const entries = await fs.readdir(STUDIES_DIR);
    const studies: StudyRecord[] = [];
    for (const file of entries) {
      if (!file.endsWith(".json")) continue;
      try {
        const raw = await fs.readFile(path.join(STUDIES_DIR, file), "utf-8");
        studies.push(JSON.parse(raw) as StudyRecord);
      } catch {
        // ignore corrupted file
      }
    }
    studies.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    return studies;
  }

  async getStudy(studyId: string): Promise<StudyRecord | null> {
    await this.ensureSeeded();
    const target = path.join(STUDIES_DIR, `${safeId(studyId)}.json`);
    try {
      const raw = await fs.readFile(target, "utf-8");
      return JSON.parse(raw) as StudyRecord;
    } catch {
      return null;
    }
  }

  async saveStudy(study: StudyRecord): Promise<void> {
    await ensureDirs();
    const target = path.join(STUDIES_DIR, `${safeId(study.id)}.json`);
    await fs.writeFile(target, JSON.stringify(study, null, 2), "utf-8");
  }

  async deleteStudy(studyId: string): Promise<void> {
    await ensureDirs();
    const target = path.join(STUDIES_DIR, `${safeId(studyId)}.json`);
    await fs.rm(target, { force: true });
    const studyFilesDir = path.join(FILES_DIR, "estudios", safeId(studyId));
    await fs.rm(studyFilesDir, { recursive: true, force: true });
  }

  async findStudyByExpertToken(token: string): Promise<{ study: StudyRecord; expertId: string } | null> {
    const studies = await this.listStudies();
    for (const study of studies) {
      const expert = study.experts.find((e) => e.token === token);
      if (expert) {
        return { study, expertId: expert.id };
      }
    }
    return null;
  }

  async findStudyByShareToken(shareToken: string): Promise<StudyRecord | null> {
    if (!shareToken) return null;
    const studies = await this.listStudies();
    return (
      studies.find((s) => Boolean(s.resultsShareEnabled) && s.resultsShareToken === shareToken) || null
    );
  }

  async saveBinaryFile(storagePath: string, buffer: Buffer): Promise<string> {
    await ensureDirs();
    const fullPath = safeStoragePath(storagePath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    return storagePath;
  }

  async getBinaryFile(storagePath: string): Promise<StoredBinaryFile | null> {
    await ensureDirs();
    const fullPath = safeStoragePath(storagePath);
    try {
      const buffer = await fs.readFile(fullPath);
      return {
        buffer,
        contentType: guessContentType(fullPath),
        fileName: path.basename(fullPath),
      };
    } catch {
      return null;
    }
  }
}
