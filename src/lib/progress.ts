// Practice progress. Kept in this browser, and in the account as well once someone signs in.
import { accountId, api, me, signedIn, type PracticeLine } from "./account";

export interface Saved extends PracticeLine {
  /** Not sent to the account yet. */
  unsent?: 1;
  /** The account couldn't take it, so it's only in this browser. */
  refused?: 1;
  /** When the account's copy this was built on was last played, and whether any run since then had a miss. */
  base?: number; reset?: boolean;
}
type Store = Record<string, Saved>;

/** Lines from before signing in stay separate until their owner says to bring them over. */
const LOCAL = "still-in-book:v1";
/** Each account has its own copy, so two people sharing a browser never see or send each other's. */
const key = (who = accountId()) => (who ? `${LOCAL}:${who}` : LOCAL);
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

/** Takes the account's list as the truth, apart from runs it hasn't been sent or couldn't take. */
export function adopt(practice: PracticeLine[], k = key()) {
  if (k === LOCAL) return;
  write({ ...Object.fromEntries(practice.map((p) => [id(p), p])), ...Object.fromEntries(Object.entries(read(k)).filter(([, s]) => s.unsent || s.refused)) }, k);
}
/** What signing out would lose. */
export const unsent = (who = accountId()) => (who ? Object.values(read(key(who))).filter((s) => s.unsent || s.refused) : []);

export async function sync() {
  const { user, practice } = await me(true);
  if (!user) return;
  adopt(practice, key(user.id));
  await send();
}
interface Sent { practice: PracticeLine[]; full: number; refused: number[] }
const FULL = "Your account holds 1,000 practice lines, which is the most it can. Remove some to add more.";
const refusal = (n: number) => `${n === 1 ? "One line" : `${n} lines`} couldn't be added to your account, so ${n === 1 ? "it stays" : "they stay"} in this browser only.`;
async function send() {
  const k = key();
  if (k === LOCAL) return;
  const waiting = Object.values(read(k)).filter((s) => s.unsent).slice(0, 200);
  if (!waiting.length) return;
  const { practice, full, refused } = await api<Sent>("PUT", "/practice", { lines: waiting.map((s) => ({ ...plain(s), base: s.base ?? 0, reset: !!s.reset })) });
  const now = read(k), there = new Set(practice.map(id));
  waiting.forEach((s, i) => {
    const mine = now[id(s)];
    // A run finished while this was on its way still has to go.
    if (mine?.at !== s.at) return;
    if (refused.includes(i)) { delete mine.unsent; mine.refused = 1; }
    else if (there.has(id(s))) delete mine.unsent;
  });
  write(now, k);
  adopt(practice, k);
  if (full) throw new Error(FULL);
  if (refused.length) throw new Error(refusal(refused.length));
}

// A run finished without a connection goes as soon as there is one.
addEventListener("online", () => { if (signedIn()) send().catch(() => {}); });

/** Saves a finished run for whoever was signed in when it began. Clean runs are asked again later; a run with misses comes back tomorrow. */
export function record(line: Pick<Saved, "slug" | "name" | "moves" | "side">, misses: number, who = accountId()): Saved | null {
  const at = key(who), store = read(at);
  const k = id(line);
  const prev = store[k];
  const now = Date.now();
  // Practising twice in a day shouldn't push the next date further out.
  const early = prev && prev.due > now;
  const box = misses ? 0 : early ? prev.box : Math.min((prev?.box ?? -1) + 1, GAPS.length - 1);
  const saved: Saved = { ...line, box, misses, at: now, due: early && !misses ? prev.due : dayStart(now, GAPS[box]), ...(who ? { unsent: 1, base: prev?.unsent ? prev.base : prev?.at ?? 0, reset: misses > 0 || !!(prev?.unsent && prev.reset) } : {}) };
  store[k] = saved;
  const kept = write(store, at);
  // If this fails, the run stays marked and goes with the next one.
  if (who && who === accountId()) send().catch(() => {});
  return kept ? saved : null;
}

export async function forget(s: Saved) {
  if (signedIn() && !s.refused) await api("DELETE", "/practice", { slug: s.slug, side: s.side, moves: s.moves });
  const store = read();
  delete store[id(s)];
  write(store);
}

/** Lines practiced here before signing in. */
export const leftBehind = () => Object.values(read(LOCAL));
export async function bringOver() {
  const lines = leftBehind(), k = key(), kept: Saved[] = [];
  for (let i = 0; i < lines.length; i += 200) {
    const part = lines.slice(i, i + 200);
    const { practice, full, refused } = await api<Sent>("PUT", "/practice", { lines: part.map((s) => plain({ ...s, box: s.box ?? 0, misses: s.misses ?? 0, at: s.at ?? 0 })) });
    adopt(practice, k);
    if (full) throw new Error(FULL);
    kept.push(...refused.map((n): Saved => ({ ...part[n], refused: 1 })));
  }
  if (kept.length && !write({ ...read(k), ...Object.fromEntries(kept.map((s) => [id(s), s])) }, k)) throw new Error(refusal(kept.length));
  try { localStorage.removeItem(LOCAL); } catch { /* blocked */ }
  if (kept.length) throw new Error(refusal(kept.length));
}
/** On signing out, the account's copy leaves this browser. */
export const clearAccount = (who: string) => { try { localStorage.removeItem(key(who)); } catch { /* blocked */ } };

export function when(due: number, now = Date.now()) {
  const days = Math.round((dayStart(due) - dayStart(now)) / DAY);
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}
