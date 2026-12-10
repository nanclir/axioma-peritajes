import crypto from "node:crypto";
import path from "node:path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { StudyRecord } from "../types";
import { PajRepository, StoredBinaryFile } from "./repository";

/**
 * Adaptador de producción para Firebase (Google Cloud):
 * - Cloud Firestore: colección `paj_studies` (estudios, criterios, expertos, juicios, auditoría).
 * - Archivos binarios (Hojas de Vida PDF, pantallazos PNG y videos ligeros):
 *   * Si FIREBASE_STORAGE_BUCKET está configurado -> Firebase Cloud Storage (bucket privado).
 *   * Si NO está configurado -> colección privada `paj_files` en Cloud Firestore (100% compatible
 *     con el plan gratuito Spark sin tarjeta, fragmentando archivos en bloques de 500 KB).
 *
 * Variables de entorno requeridas al activar PAJ_STORAGE_MODE=firebase:
 * - FIREBASE_PROJECT_ID
 * - FIREBASE_CLIENT_EMAIL
 * - FIREBASE_PRIVATE_KEY (con \n escapados)
 * - FIREBASE_STORAGE_BUCKET (opcional; si se omite usa almacenamiento fragmentado en Firestore)
 */
const STUDIES_COLLECTION = "paj_studies";
const FILES_COLLECTION = "paj_files";
const FIRESTORE_CHUNK_BYTES = 500_000; // ~667 KB en Base64 (< límite 1 MB de Firestore)

function hasStorageBucket(): boolean {
  return Boolean(process.env.FIREBASE_STORAGE_BUCKET?.trim());
}

function ensureFirebaseAdmin() {
  if (getApps().length > 0) return getApps()[0];
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET?.trim();

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Faltan variables de entorno de Firebase (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY)."
    );
  }

  return initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    ...(storageBucket ? { storageBucket } : {}),
  });
}

function matrixToMap<T>(matrix: T[][] | Record<string, T[]> | undefined): Record<string, T[]> | undefined {
  if (!matrix) return undefined;
  if (!Array.isArray(matrix)) return matrix;
  const out: Record<string, T[]> = {};
  matrix.forEach((row, idx) => {
    out[String(idx)] = row;
  });
  return out;
}

function mapToMatrix<T>(val: T[][] | Record<string, T[]> | undefined): T[][] | undefined {
  if (!val) return undefined;
  if (Array.isArray(val)) return val;
  return Object.keys(val)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => val[k]);
}

/**
 * Firestore no permite arreglos anidados (number[][] / string[][]).
 * Convertimos `matrix` y `fractionMatrix` a mapas indexados al guardar y los restauramos al leer.
 */
function serializeStudyForFirestore(study: StudyRecord): Record<string, unknown> {
  const clean = JSON.parse(JSON.stringify(study));
  if (Array.isArray(clean.experts)) {
    for (const exp of clean.experts) {
      if (exp?.individualResult) {
        exp.individualResult.matrix = matrixToMap(exp.individualResult.matrix);
        exp.individualResult.fractionMatrix = matrixToMap(exp.individualResult.fractionMatrix);
      }
    }
  }
  return clean;
}

function deserializeStudyFromFirestore(raw: Record<string, unknown>): StudyRecord {
  const study = JSON.parse(JSON.stringify(raw)) as StudyRecord;
  if (Array.isArray(study.experts)) {
    for (const exp of study.experts) {
      if (exp?.individualResult) {
        const m = mapToMatrix(exp.individualResult.matrix as unknown as number[][] | Record<string, number[]>);
        const fm = mapToMatrix(
          exp.individualResult.fractionMatrix as unknown as string[][] | Record<string, string[]>
        );
        if (m) exp.individualResult.matrix = m;
        if (fm) exp.individualResult.fractionMatrix = fm;
      }
    }
  }
  return study;
}

function fileDocId(storagePath: string): string {
  return crypto.createHash("sha256").update(storagePath).digest("hex");
}

function extractStudyIdFromPath(storagePath: string): string | null {
  const parts = storagePath.split("/");
  if (parts.length >= 2 && parts[0] === "estudios" && parts[1]) {
    return parts[1];
  }
  return null;
}

export class FirebasePajRepository implements PajRepository {
  mode: "firebase" = "firebase";

  private db() {
    ensureFirebaseAdmin();
    return getFirestore();
  }

  private bucket() {
    ensureFirebaseAdmin();
    return getStorage().bucket();
  }

  async listStudies(): Promise<StudyRecord[]> {
    const snap = await this.db().collection(STUDIES_COLLECTION).orderBy("updatedAt", "desc").get();
    return snap.docs.map((d) => deserializeStudyFromFirestore(d.data() as Record<string, unknown>));
  }

