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

export function cleanPage(text: string): string {
  return text
    .replace(/THE GAZETTE OF INDIA EXTRAORDINARY/gi, "")
    .replace(/\[Part II[^\n]*/gi, "")
    .replace(/Sec\.?\s*1\]/gi, "")
    .replace(/SEC\.?\s*1\][^\n]*/gi, "")
    .replace(/_{8,}/g, "")
    .replace(/^\s*\d{2,3}\s*$/gm, "")
    .trim();
}

const KEEP_SPACE_AFTER_INITIAL = new Set([
  "PERSON",
  "WITNESS",
  "WARRANT",
  "COURT",
  "FINE",
  "BOND",
  "SENTENCE",
  "POLICE",
  "NOTICE",
  "ORDER",
  "DISPUTE",
  "PRELIMINARY",
  "PROBABLE",
  "PARTICULAR",
  "PETTY",
  "COMMUTATION",
  "SURETY",
  "NUISANCE",
  "CHARGE",
  "OFFENCE",
  "DOCUMENT",
  "WATER",
  "LAND",
  "SALE",
  "DEATH",
  "ATTACHMENT",
  "APPEARANCE",
  "ATTENDANCE",
  "ACCUSED",
  "JUDGE",
]);

/** Join Gazette letter-spacing: "W ARRANT" -> "WARRANT", but keep "A PERSON". */
export function normalizeFormTitle(raw: string): string {
  let t = raw.replace(/\s+/g, " ").trim();
  let prev = "";
  while (t !== prev) {
    prev = t;
    t = t.replace(/\b([A-Z]) ([A-Z][A-Z']*)\b/g, (all, initial: string, rest: string) =>
      KEEP_SPACE_AFTER_INITIAL.has(rest) ? all : `${initial}${rest}`,
    );
  }
  t = t
    .replace(/\s+'/g, "'")
    .replace(/'\s+/g, "'")
    .replace(/\s+,/g, ",")
    .replace(/,\s+/g, ", ")
    .replace(/\s+-\s+/g, "-")
    .replace(/\(\s*$/g, "")
    .replace(/[.,:\-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return t;
}

export function parseFormHeader(text: string): { num: number; title: string } | null {
  const m = text.match(
    /FORM\s*No\.?\s*(\d+)\s+([\s\S]{3,220}?)(?:\[?\s*)?\(?\s*See section/i,
  );
  if (!m) return null;
  const title = normalizeFormTitle(m[2]);
  return { num: Number(m[1]), title: title || `Form ${m[1]}` };
}

function formStartsOnPage(cleaned: string): { num: number; title: string } | null {
  const line = cleaned.match(/(?:^|\n)\s*FORM\s*No\.?\s*\d+/i);
  if (!line) return null;
  const from = cleaned.search(/FORM\s*No\.?\s*\d+/i);
  return parseFormHeader(cleaned.slice(from));
}

export async function extractForms(pdfPath: string, outDir: string): Promise<FormRecord[]> {
  const pages = await extractPdfPages(pdfPath);
  const start = config.FORMS_PAGE_START;
  const end = Math.min(config.FORMS_PAGE_END, pages.length);
  type Pending = { num: number; title: string; pages: number[]; confidence: number };
  const found: Pending[] = [];

  for (let p = start; p <= end; p++) {
    const cleaned = cleanPage(pages[p - 1]?.text ?? "");
    const header = formStartsOnPage(cleaned);
    if (header && found.at(-1)?.num !== header.num) {
      const confidence = header.title.length >= 6 ? 0.95 : 0.55;
      found.push({ num: header.num, title: header.title, pages: [p], confidence });
    } else if (found.length) {
      found[found.length - 1].pages.push(p);
    }
  }

  await mkdir(outDir, { recursive: true });
  const srcBytes = await readFile(pdfPath);
  const srcPdf = await PDFDocument.load(srcBytes);
  const records: FormRecord[] = [];

  for (const f of found.sort((a, b) => a.num - b.num)) {
    const pageStart = Math.min(...f.pages);
    const pageEnd = Math.max(...f.pages);
    const out = await PDFDocument.create();
    const indices = [];
    for (let i = pageStart; i <= pageEnd; i++) indices.push(i - 1);
    const copied = await out.copyPages(srcPdf, indices);
    copied.forEach((pg) => out.addPage(pg));
    const bytes = await out.save();
    const filename = formFilename(f.num, f.title);
    await writeFile(path.join(outDir, filename), bytes);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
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
      needs_review: f.confidence < 0.8 || f.title.length < 10,
    });
  }

  await writeFile(path.join(outDir, "forms_manifest.json"), JSON.stringify(records, null, 2));
  log.info({ msg: "forms_extracted", count: records.length, outDir });
  return records;
}

export async function loadManifest(outDir = config.FORMS_OUT_DIR): Promise<FormRecord[]> {
  const p = path.join(outDir, "forms_manifest.json");
  const raw = await readFile(p, "utf8");
  return JSON.parse(raw) as FormRecord[];
}
