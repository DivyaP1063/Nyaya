# Decisions

## Corpus is BNSS, not BNS

The required Drive file (and `BNS bare act 2023.pdf` in this repo) is the **Gazette of India** text of the **Bharatiya Nagarik Suraksha Sanhita, 2023 (Act 46)** — 249 pages. Forms occupy 190–249 (Second Schedule). We did **not** substitute India Code BNS. Chunk `act_short` is **BNSS**. The brief’s sample eval questions about BNS s.63/s.105 are out of corpus; golden set is rewritten against this PDF. That noticing is intentional.

## Embeddings

`Xenova/all-MiniLM-L6-v2` (384-d, ~256 tokens, quantized ONNX). Runs in-process on CPU. Prefixes `query:` / `passage:` (E5-style; MiniLM is tolerant). Vectors L2-normalised. Chosen over e5-large to keep the API image free of CUDA and under a reasonable size. Cold start downloads the model into `TRANSFORMERS_CACHE` (compose volume), not on every naive boot of a filled cache.

## Chunk overlap

No sliding-window overlap. Parent section preamble is copied onto subsection splits so a clause still carries the charging language. Overlap would duplicate provisos and pollute BM25.

## Hybrid retrieval

Dense (Qdrant cosine) + MiniSearch BM25 fused with RRF (k=60). Statute queries like `section 318` fail dense-only; BM25 and **direct payload lookup** cover identifiers. Full cross-encoder omitted in v1 for latency/CPU; lexical term overlap is the rerank.

## Confidence / refusal

`CONFIDENCE_THRESHOLD=0.18` on fused RRF scores (not cosine). Direct section lookup bypasses the threshold. Heuristic out-of-scope regex (Ohio, recipes, UK law, “section 103 BNS” when corpus is BNSS) also refuses.

## Session model

Anonymous `nyaya_session` cookie (UUID). Documents and conversations are files under `data/state/{sessionId}`. Cross-session GET returns 404.

## Queue

BullMQ + Redis. Same Docker image, different command for worker.

## Forms

New form starts when `FORM No. N` appears at the top of cleaned page text. Subsequent pages without a new header append (Form 33 = pages 222–224). Titles scraped until `(See section`. Filename `FORM-{n}_{slug}.pdf`.

## LLM

Provider behind `LLM_*` env. Default Ollama. Generation may be hosted; retrieval embeddings are not.

## With two more weeks

Cross-encoder rerank, Tesseract on empty pages, resolve `references[]` at query time, Grafana dashboard, self-hosted runner hardening notes with screenshots, denser golden set for every chapter.

## Known broken / sharp edges

- pdf.js line reconstruction can merge marginal notes awkwardly; titles sometimes come from trailing ALL-CAPS lines.
- BM25 statute index is rebuilt at ingest time in-process; API replica without running ingest won’t have MiniSearch until we add a Qdrant scroll warmup (follow-up).
- First embed of the full act is slow on CPU (expected; one-shot job).
