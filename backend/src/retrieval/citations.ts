import type { Hit } from "./store.js";

const CITE_RE = /\[(BNS|BNSS|ACT)\s+s\.(\d{1,3}[a-z]?)(?:\(([^)]+)\))?\]/gi;

export function formatCite(hit: Hit): string {
  const c = hit.chunk;
  const sub = c.subsection ? c.subsection.replace(/[()]/g, "") : "";
  const inner = sub ? `(${sub})` : "";
  return `[${c.act_short} s.${c.section_number}${inner}]`;
}

export function extractCitedSections(answer: string): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(CITE_RE.source, "gi");
  while ((m = re.exec(answer))) {
    out.push(`${m[1]}:${m[2]}`);
  }
  return out;
}

export function validateCitations(answer: string, hits: Hit[]): { ok: boolean; stripped: string } {
  const allowed = new Set(
    hits.map((h) => `${h.chunk.act_short}:${h.chunk.section_number}`),
  );
  const stripped = answer.replace(CITE_RE, (full, act, sec) => {
    return allowed.has(`${act}:${sec}`) ? full : "";
  });
  const remaining = extractCitedSections(stripped);
  const invented = extractCitedSections(answer).filter((x) => !allowed.has(x.replace(":", ":")));
  const bad = extractCitedSections(answer).some((x) => !allowed.has(x));
  return { ok: !bad && remaining.length === extractCitedSections(answer).length, stripped };
}

export function sourcePanel(hits: Hit[]) {
  return hits.map((h) => ({
    chunk_id: h.chunk.chunk_id,
    act: h.chunk.act,
    act_short: h.chunk.act_short,
    section_number: h.chunk.section_number,
    section_title: h.chunk.section_title,
    page_start: h.chunk.page_start,
    page_end: h.chunk.page_end,
    corpus: h.chunk.corpus,
    filename: h.chunk.filename ?? null,
    text: h.chunk.text,
    score: h.score,
    cite: h.chunk.corpus === "statute" ? formatCite(h) : `[User doc p.${h.chunk.page_start}]`,
  }));
}
