# Architecture

```mermaid
flowchart LR
  User --> FE[React two-panel]
  FE -->|SSE / REST| API[Express API]
  API --> Q[BullMQ + Redis]
  Q --> W[Ingest worker]
  W --> PDF[pdf.js parse]
  PDF --> E[MiniLM embeddings]
  E --> V[(Qdrant)]
  API --> V
  API --> BM25[MiniSearch]
  API --> LLM[OpenAI-compatible LLM]
  API --> Forms[pdf-lib form PDFs]
```

## Chunk schema

Each statute chunk stores `act`, `act_short`, `chapter`, `section_number`, `subsection`, flags for proviso/exception/illustration, page range, `references[]`, and `chunk_id`.

Section is the atomic unit. Short sections are never split. Long sections split on `(1)` / `(a)` boundaries, not mid-sentence. Provisos stay in the parent text.

## Request lifecycle

### Upload
1. `POST /api/v1/documents/upload` stores the PDF under `data/state/{session}/uploads/{id}`.
2. Job queued on BullMQ. Worker: parse → page chunks → embed → Qdrant `nyaya_documents` with `session_id`.
3. `GET /api/v1/documents/{id}/status` reports parse / chunk / embed / ready.
4. Delete purges vectors filtered by `document_id` + `session_id` (404 if another session’s id).

### Statute question
1. Detect `section N` → Qdrant payload scroll (deterministic).
2. Else dense search + BM25 → RRF → lexical rerank.
3. If top score `< CONFIDENCE_THRESHOLD` and not a direct lookup → refuse (no parametric answer).
4. LLM sees only retrieved text. Output citations validated; unknown `[BNSS s.999]` stripped.

### Document question
Same hybrid path on `nyaya_documents` filtered by `session_id`. Mixed questions (`comply with section 35`) query **both** collections; citations distinguish statute vs user doc.
