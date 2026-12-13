'use client';
// Chat choices kept in this browser (the app keeps the same on the phone: src/chat/chatPrefs.ts, hiddenStore.ts and
// Settings' seenDelete): a deleted chat leaves the list until a newer message comes, a cleared chat hides its messages
// up to that moment, "Delete for me" hides one message (until it would have been deleted anyway), and the default
// "Messages delete" for new chats. The block list itself is in the account (users/{uid}/private/blocks), not here.
import { useSyncExternalStore } from 'react';
import { DEFAULT_SEEN_DELETE, asSeenDelete, type SeenDelete } from './format';

type Prefs = {
  /** chat id -> when it was deleted (it comes back with a message after that) */
  deleted: Record<string, number>;
  /** chat id -> messages sent up to then are hidden */
  cleared: Record<string, number>;
  /** message id -> when it would have been deleted anyway */
  hidden: Record<string, number>;
  /** "Messages delete" for new chats (minutes; 0 = 24 hours after sending) */
  seenDelete: SeenDelete;
};

const KEY = 'zz.chatPrefs';
const EMPTY: Prefs = { deleted: {}, cleared: {}, hidden: {}, seenDelete: DEFAULT_SEEN_DELETE };
const listeners = new Set<() => void>();
let cache: Prefs | null = null;

function read(): Prefs {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Prefs> | null;
    const now = Date.now();
    cache = {
      deleted: v?.deleted ?? {},
      cleared: v?.cleared ?? {},
      // forget hidden messages that are gone anyway, so the list never grows
      hidden: Object.fromEntries(Object.entries(v?.hidden ?? {}).filter(([, until]) => until > now)),
      seenDelete: asSeenDelete(v?.seenDelete) ?? DEFAULT_SEEN_DELETE,
    };
  } catch {
    cache = { ...EMPTY };
  }
  return cache;
}

function write(patch: Partial<Prefs>) {
  cache = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // private window: kept for this visit
  }
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

export const useChatPrefs = () => useSyncExternalStore(subscribe, read, () => EMPTY);
export const chatPrefs = () => read();

/** Delete chat (for me): it leaves the list, and if it comes back only the new messages show. */
export function deleteChat(id: string) {
  const now = Date.now();
  const p = read();
  write({ deleted: { ...p.deleted, [id]: now }, cleared: { ...p.cleared, [id]: now } });
}
/** Clear chat (for me): its messages up to now are hidden here. */
export const clearChat = (id: string) => write({ cleared: { ...read().cleared, [id]: Date.now() } });
/** Delete for me: one message hidden here until it would have been deleted anyway. */
export const hideMessage = (id: string, expiresAt: number) => write({ hidden: { ...read().hidden, [id]: expiresAt } });
export const setDefaultSeenDelete = (v: SeenDelete) => write({ seenDelete: v });
