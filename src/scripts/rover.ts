// The knight on the red page of the first screen. It drops in after the set and stays on one square, in the bottom
// corner of the red page nearest the board. It never covers the words: if they need its square, it fades until they're done with it.
import { reducedMotion } from "../lib/motion";

export function rover(root: HTMLElement) {
  const el = root.querySelector<SVGSVGElement>(".rover")!, head = root.querySelector<HTMLElement>(".head")!, next = root.querySelector<HTMLElement>(".next")!;
  const board = root.querySelector<HTMLElement>("[data-board]")!, walk = root.querySelector<HTMLElement>("[data-walk]")!;
  let ready = false;

  /** Its square: the last one of the bottom row. Beside the board that's the bottom row of the first screenful, so opening the full list doesn't move it. */
  function square() {
    const h = head.getBoundingClientRect(), b = board.getBoundingClientRect(), edge = board.clientLeft;
    const sq = (b.width - 2 * edge) / 8, beside = b.left >= h.right - 1;
    const x = beside ? b.left + edge : h.left, y = beside ? b.top + edge : h.bottom;
    const row = beside ? Math.max(7, Math.floor((root.getBoundingClientRect().top + innerHeight - walk.offsetHeight + 1 - y) / sq) - 1) : -1;
    const left = x + (Math.floor((h.right + 1 - x) / sq) - 1) * sq, top = y + row * sq;
    return { sq, left, top, x: left - h.left, y: top - h.top, beside };
  }
  /** Whether any words are on it. */
  function taken({ sq, left, top, beside }: ReturnType<typeof square>) {
    const over = (r: DOMRect) => Math.max(0, Math.min(left + sq, r.right) - Math.max(left, r.left)) * Math.max(0, Math.min(top + sq, r.bottom) - Math.max(top, r.top)) > 0.05 * sq * sq;
    const range = document.createRange();
    for (const part of beside ? [head, next] : [head]) {
      const text = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      while (text.nextNode()) {
        if (!text.currentNode.nodeValue!.trim() || text.currentNode.parentElement!.closest(".vh")) continue;
        range.selectNodeContents(text.currentNode);
        if ([...range.getClientRects()].some(over)) return true;
      }
    }
    const card = beside && next.querySelector<HTMLElement>(".off:not([hidden])"); // It would hide behind this.
    return !!card && over(card.getBoundingClientRect());
  }
  function stand(drop = false) {
    if (!ready) return;
    const s = square(), away = taken(s), to = `translate(${s.x}px, ${s.y}px)`;
    Object.assign(el.style, { width: `${s.sq}px`, height: `${s.sq}px`, transform: to, visibility: "visible" });
    el.classList.toggle("away", away);
    if (drop && !away) el.animate([{ transform: `translate(${s.x}px, ${-2 * s.sq - head.offsetTop}px)` }, { transform: to }], { duration: 420, easing: "cubic-bezier(0.33, 0, 0.67, 0.33)" });
  }

  // Turning the screen, a longer name or opening the full list.
  let sized = 0;
  const watch = new ResizeObserver(() => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => stand()); });
  for (const part of [board, head, next]) watch.observe(part);
  // The list and the fonts are in by now, so it can see where the words are.
  setTimeout(() => { ready = true; stand(!reducedMotion()); }, reducedMotion() ? 0 : 1000);
  return { /** Call when the words have changed. */ look: () => stand() };
}
