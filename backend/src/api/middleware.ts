import type { Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { httpLatency, httpRequests } from "../metrics.js";
import { createLogger } from "../logger.js";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      sessionId: string;
      log: ReturnType<typeof createLogger>;
    }
  }
}

export function requestId(req: Request, res: Response, next: NextFunction) {
  req.requestId = String(req.header("x-request-id") || randomUUID());
  res.setHeader("x-request-id", req.requestId);
  req.log = createLogger(req.requestId);
  next();
}

export function session(req: Request, res: Response, next: NextFunction) {
  const cookie = req.headers.cookie || "";
  const m = cookie.match(/nyaya_session=([a-f0-9-]{36})/i);
  const header = req.header("x-session-id");
  const id = header || m?.[1] || randomUUID();
  req.sessionId = id;
  res.cookie("nyaya_session", id, { httpOnly: false, sameSite: "lax", maxAge: 30 * 86400 * 1000 });
  next();
}

export function metricsMw(req: Request, res: Response, next: NextFunction) {
  const route = req.route?.path || req.path;
  const end = httpLatency.startTimer({ route });
  res.on("finish", () => {
    httpRequests.inc({ method: req.method, route, status: String(res.statusCode) });
    end();
  });
  next();
}
