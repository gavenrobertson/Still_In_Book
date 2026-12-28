// Practice progress, kept in this browser only.
import type { Side } from "./types";

export interface Saved { slug: string; name: string; moves: string; side: Side; box: number; due: number; misses: number; at: number }
type Store = Record<string, Saved>;

const KEY = "still-in-book:v1";
const DAY = 86_400_000;
/** Days until the next practice, by how many clean runs in a row. */
const GAPS = [1, 3, 7, 21, 60];

const read = (): Store => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Store; } catch { return {}; }
};
const write = (s: Store) => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };

const id = (slug: string, moves: string, side: Side) => `${slug}|${side}|${moves}`;

export const all = () => Object.values(read()).sort((a, b) => a.due - b.due);
export const isDue = (s: Saved, now = Date.now()) => s.due <= now;

/** Saves a finished run. Clean runs are asked again later; a run with misses comes back tomorrow. */
export function record(line: Pick<Saved, "slug" | "name" | "moves" | "side">, misses: number): Saved | null {
  const store = read();
  const k = id(line.slug, line.moves, line.side);
  const prev = store[k];
  const now = Date.now();
  // Practising twice in a day shouldn't push the next date further out.
  const early = prev && prev.box > 0 && prev.due > now;
  const box = misses ? 0 : early ? prev.box : Math.min((prev?.box ?? -1) + 1, GAPS.length - 1);
  const saved: Saved = { ...line, box, misses, at: now, due: early && !misses ? prev.due : now + GAPS[box] * DAY };
  store[k] = saved;
  return write(store) ? saved : null;
}

export function forget(s: Saved) {
  const store = read();
  delete store[id(s.slug, s.moves, s.side)];
  write(store);
}

export function when(due: number, now = Date.now()) {
  const days = Math.ceil((due - now) / DAY);
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}