  async getStudy(studyId: string): Promise<StudyRecord | null> {
    const doc = await this.db().collection(STUDIES_COLLECTION).doc(studyId).get();
    if (!doc.exists) return null;
    return deserializeStudyFromFirestore(doc.data() as Record<string, unknown>);
  }

  async saveStudy(study: StudyRecord): Promise<void> {
    const payload = serializeStudyForFirestore(study);
    await this.db().collection(STUDIES_COLLECTION).doc(study.id).set(payload, { merge: false });
  }

  async deleteStudy(studyId: string): Promise<void> {
    const db = this.db();
    await db.collection(STUDIES_COLLECTION).doc(studyId).delete();

    if (hasStorageBucket()) {
      await this.bucket().deleteFiles({ prefix: `estudios/${studyId}/` }).catch(() => {});
      return;
    }

    // Limpiar archivos asociados en colección privada `paj_files`
    const filesSnap = await db.collection(FILES_COLLECTION).where("studyId", "==", studyId).get();
    for (const fileDoc of filesSnap.docs) {
      const chunksSnap = await fileDoc.ref.collection("chunks").get();
      const batch = db.batch();
      chunksSnap.docs.forEach((c) => batch.delete(c.ref));
      batch.delete(fileDoc.ref);
      await batch.commit();
    }
  }

  async findStudyByExpertToken(token: string): Promise<{ study: StudyRecord; expertId: string } | null> {
    const studies = await this.listStudies();
    for (const study of studies) {
      const expert = study.experts.find((e) => e.token === token);
      if (expert) return { study, expertId: expert.id };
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

  async saveBinaryFile(storagePath: string, buffer: Buffer, contentType: string): Promise<string> {
    if (hasStorageBucket()) {
      const file = this.bucket().file(storagePath);
      await file.save(buffer, {
        contentType,
        resumable: false,
        metadata: {
          cacheControl: "private, max-age=0, no-store",
        },
      });
      return storagePath;
    }

    // Almacenamiento privado fragmentado en Cloud Firestore (compatible con plan gratuito Spark)
    const db = this.db();
    const docId = fileDocId(storagePath);
    const fileRef = db.collection(FILES_COLLECTION).doc(docId);

    const chunkCount = Math.max(1, Math.ceil(buffer.length / FIRESTORE_CHUNK_BYTES));
    const existingChunks = await fileRef.collection("chunks").get();

    // Guardar fragmentos secuencialmente en lotes seguros (< 10 MB por batch)
    for (let i = 0; i < chunkCount; i++) {
      const slice = buffer.subarray(i * FIRESTORE_CHUNK_BYTES, (i + 1) * FIRESTORE_CHUNK_BYTES);
      const chunkKey = String(i).padStart(6, "0");
      await fileRef.collection("chunks").doc(chunkKey).set({
        index: i,
        dataBase64: slice.toString("base64"),
      });
    }

    // Eliminar fragmentos sobrantes si el archivo anterior era más grande
    for (const oldDoc of existingChunks.docs) {
      const oldIdx = Number(oldDoc.id);
      if (!Number.isFinite(oldIdx) || oldIdx >= chunkCount) {
        await oldDoc.ref.delete();
      }
    }

    await fileRef.set({
      storagePath,
      studyId: extractStudyIdFromPath(storagePath),
      contentType,
      fileName: path.basename(storagePath),
      totalBytes: buffer.length,
      chunkCount,
      updatedAt: new Date().toISOString(),
    });

    return storagePath;
  }

  async getBinaryFile(storagePath: string): Promise<StoredBinaryFile | null> {
    if (hasStorageBucket()) {
      const file = this.bucket().file(storagePath);
      const [exists] = await file.exists();
      if (!exists) return null;
      const [buffer] = await file.download();
      const [meta] = await file.getMetadata();
      return {
        buffer,
        contentType: meta.contentType || "application/octet-stream",
        fileName: path.basename(storagePath),
      };
    }

    const db = this.db();
    const docId = fileDocId(storagePath);
    const fileRef = db.collection(FILES_COLLECTION).doc(docId);
    const metaDoc = await fileRef.get();
    if (!metaDoc.exists) return null;

    const meta = metaDoc.data() as {
      contentType?: string;
      fileName?: string;
      chunkCount?: number;
    };

    const chunksSnap = await fileRef.collection("chunks").orderBy("index", "asc").get();
    const buffers = chunksSnap.docs.map((d) => Buffer.from(String(d.data().dataBase64 || ""), "base64"));

    return {
      buffer: Buffer.concat(buffers),
      contentType: meta.contentType || "application/octet-stream",
      fileName: meta.fileName || path.basename(storagePath),
    };
  }
}
