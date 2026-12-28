// Talks to the account server. Everything on the site works without it.
import type { Side } from "./types";
import { url } from "./text";

export type Job = "white" | "e4" | "d4";
export type Provider = "google" | "lichess";
export interface Playing { job: Job; rank: 1 | 2; slug: string; opening: string }
export interface SavedOpening { slug: string; moves: string; created: number; opening: string }
export interface PracticeLine { slug: string; side: Side; moves: string; name: string; box: number; due: number; misses: number; at: number }
export interface Account {
  providers: Provider[];
  user: { id: string; name: string | null; listed: boolean; created: number; logins: Provider[] } | null;
  playing: Playing[]; saved: SavedOpening[]; practice: PracticeLine[];
}

export const JOBS: Record<Job, string> = { white: "As White", e4: "Against 1.e4", d4: "Against anything else" };
export const JOB_HELP: Record<Job, string> = { white: "You make the first move.", e4: "White starts with the king's pawn.", d4: "White starts 1.d4, 1.c4 or something rarer." };
export const RANKS = { 1: "Primary", 2: "Secondary" } as const;
export const PROVIDERS: Record<Provider, string> = { google: "Google", lichess: "Lichess" };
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
const pin = (to: string | null) => { id = to; if (get("localStorage", FLAG) !== to) keep("localStorage", FLAG, to); };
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
  let res: Response;
  const headers: Record<string, string> = { ...(data ? { "Content-Type": "application/json" } : {}), ...(method !== "GET" && id ? { "X-Account": id } : {}) };
  try { res = await fetch(url(`/api${path}`), { method, headers, body: data ? JSON.stringify(data) : undefined }); }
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
export const file = async <T>(path: string): Promise<T> => { const res = await fetch(url(path)); if (!res.ok) throw new Error(`${path} ${res.status}`); return res.json(); };

export const signInLink = (p: Provider, next = location.pathname + location.search) => url(`/api/auth/${p}?next=${encodeURIComponent(next)}`);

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
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
export function para(text: string, cls = "") { const p = document.createElement("p"); p.className = cls; p.textContent = text; return p; }

const GOOGLE = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;
/** With `link`, the buttons add another way in to this account instead of signing in. */
export function signInButtons(list: Provider[], next?: string, link?: (p: Provider) => void) {
  const box = document.createElement("div");
  box.className = "sign-in";
  for (const p of list) {
    const a = document.createElement(link ? "button" : "a");
    a.className = `btn ${p}`;
    if (a instanceof HTMLAnchorElement) a.href = signInLink(p, next);
    else { a.type = "button"; a.addEventListener("click", () => link!(p)); }
    if (p === "google") a.innerHTML = GOOGLE;
    a.append(`${link ? "Add" : "Continue with"} ${PROVIDERS[p]}`);
    box.append(a);
  }
  return box;
}
export const PROMISE = "Google gives us an account number, Lichess gives us your username there. We never get your email address or password.";
export async function askToSignIn(title: string, next?: string) {
  try {
    const { providers } = await me(true);
    dialog(title, para("Sign in and it's kept for you on every device. It's free."), signInButtons(providers, next), para(PROMISE, "soft small"));
  } catch { dialog("Accounts aren't available right now", para("Try again in a minute. Everything else still works.")).querySelector(":scope > .link")!.textContent = "Close"; }
}
