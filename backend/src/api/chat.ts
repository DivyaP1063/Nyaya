import { Router } from "express";
import { RateLimiterMemory } from "rate-limiter-flexible";
import { config } from "../config.js";
import {
  deleteConversation,
  listConversations,
  newId,
  upsertConversation,
  type Conversation,
} from "../core/state.js";
import { complete, streamComplete } from "../llm/provider.js";
import { buildUserPrompt, groundedFromHits, REFUSAL_TEXT, SYSTEM_PROMPT } from "../llm/prompts.js";
import { sourcePanel, validateCitations } from "../retrieval/citations.js";
import { retrieve } from "../retrieval/engine.js";
import { listDocs } from "../core/state.js";
import { refusalsTotal } from "../metrics.js";

export const chatRouter = Router();
const limiter = new RateLimiterMemory({
  points: config.RATE_LIMIT_CHAT_PER_MIN,
  duration: 60,
});

chatRouter.get("/conversations", async (req, res) => {
  res.json(await listConversations(req.sessionId));
});

chatRouter.patch("/conversations/:id", async (req, res) => {
  const all = await listConversations(req.sessionId);
  const c = all.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: "not_found" });
  c.title = String(req.body?.title || c.title);
  await upsertConversation(req.sessionId, c);
  res.json(c);
});

chatRouter.delete("/conversations/:id", async (req, res) => {
  await deleteConversation(req.sessionId, req.params.id);
  res.status(204).end();
});

chatRouter.post("/chat", async (req, res) => {
  try {
    await limiter.consume(req.sessionId);
  } catch {
    return res.status(429).json({ error: "rate_limited" });
  }

  const query = String(req.body?.message || "").trim();
  if (!query) return res.status(400).json({ error: "message_required" });
  const conversationId = String(req.body?.conversation_id || newId());
  const stream = req.body?.stream !== false;
  const docs = await listDocs(req.sessionId);
  const hasDocs = docs.some((d) => d.status === "ready");

  const convos = await listConversations(req.sessionId);
  let convo: Conversation =
    convos.find((c) => c.id === conversationId) || {
      id: conversationId,
      title: query.slice(0, 60),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      messages: [],
    };

  const retrieved = await retrieve({
    query,
    sessionId: req.sessionId,
    hasDocs,
    filters: req.body?.filters,
  });

  convo.messages.push({ id: newId(), role: "user", content: query });

  if (retrieved.refuse) {
    refusalsTotal.inc();
    const payload = {
      conversation_id: convo.id,
      content: REFUSAL_TEXT,
      refused: true,
      reason: retrieved.reason,
      sources: [],
      confidence: retrieved.confidence,
      costUsd: 0,
    };
    convo.messages.push({ id: newId(), role: "assistant", content: REFUSAL_TEXT, sources: [] });
    convo.updated_at = new Date().toISOString();
    await upsertConversation(req.sessionId, convo);
    if (stream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.write(`event: meta\ndata: ${JSON.stringify(payload)}\n\n`);
      res.write(`event: token\ndata: ${JSON.stringify({ token: REFUSAL_TEXT })}\n\n`);
      res.write(`event: done\ndata: {}\n\n`);
      return res.end();
    }
    return res.json(payload);
  }

  const messages = [
    { role: "system" as const, content: SYSTEM_PROMPT },
    {
      role: "user" as const,
      content: buildUserPrompt(
        query,
        retrieved.hits,
        convo.messages.map((m) => ({ role: m.role, content: m.content })),
      ),
    },
  ];

  const sources = sourcePanel(retrieved.hits);

  if (!stream) {
    const gen = await complete(messages);
    const checked = validateCitations(gen.text, retrieved.hits);
    const content = checked.stripped.trim() || gen.text;
    convo.messages.push({ id: newId(), role: "assistant", content, sources, costUsd: gen.costUsd });
    convo.updated_at = new Date().toISOString();
    await upsertConversation(req.sessionId, convo);
    return res.json({
      conversation_id: convo.id,
      content,
      refused: false,
      sources,
      confidence: retrieved.confidence,
      costUsd: gen.costUsd,
    });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.write(
    `event: meta\ndata: ${JSON.stringify({ conversation_id: convo.id, sources, confidence: retrieved.confidence })}\n\n`,
  );

  let full = "";
  try {
    for await (const token of streamComplete(messages)) {
      full += token;
      res.write(`event: token\ndata: ${JSON.stringify({ token })}\n\n`);
    }
  } catch (e) {
    req.log?.warn({ msg: "llm_unavailable", err: String(e) });
    full = groundedFromHits(retrieved.hits);
    res.write(`event: token\ndata: ${JSON.stringify({ token: full })}\n\n`);
  }
  if (!full.trim()) {
    full = groundedFromHits(retrieved.hits);
    res.write(`event: token\ndata: ${JSON.stringify({ token: full })}\n\n`);
  }
  const checked = validateCitations(full, retrieved.hits);
  const content = checked.stripped.trim() || full;
  convo.messages.push({ id: newId(), role: "assistant", content, sources });
  convo.updated_at = new Date().toISOString();
  await upsertConversation(req.sessionId, convo);
  res.write(`event: done\ndata: ${JSON.stringify({ content, sources })}\n\n`);
  res.end();
});
