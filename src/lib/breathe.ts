// A part of the page that grows and shrinks smoothly when what's inside it changes ("Accordion glide" from the owner's library).
import { reducedMotion } from "./motion";

/** `opens`: it also slides open from nothing. Leave it out for parts that are only filling in for the first time. */
export function breathe<T extends HTMLElement>(el: T, opens = false): T {
  let was: number | null = null, now: Animation | null = null;
  new ResizeObserver(() => { if (!now) was = el.offsetHeight; }).observe(el);
  new MutationObserver(() => {
    if (was === null || (!was && !opens) || !el.isConnected || reducedMotion() || el.classList.contains("folding")) return;
    const from = now ? el.getBoundingClientRect().height : was;
    now?.cancel();
    now = null;
    const to = was = el.offsetHeight, by = Math.abs(to - from);
    if (by < 2 || !to) return;
    // The margin leaves room for a focus ring at the edge.
    const a = now = el.animate({ height: [`${from}px`, `${to}px`], overflow: ["clip", "clip"], overflowClipMargin: ["8px", "8px"] }, { duration: Math.min(460, 240 + by), easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    a.onfinish = () => { if (now === a) { now = null; was = el.offsetHeight; } };
  }).observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
  return el;
}
