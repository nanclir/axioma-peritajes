import { StudyRecord } from "../types";

export interface StoredBinaryFile {
  buffer: Buffer;
  contentType: string;
  fileName: string;
}

export interface PajRepository {
  mode: "local" | "firebase";
  listStudies(): Promise<StudyRecord[]>;
  getStudy(studyId: string): Promise<StudyRecord | null>;
  saveStudy(study: StudyRecord): Promise<void>;
  deleteStudy(studyId: string): Promise<void>;
  findStudyByExpertToken(token: string): Promise<{ study: StudyRecord; expertId: string } | null>;
  findStudyByShareToken(shareToken: string): Promise<StudyRecord | null>;
  saveBinaryFile(storagePath: string, buffer: Buffer, contentType: string): Promise<string>;
  getBinaryFile(storagePath: string): Promise<StoredBinaryFile | null>;
}

let cachedRepo: PajRepository | null = null;

export async function getPajRepository(): Promise<PajRepository> {
  if (cachedRepo) return cachedRepo;

  const mode = process.env.PAJ_STORAGE_MODE === "firebase" ? "firebase" : "local";
  if (mode === "firebase") {
    const { FirebasePajRepository } = await import("./firebaseRepository");
    cachedRepo = new FirebasePajRepository();
  } else {
    const { LocalFilePajRepository } = await import("./localRepository");
    cachedRepo = new LocalFilePajRepository();
  }
  return cachedRepo;
}
