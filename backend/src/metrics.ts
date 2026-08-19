import client from "prom-client";

export const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });

export const httpRequests = new client.Counter({
  name: "nyaya_http_requests_total",
  help: "HTTP requests",
  labelNames: ["method", "route", "status"],
  registers: [registry],
});

export const httpLatency = new client.Histogram({
  name: "nyaya_http_request_duration_seconds",
  help: "HTTP latency",
  labelNames: ["route"],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30],
  registers: [registry],
});

export const embedLatency = new client.Histogram({
  name: "nyaya_embedding_duration_seconds",
  help: "Embedding latency",
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  registers: [registry],
});

export const retrievalLatency = new client.Histogram({
  name: "nyaya_retrieval_duration_seconds",
  help: "Retrieval latency",
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  registers: [registry],
});

export const tokenUsage = new client.Counter({
  name: "nyaya_llm_tokens_total",
  help: "LLM tokens",
  labelNames: ["direction"],
  registers: [registry],
});

export const queryCostUsd = new client.Counter({
  name: "nyaya_llm_cost_usd_total",
  help: "Estimated LLM spend in USD",
  registers: [registry],
});

export const uploadsTotal = new client.Counter({
  name: "nyaya_uploads_total",
  help: "Document uploads",
  registers: [registry],
});

export const refusalsTotal = new client.Counter({
  name: "nyaya_refusals_total",
  help: "Out-of-scope or low-confidence refusals",
  registers: [registry],
});

export const vectorDbUp = new client.Gauge({
  name: "nyaya_vector_db_up",
  help: "1 if Qdrant is reachable",
  registers: [registry],
});
