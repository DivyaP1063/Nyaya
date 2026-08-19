import { Router } from "express";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { config } from "../config.js";
import { loadManifest } from "../forms/extract.js";

const createArchive = createRequire(import.meta.url)("archiver") as (
  format: string,
  opts?: { zlib?: { level: number } },
) => {
  pipe: (s: NodeJS.WritableStream) => void;
  file: (p: string, o: { name: string }) => void;
  finalize: () => Promise<void>;
};

export const formsRouter = Router();

formsRouter.get("/forms", async (_req, res) => {
  try {
    const rows = await loadManifest();
    res.json(
      rows.map((r) => ({
        id: r.id,
        form_number: r.form_number,
        title: r.title,
        page_start: r.page_start,
        page_end: r.page_end,
        bytes: r.bytes,
        filename: r.filename,
        needs_review: r.needs_review,
      })),
    );
  } catch {
    res.json([]);
  }
});

formsRouter.get("/forms/search", async (req, res) => {
  const q = String(req.query.q || "").toLowerCase();
  const rows = await loadManifest().catch(() => []);
  res.json(
    rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        String(r.form_number).includes(q) ||
        r.filename.toLowerCase().includes(q),
    ),
  );
});

formsRouter.get("/forms/download-all", async (_req, res) => {
  const rows = await loadManifest();
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", 'attachment; filename="bnss-forms.zip"');
  const zip = createArchive("zip", { zlib: { level: 9 } });
  zip.pipe(res);
  for (const r of rows) {
    zip.file(path.join(config.FORMS_OUT_DIR, r.filename), { name: r.filename });
  }
  await zip.finalize();
});

formsRouter.get("/forms/:id/download", async (req, res) => {
  const rows = await loadManifest();
  const row = rows.find((r) => r.id === req.params.id || String(r.form_number) === req.params.id);
  if (!row) return res.status(404).json({ error: "not_found" });
  const abs = path.join(config.FORMS_OUT_DIR, row.filename);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${row.filename}"`);
  createReadStream(abs).pipe(res);
});

formsRouter.get("/forms/:id/preview", async (req, res) => {
  const rows = await loadManifest();
  const row = rows.find((r) => r.id === req.params.id);
  if (!row) return res.status(404).json({ error: "not_found" });
  const abs = path.join(config.FORMS_OUT_DIR, row.filename);
  const buf = await readFile(abs);
  res.setHeader("Content-Type", "application/pdf");
  res.send(buf);
});
