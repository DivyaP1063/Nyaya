# Nyaya — legal assistant over the assignment PDF

Two-panel app: **Chat** (RAG with citations) and **Forms** (statutory forms extracted from pages 190–249). JavaScript/TypeScript throughout (Express + React), as allowed by Part D.

## 1. What has been implemented

| Part | Requirement | Status |
|------|-------------|--------|
| A1 | Structure-aware ingestion (section atomic; provisos attached; gazette chrome stripped; references) | **Done** |
| A2 | Open-weight embeddings (`Xenova/all-MiniLM-L6-v2` via Transformers.js), prefixes, normalisation, logged throughput | **Done** |
| A3 | Qdrant + MiniSearch BM25 + RRF; metadata filters; direct section lookup | **Done** (cross-encoder rerank is lexical bonus, not a full cross-encoder) |
| A4 | Inline `[BNSS s.N]` citations, source drawer payload, refusal below threshold, post-gen citation strip, disclaimer in chrome | **Done** |
| A5 | Session-scoped uploads, routing statute/document/both, prompt-injection rule in system prompt | **Done** |
| B | Forms scrape titles, multi-page (Form 33 spans 222–224), manifest, APIs, zip | **Done** (OCR fallback **Partial** — text layer on this Gazette PDF is usable; Tesseract not wired yet) |
| C | React two-panel UI, SSE streaming, conversations, upload progress, dark/light, citations chips | **Done** (WCAG polish **Partial**) |
| D | Required endpoints, BullMQ worker, Docker, OpenAPI `/docs`, rate limits, JSON logs + request id | **Done** |
| E | GitHub Actions lint/test/gitleaks/docker/trivy; compose stack | **Partial** (self-hosted runner + Vercel deploy not configured on your machine) |
| F | Golden set (30 Qs), eval script, Prometheus `/metrics`, unit tests | **Partial** (run eval after ingest; Grafana dashboard not bundled) |

## 2. How to start (clean clone)

Prerequisites: Docker Desktop, Node 20+, (optional) [Ollama](https://ollama.com) with `ollama pull llama3.1:8b`.

Local backend (recommended while developing on Windows):

```bash
cp .env.example .env
docker compose up -d qdrant redis
cp "BNS bare act 2023.pdf" data/raw/bns.pdf
cd backend && npm install && npm run extract-forms && npm run ingest && npm run dev
cd frontend && npm install && npm run dev
```

`.env` uses `127.0.0.1` for Qdrant/Redis/Ollama so Node on the host can reach them. `docker compose` still overrides those URLs inside the API/worker containers.

Full stack:

```bash
docker compose up --build
```

In another terminal, after API is healthy:

```bash
# copy PDF into the volume path used by containers
cp "BNS bare act 2023.pdf" data/raw/bns.pdf
docker compose exec api node dist/scripts/extractForms.js
docker compose exec api node dist/scripts/ingest.js
```

Local (no Docker) with Qdrant + Redis running:

```bash
cp .env.example .env
# set QDRANT_URL=http://127.0.0.1:6333 and REDIS_URL=redis://127.0.0.1:6379
# set LLM_BASE_URL=http://127.0.0.1:11434/v1
cd backend && npm install && npm run extract-forms && npm run ingest && npm run dev
cd frontend && npm install && npm run dev
```

URLs:

| Service | URL |
|---------|-----|
| App | http://localhost:5173 |
| API | http://localhost:8000 |
| OpenAPI | http://localhost:8000/docs |
| Qdrant | http://localhost:6333/dashboard |
| Prometheus | http://localhost:9090 |

## 3. Environment variables

See `.env.example`. Every variable has a purpose and a safe default. **Never commit `.env`.**

## 4. Ollama (evaluate without an API key)

```bash
ollama pull llama3.1:8b
# .env
LLM_PROVIDER=ollama
LLM_MODEL=llama3.1:8b
LLM_BASE_URL=http://127.0.0.1:11434/v1
LLM_API_KEY=
```

On Docker Desktop, `host.docker.internal` reaches Ollama on the host.

## 5. Ingestion and forms

```bash
node scripts/bootstrap.mjs
# or
cd backend && npm run extract-forms && npm run ingest
```

Idempotent: ingest skips if the statute collection is non-empty (`--force` to rebuild). Forms overwrite the same filenames (byte-identical if the PDF is unchanged).

## 6. API examples

```bash
curl -s http://localhost:8000/api/v1/health
curl -s http://localhost:8000/api/v1/health/ready
curl -s -X POST http://localhost:8000/api/v1/search -H "Content-Type: application/json" -d "{\"q\":\"what is section 72 BNSS\"}"
curl -s -N -X POST http://localhost:8000/api/v1/chat -H "Content-Type: application/json" -d "{\"message\":\"How is a warrant of arrest formed?\",\"stream\":true}"
curl -s http://localhost:8000/api/v1/forms
curl -s -O http://localhost:8000/api/v1/forms/2/download
```

## 7. Tests and eval

```bash
cd backend && npm test
cd backend && npm run eval   # API must be up and ingested
```

Eval results land in `eval/results/`. Compare two configs by setting `EVAL_CONFIG=dense-only` vs `hybrid-minilm` (toggle BM25 in engine if you experiment).

Placeholder table (fill after you run eval locally):

| Config | Recall@5 | Recall@10 | MRR | Refusal rate |
|--------|----------|-----------|-----|----------------|
| hybrid MiniLM | TBD | TBD | TBD | TBD |
| dense-only | TBD | TBD | TBD | TBD |

## 8. AI usage disclosure

- **Where AI was used:** scaffolding of Express/React files, Docker, CI YAML, and first-pass UI; structure-aware chunker, form boundary rules, citation guard, and routing were specified and then iteratively corrected.
- **Tools:** Cursor (Composer) for implementation in this repo.
- **Representative prompts:** “Read DhronAI-Technical-Assignment.pdf and explain”; “Use the Drive PDF as-is even if it is BNSS”; “JavaScript stack with Qdrant hybrid retrieval”; “Scrape form titles, don’t hardcode”; “Commit after each significant change”.
- **Manual / high-scrutiny work:** gazette header stripping, FORM No. detection vs false positives, Form 33 multi-page span, refusal + citation stripping, session isolation for uploads.

## 9. What’s incomplete

- Cross-encoder rerank (lexical overlap used instead).
- Tesseract OCR path.
- Grafana JSON dashboard (Prometheus scrape is documented).
- Self-hosted GitHub runner (document when you add one).
- Live Vercel URL.
- Backend image size: measure after first `docker build` (`docker images`) — MiniLM cache lives in a volume, not CUDA torch.

**Known issue:** the assignment PDF *filename* is BNS; **page 1 is BNSS 2023**. Citations use `BNSS`. See `DECISIONS.md`.

**Ports:** 5173 app, 8000 API, 6333 Qdrant, 9090 Prometheus.

**Rollback:** retag previous GHCR digest and `docker compose up -d` that image; named volumes keep Qdrant data.
