// Shared by the pages that show what someone plays: Me, the community, and a player's own page.
import { JOB_HELP, JOBS, para, RANKS, type Job, type Playing } from "./account";
import { drawDiagram } from "./draw";
import { room } from "./press";
import { movesParam, moveText, url } from "./text";
import type { Side } from "./types";

export interface Opening { slug: string; name: string; side: Side; jobs: Job[]; common: "main" | "side" | "rare"; main: string[] }
export type Pace = "bullet" | "blitz" | "rapid" | "daily";
/** `partly`: linked before we kept every rating, so the others are unknown and not missing. */
export interface Chess { name: string; ratings: Partial<Record<Pace, number>>; partly?: boolean }
export interface Player { name: string; chess: Chess | null; playing: Playing[] }

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export const button = (text: string, cls: string, press: () => void) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", press); return room(b); };
export const openingPage = (slug: string, moves: string[] = [], learn?: Side) => url(`/openings/${slug}/`) + (moves.length || learn ? `?${[moves.length && `m=${movesParam(moves)}`, learn && `learn=${learn}`].filter(Boolean).join("&")}` : "");
export const playerPage = (name: string) => url(`/players/${name}/`);
/** How much room a username takes, so the styles can shrink it onto one line. M and W are the widest letters. */
export const fit = (e: HTMLElement, name: string) => e.style.setProperty("--len", `${[...name].reduce((n, c) => n + (/[MW]/.test(c) ? 1.6 : /[A-Z_]/.test(c) ? 1.15 : 1), 0) || 8}`);
/** "against 1.e4", for the middle of a sentence. */
export const jobText = (job: Job) => JOBS[job].replace(/^A/, "a");
const PACES: Pace[] = ["bullet", "blitz", "rapid"];
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
/** The ones to show. Daily only counts for someone who plays nothing else. */
const paces = ({ ratings: r }: Chess) => (PACES.some((p) => r[p]) || !r.daily ? PACES : (["daily"] as Pace[]));
/** "Bullet 288, blitz 402, rapid 319", without the ones they don't have. */
export const ratingText = (c: Chess) => capital(paces(c).filter((p) => c.ratings[p]).map((p) => `${p} ${c.ratings[p]}`).join(", ") || " ").trim();
/** The same as a row of numbers. */
export const ratingRow = (c: Chess) => paces(c).filter((p) => c.ratings[p] || !c.partly).map((p) => {
  const d = el("div"), n = el("dd", "", c.ratings[p] ? `${c.ratings[p]}` : "–");
  if (!c.ratings[p]) n.append(el("span", "vh", "Not rated yet"));
  d.append(el("dt", "", capital(p)), n);
  return d;
});

/** The three jobs side by side, a primary and a secondary opening in each. With `edit`, empty places show too and each can be changed. */
export function jobColumns(playing: Playing[], find: (slug: string) => Opening | undefined, edit?: (job: Job, rank: 1 | 2, now?: Playing) => void) {
  return (Object.keys(JOBS) as Job[]).map((job) => {
    const col = el("section", "job"), mine = playing.filter((p) => p.job === job);
    col.append(el("h3", "", JOBS[job]));
    if (edit || job !== "white") col.append(para(JOB_HELP[job], "soft"));
    if (!edit && !mine.length) col.append(para("Nothing chosen yet.", "soft"));
    for (const rank of [1, 2] as const) {
      const now = mine.find((p) => p.rank === rank), o = now && find(now.slug);
      if (!o && !edit) continue;
      const slot = el("div", `slot rank${rank}`), words = el("div");
      slot.dataset.slot = job + rank;
      if (o) {
        const pic = el("a", "pic");
        pic.href = openingPage(o.slug);
        pic.tabIndex = -1;
        pic.setAttribute("aria-hidden", "true");
        pic.append(drawDiagram(o.main, o.side === "b"));
        slot.append(pic);
      } else slot.append(drawDiagram([], job !== "white"));
      words.append(el("p", "rank", RANKS[rank]));
      if (o) {
        const name = el("p", "slot-name"), a = el("a", "", o.name), learn = el("a", "link", "Learn it");
        a.href = openingPage(o.slug);
        learn.href = openingPage(o.slug, [], o.side);
        learn.setAttribute("aria-label", `Learn the ${o.name}`);
        name.append(a);
        words.append(name, learn);
      }
      if (edit) {
        const change = button(now ? "Change" : "Choose one", "link", () => edit(job, rank, now));
        change.setAttribute("aria-label", `${now ? "Change" : "Choose"} your ${RANKS[rank].toLowerCase()} opening ${jobText(job)}`);
        words.append(change);
      }
      slot.append(words);
      col.append(slot);
    }
    return col;
  });
}

/** A saved opening or line, with its moves and the pop-up board. */
export function savedLink(s: { slug: string; moves: string; opening: string }, o: Opening | undefined, lineNames: Map<string, string> | null) {
  const moves = s.moves ? s.moves.split("_") : o?.main ?? [], a = el("a"), name = (s.moves && lineNames?.get(s.moves)) || s.opening;
  a.href = openingPage(s.slug, s.moves ? moves : []);
  a.dataset.peek = moves.join("_");
  a.dataset.peekSide = o?.side ?? "w";
  a.append(el("span", "who", name), el("span", "san", moveText(moves)));
  return { a, name };
}
