import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { RateLimiterMemory } from "rate-limiter-flexible";
import { config } from "../config.js";
import { getDoc, listDocs, newId, removeDoc, upsertDoc } from "../core/state.js";
import { pdfLooksEncryptedOrCorrupt } from "../ingestion/pdfText.js";
import { deleteDocumentVectors } from "../retrieval/store.js";
import { ensureUploadDir, ingestQueue } from "../workers/queues.js";

export const docsRouter = Router();
const limiter = new RateLimiterMemory({
  points: config.RATE_LIMIT_UPLOAD_PER_MIN,
  duration: 60,
});

const upload = multer({
  storage: multer.diskStorage({
    destination: async (req, _file, cb) => {
      const id = (req as unknown as { _docId?: string })._docId || newId();
      (req as unknown as { _docId: string })._docId = id;
      const dir = await ensureUploadDir(req.sessionId, id);
      cb(null, dir);
    },
    filename: (_req, file, cb) => cb(null, file.originalname.replace(/[^\w.\-]+/g, "_")),
  }),
  limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype === "application/pdf" ||
      file.originalname.toLowerCase().endsWith(".pdf");
    if (!ok) cb(new Error("unsupported_type"));
    else cb(null, true);
  },
});

docsRouter.get("/documents", async (req, res) => {
  res.json(await listDocs(req.sessionId));
});

docsRouter.get("/documents/:id/status", async (req, res) => {
  const doc = await getDoc(req.sessionId, req.params.id);
  if (!doc) return res.status(404).json({ error: "not_found" });
  res.json(doc);
});

docsRouter.delete("/documents/:id", async (req, res) => {
  const doc = await getDoc(req.sessionId, req.params.id);
  if (!doc) return res.status(404).json({ error: "not_found" });
  await deleteDocumentVectors(doc.id, req.sessionId);
  await removeDoc(req.sessionId, doc.id);
  res.status(204).end();
});

docsRouter.post("/documents/upload", async (req, res, next) => {
  try {
    await limiter.consume(req.sessionId);
  } catch {
    return res.status(429).json({ error: "rate_limited" });
  }
  next();
}, upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "file_required" });
  const documentId = (req as unknown as { _docId: string })._docId;
  const filePath = req.file.path;
  if (await pdfLooksEncryptedOrCorrupt(filePath)) {
    return res.status(400).json({ error: "encrypted_or_corrupt_pdf" });
  }
  const job_id = newId();
  await upsertDoc(req.sessionId, {
    id: documentId,
    filename: req.file.originalname,
    status: "queued",
    progress: 0,
    job_id,
    created_at: new Date().toISOString(),
  });
  await ingestQueue.add(
    "ingest",
    {
      sessionId: req.sessionId,
      documentId,
      filePath,
      filename: req.file.originalname,
    },
    { jobId: job_id },
  );
  res.status(202).json({ document_id: documentId, job_id });
});

docsRouter.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err.message === "unsupported_type") return res.status(400).json({ error: "unsupported_type" });
  if (err.message?.includes("File too large")) return res.status(400).json({ error: "file_too_large" });
  res.status(400).json({ error: err.message });
});
