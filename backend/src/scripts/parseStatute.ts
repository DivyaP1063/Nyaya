import path from "node:path";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { parseStatutePages } from "../ingestion/chunker.js";
import { extractPdfPages } from "../ingestion/pdfText.js";

const pdf = existsSync("../data/raw/bns.pdf")
  ? "../data/raw/bns.pdf"
  : "../BNS bare act 2023.pdf";

const pages = await extractPdfPages(path.resolve(pdf));
const chunks = parseStatutePages(
  pages.map((p) => p.text),
  path.resolve(pdf),
);
const sections = [...new Set(chunks.map((c) => c.section_number))];
const outDir = path.resolve("../data/index");
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, "chunks.json"), JSON.stringify(chunks));
const summary = {
  pages: pages.length,
  chunks: chunks.length,
  sections: sections.length,
  act: chunks[0]?.act,
  act_short: chunks[0]?.act_short,
  sample: chunks.slice(0, 8).map((c) => ({
    id: c.chunk_id,
    section: c.section_number,
    title: c.section_title,
    chapter: c.chapter,
    chapter_title: c.chapter_title,
    pages: [c.page_start, c.page_end],
    chars: c.text.length,
    proviso: c.has_proviso,
    refs: c.references.slice(0, 5),
  })),
  last: chunks.slice(-3).map((c) => ({
    section: c.section_number,
    title: c.section_title,
    pages: [c.page_start, c.page_end],
    chars: c.text.length,
  })),
};
writeFileSync(path.join(outDir, "chunk_summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
