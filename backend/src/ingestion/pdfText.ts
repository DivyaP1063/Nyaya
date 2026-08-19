import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export type PageText = { page: number; text: string };

const require = createRequire(import.meta.url);
const pdfjsRoot = path.dirname(require.resolve("pdfjs-dist/package.json"));
const standardFontDataUrl = `${pathToFileURL(path.join(pdfjsRoot, "standard_fonts")).href}/`;

async function loadPdf(data: Uint8Array) {
  return getDocument({ data, standardFontDataUrl }).promise;
}

export async function extractPdfPages(filePath: string): Promise<PageText[]> {
  const data = new Uint8Array(await readFile(filePath));
  const pdf = await loadPdf(data);
  const pages: PageText[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items = content.items as Array<{ str?: string; hasEOL?: boolean }>;
    let text = "";
    for (const item of items) {
      text += item.str ?? "";
      if (item.hasEOL) text += "\n";
    }
    pages.push({ page: i, text: text.replace(/[ \t]{2,}/g, " ").trim() });
  }
  return pages;
}

export async function pdfLooksEncryptedOrCorrupt(filePath: string): Promise<boolean> {
  try {
    const buf = await readFile(filePath);
    if (!buf.subarray(0, 5).toString().includes("%PDF")) return true;
    const data = new Uint8Array(buf);
    const pdf = await loadPdf(data);
    await pdf.getPage(1);
    return Boolean((pdf as { isEncrypted?: boolean }).isEncrypted);
  } catch {
    return true;
  }
}
