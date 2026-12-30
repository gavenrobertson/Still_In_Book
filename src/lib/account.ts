// Talks to the account server. Everything on the site works without it.
import { unseen } from "./seen";
import type { Look } from "./look";
import { reducedMotion } from "./motion";
import type { Side } from "./types";
import { url } from "./text";

export type Job = "white" | "e4" | "d4";
export interface Playing { job: Job; rank: 1 | 2; slug: string; opening: string }
export interface SavedOpening { slug: string; moves: string; created: number; opening: string }
export interface PracticeLine { slug: string; side: Side; moves: string; name: string; box: number; due: number; misses: number; at: number }
/** A Chess.com account: linked, or waiting for its code to show up. */
export interface Linked { name: string; linked: boolean; code: string | null; ratings: Partial<Record<"bullet" | "blitz" | "rapid" | "daily", number>>; checked: number | null }
export interface Account {
  /** Which ways in are switched on besides email and password. */
  google: boolean; resets: boolean;
  user: { id: string; name: string | null; listed: boolean; created: number; email: string | null; google: boolean; look: Look | null; /** The username was reported, so nobody else sees it. */ barred: boolean; /** Signed in here within the last few minutes. */ fresh: boolean } | null;
  chess: Linked | null;
  playing: Playing[]; saved: SavedOpening[]; practice: PracticeLine[];
}

export const JOBS: Record<Job, string> = { white: "As White", e4: "Against 1.e4", d4: "Against anything else" };
export const JOB_HELP: Record<Job, string> = { white: "You make the first move.", e4: "White starts with the king's pawn.", d4: "White starts 1.d4, 1.c4 or something rarer." };
export const RANKS = { 1: "Primary", 2: "Secondary" } as const;
const FLAG = "still-in-book:account", THEN = "still-in-book:then";

// Reading `localStorage` itself throws when the browser blocks site data, so it's only touched inside these.
type Where = "localStorage" | "sessionStorage";
const keep = (where: Where, key: string, value: string | null) => { try { if (value === null) window[where].removeItem(key); else window[where].setItem(key, value); } catch { /* blocked */ } };
const get = (where: Where, key: string) => { try { return window[where].getItem(key); } catch { return null; } };

const cookieId = () => { try { return document.cookie.match(/(?:^|; )sib-account=([\w-]+)/)?.[1] ?? null; } catch { return null; } };

/** The account this page is showing. The server leaves its id in a cookie, so visitors without one never call the server. If another tab signs in as someone else, the server refuses changes from this page until it catches up. */
let id = cookieId();
/** Someone was signed in here, and their sign-in has since run out. */
export const lapsed = !id && !!get("localStorage", FLAG);
export const accountId = () => id;
export const signedIn = () => !!id;
/** The copy in localStorage is how other tabs hear about it. */
const pin = (to: string | null) => { id = to; document.documentElement.classList.toggle("signed-in", !!to); if (get("localStorage", FLAG) !== to) keep("localStorage", FLAG, to); };
export const signedOutHere = () => pin(null);
const listeners: (() => void)[] = [];
const switched = () => { asked = null; document.querySelectorAll<HTMLDialogElement>("dialog.ask").forEach((d) => d.close()); listeners.forEach((f) => f()); };
/** Runs when this page turns out to be showing an account that isn't the one signed in now. */
export function onSwitch(then: () => void) {
  listeners.push(then);
  if (listeners.length > 1) return;
  const check = () => { const now = cookieId(); if (now !== id) { id = now; switched(); } };
  addEventListener("storage", (e) => { if (e.key === FLAG || e.key === null) check(); });
  addEventListener("pageshow", (e) => { if (e.persisted) check(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
}

export async function api<T = unknown>(method: "GET" | "PUT" | "POST" | "DELETE", path: string, data?: unknown): Promise<T> {
  // A page got ready early asks for nothing until it's opened.
  if (unseen) await unseen;
  let res: Response;
  const body = data ? JSON.stringify(data) : undefined;
  const headers: Record<string, string> = { ...(data ? { "Content-Type": "application/json" } : {}), ...(method !== "GET" && id ? { "X-Account": id } : {}) };
  try { res = await fetch(url(`/api${path}`), { method, headers, body, /* A change still arrives if they leave the page straight after. Browsers cap these at 64 KB. */ keepalive: method !== "GET" && (body?.length ?? 0) < 30_000 }); }
  catch { throw new Error("We couldn't reach your account. Check your connection, then try again."); }
  const out = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (res.status === 401) { asked = null; pin(null); }
  if (!res.ok || !out) throw new Error(out?.error ?? "Accounts aren't available right now. Try again in a minute.");
  return out;
}

let asked: Promise<Account> | null = null;
export const me = (again = false) => {
  if (again || !asked) asked = api<Account>("GET", "/me").then((a) => {
    const was = id;
    pin(a.user?.id ?? null);
    if (was && id && was !== id) switched();
    return a;
  }).catch((e) => { asked = null; throw e; });
  return asked;
};
/** A file of ours. An error page counts as a failure. */
export const file = async <T>(path: string): Promise<T> => { const res = await fetch(path); if (!res.ok) throw new Error(`${path} ${res.status}`); return res.json(); };

// ---- something the visitor pressed before signing in, finished for them when they come back
export type Then = { do: "save"; slug: string; moves: string } | { do: "play" };
export const remember = (t: Then) => keep("sessionStorage", THEN, JSON.stringify({ ...t, on: location.pathname }));
export function recallThen(): Then | null {
  const raw = get("sessionStorage", THEN);
  keep("sessionStorage", THEN, null);
  try { const t = JSON.parse(raw ?? "null"); return t?.on === location.pathname ? t : null; } catch { return null; }
}

/** Runs once per page: says whether someone has just signed in, and tidies the address. */
export function arrive() {
  const here = new URL(location.href);
  if (!here.searchParams.has("welcome")) return false;
  here.searchParams.delete("welcome");
  history.replaceState(null, "", here.pathname + here.search + here.hash);
  return true;
}

// ---- dialogs
export function dialog(title: string, ...content: (Node | string)[]) {
  const d = document.createElement("dialog"), h = document.createElement("h2"), close = document.createElement("button");
  d.className = "ask";
  h.textContent = title;
  h.id = "ask-title";
  d.setAttribute("aria-labelledby", h.id);
  close.type = "button";
  close.className = "link";
  close.textContent = "Not now";
  close.addEventListener("click", () => d.close());
  d.append(h, ...content, close);
  // Pressing the dimmed page closes it. The dialog's own edges, and a press that began inside, don't count.
  const outside = (e: MouseEvent) => { const b = d.getBoundingClientRect(); return e.target === d && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom); };
  let began = false;
  d.addEventListener("pointerdown", (e) => { began = outside(e); });
  d.addEventListener("click", (e) => { if (began && outside(e)) d.close(); });
  // It slides shut before it goes. By then another one may be open, so it gives its names up first.
  d.addEventListener("close", () => {
    if (reducedMotion()) return d.remove();
    d.inert = true;
    d.removeAttribute("aria-labelledby");
    d.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    setTimeout(() => d.remove(), 240);
  });
  document.body.append(d);
  d.showModal();
  return d;
}
export function para(text: string, cls = "") { const p = document.createElement("p"); p.className = cls; p.textContent = text; return p; }
