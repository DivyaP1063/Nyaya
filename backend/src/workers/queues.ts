import { Queue, Worker, type Job } from "bullmq";
import { Redis } from "ioredis";
import path from "node:path";
import { mkdir } from "node:fs/promises";
import { config, DOC_COLLECTION } from "../config.js";
import type { StatuteChunk } from "../ingestion/chunker.js";
import { embedTexts } from "../ingestion/embedder.js";
import { extractPdfPages } from "../ingestion/pdfText.js";
import { log } from "../logger.js";
import { indexDocumentBm25 } from "../retrieval/engine.js";
import { upsertChunks } from "../retrieval/store.js";
import { getDoc, listDocs, upsertDoc } from "../core/state.js";
import { uploadsTotal } from "../metrics.js";

export const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });

export const ingestQueue = new Queue("ingest-documents", { connection });

export type IngestJob = {
  sessionId: string;
  documentId: string;
  filePath: string;
  filename: string;
};

export function createIngestWorker() {
  return new Worker<IngestJob>(
    "ingest-documents",
    async (job: Job<IngestJob>) => {
      const { sessionId, documentId, filePath, filename } = job.data;
      const update = async (status: Parameters<typeof upsertDoc>[1]["status"], progress: number) => {
        const cur = await getDoc(sessionId, documentId);
        if (cur) await upsertDoc(sessionId, { ...cur, status, progress });
        await job.updateProgress(progress);
      };
      try {
        await update("parsing", 10);
        const pages = await extractPdfPages(filePath);
        await update("chunking", 35);
        const naive = pages.map((p) => `[[P${p.page}]]\n${p.text}`);
        const chunks: StatuteChunk[] = pages.map((p, i) => ({
          act: filename,
          act_short: "DOC",
          chapter: null,
          chapter_title: null,
          section_number: String(p.page),
          section_title: filename,
          subsection: null,
          clause: null,
          text: p.text.slice(0, 4000) || "(empty page)",
          has_illustration: false,
          has_proviso: false,
          has_exception: false,
          has_explanation: false,
          page_start: p.page,
          page_end: p.page,
          chunk_id: `doc-${documentId}-p${p.page}`,
          source_uri: filePath,
          ingested_at: new Date().toISOString(),
          references: [],
          corpus: "document",
        }));
        void naive;
        await update("embedding", 55);
        const vectors = await embedTexts(
          chunks.map((c) => c.text),
          "passage",
        );
        await upsertChunks(DOC_COLLECTION, chunks, vectors, {
          session_id: sessionId,
          document_id: documentId,
          filename,
        });
        const docs = await listDocs(sessionId);
        indexDocumentBm25(
          sessionId,
          chunks.map((c) => ({
            id: c.chunk_id,
            text: `${c.section_title} ${c.text}`,
            chunk: { ...c, session_id: sessionId, document_id: documentId, filename },
          })),
        );
        void docs;
        await update("ready", 100);
        uploadsTotal.inc();
        log.info({ msg: "document_ready", documentId, pages: pages.length });
      } catch (err) {
        const cur = await getDoc(sessionId, documentId);
        if (cur)
          await upsertDoc(sessionId, {
            ...cur,
            status: "failed",
            progress: 0,
            error: err instanceof Error ? err.message : String(err),
          });
        throw err;
      }
    },
    { connection, concurrency: 1 },
  );
}

export async function ensureUploadDir(sessionId: string, documentId: string) {
  const dir = path.resolve(process.env.STATE_DIR || "../data/state", sessionId, "uploads", documentId);
  await mkdir(dir, { recursive: true });
  return dir;
}
