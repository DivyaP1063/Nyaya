import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const GOLD = path.resolve("../eval/golden_set.jsonl");
const OUT = path.resolve("../eval/results");

type Row = { q: string; expected_sections: string[]; type: string };

async function search(q: string) {
  const res = await fetch(process.env.API_URL || "http://127.0.0.1:8000/api/v1/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q }),
  });
  return res.json() as Promise<{
    hits: { chunk: { act_short: string; section_number: string } }[];
    refuse: boolean;
  }>;
}

function recAt(expected: string[], hits: { chunk: { act_short: string; section_number: string } }[], k: number) {
  if (!expected.length) return 1;
  const got = new Set(hits.slice(0, k).map((h) => `${h.chunk.act_short} s.${h.chunk.section_number}`));
  return expected.some((e) => got.has(e)) ? 1 : 0;
}

const rows: Row[] = (await readFile(GOLD, "utf8"))
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l) as Row);

let r5 = 0;
let r10 = 0;
let mrr = 0;
let refuseOk = 0;
let refuseN = 0;

for (const row of rows) {
  const t0 = Date.now();
  const result = await search(row.q);
  const latency = Date.now() - t0;
  if (row.type === "must_refuse") {
    refuseN += 1;
    if (result.refuse || !result.hits?.length) refuseOk += 1;
    continue;
  }
  r5 += recAt(row.expected_sections, result.hits || [], 5);
  r10 += recAt(row.expected_sections, result.hits || [], 10);
  const rank = (result.hits || []).findIndex((h) =>
    row.expected_sections.includes(`${h.chunk.act_short} s.${h.chunk.section_number}`),
  );
  mrr += rank >= 0 ? 1 / (rank + 1) : 0;
  void latency;
}

const n = rows.filter((r) => r.type !== "must_refuse").length;
const summary = {
  n,
  recall_at_5: r5 / n,
  recall_at_10: r10 / n,
  mrr: mrr / n,
  refusal_rate: refuseN ? refuseOk / refuseN : 0,
  config: process.env.EVAL_CONFIG || "hybrid-minilm",
};

await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, `${summary.config}.json`), JSON.stringify(summary, null, 2));
console.log(summary);
