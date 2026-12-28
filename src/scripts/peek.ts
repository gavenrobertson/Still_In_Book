// Rest on a line and a board shows its moves. Rest on a small board and it plays them itself.
import { reducedMotion } from "../lib/motion";
import { replay, settle } from "../lib/replay";
import type { PeekView } from "../lib/peek-view";
import type { Side } from "../lib/types";

const LINE = "a[data-peek]";
const REST = 350, SWITCH = 150, FOCUS = 600, GRACE = 250;

let loading: Promise<PeekView> | null = null;
const load = () => (loading ??= import("../lib/peek-view").then((m) => new m.PeekView()).catch((e) => { loading = null; throw e; }));

const nameOf = (a: HTMLElement) => (a.querySelector(".who") ?? a).textContent!.trim();
const start = (view: PeekView, a: HTMLElement) => view.play(nameOf(a), a.dataset.peek!.split("_"), (a.dataset.peekSide ?? "w") as Side);

// ---- the pop-up, for a mouse or the keyboard
const pop = document.createElement("div");
pop.className = "peek";
pop.hidden = true;
// It repeats what the link already says in words, so screen readers skip it.
pop.setAttribute("aria-hidden", "true");
document.body.append(pop);

let current: HTMLElement | null = null, waiting: HTMLElement | null = null, opening = 0, closing = 0;

function plan(a: HTMLElement, wait: number) {
  clearTimeout(closing);
  if (a === waiting || (a === current && !waiting)) return;
  clearTimeout(opening);
  waiting = a === current ? null : a;
  if (waiting) opening = window.setTimeout(() => open(a), current ? SWITCH : wait);
}
async function open(a: HTMLElement) {
  const view = await load().catch(() => null);
  if (!view || waiting !== a || !a.isConnected) return;
  waiting = null;
  current = a;
  if (view.el.parentElement !== pop) pop.append(view.el);
  pop.hidden = false;
  start(view, a);
  place(a);
}
function close() {
  clearTimeout(opening);
  clearTimeout(closing);
  waiting = null;
  if (!current) return;
  current = null;
  pop.hidden = true;
  loading?.then((v) => { if (!current && !sheet?.open) v.stop(); });
}
const closeSoon = () => { clearTimeout(opening); waiting = null; clearTimeout(closing); closing = window.setTimeout(close, GRACE); };

/** Beside the list if there's room, so the other lines stay readable. Otherwise under or over the line. */
function place(a: HTMLElement) {
  const r = a.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, gap = 10, edge = 8;
  const W = document.documentElement.clientWidth, H = innerHeight;
  const top = (document.querySelector(".site-head")?.getBoundingClientRect().bottom ?? 0) + edge;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
  const mid = clamp(r.top + r.height / 2 - h / 2, Math.max(edge, top), H - h - edge);
  let x: number, y = mid;
  if (r.left - gap - w >= edge) x = r.left - gap - w;
  else if (r.right + gap + w <= W - edge) x = r.right + gap;
  else {
    x = clamp(r.left, edge, W - w - edge);
    y = r.bottom + gap + h <= H - edge || r.top < H - r.bottom ? r.bottom + gap : r.top - gap - h;
  }
  pop.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
}

document.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse") return;
  const t = e.target as Element, a = t.closest<HTMLElement>(LINE);
  if (a) plan(a, REST);
  else if (pop.contains(t)) { clearTimeout(closing); clearTimeout(opening); waiting = null; }
  else if (current || waiting) closeSoon();
});
document.documentElement.addEventListener("pointerleave", closeSoon);
document.addEventListener("focusin", (e) => {
  const a = (e.target as Element).closest<HTMLElement>(LINE);
  if (a?.matches(":focus-visible")) plan(a, FOCUS); else if (current) close();
});
document.addEventListener("focusout", () => { if (current || waiting) closeSoon(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
document.addEventListener("pointerdown", (e) => { if (!pop.contains(e.target as Node)) close(); });
document.addEventListener("scroll", (e) => { if (current && !pop.contains(e.target as Node)) close(); }, { capture: true, passive: true });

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
