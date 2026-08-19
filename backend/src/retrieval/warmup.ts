import { STATUTE_COLLECTION } from "../config.js";
import { indexStatuteBm25 } from "./engine.js";
import { qdrant } from "./store.js";
import type { StatuteChunk } from "../ingestion/chunker.js";
import { log } from "../logger.js";

export async function warmupStatuteBm25() {
  const res = await qdrant.scroll(STATUTE_COLLECTION, {
    limit: 5000,
    with_payload: true,
    with_vector: false,
  });
  const docs = (res.points ?? [])
    .map((p) => p.payload as StatuteChunk)
    .filter((c) => c?.chunk_id)
    .map((c) => ({
      id: c.chunk_id,
      text: `${c.section_number} ${c.section_title ?? ""} ${c.text}`,
      chunk: c,
    }));
  if (docs.length) {
    indexStatuteBm25(docs);
    log.info({ msg: "bm25_warm", n: docs.length });
  }
}
