import { config, DOC_COLLECTION, STATUTE_COLLECTION } from "../config.js";
import { embedQuery } from "../ingestion/embedder.js";
import { retrievalLatency } from "../metrics.js";
import {
  bm25Search,
  buildMiniSearch,
  lexicalRerank,
  rrf,
  type SparseDoc,
} from "./hybrid.js";
import { detectSectionIntent, looksOutOfScope, routeQuery, type Route } from "./router.js";
import {
  denseSearch,
  scrollStatuteBySection,
  type Hit,
} from "./store.js";

let statuteBm25: ReturnType<typeof buildMiniSearch> | null = null;
const docBm25 = new Map<string, ReturnType<typeof buildMiniSearch>>();

export function indexStatuteBm25(docs: SparseDoc[]) {
  statuteBm25 = buildMiniSearch(docs);
}

export function indexDocumentBm25(sessionId: string, docs: SparseDoc[]) {
  docBm25.set(sessionId, buildMiniSearch(docs));
}

export function dropDocumentBm25(sessionId: string) {
  docBm25.delete(sessionId);
}

export type RetrieveResult = {
  route: Route;
  hits: Hit[];
  confidence: number;
  directLookup: boolean;
  refuse: boolean;
  reason?: string;
};

export async function retrieve(opts: {
  query: string;
  sessionId: string;
  hasDocs: boolean;
  filters?: { chapter?: string; act?: string; section?: string };
  /** hybrid = dense+BM25+RRF (default); dense = vectors only */
  mode?: "hybrid" | "dense";
}): Promise<RetrieveResult> {
  const end = retrievalLatency.startTimer();
  const mode = opts.mode ?? "hybrid";
  try {
    if (looksOutOfScope(opts.query)) {
      return {
        route: "statute",
        hits: [],
        confidence: 0,
        directLookup: false,
        refuse: true,
        reason: "out_of_scope",
      };
    }

    const route = routeQuery(opts.query, opts.hasDocs);
    const intent = detectSectionIntent(opts.query);
    let hits: Hit[] = [];
    let directLookup = false;

    if ((route === "statute" || route === "both") && intent) {
      const exact = await scrollStatuteBySection(intent.section, intent.act);
      if (exact.length) {
        hits = exact;
        directLookup = true;
      }
    }

    const qvec = await embedQuery(opts.query);
    const denseFilter =
      opts.filters?.chapter || opts.filters?.act || opts.filters?.section
        ? {
            must: [
              opts.filters.act
                ? { key: "act_short", match: { value: opts.filters.act } }
                : null,
              opts.filters.chapter
                ? { key: "chapter", match: { value: opts.filters.chapter } }
                : null,
              opts.filters.section
                ? { key: "section_number", match: { value: opts.filters.section } }
                : null,
            ].filter(Boolean),
          }
        : undefined;

    const lists: Hit[][] = [];
    if (route === "statute" || route === "both") {
      lists.push(
        await denseSearch(STATUTE_COLLECTION, qvec, config.RETRIEVAL_TOP_K, denseFilter),
      );
      if (mode === "hybrid") {
        lists.push(bm25Search(statuteBm25, opts.query, config.RETRIEVAL_TOP_K));
      }
    }
    if (route === "document" || route === "both") {
      lists.push(
        await denseSearch(DOC_COLLECTION, qvec, config.RETRIEVAL_TOP_K, {
          must: [{ key: "session_id", match: { value: opts.sessionId } }],
        }),
      );
      if (mode === "hybrid") {
        lists.push(bm25Search(docBm25.get(opts.sessionId) ?? null, opts.query, config.RETRIEVAL_TOP_K));
      }
    }

    if (directLookup) {
      hits = lexicalRerank(opts.query, hits).slice(0, config.MAX_CONTEXT_CHUNKS);
      return { route, hits, confidence: 1, directLookup: true, refuse: false };
    }

    const fused = rrf(lists);
    const reranked = lexicalRerank(opts.query, fused);
    // Cap document context tighter — full PDF pages blow Groq free-tier TPM (~8k).
    const cap = route === "document" ? Math.min(4, config.MAX_CONTEXT_CHUNKS) : config.MAX_CONTEXT_CHUNKS;
    hits = reranked.slice(0, cap);
    // RRF scores are ~1/(60+rank); 0.18 is impossible. Treat "has a top fused hit" as confidence.
    const confidence = hits[0]?.score ?? 0;
    const refuse = hits.length === 0 || confidence < config.CONFIDENCE_THRESHOLD;
    return { route, hits, confidence, directLookup, refuse, reason: refuse ? "low_confidence" : undefined };
  } finally {
    end();
  }
}
