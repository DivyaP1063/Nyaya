export type StatuteChunk = {
  act: string;
  act_short: string;
  chapter: string | null;
  chapter_title: string | null;
  section_number: string;
  section_title: string | null;
  subsection: string | null;
  clause: string | null;
  text: string;
  has_illustration: boolean;
  has_proviso: boolean;
  has_exception: boolean;
  has_explanation: boolean;
  page_start: number;
  page_end: number;
  chunk_id: string;
  source_uri: string;
  ingested_at: string;
  references: string[];
  corpus: "statute" | "document";
};

const HEADER_RE =
  /THE GAZETTE OF INDIA EXTRAORDINARY|\[Part II[^\n]*|Sec\.?\s*1\]|SEC\.?\s*1\]|CG-DL-E-\d+-\d+|REGISTERED N[O0].*|xxxGID[HE]xxx|_{10,}|\b\d{1,3}\s*$/gim;

export function stripGazetteChrome(pageText: string): string {
  return pageText
    .replace(HEADER_RE, "")
    .replace(/\u00ad/g, "")
    .replace(/(\w)-\n(\w)/g, "$1$2")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function detectAct(firstPages: string): {
  act: string;
  act_short: string;
} {
  const t = firstPages.toUpperCase();
  if (t.includes("NAGARIK SURAKSHA")) {
    return {
      act: "Bharatiya Nagarik Suraksha Sanhita, 2023",
      act_short: "BNSS",
    };
  }
  if (t.includes("NYAYA SANHITA")) {
    return { act: "Bharatiya Nyaya Sanhita, 2023", act_short: "BNS" };
  }
  return { act: "Unknown Act", act_short: "ACT" };
}

export function extractReferences(text: string): string[] {
  const refs = new Set<string>();
  const re =
    /\bsections?\s+(\d+)(?:\s*(?:to|and|-)\s*(\d+))?(?:\s*\((\d+[a-z]?)\))?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    refs.add(m[2] ? `ss.${m[1]}-${m[2]}` : m[3] ? `s.${m[1]}(${m[3]})` : `s.${m[1]}`);
  }
  return [...refs];
}

