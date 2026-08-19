const API = import.meta.env.VITE_API_URL || "";

export type Source = {
  chunk_id: string;
  cite: string;
  text: string;
  page_start: number;
  page_end: number;
  section_number: string;
  section_title: string | null;
  corpus: string;
};

export type Conversation = {
  id: string;
  title: string;
  messages: { id: string; role: "user" | "assistant"; content: string; sources?: Source[] }[];
};

export type FormRow = {
  id: string;
  form_number: number;
  title: string;
  page_start: number;
  page_end: number;
  bytes: number;
  filename: string;
};

export type DocRow = {
  id: string;
  filename: string;
  status: string;
  progress: number;
  error?: string;
};

async function req(path: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}`, { credentials: "include", ...init });
  if (!res.ok) throw new Error(await res.text());
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  conversations: () => req("/api/v1/conversations") as Promise<Conversation[]>,
  rename: (id: string, title: string) =>
    req(`/api/v1/conversations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }),
  deleteConvo: (id: string) => req(`/api/v1/conversations/${id}`, { method: "DELETE" }),
  forms: () => req("/api/v1/forms") as Promise<FormRow[]>,
  searchForms: (q: string) => req(`/api/v1/forms/search?q=${encodeURIComponent(q)}`) as Promise<FormRow[]>,
  docs: () => req("/api/v1/documents") as Promise<DocRow[]>,
  docStatus: (id: string) => req(`/api/v1/documents/${id}/status`) as Promise<DocRow>,
  deleteDoc: (id: string) => req(`/api/v1/documents/${id}`, { method: "DELETE" }),
  feedback: (vote: string, text?: string) =>
    req("/api/v1/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vote, text }),
    }),
  ready: () => req("/api/v1/health/ready"),
};

export async function uploadPdf(file: File, onProgress: (stage: string) => void) {
  const fd = new FormData();
  fd.append("file", file);
  onProgress("parse");
  const res = await fetch(`${API}/api/v1/documents/upload`, { method: "POST", body: fd, credentials: "include" });
  if (!res.ok) throw new Error(await res.text());
  const body = (await res.json()) as { document_id: string };
  onProgress("chunk");
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 800));
    const st = await api.docStatus(body.document_id);
    onProgress(st.status);
    if (st.status === "ready" || st.status === "failed") return st;
  }
  throw new Error("timeout");
}

export async function streamChat(
  message: string,
  conversationId: string | null,
  onMeta: (m: { conversation_id: string; sources: Source[] }) => void,
  onToken: (t: string) => void,
  onDone: (full: string) => void,
  signal: AbortSignal,
) {
  const res = await fetch(`${API}/api/v1/chat`, {
    method: "POST",
    credentials: "include",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, conversation_id: conversationId, stream: true }),
  });
  if (!res.ok || !res.body) throw new Error(await res.text());
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    for (const block of parts) {
      const ev = block.match(/^event: (\w+)/)?.[1];
      const dataLine = block.split("\n").find((l) => l.startsWith("data:"));
      if (!ev || !dataLine) continue;
      const data = JSON.parse(dataLine.slice(5).trim());
      if (ev === "meta") onMeta(data);
      if (ev === "token") {
        full += data.token;
        onToken(data.token);
      }
      if (ev === "error") {
        const msg = data.detail || data.error || "model error";
        full += full ? "" : `Error: ${msg}`;
        onToken(full.startsWith("Error") ? "" : `Error: ${msg}`);
      }
      if (ev === "done") onDone(data.content || full);
    }
  }
}
