import { Router } from "express";
import { retrieve } from "../retrieval/engine.js";
import { listDocs } from "../core/state.js";

export const searchRouter = Router();

searchRouter.post("/search", async (req, res) => {
  const query = String(req.body?.q || req.body?.query || "").trim();
  if (!query) return res.status(400).json({ error: "q_required" });
  const docs = await listDocs(req.sessionId);
  const result = await retrieve({
    query,
    sessionId: req.sessionId,
    hasDocs: docs.some((d) => d.status === "ready"),
    filters: req.body?.filters,
    mode: req.body?.mode === "dense" ? "dense" : "hybrid",
  });
  res.json(result);
});
