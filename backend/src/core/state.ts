import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";

const ROOT = config.STATE_DIR;

export type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages: { id: string; role: "user" | "assistant"; content: string; sources?: unknown; costUsd?: number }[];
};

export type DocMeta = {
  id: string;
  filename: string;
  status: "queued" | "parsing" | "chunking" | "embedding" | "ready" | "failed";
  progress: number;
  error?: string;
  job_id: string;
  created_at: string;
};

async function sessionDir(sessionId: string) {
  const dir = path.join(ROOT, sessionId);
  await mkdir(dir, { recursive: true });
  return dir;
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export async function listConversations(sessionId: string): Promise<Conversation[]> {
  const dir = await sessionDir(sessionId);
  return readJson(path.join(dir, "conversations.json"), []);
}

export async function saveConversations(sessionId: string, convos: Conversation[]) {
  const dir = await sessionDir(sessionId);
  await writeFile(path.join(dir, "conversations.json"), JSON.stringify(convos, null, 2));
}

export async function upsertConversation(sessionId: string, convo: Conversation) {
  const all = await listConversations(sessionId);
  const i = all.findIndex((c) => c.id === convo.id);
  if (i >= 0) all[i] = convo;
  else all.unshift(convo);
  await saveConversations(sessionId, all);
  return convo;
}

export async function deleteConversation(sessionId: string, id: string) {
  const all = (await listConversations(sessionId)).filter((c) => c.id !== id);
  await saveConversations(sessionId, all);
}

export async function listDocs(sessionId: string): Promise<DocMeta[]> {
  const dir = await sessionDir(sessionId);
  return readJson(path.join(dir, "documents.json"), []);
}

export async function saveDocs(sessionId: string, docs: DocMeta[]) {
  const dir = await sessionDir(sessionId);
  await writeFile(path.join(dir, "documents.json"), JSON.stringify(docs, null, 2));
}

export async function getDoc(sessionId: string, id: string): Promise<DocMeta | undefined> {
  return (await listDocs(sessionId)).find((d) => d.id === id);
}

export async function upsertDoc(sessionId: string, doc: DocMeta) {
  const all = await listDocs(sessionId);
  const i = all.findIndex((d) => d.id === doc.id);
  if (i >= 0) all[i] = doc;
  else all.unshift(doc);
  await saveDocs(sessionId, all);
  return doc;
}

export async function removeDoc(sessionId: string, id: string) {
  await saveDocs(sessionId, (await listDocs(sessionId)).filter((d) => d.id !== id));
  const upload = path.join(ROOT, sessionId, "uploads", id);
  await rm(upload, { recursive: true, force: true });
}

export async function appendFeedback(row: unknown) {
  await mkdir(ROOT, { recursive: true });
  const file = path.join(ROOT, "feedback.jsonl");
  await writeFile(file, JSON.stringify({ ...row as object, id: randomUUID(), at: new Date().toISOString() }) + "\n", {
    flag: "a",
  });
}

export function newId() {
  return randomUUID();
}
