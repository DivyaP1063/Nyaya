import { z } from "zod";
import { config as loadEnv } from "dotenv";
import path from "node:path";
import { existsSync } from "node:fs";

const envFile = existsSync(path.resolve("../.env"))
  ? path.resolve("../.env")
  : existsSync(path.resolve(".env"))
    ? path.resolve(".env")
    : undefined;
if (envFile) loadEnv({ path: envFile, override: true });

const Env = z.object({
  NODE_ENV: z.string().default("development"),
  LOG_LEVEL: z.string().default("info"),
  PORT: z.coerce.number().default(8000),
  FRONTEND_ORIGIN: z.string().default("http://localhost:5173"),
  PUBLIC_API_URL: z.string().default("http://localhost:8000"),
  SESSION_SECRET: z.string().min(8).default("change-me-to-a-long-random-string"),
  LLM_PROVIDER: z
    .enum(["ollama", "groq", "openrouter", "openai", "gemini"])
    .default("ollama"),
  LLM_MODEL: z.string().default("llama3.1:8b"),
  LLM_API_KEY: z.string().optional().default(""),
  LLM_BASE_URL: z.string().default("http://127.0.0.1:11434/v1"),
  LLM_INPUT_COST_PER_M: z.coerce.number().default(0.05),
  LLM_OUTPUT_COST_PER_M: z.coerce.number().default(0.08),
  QDRANT_URL: z.string().default("http://127.0.0.1:6333"),
  REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
  EMBEDDING_MODEL: z.string().default("Xenova/all-MiniLM-L6-v2"),
  EMBEDDING_DIM: z.coerce.number().default(384),
  RETRIEVAL_TOP_K: z.coerce.number().default(20),
  RERANK_TOP_K: z.coerce.number().default(8),
  CONFIDENCE_THRESHOLD: z.coerce.number().default(0.01),
  MAX_CONTEXT_CHUNKS: z.coerce.number().default(8),
  MAX_UPLOAD_MB: z.coerce.number().default(20),
  ALLOWED_MIME: z.string().default("application/pdf"),
  BNS_PDF_PATH: z.string().default("../data/raw/bns.pdf"),
  FORMS_OUT_DIR: z.string().default("../data/forms"),
  FORMS_PAGE_START: z.coerce.number().default(190),
  FORMS_PAGE_END: z.coerce.number().default(249),
  CHUNKS_PATH: z.string().default("../data/index/chunks.json"),
  STATE_DIR: z.string().default("../data/state"),
  RATE_LIMIT_CHAT_PER_MIN: z.coerce.number().default(20),
  RATE_LIMIT_UPLOAD_PER_MIN: z.coerce.number().default(5),
});

export type Config = z.infer<typeof Env>;
export const config: Config = Env.parse(process.env);

export const STATUTE_COLLECTION = "nyaya_statute";
export const DOC_COLLECTION = "nyaya_documents";
export const EMBED_PREFIX_QUERY = "query: ";
export const EMBED_PREFIX_PASSAGE = "passage: ";
