import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { api, streamChat, uploadPdf, type Conversation, type DocRow, type Source } from "./api";

const EXAMPLES = [
  "What is section 1 BNSS?",
  "How is a summons served when the person cannot be found?",
  "What is the form of a warrant of arrest?",
  "Does this Sanhita apply to Nagaland by default?",
];

export function ChatPanel() {
  const [convos, setConvos] = useState<Conversation[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [drawer, setDrawer] = useState<Source | null>(null);
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [stage, setStage] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const convo = convos.find((c) => c.id === active);

  async function refresh() {
    const [c, d] = await Promise.all([api.conversations(), api.docs()]);
    setConvos(c);
    setDocs(d);
    if (!active && c[0]) setActive(c[0].id);
  }

  useEffect(() => {
    refresh().catch(() => undefined);
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [streaming, convo?.messages.length]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setStreaming("");
    setInput("");
    abort.current = new AbortController();
    const userMsg = { id: crypto.randomUUID(), role: "user" as const, content: text };
    setConvos((prev) => {
      const id = active ?? crypto.randomUUID();
      if (!active) setActive(id);
      const found = prev.find((c) => c.id === id);
      if (!found) return [{ id, title: text.slice(0, 48), messages: [userMsg] }, ...prev];
      return prev.map((c) => (c.id === id ? { ...c, messages: [...c.messages, userMsg] } : c));
    });
    try {
      await streamChat(
        text,
        active,
        (m) => {
          setActive(m.conversation_id);
          setSources(m.sources || []);
        },
        (t) => setStreaming((s) => s + t),
        async () => {
          setStreaming("");
          await refresh();
        },
        abort.current.signal,
      );
    } catch (e) {
      setStreaming(`Error: ${e instanceof Error ? e.message : "model timeout"}`);
    } finally {
      setBusy(false);
    }
  }

  const rendered = useMemo(() => renderCites(streaming || "", sources, setDrawer), [streaming, sources]);

  return (
    <div className="flex h-full min-h-0 font-ui">
      <aside className="hidden w-56 shrink-0 border-r border-stone-300/70 bg-stone-100/80 dark:border-stone-800 dark:bg-stone-900 md:flex md:flex-col">
        <button
          className="m-3 rounded-md bg-ink px-3 py-2 text-sm text-paper dark:bg-stone-100 dark:text-stone-900"
          onClick={() => {
            setActive(null);
            setSources([]);
          }}
        >
          New chat
        </button>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2">
          {convos.map((c) => (
            <li key={c.id} className="mb-1 flex items-center gap-1">
              <button
                className={`flex-1 truncate rounded px-2 py-1 text-left text-sm ${c.id === active ? "bg-brass/20" : "hover:bg-stone-200 dark:hover:bg-stone-800"}`}
                onClick={() => setActive(c.id)}
              >
                {c.title}
              </button>
              <button aria-label="Delete conversation" className="text-xs opacity-60" onClick={() => api.deleteConvo(c.id).then(refresh)}>
                ×
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t border-stone-300 p-3 text-xs dark:border-stone-800">
          <p className="mb-2 font-medium">Uploads</p>
          {docs.map((d) => (
            <p key={d.id} className="truncate">
              {d.filename} · {d.status} {d.progress}%
            </p>
          ))}
        </div>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-10">
          {!convo?.messages.length && !streaming && (
            <div className="mx-auto max-w-2xl">
              <h2 className="font-sans text-3xl">Ask the Sanhita</h2>
              <p className="mt-2 text-sm opacity-70">Answers cite Act and Section. This is not legal advice.</p>
              <div className="mt-6 grid gap-2">
                {EXAMPLES.map((q) => (
                  <button key={q} className="rounded-lg border border-stone-300 px-4 py-3 text-left hover:border-brass dark:border-stone-700" onClick={() => send(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mx-auto max-w-2xl space-y-6">
            {convo?.messages.map((m) => (
              <article key={m.id} className={m.role === "user" ? "text-right" : ""}>
                <div className={`inline-block max-w-full rounded-2xl px-4 py-3 text-left ${m.role === "user" ? "bg-ink text-paper dark:bg-stone-200 dark:text-stone-900" : "bg-white shadow-sm dark:bg-stone-900"}`}>
                  {m.role === "assistant" ? (
                    <MarkdownCites text={m.content} sources={(m.sources as Source[]) || sources} onCite={setDrawer} />
                  ) : (
                    <p>{m.content}</p>
                  )}
                </div>
                {m.role === "assistant" && (
                  <div className="mt-2 flex gap-2 text-xs">
                    <button onClick={() => api.feedback("up")}>Helpful</button>
                    <button onClick={() => api.feedback("down")}>Not helpful</button>
                    <button
                      onClick={() => navigator.clipboard.writeText(m.content)}
                    >
                      Copy
                    </button>
                  </div>
                )}
              </article>
            ))}
            {streaming && (
              <article className="rounded-2xl bg-white px-4 py-3 shadow-sm dark:bg-stone-900">
                {rendered}
              </article>
            )}
            <div ref={bottom} />
          </div>
        </div>
        <form
          className="border-t border-stone-300 p-3 dark:border-stone-800"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <label className="mx-auto flex max-w-2xl items-end gap-2 rounded-xl border border-stone-300 bg-white p-2 dark:border-stone-700 dark:bg-stone-900">
            <input
              type="file"
              accept="application/pdf"
              className="sr-only"
              id="pdf"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  await uploadPdf(f, setStage);
                  await refresh();
                } catch (err) {
                  setStage(err instanceof Error ? err.message : "upload failed");
                }
              }}
            />
            <label htmlFor="pdf" className="cursor-pointer px-2 py-2 text-sm text-brass">
              {stage ? stage : "PDF"}
            </label>
            <textarea
              rows={1}
              className="min-h-[44px] flex-1 resize-none bg-transparent py-2 outline-none"
              placeholder="Ask a question…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
            />
            {busy ? (
              <button type="button" className="px-3 py-2" onClick={() => abort.current?.abort()}>
                Stop
              </button>
            ) : (
              <button type="submit" className="rounded-lg bg-brass px-3 py-2 text-white">
                Send
              </button>
            )}
          </label>
        </form>
      </section>
      {drawer && (
        <div className="fixed inset-0 z-20 flex justify-end bg-black/40" onClick={() => setDrawer(null)}>
          <aside className="h-full w-full max-w-md overflow-y-auto bg-paper p-6 dark:bg-stone-950" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Source">
            <button className="mb-4 text-sm" onClick={() => setDrawer(null)}>
              Close
            </button>
            <p className="text-sm text-brass">{drawer.cite}</p>
            <p className="text-xs opacity-70">
              pp. {drawer.page_start}–{drawer.page_end} · {drawer.section_title}
            </p>
            <pre className="mt-4 whitespace-pre-wrap font-sans text-sm">{drawer.text}</pre>
          </aside>
        </div>
      )}
    </div>
  );
}

function MarkdownCites({
  text,
  sources,
  onCite,
}: {
  text: string;
  sources: Source[];
  onCite: (s: Source) => void;
}) {
  return <div className="prose-nyaya font-sans text-[17px] leading-7">{renderCites(text, sources, onCite)}</div>;
}

function renderCites(text: string, sources: Source[], onCite: (s: Source) => void) {
  const parts = text.split(/(\[(?:BNS|BNSS|ACT)\s+s\.[^\]]+\]|\[User doc[^\]]+\])/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("[")) {
          const src = sources.find((s) => s.cite === p) || sources[0];
          return (
            <button
              key={i}
              className="mx-0.5 inline rounded-full bg-brass/15 px-2 py-0.5 text-xs text-brass"
              onClick={() => src && onCite(src)}
            >
              {p}
            </button>
          );
        }
        return (
          <ReactMarkdown key={i} components={{ p: ({ children }) => <p className="mb-2">{children}</p> }}>
            {p}
          </ReactMarkdown>
        );
      })}
    </>
  );
}
