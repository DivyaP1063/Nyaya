import { config } from "./config.js";
import { createApp } from "./app.js";
import { log } from "./logger.js";
import { ensureCollections, pingQdrant } from "./retrieval/store.js";
import { warmupStatuteBm25 } from "./retrieval/warmup.js";
import { createIngestWorker } from "./workers/queues.js";

const app = createApp();

await pingQdrant();
await ensureCollections();
await warmupStatuteBm25().catch((e) => log.warn({ msg: "bm25_warm_skip", err: String(e) }));

if (process.env.RUN_WORKER_IN_API === "true") {
  createIngestWorker();
  log.info({ msg: "in_process_worker" });
}

app.listen(config.PORT, () => {
  log.info({ msg: "api_listen", port: config.PORT, docs: "/docs" });
});
