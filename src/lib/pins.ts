'use client';
// The tools a visitor pinned, kept in this browser only. One shared store, so every pin button and tool list
// change together (also across open tabs).
// Pinned tools come first in the tool lists.
import { useSyncExternalStore } from 'react';

const KEY = 'zz.pins';
const NONE: string[] = [];

/** The saved text as a list of ids; anything else (nothing saved, bad data) is no pins. */
export function parsePins(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(value) ? [...new Set(value.filter((x): x is string => typeof x === 'string'))] : NONE;
  } catch {
    return NONE;
  }
}

/** Pins go to the end, so the ones already there keep their place. */
export const togglePin = (pins: string[], id: string): string[] =>
  pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id];

/** The same list with the pinned ones first, in the order they were pinned. */
export function pinnedFirst<T extends { id: string }>(list: T[], pins: string[]): T[] {
  const place = (x: T) => (pins.includes(x.id) ? pins.indexOf(x.id) : pins.length);
  return [...list].sort((a, b) => place(a) - place(b));
}

let pins: string[] | null = null;
const listeners = new Set<() => void>();

function read(): string[] {
  if (pins) return pins;
  try {
    pins = parsePins(localStorage.getItem(KEY));
  } catch {
    pins = NONE; // storage is blocked: pins still work for this visit
  }
  return pins;
}

function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    pins = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function toggle(id: string) {
  pins = togglePin(read(), id);
  try {
    localStorage.setItem(KEY, JSON.stringify(pins));
  } catch {
    // not saved, still works for this visit
  }
  listeners.forEach((l) => l());
}

/** Empty on the server and on the first paint, then the saved pins. */
export const usePins = () => useSyncExternalStore(subscribe, read, () => NONE);
