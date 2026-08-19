import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { config } from "../config.js";
import { extractPdfPages } from "../ingestion/pdfText.js";
import { log } from "../logger.js";
import { formFilename } from "./slug.js";

export type FormRecord = {
  id: string;
  form_number: number;
  title: string;
  page_start: number;
  page_end: number;
  filename: string;
  bytes: number;
  sha256: string;
  extraction_confidence: number;
  needs_review: boolean;
};

function cleanPage(text: string): string {
  return text
    .replace(/THE GAZETTE OF INDIA EXTRAORDINARY/gi, "")
    .replace(/\[Part II[^\n]*/gi, "")
    .replace(/Sec\.?\s*1\]/gi, "")
    .replace(/_{8,}/g, "")
    .replace(/^\s*\d{2,3}\s*$/gm, "")
    .trim();
}

function parseFormHeader(text: string): { num: number; title: string } | null {
  const m = text.match(/FORM\s*No\.?\s*(\d+)\s+([\s\S]{3,180}?)(?:\[?\s*See section|\(See section)/i);
  if (!m) return null;
  const title = m[2]
    .replace(/\s+/g, " ")
    .replace(/[–—]/g, "-")
    .trim()
    .replace(/[,:\-]+$/, "");
  return { num: Number(m[1]), title: title || `Form ${m[1]}` };
}

export async function extractForms(pdfPath: string, outDir: string): Promise<FormRecord[]> {
  const pages = await extractPdfPages(pdfPath);
  const start = config.FORMS_PAGE_START;
  const end = Math.min(config.FORMS_PAGE_END, pages.length);
  type Pending = { num: number; title: string; pages: number[]; confidence: number };
  const found: Pending[] = [];

  for (let p = start; p <= end; p++) {
    const raw = pages[p - 1]?.text ?? "";
    const cleaned = cleanPage(raw);
    const header = parseFormHeader(cleaned);
    const formAtTop = /^\s*FORM\s*No/i.test(cleaned.slice(0, 80)) || /^FORM\s*No/im.test(cleaned.split("\n")[0] ?? "");
    if (header && (formAtTop || cleaned.search(/FORM\s*No/i) < 120)) {
      found.push({
        num: header.num,
        title: header.title,
        pages: [p],
        confidence: header.title.length > 8 ? 0.95 : 0.6,
      });
    } else if (found.length) {
      found[found.length - 1].pages.push(p);
    }
  }

  const byNum = new Map<number, Pending>();
  for (const f of found) {
    const prev = byNum.get(f.num);
    if (!prev) byNum.set(f.num, f);
    else prev.pages = [...new Set([...prev.pages, ...f.pages])].sort((a, b) => a - b);
  }

  await mkdir(outDir, { recursive: true });
  const srcBytes = await readFile(pdfPath);
  const srcPdf = await PDFDocument.load(srcBytes);
  const records: FormRecord[] = [];

  for (const f of [...byNum.values()].sort((a, b) => a.num - b.num)) {
    const pageStart = Math.min(...f.pages);
    const pageEnd = Math.max(...f.pages);
    const out = await PDFDocument.create();
    const indices = [];
    for (let i = pageStart; i <= pageEnd; i++) indices.push(i - 1);
    const copied = await out.copyPages(srcPdf, indices);
    copied.forEach((pg) => out.addPage(pg));
    const bytes = await out.save();
    const filename = formFilename(f.num, f.title);
    const abs = path.join(outDir, filename);
    await writeFile(abs, bytes);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const needs_review = f.confidence < 0.8 || f.title.length < 10;
    records.push({
      id: String(f.num),
      form_number: f.num,
      title: f.title,
      page_start: pageStart,
      page_end: pageEnd,
      filename,
      bytes: bytes.length,
      sha256,
      extraction_confidence: f.confidence,
      needs_review,
    });
  }

  const manifestPath = path.join(outDir, "forms_manifest.json");
  await writeFile(manifestPath, JSON.stringify(records, null, 2));
  log.info({ msg: "forms_extracted", count: records.length, outDir });
  return records;
}

export async function loadManifest(outDir = config.FORMS_OUT_DIR): Promise<FormRecord[]> {
  const p = path.join(outDir, "forms_manifest.json");
  const raw = await readFile(p, "utf8");
  return JSON.parse(raw) as FormRecord[];
}
