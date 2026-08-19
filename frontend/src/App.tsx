import { useEffect, useState } from "react";
import { ChatPanel } from "./ChatPanel";
import { FormsPanel } from "./FormsPanel";

export default function App() {
  const [tab, setTab] = useState<"chat" | "forms">("chat");
  const [dark, setDark] = useState(() => localStorage.getItem("nyaya-theme") === "dark");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("nyaya-theme", dark ? "dark" : "light");
  }, [dark]);

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-stone-300 px-4 py-3 dark:border-stone-800">
        <div>
          <p className="font-ui text-xs uppercase tracking-[0.2em] text-brass">Nyaya</p>
          <h1 className="font-sans text-xl">Legal assistant</h1>
        </div>
        <nav className="flex items-center gap-1 rounded-lg bg-stone-200 p-1 dark:bg-stone-800" aria-label="Panels">
          <button className={`rounded-md px-3 py-1.5 text-sm ${tab === "chat" ? "bg-white dark:bg-stone-700" : ""}`} onClick={() => setTab("chat")}>
            Chat
          </button>
          <button className={`rounded-md px-3 py-1.5 text-sm ${tab === "forms" ? "bg-white dark:bg-stone-700" : ""}`} onClick={() => setTab("forms")}>
            Forms
          </button>
        </nav>
        <div className="flex items-center gap-3">
          <p className="hidden text-xs opacity-60 md:block">Not legal advice</p>
          <button className="text-sm" onClick={() => setDark((d) => !d)} aria-pressed={dark}>
            {dark ? "Light" : "Dark"}
          </button>
        </div>
      </header>
      <main className="min-h-0 flex-1">{tab === "chat" ? <ChatPanel /> : <FormsPanel />}</main>
    </div>
  );
}
