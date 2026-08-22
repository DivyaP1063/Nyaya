import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { retrieve } from "../retrieval/engine.js";
import { ensureCollections, pingQdrant } from "../retrieval/store.js";
import { warmupStatuteBm25 } from "../retrieval/warmup.js";

const GOLD = path.resolve("../eval/golden_set.jsonl");
const OUT = path.resolve("../eval/results");

type Row = { q: string; expected_sections: string[]; type: string };
type Mode = "hybrid" | "dense";

function percentile(sorted: number[], p: number) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function recAt(
  expected: string[],
  hits: { chunk: { act_short: string; section_number: string } }[],
  k: number,
) {
  if (!expected.length) return 1;
  const got = new Set(hits.slice(0, k).map((h) => `${h.chunk.act_short} s.${h.chunk.section_number}`));
  return expected.some((e) => got.has(e)) ? 1 : 0;
}

async function runConfig(rows: Row[], mode: Mode) {
  let r5 = 0;
  let r10 = 0;
  let mrr = 0;
  let refuseOk = 0;
  let refuseN = 0;
  const latencies: number[] = [];

  for (const row of rows) {
    const t0 = Date.now();
    const result = await retrieve({
      query: row.q,
      sessionId: "eval-session",
      hasDocs: false,
      mode,
    });
    latencies.push(Date.now() - t0);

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
  }

  const n = rows.filter((r) => r.type !== "must_refuse").length;
  const sorted = [...latencies].sort((a, b) => a - b);
  const name = mode === "hybrid" ? "hybrid-minilm" : "dense-only";
  return {
    n,
    config: name,
    mode,
    recall_at_5: n ? r5 / n : 0,
    recall_at_10: n ? r10 / n : 0,
    mrr: n ? mrr / n : 0,
    refusal_rate: refuseN ? refuseOk / refuseN : 0,
    must_refuse_n: refuseN,
    retrieval_latency_ms: {
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      mean: sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0,
    },
    note: "Retrieval-only eval (no LLM generation). Citation accuracy requires chat eval.",
  };
}

const rows: Row[] = (await readFile(GOLD, "utf8"))
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l) as Row);

await pingQdrant();
await ensureCollections();
await warmupStatuteBm25();

const only = (process.env.EVAL_CONFIG || "").trim();
const modes: Mode[] =
  only === "dense-only" || only === "dense"
    ? ["dense"]
    : only === "hybrid-minilm" || only === "hybrid"
      ? ["hybrid"]
      : ["hybrid", "dense"];

await mkdir(OUT, { recursive: true });
const summaries = [];
for (const mode of modes) {
  const summary = await runConfig(rows, mode);
  summaries.push(summary);
  await writeFile(path.join(OUT, `${summary.config}.json`), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}
await writeFile(path.join(OUT, "summary.json"), JSON.stringify({ ran_at: new Date().toISOString(), summaries }, null, 2));
