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

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running), and the assignment PDF from the Drive link in the brief.

The source PDF, extracted forms, and vector index are **gitignored**. After clone you must place the PDF and run ingest once.

### Reviewer quick start (recommended — full Docker stack)

```bash
git clone https://github.com/DivyaP1063/Nyaya.git
cd Nyaya

# 1) Env
cp .env.example .env
# Edit .env: set LLM_API_KEY (Groq) OR switch to Ollama (section 4)

# 2) Corpus PDF (exact assignment file)
mkdir -p data/raw
# Download from the Drive link in DhronAI-Technical-Assignment.pdf, then:
cp "/path/to/BNS bare act 2023.pdf" data/raw/bns.pdf

# 3) Start everything (API, worker, frontend, Qdrant, Redis, Prometheus)
docker compose up --build -d

# 4) Wait until healthy, then extract forms + ingest statute (one-shot)
docker compose exec api node dist/scripts/extractForms.js
docker compose exec api node dist/scripts/ingest.js

# 5) Open the app
```

| Service | URL |
|---------|-----|
| App | http://localhost:5173 |
| API health | http://localhost:8000/api/v1/health |
| API ready | http://localhost:8000/api/v1/health/ready |
| OpenAPI | http://localhost:8000/docs |
| Qdrant | http://localhost:6333/dashboard |
| Prometheus | http://localhost:9090 |

`docker compose` mounts `./data` into the API/worker and overrides `QDRANT_URL` / `REDIS_URL` to the compose network. Stop with `docker compose down`.

**Image sizes (approx.):** API/worker ~902 MB · frontend ~74 MB (MiniLM downloads into a named volume on first embed, not baked into the image).

### Local development (Windows-friendly)

Use host Node for API/UI; only Qdrant + Redis in Docker:

```bash
cp .env.example .env
# Keep QDRANT_URL=http://127.0.0.1:6333 and REDIS_URL=redis://127.0.0.1:6379
# Set LLM_API_KEY (or Ollama — section 4)

mkdir -p data/raw
cp "/path/to/BNS bare act 2023.pdf" data/raw/bns.pdf

docker compose up -d qdrant redis

cd backend && npm install && npm run extract-forms && npm run ingest
# terminal 1
npm run dev
# terminal 2
cd ../frontend && npm install && npm run dev
```

Optional: set `RUN_WORKER_IN_API=true` in `.env` so uploads process without a separate worker process.

App: http://localhost:5173 · API: http://localhost:8000

## 3. Environment variables

Copy `.env.example` → `.env`. **Never commit `.env`.**

| Variable | Purpose | Safe default |
|----------|---------|--------------|
| `NODE_ENV` | Runtime mode | `development` |
| `LOG_LEVEL` | Pino log level | `info` |
| `PORT` | API port | `8000` |
| `FRONTEND_ORIGIN` | CORS / cookie origin | `http://localhost:5173` |
| `PUBLIC_API_URL` | Public API base (docs/links) | `http://localhost:8000` |
| `SESSION_SECRET` | Signs session cookie | change in production |
| `LLM_PROVIDER` | `ollama` \| `groq` \| `openrouter` \| `openai` \| `gemini` | `groq` |
| `LLM_MODEL` | Chat model id | `openai/gpt-oss-20b` |
| `LLM_API_KEY` | Provider key (empty for Ollama) | _(empty)_ |
| `LLM_BASE_URL` | OpenAI-compatible base URL | Groq URL in example |
| `LLM_INPUT_COST_PER_M` / `LLM_OUTPUT_COST_PER_M` | Cost estimate for `/metrics` + UI | `0.05` / `0.08` |
| `QDRANT_URL` | Vector DB (host override in Compose) | `http://127.0.0.1:6333` |
| `REDIS_URL` | BullMQ / queue | `redis://127.0.0.1:6379` |
| `EMBEDDING_MODEL` | Local open-weight embedder | `Xenova/all-MiniLM-L6-v2` |
| `EMBEDDING_DIM` | Vector size | `384` |
| `RETRIEVAL_TOP_K` / `RERANK_TOP_K` / `MAX_CONTEXT_CHUNKS` | Retrieval knobs | `20` / `8` / `8` |
| `CONFIDENCE_THRESHOLD` | Refuse below fused score | `0.01` |
| `MAX_UPLOAD_MB` / `ALLOWED_MIME` | Upload limits | `20` / `application/pdf` |
| `BNS_PDF_PATH` | Source bare-act PDF | `../data/raw/bns.pdf` |
| `FORMS_OUT_DIR` / `CHUNKS_PATH` / `STATE_DIR` | Forms, BM25 dump, sessions | under `../data/...` |
| `FORMS_PAGE_START` / `FORMS_PAGE_END` | Forms scrape range | `190` / `249` |
| `RATE_LIMIT_CHAT_PER_MIN` / `RATE_LIMIT_UPLOAD_PER_MIN` | Rate limits | `20` / `5` |
| `RUN_WORKER_IN_API` | Run BullMQ worker inside API (local only) | unset / `true` |

## 4. Ollama (evaluate without an API key)

```bash
ollama pull llama3.1:8b
```

In `.env`:

```bash
LLM_PROVIDER=ollama
LLM_MODEL=llama3.1:8b
LLM_BASE_URL=http://127.0.0.1:11434/v1
LLM_API_KEY=
```

For API **inside Docker**, point at the host Ollama daemon:

```bash
LLM_BASE_URL=http://host.docker.internal:11434/v1
```

Then `docker compose up -d api worker` (or full stack) again.

## 5. Ingestion and forms

Must run **after** `data/raw/bns.pdf` exists and Qdrant is up.

**Docker (preferred for reviewers):**

```bash
docker compose exec api node dist/scripts/extractForms.js
docker compose exec api node dist/scripts/ingest.js
```

**Host Node:**

```bash
cd backend && npm run extract-forms && npm run ingest
# or from repo root:
bash scripts/bootstrap.sh
```

Idempotent: ingest skips if the statute collection is non-empty (`--force` to rebuild). Forms overwrite the same filenames when the PDF is unchanged.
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
- Eval metrics table above still TBD until `npm run eval` is run and filled in.

**Known issue:** the assignment PDF *filename* is BNS; **page 1 is BNSS 2023**. Citations use `BNSS`. See `DECISIONS.md`.

**Ports:** 5173 app, 8000 API, 6333 Qdrant, 6379 Redis, 9090 Prometheus.

**Image sizes:** API/worker ~902 MB · frontend ~74 MB. MiniLM ONNX cache lives in the `xenova_cache` volume (not CUDA torch).

**Rollback:** retag previous image digest and `docker compose up -d` that tag; named volumes keep Qdrant data.