function isTitleish(line: string): boolean {
  const s = line.trim();
  if (!s || s.length > 80) return false;
  if (/^\d+\./.test(s)) return false;
  if (/^[\(\[]/.test(s)) return false;
  if (/provided that/i.test(s)) return false;
  const letters = s.replace(/[^A-Za-z]/g, "");
  if (letters.length < 3) return false;
  const upper = letters.replace(/[^A-Z]/g, "").length;
  return upper / letters.length > 0.45 || /^[A-Z][a-z]+(\s+[A-Z][a-z]+){0,8}$/.test(s);
}

type RawSection = {
  number: string;
  body: string;
  pageStart: number;
  pageEnd: number;
  chapter: string | null;
  chapterTitle: string | null;
  sectionTitle: string | null;
};

/** Forms live in the Second Schedule; do not treat them as sections. */
export function cutAtSchedules(pages: string[]): string[] {
  const idx = pages.findIndex(
    (t, i) =>
      i >= 170 &&
      (/THE SECOND SCHEDULE/i.test(t) || /FORM\s*No\.?\s*1\b/i.test(t)),
  );
  if (idx > 0) return pages.slice(0, idx);
  return pages.length > 189 ? pages.slice(0, 189) : pages;
}

function normalizeHeading(raw: string): string {
  let t = raw.replace(/\s+/g, " ").trim();
  let prev = "";
  while (t !== prev) {
    prev = t;
    t = t.replace(/\b([A-Z]) ([A-Z][A-Z]+)\b/g, (_, a: string, rest: string) =>
      ["OF", "AND", "THE", "OR"].includes(rest) ? `${a} ${rest}` : `${a}${rest}`,
    );
  }
  return t;
}

export function parseStatutePages(
  pages: string[],
  sourceUri: string,
  maxChunkChars = 1800,
): StatuteChunk[] {
  const ingested_at = new Date().toISOString();
  const statutePages = cutAtSchedules(pages);
  const joinedMeta = statutePages.slice(0, 3).join("\n");
  const { act, act_short } = detectAct(joinedMeta);

  const pageOffsets: { page: number; text: string }[] = [];
  const fullParts: string[] = [];
  statutePages.forEach((raw, i) => {
    const text = stripGazetteChrome(raw);
    pageOffsets.push({ page: i + 1, text });
    fullParts.push(`\n[[P${i + 1}]]\n${text}`);
  });
  const full = fullParts.join("\n");

  let currentChapter: string | null = null;
  let currentChapterTitle: string | null = null;
  const sections: RawSection[] = [];

  const chapterRe = /CHAPTER\s+([IVXLCDM]+)\s*\n+([A-Z][A-Z\s,'()\-\.]{3,})/g;
  const chapterHits: { index: number; num: string; title: string }[] = [];
  let cm: RegExpExecArray | null;
  while ((cm = chapterRe.exec(full))) {
    chapterHits.push({
      index: cm.index,
      num: cm[1],
      title: normalizeHeading(cm[2].replace(/\s+/g, " ").trim()),
    });
  }

  const sectionRe = /\n(\d{1,3})\.\s+(?=\(|[A-Z"“])/g;
  const starts: { index: number; num: string }[] = [];
  let sm: RegExpExecArray | null;
  while ((sm = sectionRe.exec(full))) {
    starts.push({ index: sm.index + 1, num: sm[1] });
  }

  for (let i = 0; i < starts.length; i++) {
    const start = starts[i].index;
    const end = i + 1 < starts.length ? starts[i + 1].index : full.length;
    const slice = full.slice(start, end);
    const pageStart = pageOf(slice, start, full) ?? 1;
    const pageEnd = pageOf(full.slice(end - 20, end + 1), end, full) ?? pageStart;
    const ch = latestChapter(chapterHits, start);
    currentChapter = ch?.num ?? currentChapter;
    currentChapterTitle = ch?.title ?? currentChapterTitle;
    sections.push({
      number: starts[i].num,
      body: slice.replace(/\[\[P\d+\]\]/g, "\n").trim(),
      pageStart,
      pageEnd,
      chapter: currentChapter,
      chapterTitle: currentChapterTitle,
      sectionTitle: null,
    });
  }

  assignDelayedTitles(sections);

  const chunks: StatuteChunk[] = [];
  let seq = 0;
  for (const sec of sections) {
    const title = sec.sectionTitle ?? extractSectionTitle(sec.body);
    const flags = {
      has_illustration: /illustration/i.test(sec.body),
      has_proviso: /provided that/i.test(sec.body),
      has_exception: /\bexception\b/i.test(sec.body),
      has_explanation: /\bexplanation\b/i.test(sec.body),
    };
    const pieces = splitSection(sec.body, maxChunkChars);
    pieces.forEach((piece, idx) => {
      const { subsection, clause } = detectSub(piece);
      chunks.push({
        act,
        act_short,
        chapter: sec.chapter,
        chapter_title: sec.chapterTitle,
        section_number: sec.number,
        section_title: title,
        subsection,
        clause,
        text: piece.trim(),
        ...flags,
        page_start: sec.pageStart,
        page_end: sec.pageEnd,
        chunk_id: `${act_short.toLowerCase()}-s${sec.number}-${String(idx + 1).padStart(3, "0")}-${seq++}`,
        source_uri: sourceUri,
        ingested_at,
        references: extractReferences(piece),
        corpus: "statute",
      });
    });
  }
  return chunks;
}

function pageOf(nearby: string, index: number, full: string): number | null {
  const before = full.slice(0, index);
  const matches = [...before.matchAll(/\[\[P(\d+)\]\]/g)];
  if (!matches.length) return null;
  return Number(matches[matches.length - 1][1]);
}

function latestChapter(
  hits: { index: number; num: string; title: string }[],
  at: number,
) {
  let last = null;
  for (const h of hits) {
    if (h.index < at) last = h;
  }
  return last;
}

function peelOrphanTitles(body: string): { body: string; titles: string[] } {
  const lines = body.split("\n");
  let consumed = 0;
  let chars = 0;
  while (consumed < lines.length) {
    const s = lines[consumed].trim();
    const short = s.length > 0 && s.length <= 45 && !/^\d+\./.test(s) && !/^\(\d+/.test(s);
    if (chars >= 60 && short) break;
    chars += s.length;
    consumed += 1;
    if (chars >= 400) break;
  }
  let j = consumed;
  const block: string[] = [];
  while (j < lines.length) {
    const s = lines[j].trim();
    if (!s) {
      j += 1;
      continue;
    }
    if (/^\d+\./.test(s) || /^provided that/i.test(s) || /^\(\d+/.test(s) || s.length > 55) break;
    if (/^(explanation|illustration|exception)\b/i.test(s)) break;
    block.push(s);
    j += 1;
  }
  if (block.length < 3) return { body, titles: [] };
  if (!block.some((l) => /\.$/.test(l))) return { body, titles: [] };
  if (block.some((l) => l.split(/\s+/).length > 8)) return { body, titles: [] };
  const keep = [...lines.slice(0, consumed), ...lines.slice(j)];
  return { body: keep.join("\n").trim(), titles: block };
}

function assignDelayedTitles(sections: RawSection[]) {
  for (let i = 0; i < sections.length; i++) {
    const peeled = peelOrphanTitles(sections[i].body);
    sections[i].body = peeled.body;
    if (!peeled.titles.length) continue;
    const merged: string[] = [];
    let buf: string[] = [];
    const flush = () => {
      if (buf.length) merged.push(normalizeHeading(buf.join(" ")));
      buf = [];
    };
    for (const line of peeled.titles) {
      buf.push(line.replace(/\.$/, ""));
      if (/[.]$/.test(line)) flush();
    }
    flush();
    let slot = 0;
    for (let j = Math.max(0, i - merged.length); j < i && slot < merged.length; j++) {
      if (!sections[j].sectionTitle) {
        sections[j].sectionTitle = merged[slot];
        slot += 1;
      }
    }
    if (slot < merged.length && !sections[i].sectionTitle) {
      sections[i].sectionTitle = merged.slice(slot).join(" ");
    }
  }
  for (const sec of sections) {
    if (!sec.sectionTitle) sec.sectionTitle = extractSectionTitle(sec.body);
  }
}

function extractSectionTitle(body: string): string | null {
  const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);
  const tail: string[] = [];
  for (let i = lines.length - 1; i >= 0 && tail.length < 6; i--) {
    if (/^CHAPTER\s+[IVXLCDM]+/i.test(lines[i])) break;
    if (isTitleish(lines[i])) tail.unshift(lines[i]);
    else break;
  }
  if (tail.length) return tail.join(" ").replace(/\s+/g, " ");
  const first = lines[0]?.replace(/^\d+\.\s+/, "") ?? "";
  const em = first.match(/^([A-Za-z][A-Za-z\s,]{3,80})\.—/);
  return em ? em[1].trim() : null;
}

function splitSection(body: string, maxChars: number): string[] {
  const cleaned = body.replace(/\n{3,}/g, "\n\n").trim();
  if (cleaned.length <= maxChars) return [cleaned];

  const subStarts = [...cleaned.matchAll(/(?=^|\n)(\(\d+[a-z]?\)|\([a-z]\))\s/gi)];
  if (subStarts.length < 2) {
    return splitSentences(cleaned, maxChars);
  }

  const parts: string[] = [];
  const indices = subStarts.map((m) => m.index ?? 0);
  const preamble = cleaned.slice(0, indices[0]).trim();
  for (let i = 0; i < indices.length; i++) {
    const from = indices[i];
    const to = i + 1 < indices.length ? indices[i + 1] : cleaned.length;
    let block = cleaned.slice(from, to).trim();
    if (preamble && i === 0) block = `${preamble}\n${block}`;
    else if (preamble) block = `${preamble}\n\n${block}`;
    if (block.length <= maxChars) parts.push(block);
    else parts.push(...splitSentences(block, maxChars));
  }
  return parts.length ? parts : [cleaned];
}

function splitSentences(text: string, maxChars: number): string[] {
  const sentences = text.split(/(?<=\.)\s+(?=[A-Z(])/);
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if ((buf + " " + s).trim().length > maxChars && buf) {
      out.push(buf.trim());
      buf = s;
    } else buf = (buf + " " + s).trim();
  }
  if (buf) out.push(buf.trim());
  return out;
}

function detectSub(text: string): { subsection: string | null; clause: string | null } {
  const sub = text.match(/\((\d+[a-z]?)\)/);
  const clause = text.match(/\(([a-z])\)/i);
  return {
    subsection: sub ? `(${sub[1]})` : null,
    clause: clause && !/^\d/.test(clause[1]) ? `(${clause[1]})` : null,
  };
}
