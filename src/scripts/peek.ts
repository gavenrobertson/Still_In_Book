// Rest on a line and a board shows its moves. Rest on a small board and it plays them itself.
import { prefetch } from "astro:prefetch";
import { reducedMotion } from "../lib/motion";
import { replay, settle } from "../lib/replay";
import type { PeekView } from "../lib/peek-view";
import type { Side } from "../lib/types";

const LINE = "a[data-peek]";
const REST = 350, SWITCH = 150, CATCH = 40, FOCUS = 600, GRACE = 250;

let loading: Promise<PeekView> | null = null;
const load = () => (loading ??= import("../lib/peek-view").then((m) => new m.PeekView()).catch((e) => { loading = null; throw e; }));

const nameOf = (a: HTMLElement) => (a.querySelector(".who") ?? a).textContent!.trim();
const start = (view: PeekView, a: HTMLElement, glide = false) => view.play(nameOf(a), a.dataset.peek!.split("_"), (a.dataset.peekSide ?? "w") as Side, glide);

// ---- the page a line leads to starts loading when it's pointed at, touched or reached with the keyboard ("Prefetch on hover").
// Not the ones that load on the board you're already looking at, and not ones the pointer only passes over.
let soon = 0;
for (const [type, rest] of [["pointerover", 70], ["touchstart", 0], ["focusin", 70]] as const) document.addEventListener(type, (e) => {
  const a = (e.target as HTMLElement).closest?.<HTMLAnchorElement>(LINE);
  if (!a || a.dataset.load) return;
  clearTimeout(soon);
  soon = window.setTimeout(() => prefetch(a.href), rest);
}, { passive: true });

// ---- the pop-up, for a mouse or the keyboard
const pop = document.createElement("div");
pop.className = "peek";
pop.hidden = true;
// It repeats what the link already says in words, so screen readers skip it.
pop.setAttribute("aria-hidden", "true");
document.body.append(pop);

let current: HTMLElement | null = null, waiting: HTMLElement | null = null, opening = 0, closing = 0;
let dismissed: HTMLElement | null = null;
let pointerX = 0, pointerY = 0, byPointer = false, asleep = false;
/** Still on screen: open, or on its way out. */
const showing = () => getComputedStyle(pop).display !== "none";

function plan(a: HTMLElement, wait: number) {
  clearTimeout(closing);
  if (a === dismissed) return;
  dismissed = null;
  if (a === waiting || (a === current && !waiting)) return;
  clearTimeout(opening);
  waiting = a === current ? null : a;
  if (waiting) opening = window.setTimeout(() => open(a), current ? SWITCH : showing() ? CATCH : wait);
}
async function open(a: HTMLElement) {
  const view = await load().catch(() => null);
  if (!view || waiting !== a) return;
  waiting = null;
  const r = a.getBoundingClientRect();
  if (!a.isConnected || r.bottom < 0 || r.top > innerHeight) return;
  current = a;
  if (view.el.parentElement !== pop) pop.append(view.el);
  // Still on screen, open or on its way out: it glides to the new line. If not, it's set in place first, then unrolls from there.
  const up = showing();
  if (!up) pop.style.transition = "none";
  pop.hidden = false;
  start(view, a, up);
  place(a, up);
  if (up) return;
  pop.hidden = true;
  void pop.offsetWidth;
  pop.style.transition = "";
  pop.hidden = false;
}
function close() {
  clearTimeout(opening);
  waiting = null;
  hide();
}
function hide(atOnce = false) {
  clearTimeout(closing);
  if (atOnce) pop.style.transition = "none";
  if (!current) return;
  current = null;
  pop.hidden = true;
  loading?.then((v) => { if (!current && !sheet?.open) v.stop(); });
}
const closeSoon = () => { clearTimeout(opening); waiting = null; clearTimeout(closing); closing = window.setTimeout(close, GRACE); };

/**
 * Outside the list if there's room. Otherwise to one side of the pointer, so it can still travel up and down the lines.
 * On narrow screens it goes under or over the line and lets the pointer pass straight through.
 */
function place(a: HTMLElement, up: boolean) {
  const small = up && pop.classList.contains("compact");
  pop.classList.remove("compact", "through");
  const r = a.getBoundingClientRect(), gap = 10, edge = 8, aside = 36, TALL = 400;
  const W = document.documentElement.clientWidth, H = innerHeight;
  const top = Math.max(0, document.querySelector(".site-head .head-bar")?.getBoundingClientRect().bottom ?? 0) + edge;
  let w = pop.offsetWidth, h = pop.offsetHeight;
  const under = H - edge - r.bottom - gap, over = r.top - gap - top;
  // The size comes from the window, not the line, so it never changes on the way from one line to the next.
  const beside = r.left - gap - w >= edge || r.right + gap + w <= W - edge || (byPointer && W >= 2 * (w + aside + edge));
  const needs = beside ? TALL : 2 * (TALL + gap) + r.height;
  if (small || needs > H - edge - top) { pop.classList.add("compact"); w = pop.offsetWidth; h = pop.offsetHeight; }
  const clampY = (y: number) => Math.max(top, Math.min(y, H - h - edge));
  let from = "right", x: number, y = clampY(r.top + r.height / 2 - h / 2);
  if (r.left - gap - w >= edge) x = r.left - gap - w;
  else if (r.right + gap + w <= W - edge) { x = r.right + gap; from = "left"; }
  else if (byPointer && pointerX + aside + w <= W - edge) { x = Math.max(pointerX + aside, Math.min(r.right, W - edge) - w); from = "left"; }
  else if (byPointer && pointerX - aside - w >= edge) x = Math.max(edge, Math.min(r.left, pointerX - aside - w));
  else {
    pop.classList.add("through");
    x = Math.max(edge, Math.min(r.left, W - w - edge));
    from = under >= h || under >= over ? "top" : "bottom";
    y = clampY(from === "top" ? r.bottom + gap : r.top - gap - h);
  }
  // The edge nearest the line, which it unrolls from and rolls back up into.
  pop.dataset.from = from;
  pop.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
}

