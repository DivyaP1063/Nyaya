export const openApi = {
  openapi: "3.0.3",
  info: { title: "Nyaya API", version: "1.0.0" },
  paths: {
    "/api/v1/health": { get: { summary: "Liveness", responses: { "200": { description: "ok" } } } },
    "/api/v1/health/ready": { get: { summary: "Readiness" } },
    "/api/v1/metrics": { get: { summary: "Prometheus metrics" } },
    "/api/v1/chat": {
      post: {
        summary: "Streaming chat",
        requestBody: {
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  message: { type: "string" },
                  conversation_id: { type: "string" },
                  stream: { type: "boolean" },
                },
                required: ["message"],
              },
            },
          },
        },
      },
    },
    "/api/v1/documents/upload": { post: { summary: "Upload PDF" } },
    "/api/v1/documents": { get: { summary: "List session documents" } },
    "/api/v1/documents/{id}/status": { get: { summary: "Ingest job status" } },
    "/api/v1/documents/{id}": { delete: { summary: "Delete document and vectors" } },
    "/api/v1/search": { post: { summary: "Raw retrieval debug" } },
    "/api/v1/forms": { get: { summary: "List forms" } },
    "/api/v1/forms/search": { get: { summary: "Search forms" } },
    "/api/v1/forms/{id}/download": { get: { summary: "Download one form" } },
    "/api/v1/forms/download-all": { get: { summary: "Zip of all forms" } },
    "/api/v1/feedback": { post: { summary: "Thumbs up/down" } },
  },
};
