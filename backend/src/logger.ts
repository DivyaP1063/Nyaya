import pino from "pino";
import { config } from "./config.js";

export function createLogger(requestId?: string) {
  return pino({
    level: config.LOG_LEVEL,
    base: requestId ? { request_id: requestId } : {},
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

export const log = createLogger();
