import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export type PageText = { page: number; text: string };

export async function extractPdfPages(filePath: string): Promise<PageText[]> {
  const data = new Uint8Array(await readFile(filePath));
  const pdf = await getDocument({ data }).promise;
  const pages: PageText[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items = content.items as Array<{ str?: string; hasEOL?: boolean }>;
    let text = "";
    for (const item of items) {
      text += item.str ?? "";
      text += item.hasEOL ? "\n" : " ";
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
    const pdf = await getDocument({ data }).promise;
    await pdf.getPage(1);
    return Boolean((pdf as { isEncrypted?: boolean }).isEncrypted);
  } catch {
    return true;
  }
}
