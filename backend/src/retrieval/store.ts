import { QdrantClient } from "@qdrant/js-client-rest";
import { randomUUID } from "node:crypto";
import { config, DOC_COLLECTION, STATUTE_COLLECTION } from "../config.js";
import type { StatuteChunk } from "../ingestion/chunker.js";
import { log } from "../logger.js";
import { vectorDbUp } from "../metrics.js";

export const qdrant = new QdrantClient({
  url: config.QDRANT_URL,
  checkCompatibility: false,
});

export async function ensureCollections(): Promise<void> {
  const names = new Set(
    ((await qdrant.getCollections()).collections ?? []).map((c) => c.name),
  );
  for (const name of [STATUTE_COLLECTION, DOC_COLLECTION]) {
    if (!names.has(name)) {
      await qdrant.createCollection(name, {
        vectors: { size: config.EMBEDDING_DIM, distance: "Cosine" },
      });
      log.info({ msg: "created_collection", name });
    }
  }
  try {
    await qdrant.createPayloadIndex(STATUTE_COLLECTION, {
      field_name: "section_number",
      field_schema: "keyword",
    });
    await qdrant.createPayloadIndex(STATUTE_COLLECTION, {
      field_name: "act_short",
      field_schema: "keyword",
    });
    await qdrant.createPayloadIndex(STATUTE_COLLECTION, {
      field_name: "chapter",
      field_schema: "keyword",
    });
    await qdrant.createPayloadIndex(DOC_COLLECTION, {
      field_name: "session_id",
      field_schema: "keyword",
    });
    await qdrant.createPayloadIndex(DOC_COLLECTION, {
      field_name: "document_id",
      field_schema: "keyword",
    });
  } catch {
    /* indexes may already exist */
  }
}

export async function pingQdrant(): Promise<boolean> {
  try {
    await qdrant.getCollections();
    vectorDbUp.set(1);
    return true;
  } catch {
    vectorDbUp.set(0);
    return false;
  }
}

export async function upsertChunks(
  collection: string,
  chunks: StatuteChunk[],
  vectors: number[][],
  extra: Record<string, unknown> = {},
): Promise<void> {
  const points = chunks.map((c, i) => ({
    id: randomUUID(),
    vector: vectors[i],
    payload: { ...c, ...extra },
  }));
  const batch = 64;
  for (let i = 0; i < points.length; i += batch) {
    await qdrant.upsert(collection, { wait: true, points: points.slice(i, i + batch) });
  }
}

export type Hit = {
  id: string;
  score: number;
  chunk: StatuteChunk & { session_id?: string; document_id?: string; filename?: string };
};

export async function denseSearch(
  collection: string,
  vector: number[],
  limit: number,
  filter?: Record<string, unknown>,
): Promise<Hit[]> {
  const res = await qdrant.query(collection, {
    query: vector,
    limit,
    filter: filter as never,
    with_payload: true,
  });
  return (res.points ?? []).map((r: { id: string | number; score?: number; payload?: unknown }) => ({
    id: String(r.id),
    score: r.score ?? 0,
    chunk: r.payload as Hit["chunk"],
  }));
}

export async function scrollStatuteBySection(
  section: string,
  act?: string,
): Promise<Hit[]> {
  const must: object[] = [{ key: "section_number", match: { value: section } }];
  if (act) must.push({ key: "act_short", match: { value: act } });
  const res = await qdrant.scroll(STATUTE_COLLECTION, {
    filter: { must },
    limit: 20,
    with_payload: true,
    with_vector: false,
  });
  return (res.points ?? []).map((p) => ({
    id: String(p.id),
    score: 1,
    chunk: p.payload as Hit["chunk"],
  }));
}

export async function deleteDocumentVectors(documentId: string, sessionId: string) {
  await qdrant.delete(DOC_COLLECTION, {
    wait: true,
    filter: {
      must: [
        { key: "document_id", match: { value: documentId } },
        { key: "session_id", match: { value: sessionId } },
      ],
    },
  });
}

export async function statuteChunkCount(): Promise<number> {
  const c = await qdrant.count(STATUTE_COLLECTION, { exact: true });
  return c.count;
}
