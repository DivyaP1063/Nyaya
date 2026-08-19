import { config } from "../config.js";
import { tokenUsage, queryCostUsd } from "../metrics.js";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type GenResult = {
  text: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

function cost(inTok: number, outTok: number) {
  return (inTok / 1e6) * config.LLM_INPUT_COST_PER_M + (outTok / 1e6) * config.LLM_OUTPUT_COST_PER_M;
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (config.LLM_API_KEY) h.Authorization = `Bearer ${config.LLM_API_KEY}`;
  if (config.LLM_PROVIDER === "openrouter") {
    h["HTTP-Referer"] = "https://github.com/nyaya-legal-rag";
    h["X-Title"] = "Nyaya";
  }
  return h;
}

export async function complete(messages: ChatMessage[]): Promise<GenResult> {
  const res = await fetch(`${config.LLM_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model: config.LLM_MODEL,
      messages,
      temperature: 0.1,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LLM ${res.status}: ${body.slice(0, 400)}`);
  }
  const json = (await res.json()) as {
    choices: { message: { content: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = json.choices[0]?.message?.content ?? "";
  const inputTokens = json.usage?.prompt_tokens ?? 0;
  const outputTokens = json.usage?.completion_tokens ?? 0;
  tokenUsage.inc({ direction: "input" }, inputTokens);
  tokenUsage.inc({ direction: "output" }, outputTokens);
  const costUsd = cost(inputTokens, outputTokens);
  queryCostUsd.inc(costUsd);
  return { text, inputTokens, outputTokens, costUsd };
}

export async function* streamComplete(messages: ChatMessage[]): AsyncGenerator<string> {
  const res = await fetch(`${config.LLM_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model: config.LLM_MODEL,
      messages,
      temperature: 0.1,
      stream: true,
    }),
  });
  if (!res.ok || !res.body) {
    const body = res.ok ? "empty body" : await res.text();
    throw new Error(`LLM ${res.status}: ${body.slice(0, 400)}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      const s = line.trim();
      if (!s.startsWith("data:")) continue;
      const data = s.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const json = JSON.parse(data) as {
          choices: { delta?: { content?: string } }[];
        };
        const piece = json.choices[0]?.delta?.content;
        if (piece) yield piece;
      } catch {
        /* keep-alive */
      }
    }
  }
}
