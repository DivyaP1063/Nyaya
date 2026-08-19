import MiniSearch from "minisearch";
import type { StatuteChunk } from "../ingestion/chunker.js";
import { config } from "../config.js";
import type { Hit } from "./store.js";

export type SparseDoc = {
  id: string;
  text: string;
  chunk: StatuteChunk & { session_id?: string; document_id?: string; filename?: string };
};

export function buildMiniSearch(docs: SparseDoc[]): MiniSearch<SparseDoc> {
  const ms = new MiniSearch<SparseDoc>({
    fields: ["text"],
    storeFields: ["chunk", "text"],
    searchOptions: { boost: { text: 1 }, fuzzy: 0.1, prefix: true },
  });
  const seen = new Set<string>();
  for (const doc of docs) {
    let id = doc.id;
    let n = 2;
    while (seen.has(id)) {
      id = `${doc.id}-${n}`;
      n += 1;
    }
    seen.add(id);
    ms.add({ ...doc, id });
  }
  return ms;
}

export function bm25Search(ms: MiniSearch<SparseDoc> | null, query: string, limit: number): Hit[] {
  if (!ms) return [];
  return ms.search(query).slice(0, limit).map((r) => ({
    id: String(r.id),
    score: r.score,
    chunk: (r as unknown as SparseDoc).chunk,
  }));
}

/** Reciprocal Rank Fusion */
export function rrf(lists: Hit[][], k = 60): Hit[] {
  const scores = new Map<string, { score: number; hit: Hit }>();
  for (const list of lists) {
    list.forEach((hit, rank) => {
      const key = hit.chunk.chunk_id || hit.id;
      const add = 1 / (k + rank + 1);
      const prev = scores.get(key);
      if (!prev) scores.set(key, { score: add, hit });
      else prev.score += add;
    });
  }
  return [...scores.values()]
    .sort((a, b) => b.score - a.score)
    .map((x) => ({ ...x.hit, score: x.score }));
}

export function lexicalRerank(query: string, hits: Hit[]): Hit[] {
  const q = query.toLowerCase();
  const terms = q.split(/\W+/).filter((t) => t.length > 2);
  return hits
    .map((h) => {
      const t = h.chunk.text.toLowerCase();
      let bonus = 0;
      for (const term of terms) if (t.includes(term)) bonus += 0.02;
      if (h.chunk.section_title && q.includes(h.chunk.section_title.toLowerCase())) bonus += 0.08;
      return { ...h, score: h.score + bonus };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, config.RERANK_TOP_K);
}
