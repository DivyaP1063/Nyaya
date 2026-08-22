import { Router } from "express";
import { createReadStream, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ZipArchive } from "archiver";
import { config } from "../config.js";
import { loadManifest } from "../forms/extract.js";

export const formsRouter = Router();

function formsDir(): string {
  return path.resolve(config.FORMS_OUT_DIR);
}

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
  try {
    const rows = await loadManifest();
    const dir = formsDir();
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", 'attachment; filename="bnss-forms.zip"');
    const zip = new ZipArchive({ zlib: { level: 6 } });
    zip.on("error", (err: Error) => {
      if (!res.headersSent) res.status(500).json({ error: err.message });
      else res.destroy(err);
    });
    zip.pipe(res);
    for (const r of rows) {
      const abs = path.join(dir, r.filename);
      if (existsSync(abs)) zip.file(abs, { name: r.filename });
    }
    await zip.finalize();
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: String(err) });
  }
});

formsRouter.get("/forms/:id/download", async (req, res) => {
  const rows = await loadManifest();
  const row = rows.find((r) => r.id === req.params.id || String(r.form_number) === req.params.id);
  if (!row) return res.status(404).json({ error: "not_found" });
  const abs = path.join(formsDir(), row.filename);
  if (!existsSync(abs)) return res.status(404).json({ error: "file_missing" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${row.filename}"`);
  createReadStream(abs).pipe(res);
});

formsRouter.get("/forms/:id/preview", async (req, res) => {
  const rows = await loadManifest();
  const row = rows.find((r) => r.id === req.params.id);
  if (!row) return res.status(404).json({ error: "not_found" });
  const abs = path.join(formsDir(), row.filename);
  if (!existsSync(abs)) return res.status(404).json({ error: "file_missing" });
  const buf = await readFile(abs);
  res.setHeader("Content-Type", "application/pdf");
  res.send(buf);
});
