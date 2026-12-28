// Practice progress. Kept in this browser, and in the account as well once someone signs in.
import { accountId, api, me, signedIn, type PracticeLine } from "./account";

export interface Saved extends PracticeLine { /** Not sent to the account yet. */ unsent?: 1 }
type Store = Record<string, Saved>;

/** Lines from before signing in stay separate until their owner says to bring them over. */
const LOCAL = "still-in-book:v1";
/** Each account has its own copy, so two people sharing a browser never see or send each other's. */
const key = () => { const id = accountId(); return id ? `${LOCAL}:${id}` : LOCAL; };
const DAY = 86_400_000;
/** Days until the next practice, by how many clean runs in a row. */
const GAPS = [1, 3, 7, 21, 60];

const read = (k = key()): Store => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(k) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw as Store).filter(([, s]) => s && typeof s.moves === "string" && typeof s.slug === "string" && typeof s.name === "string" && typeof s.due === "number"));
  } catch { return {}; }
};
const write = (s: Store, k = key()) => { try { localStorage.setItem(k, JSON.stringify(s)); return true; } catch { return false; } };

/** Midnight at the start of a day, so a line is ready all day and not at the hour it was last played. */
const dayStart = (time: number, plus = 0) => { const d = new Date(time); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + plus); return d.getTime(); };

const id = (s: Pick<Saved, "slug" | "moves" | "side">) => `${s.slug}|${s.side}|${s.moves}`;
const plain = ({ slug, side, moves, name, box, due, misses, at }: Saved): PracticeLine => ({ slug, side, moves, name, box, due, misses, at });

export const all = () => Object.values(read()).sort((a, b) => a.due - b.due);
export const isDue = (s: Pick<Saved, "due">, now = Date.now()) => s.due <= now;

/** Takes the account's list as the truth, apart from runs it hasn't been sent. */
export function adopt(practice: PracticeLine[]) {
  if (!signedIn()) return;
  write({ ...Object.fromEntries(practice.map((p) => [id(p), p])), ...Object.fromEntries(Object.entries(read()).filter(([, s]) => s.unsent)) });
}
export const unsent = () => (signedIn() ? Object.values(read()).filter((s) => s.unsent) : []);

export async function sync() {
  const { user, practice } = await me(true);
  if (!user) return;
  adopt(practice);
  await send();
}
const FULL = "Your account holds 1,000 practice lines, which is the most it can. Remove some to add more.";
async function send() {
  const k = key(), waiting = unsent().slice(0, 200);
  if (!waiting.length) return;
  const { practice, full } = await api<{ practice: PracticeLine[]; full: number }>("PUT", "/practice", { lines: waiting.map(plain) });
  const now = read(k), there = new Set(practice.map(id));
  // Anything that didn't fit stays marked. A run finished while this was on its way does too.
  for (const s of waiting) if (now[id(s)]?.at === s.at && (there.has(id(s)) || !full)) delete now[id(s)].unsent;
  write(now, k);
  adopt(practice);
  if (full) throw new Error(FULL);
}

/** Saves a finished run. Clean runs are asked again later; a run with misses comes back tomorrow. */
export function record(line: Pick<Saved, "slug" | "name" | "moves" | "side">, misses: number): Saved | null {
  const store = read();
  const k = id(line);
  const prev = store[k];
  const now = Date.now();
  // Practising twice in a day shouldn't push the next date further out.
  const early = prev && prev.due > now;
  const box = misses ? 0 : early ? prev.box : Math.min((prev?.box ?? -1) + 1, GAPS.length - 1);
  const saved: Saved = { ...line, box, misses, at: now, due: early && !misses ? prev.due : dayStart(now, GAPS[box]), ...(signedIn() ? { unsent: 1 } : {}) };
  store[k] = saved;
  const kept = write(store);
  // If this fails, the run stays marked and goes with the next one.
  if (signedIn()) send().catch(() => {});
  return kept ? saved : null;
}

export async function forget(s: Saved) {
  if (signedIn()) await api("DELETE", "/practice", { slug: s.slug, side: s.side, moves: s.moves });
  const store = read();
  delete store[id(s)];
  write(store);
}

/** Lines practiced here before signing in. */
export const leftBehind = () => Object.values(read(LOCAL));
export async function bringOver() {
  const lines = leftBehind();
  for (let i = 0; i < lines.length; i += 200) {
    const { practice, full } = await api<{ practice: PracticeLine[]; full: number }>("PUT", "/practice", { lines: lines.slice(i, i + 200).map((s) => plain({ ...s, box: s.box ?? 0, misses: s.misses ?? 0, at: s.at ?? 0 })) });
    adopt(practice);
    if (full) throw new Error(FULL);
  }
  try { localStorage.removeItem(LOCAL); } catch { /* blocked */ }
}
/** On signing out, the account's copy leaves this browser. */
export const clearAccount = () => { if (signedIn()) try { localStorage.removeItem(key()); } catch { /* blocked */ } };

export function when(due: number, now = Date.now()) {
  const days = Math.round((dayStart(due) - dayStart(now)) / DAY);
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}
