import { reducedMotion } from "./motion";

let wiping: ViewTransition | null = null;
/** New colors spread out from what was pressed. Browsers that can't do that just change them. `whole` takes the menu along too. */
export function wipe(from: Element, change: () => void, whole = false) {
  if (reducedMotion() || !document.startViewTransition) return change();
  const at = from.getBoundingClientRect(), page = document.documentElement;
  page.style.setProperty("--wipe-x", `${at.left + at.width / 2}px`);
  page.style.setProperty("--wipe-y", `${at.top + at.height / 2}px`);
  page.classList.add("wiping");
  page.classList.toggle("whole", whole);
  const mine = document.startViewTransition(change);
  wiping = mine;
  mine.ready.catch(() => {}); // Another color was picked before this one had spread.
  mine.finished.finally(() => { if (wiping === mine) page.classList.remove("wiping", "whole"); });
}
// While it spreads, the browser hands every press to the page as a whole. So finish at once and press what's there.
addEventListener("click", (e) => {
  if (!wiping || e.target !== document.documentElement || !document.documentElement.classList.contains("wiping")) return;
  wiping.skipTransition();
  wiping.finished.finally(() => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("a, button, input, summary, label")?.click());
});
