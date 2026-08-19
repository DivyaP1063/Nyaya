import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import { config } from "./config.js";
import { chatRouter } from "./api/chat.js";
import { docsRouter } from "./api/documents.js";
import { formsRouter } from "./api/forms.js";
import { healthRouter } from "./api/health.js";
import { metricsMw, requestId, session } from "./api/middleware.js";
import { searchRouter } from "./api/search.js";
import { openApi } from "./openapi.js";

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.FRONTEND_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());
  app.use(requestId);
  app.use(session);
  app.use(metricsMw);
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApi));
  app.get("/api/v1/openapi.json", (_req, res) => res.json(openApi));
  app.use("/api/v1", healthRouter);
  app.use("/api/v1", chatRouter);
  app.use("/api/v1", docsRouter);
  app.use("/api/v1", formsRouter);
  app.use("/api/v1", searchRouter);
  app.use((err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    req.log?.error({ err: err.message });
    res.status(500).json({ error: "internal", request_id: req.requestId });
  });
  return app;
}
