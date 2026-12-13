'use client';
// Zee's conversations, kept in this browser until deleted (the app keeps them on the phone: src/zee/historyStore.ts).
// Never sent anywhere except the turns that go to Gemini with a new question. Newest first.
import { useSyncExternalStore } from 'react';

export type ZeeRole = 'user' | 'model';
export type ZeeMessage = { id: string; role: ZeeRole; text: string; createdAt: number; /** Study with a PDF: the pages the answer used. */ pages?: number[] };
export type ZeeConversation = { id: string; title: string; createdAt: number; updatedAt: number; messages: ZeeMessage[]; /** the PDF studied in it (its name; the text stays only while the page is open) */ pdf?: string };

const KEY = 'zz.zee';
const MAX = 50;
const listeners = new Set<() => void>();
let cache: ZeeConversation[] | null = null;

function read(): ZeeConversation[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as ZeeConversation[];
    cache = Array.isArray(v) ? v.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages)) : [];
  } catch {
    cache = [];
  }
  return cache;
}
function write(list: ZeeConversation[]) {
  cache = list.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // full or private: kept for this visit
  }
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
const EMPTY: ZeeConversation[] = [];
export const useZeeHistory = () => useSyncExternalStore(subscribe, read, () => EMPTY);

/** A conversation is named after its first question: one line, at most 60 characters. */
export function titleFrom(question: string): string {
  const line = question.replace(/\s+/g, ' ').trim();
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line;
}

export function saveConversation(c: ZeeConversation) {
  write([c, ...read().filter((x) => x.id !== c.id)]);
}
export const deleteConversation = (id: string) => write(read().filter((x) => x.id !== id));
export const deleteAllConversations = () => write([]);
