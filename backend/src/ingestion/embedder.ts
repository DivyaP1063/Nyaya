import { pipeline, env } from "@xenova/transformers";
import { config, EMBED_PREFIX_PASSAGE, EMBED_PREFIX_QUERY } from "../config.js";
import { embedLatency } from "../metrics.js";
import { log } from "../logger.js";

env.allowLocalModels = true;
env.cacheDir = process.env.TRANSFORMERS_CACHE || "./.cache/xenova";

type Extractor = {
  (text: string, opts: Record<string, unknown>): Promise<{ data: Float32Array }>;
};

let extractorPromise: Promise<Extractor> | null = null;

async function getExtractor(): Promise<Extractor> {
  if (!extractorPromise) {
    extractorPromise = pipeline("feature-extraction", config.EMBEDDING_MODEL, {
      quantized: true,
    }) as Promise<Extractor>;
  }
  return extractorPromise;
}

function meanPool(data: Float32Array, dims: number): number[] {
  const out = new Array(dims).fill(0);
  const tokens = data.length / dims;
  for (let t = 0; t < tokens; t++) {
    for (let d = 0; d < dims; d++) out[d] += data[t * dims + d];
  }
  for (let d = 0; d < dims; d++) out[d] /= tokens;
  let norm = 0;
  for (const v of out) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return out.map((v) => v / norm);
}

export async function embedTexts(
  texts: string[],
  kind: "query" | "passage",
): Promise<number[][]> {
  const end = embedLatency.startTimer();
  const extractor = await getExtractor();
  const prefix = kind === "query" ? EMBED_PREFIX_QUERY : EMBED_PREFIX_PASSAGE;
  const vectors: number[][] = [];
  const started = Date.now();
  for (const text of texts) {
    const input = `${prefix}${text.slice(0, 1800)}`;
    const out = await extractor(input, { pooling: "mean", normalize: true });
    const data = out.data;
    if (data.length === config.EMBEDDING_DIM) {
      vectors.push(Array.from(data));
    } else {
      vectors.push(meanPool(data, config.EMBEDDING_DIM));
    }
  }
  end();
  const secs = (Date.now() - started) / 1000;
  log.info({
    msg: "embed_batch",
    n: texts.length,
    seconds: secs,
    throughput: texts.length / Math.max(secs, 0.001),
    model: config.EMBEDDING_MODEL,
    dim: config.EMBEDDING_DIM,
    prefixes: true,
    normalized: true,
    max_seq: 256,
  });
  return vectors;
}

export async function embedQuery(text: string): Promise<number[]> {
  const [v] = await embedTexts([text], "query");
  return v;
}
