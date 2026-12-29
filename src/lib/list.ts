// Long lists: they open a part at a time, answer a press at once, and are where you left them when you come back
// ("Optimistic UI", "Preserve scroll position" and "Soft carousel edges" from the owner's library).
import { reducedMotion } from "./motion";

/** Lets a list grow to its new height instead of jumping there. */
export function grow(list: HTMLElement, change: () => void) {
  const from = list.offsetHeight;
  change();
  if (reducedMotion() || list.offsetHeight <= from) return;
  list.animate({ height: [`${from}px`, `${list.offsetHeight}px`], overflow: ["clip", "clip"] }, { duration: 520, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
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
