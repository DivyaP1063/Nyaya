import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { config, STATUTE_COLLECTION } from "../config.js";
import type { StatuteChunk } from "../ingestion/chunker.js";
import { log } from "../logger.js";
import { indexStatuteBm25 } from "./engine.js";
import { qdrant } from "./store.js";

function toDocs(chunks: StatuteChunk[]) {
  return chunks
    .filter((c) => c?.chunk_id)
    .map((c) => ({
      id: c.chunk_id,
      text: `${c.section_number} ${c.section_title ?? ""} ${c.text}`,
      chunk: c,
    }));
}

export async function warmupStatuteBm25() {
  if (existsSync(config.CHUNKS_PATH)) {
    const chunks = JSON.parse(await readFile(config.CHUNKS_PATH, "utf8")) as StatuteChunk[];
    const docs = toDocs(chunks);
    if (docs.length) {
      indexStatuteBm25(docs);
      log.info({ msg: "bm25_warm_file", n: docs.length, path: config.CHUNKS_PATH });
      return;
    }
  }

  const docs: ReturnType<typeof toDocs> = [];
  let offset: string | number | undefined;
  for (let i = 0; i < 20; i++) {
    const res = await qdrant.scroll(STATUTE_COLLECTION, {
      limit: 256,
      offset,
      with_payload: true,
      with_vector: false,
    });
    docs.push(...toDocs((res.points ?? []).map((p) => p.payload as StatuteChunk)));
    offset = res.next_page_offset as string | number | undefined;
    if (!offset) break;
  }
  if (docs.length) {
    indexStatuteBm25(docs);
    log.info({ msg: "bm25_warm_qdrant", n: docs.length });
  }
}
