import { Router } from "express";
import { pingQdrant, statuteChunkCount } from "../retrieval/store.js";
import { registry } from "../metrics.js";
import { appendFeedback } from "../core/state.js";
import { config } from "../config.js";
import { Redis } from "ioredis";

export const healthRouter = Router();

healthRouter.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

healthRouter.get("/health/ready", async (_req, res) => {
  const qdrant = await pingQdrant();
  let redis = false;
  try {
    const r = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: true });
    await r.connect();
    await r.ping();
    redis = true;
    r.disconnect();
  } catch {
    redis = false;
  }
  let chunks = 0;
  try {
    chunks = await statuteChunkCount();
  } catch {
    chunks = 0;
  }
  const ready = qdrant && redis;
  res.status(ready ? 200 : 503).json({
    ready,
    qdrant,
    redis,
    statute_chunks: chunks,
    llm_provider: config.LLM_PROVIDER,
    embedding_model: config.EMBEDDING_MODEL,
  });
});

healthRouter.get("/metrics", async (_req, res) => {
  res.setHeader("Content-Type", registry.contentType);
  res.send(await registry.metrics());
});

healthRouter.post("/feedback", async (req, res) => {
  await appendFeedback({
    session_id: req.sessionId,
    vote: req.body?.vote,
    text: req.body?.text,
    conversation_id: req.body?.conversation_id,
    message_id: req.body?.message_id,
  });
  res.status(201).json({ ok: true });
});
