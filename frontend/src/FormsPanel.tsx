import { useEffect, useState } from "react";
import { api, type FormRow } from "./api";

const API = import.meta.env.VITE_API_URL || "";

export function FormsPanel() {
  const [rows, setRows] = useState<FormRow[]>([]);
  const [q, setQ] = useState("");
  const [preview, setPreview] = useState<FormRow | null>(null);

  useEffect(() => {
    api.forms().then(setRows).catch(() => setRows([]));
  }, []);

  async function search(value: string) {
    setQ(value);
    if (!value) {
      setRows(await api.forms());
      return;
    }
    setRows(await api.searchForms(value));
  }

  return (
    <div className="flex h-full min-h-0 font-ui">
      <div className="flex min-w-0 flex-1 flex-col p-4 md:p-6">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            className="min-w-[200px] flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 dark:border-stone-700 dark:bg-stone-900"
            placeholder="Search forms by title or number"
            value={q}
            onChange={(e) => search(e.target.value)}
            aria-label="Search forms"
          />
          <a className="rounded-lg bg-ink px-3 py-2 text-sm text-paper dark:bg-stone-100 dark:text-stone-900" href={`${API}/api/v1/forms/download-all`}>
            Download all (zip)
          </a>
        </div>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white px-3 py-3 dark:border-stone-800 dark:bg-stone-900">
              <div>
                <p className="font-medium">
                  Form {r.form_number}. {r.title}
                </p>
                <p className="text-xs opacity-60">
                  pp. {r.page_start}–{r.page_end} · {(r.bytes / 1024).toFixed(1)} KB
                </p>
              </div>
              <div className="flex gap-2">
                <button className="text-sm text-brass" onClick={() => setPreview(r)}>
                  Preview
                </button>
                <a className="text-sm" href={`${API}/api/v1/forms/${r.id}/download`}>
                  Download
                </a>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {preview && (
        <aside className="hidden w-[420px] border-l border-stone-300 dark:border-stone-800 lg:block">
          <div className="flex items-center justify-between p-3">
            <p className="text-sm">Form {preview.form_number}</p>
            <button onClick={() => setPreview(null)}>Close</button>
          </div>
          <iframe title="Form preview" className="h-[calc(100%-48px)] w-full" src={`${API}/api/v1/forms/${preview.id}/preview`} />
        </aside>
      )}
    </div>
  );
}