document.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse") return;
  const t = e.target as Element, a = t.closest<HTMLElement>(LINE);
  // The board going away can uncover a line. That isn't the person pointing at it.
  if (asleep && Math.abs(e.clientX - pointerX) + Math.abs(e.clientY - pointerY) < 2) return;
  asleep = false;
  pointerX = e.clientX;
  pointerY = e.clientY;
  if (a) { byPointer = true; plan(a, REST); return; }
  dismissed = null;
  if (pop.contains(t)) { clearTimeout(closing); clearTimeout(opening); waiting = null; }
  else if (current || waiting) closeSoon();
});
document.documentElement.addEventListener("pointerleave", closeSoon);
document.addEventListener("focusin", (e) => {
  const a = (e.target as Element).closest<HTMLElement>(LINE);
  if (a?.matches(":focus-visible")) { byPointer = false; dismissed = null; plan(a, FOCUS); } else if (current) close();
});
document.addEventListener("focusout", () => { if (current || waiting) closeSoon(); });
document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; dismissed = current ?? waiting; asleep = true; close(); });
document.addEventListener("pointermove", (e) => { pointerX = e.clientX; pointerY = e.clientY; }, { passive: true });
// Following a link, by click or Enter, means the person has decided.
document.addEventListener("click", (e) => {
  close();
  dismissed = (e.target as Element).closest<HTMLElement>(LINE);
  // This page jumps to its own board, so there's no line left to roll up into.
  if (dismissed?.dataset.load) hide(true);
});
addEventListener("pagehide", () => { close(); hide(true); light(null); });
document.addEventListener("pointerdown", (e) => { if (!pop.contains(e.target as Node)) close(); });
// Tabbing to a line further down scrolls the page, so one that is about to open still may.
document.addEventListener("scroll", (e) => { if (current && (e.target as Node).contains(current)) hide(); }, { capture: true, passive: true });

// ---- small boards already on the page
const boardFor = (t: EventTarget | null) => {
  const el = t as Element | null;
  const near = el?.closest(".diagram, a, li");
  return (near?.matches(".diagram") ? near : near?.querySelector(":scope > .diagram, :scope > .pic > .diagram"))?.closest<SVGElement>(".diagram[data-steps]:not(.board .diagram)") ?? null;
};
let lit: SVGElement | null = null, lighting = 0;
function light(svg: SVGElement | null) {
  if (svg === lit) return;
  clearTimeout(lighting);
  if (lit) settle(lit);
  lit = svg;
  if (svg && !reducedMotion()) lighting = window.setTimeout(() => replay(svg), 180);
}
document.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") light(boardFor(e.target)); });
document.documentElement.addEventListener("pointerleave", () => light(null));
document.addEventListener("focusin", (e) => { if ((e.target as Element).matches(":focus-visible")) light(boardFor(e.target)); });

// ---- touch: a button on each line opens the same board as a sheet
let sheet: HTMLDialogElement | null = null;
let shown: HTMLElement | null = null;
function button(text: string, cls: string, act: () => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = text;
  b.addEventListener("click", act);
  return b;
}
async function openSheet(a: HTMLElement) {
  const view = await load().catch(() => null);
  if (!view) return a.click();
  if (!sheet) {
    sheet = document.createElement("dialog");
    sheet.className = "peek-sheet";
    const row = document.createElement("div");
    row.className = "controls";
    row.append(
      button("Open this line", "btn primary grow", () => { const to = shown; sheet!.close(); to?.click(); }),
      button("Play again", "btn", () => view.again()),
      button("Close", "btn", () => sheet!.close()),
    );
    sheet.append(row);
    sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet!.close(); });
    sheet.addEventListener("close", () => { view.stop(); shown?.parentElement?.querySelector<HTMLElement>(".peek-open")?.focus({ preventScroll: true }); });
    document.body.append(sheet);
  }
  close();
  shown = a;
  sheet.prepend(view.el);
  sheet.setAttribute("aria-label", `The moves of ${nameOf(a)}`);
  sheet.showModal();
  start(view, a);
}
function addButtons() {
  document.querySelectorAll<HTMLElement>(LINE).forEach((a) => {
    if (a.parentElement!.querySelector(".peek-open")) return;
    const b = button("", "peek-open", () => openSheet(a));
    b.setAttribute("aria-label", `See the moves: ${nameOf(a)}`);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 2h20v20H2z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2 2h10v10H2zM12 12h10v10H12z"/></svg>`;
    a.after(b);
    a.parentElement!.classList.add("has-peek");
  });
}
if (matchMedia("(hover: none)").matches) { addButtons(); document.addEventListener("rows", addButtons); }
