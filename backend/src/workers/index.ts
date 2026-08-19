import { log } from "../logger.js";
import { createIngestWorker } from "./queues.js";
import { ensureCollections, pingQdrant } from "../retrieval/store.js";

await pingQdrant();
await ensureCollections();
const worker = createIngestWorker();
worker.on("completed", (job) => log.info({ msg: "job_done", id: job.id }));
worker.on("failed", (job, err) => log.error({ msg: "job_failed", id: job?.id, err: String(err) }));
log.info({ msg: "worker_started" });
