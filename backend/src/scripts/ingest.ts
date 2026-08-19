import path from "node:path";
import { existsSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { config, STATUTE_COLLECTION } from "../config.js";
import { parseStatutePages } from "../ingestion/chunker.js";
import { embedTexts } from "../ingestion/embedder.js";
import { extractPdfPages } from "../ingestion/pdfText.js";
import { log } from "../logger.js";
import { indexStatuteBm25 } from "../retrieval/engine.js";
import { ensureCollections, statuteChunkCount, upsertChunks } from "../retrieval/store.js";

function resolvePdf(): string {
  const candidates = [
    config.BNS_PDF_PATH,
    path.resolve("../data/raw/bns.pdf"),
    path.resolve("../BNS bare act 2023.pdf"),
    path.resolve("BNS bare act 2023.pdf"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error("BNS PDF not found. Place 'BNS bare act 2023.pdf' at repo root or data/raw/bns.pdf");
}

export async function ingestStatute(force = false) {
  await ensureCollections();
  const count = await statuteChunkCount();
  if (count > 0 && !force) {
    log.info({ msg: "statute_already_ingested", count });
    return { skipped: true, count };
  }
  const src = resolvePdf();
  const destDir = path.resolve("../data/raw");
  mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, "bns.pdf");
  if (path.resolve(src) !== path.resolve(dest)) copyFileSync(src, dest);

  const pages = await extractPdfPages(dest);
  const chunks = parseStatutePages(
    pages.map((p) => p.text),
    dest,
  );
  log.info({ msg: "pdf_pages", n: pages.length, src });
  mkdirSync(path.dirname(path.resolve(config.CHUNKS_PATH)), { recursive: true });
  writeFileSync(path.resolve(config.CHUNKS_PATH), JSON.stringify(chunks));
  log.info({ msg: "chunks", n: chunks.length, act: chunks[0]?.act });
  const started = Date.now();
  const vectors = await embedTexts(
    chunks.map((c) => `${c.act_short} section ${c.section_number} ${c.section_title ?? ""} ${c.text}`),
    "passage",
  );
  log.info({
    msg: "embed_throughput",
    chunks: chunks.length,
    seconds: (Date.now() - started) / 1000,
  });
  await upsertChunks(STATUTE_COLLECTION, chunks, vectors);
  indexStatuteBm25(chunks.map((c) => ({ id: c.chunk_id, text: `${c.section_number} ${c.section_title} ${c.text}`, chunk: c })));
  return { skipped: false, count: chunks.length, pages: pages.length, act: chunks[0]?.act };
}

const isMain = process.argv[1]?.includes("ingest.ts");
if (isMain) {
  ingestStatute(process.argv.includes("--force"))
    .then((r) => {
      log.info(r);
      process.exit(0);
    })
    .catch((e) => {
      log.error(e);
      process.exit(1);
    });
}
