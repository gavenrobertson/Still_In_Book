// Long lists: they open a part at a time, answer a press at once, and are where you left them when you come back
// ("Optimistic UI", "Preserve scroll position" and "Soft carousel edges" from the owner's library).
import { reducedMotion } from "./motion";

const running = new Map<HTMLElement, () => void>();
/** Finishes a list's opening or folding at once, for when it's about to be drawn afresh. */
export const settle = (list: HTMLElement) => running.get(list)?.();
const MOVES = ["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"];

/** "Show more" and "Show fewer". `change` redraws the list, and it then opens or folds from how it was to how it is. The button comes right after the list. */
export function fold(list: HTMLElement, change: () => void) {
  const page = document.documentElement, rows = () => ([...list.children] as HTMLElement[]).filter((li) => li.offsetHeight);
  const thin = () => (list.matches(".fades, .short") ? getComputedStyle(list).getPropertyValue("--thin") : "0px");
  const button = list.nextElementSibling!, top = button.getBoundingClientRect().top;
  /** Folding keeps the button where it is on the screen. */
  const hold = () => { const by = button.getBoundingClientRect().top - top; if (Math.abs(by) >= 1) scrollBy({ top: by, behavior: "instant" }); };
  // Pressed again partway: it turns back from where it had got to.
  const partway = running.has(list) ? list.offsetHeight : 0, cut = running.size > 0;
  running.forEach((done) => done());
  const was = rows(), from = partway || list.offsetHeight, soft = thin();
  page.style.overflowAnchor = "none";
  change();
  const now = rows(), to = list.offsetHeight, opens = now.length > was.length, still = reducedMotion();
  if (still || now.length === was.length) { if (!opens) hold(); page.style.overflowAnchor = ""; return; }

  const going = opens ? [] : was.slice(now.length), back = going.filter((li) => !li.isConnected), settled = thin(), over = new AbortController();
  list.classList.add("folding");
  list.append(...back);
  going.forEach((li) => { li.inert = true; });
  if (!opens && !partway) {
    hold();
    // However long the list is, only what's on the screen is seen going.
    going.filter((li) => li.getBoundingClientRect().bottom < 0).forEach((li) => { li.style.display = "none"; });
  }
  const start = opens || partway ? from : list.offsetHeight, end = opens ? Math.min(to, from + innerHeight) : to;
  const slide = list.animate({ height: [`${start}px`, `${end}px`], overflow: ["clip", "clip"], "--thin": [soft, settled] } as PropertyIndexedKeyframes, { duration: Math.min(560, 280 + Math.abs(end - start) * 0.4), easing: "ease-in-out", fill: "both" });
  if (!opens || cut) hold();
  // Each new line is ruled from left to right, one just after the other.
  if (opens) now.slice(was.length).filter((li) => li.getBoundingClientRect().top < innerHeight).forEach((li, i) => li.animate({ clipPath: ["inset(0 100% 0 0)", "inset(0)"] }, { duration: 360, delay: 60 + i * 24, easing: "ease-in-out", fill: "backwards" }));

  let holding = !opens;
  const done = () => {
    if (running.get(list) !== done) return;
    running.delete(list);
    over.abort();
    slide.cancel();
    list.classList.remove("folding");
    back.forEach((li) => li.remove());
    going.forEach((li) => { li.inert = false; li.style.display = ""; });
    if (holding) hold();
    page.style.overflowAnchor = "";
  };
  running.set(list, done);
  // Scrolling by hand wins.
  const free = () => { holding = false; };
  for (const type of ["wheel", "touchstart"]) addEventListener(type, free, { passive: true, signal: over.signal });
  addEventListener("keydown", (e) => { if (MOVES.includes(e.key)) free(); }, { signal: over.signal });
  if (holding) (function look() { if (running.get(list) !== done || !holding) return; hold(); requestAnimationFrame(look); })();
  slide.onfinish = done;
}
/** Shows which one you came back from. */
export function cameFrom(row: Element | null | undefined) {
  if (!row) return;
  row.classList.remove("came");
  void (row as HTMLElement).offsetWidth;
  row.classList.add("came");
  setTimeout(() => row.classList.remove("came"), 1800);
}
/** The row changes the moment it's pressed, while its page is still on the way. */
export const goingTo = (a: Element) => a.classList.add("going");
addEventListener("pageshow", (e) => { if (e.persisted) document.querySelectorAll(".going").forEach((a) => { a.classList.remove("going"); cameFrom(a); }); });
/** A press that opens the page here, not in a new tab. */
export const plainPress = (e: MouseEvent) => !e.defaultPrevented && !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
