// The knight on the red page of the first screen. It drops in after the set, then makes a knight's move every time
// you make one. It keeps off the words: if they're in the way it jumps again, and with no clear square at all it steps aside.
import { reducedMotion } from "../lib/motion";

type Cell = [x: number, y: number];
const JUMPS: Cell[] = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

export function rover(root: HTMLElement) {
  const el = root.querySelector<SVGSVGElement>(".rover")!, head = root.querySelector<HTMLElement>(".head")!, next = root.querySelector<HTMLElement>(".next")!;
  const board = root.querySelector<HTMLElement>("[data-board]")!, walk = root.querySelector<HTMLElement>("[data-walk]")!;
  let at: Cell | null = null, seen = 0, ready = false;
  const been = new Map<string, number>();

  /** The red page's squares, lined up with the board beside it or with the bottom of the page above it. */
  function field() {
    const h = head.getBoundingClientRect(), b = board.getBoundingClientRect(), edge = board.clientLeft;
    const sq = (b.width - 2 * edge) / 8, beside = b.left >= h.right - 1;
    const x = beside ? b.left + edge : h.left, y = beside ? b.top + edge : h.bottom;
    const area = { left: h.left, right: h.right, top: h.top, bottom: beside ? walk.getBoundingClientRect().top : h.bottom };
    const cells: Cell[] = [];
    for (let i = Math.ceil((area.left - x) / sq - 0.02); x + (i + 1) * sq <= area.right + 1; i++)
      for (let j = Math.ceil((area.top - y) / sq - 0.02); y + (j + 1) * sq <= area.bottom + 1; j++) cells.push([i, j]);
    return { sq, x: x - h.left, y: y - h.top, h, cells, beside };
  }
  /** Where the words are. */
  function words(beside: boolean) {
    const rects: DOMRect[] = [], range = document.createRange();
    for (const part of beside ? [head, next] : [head]) {
      const text = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      while (text.nextNode()) {
        if (!text.currentNode.nodeValue!.trim() || text.currentNode.parentElement!.closest(".vh")) continue;
        range.selectNodeContents(text.currentNode);
        rects.push(...range.getClientRects());
      }
    }
    const card = beside && next.querySelector<HTMLElement>(".off:not([hidden])");
    if (card) { const c = card.getBoundingClientRect(); rects.push(c, c, c); } // It would hide behind this.
    return rects;
  }
  /** The clear square it likes best, away from where it's been. */
  function pick(cells: Cell[], f: ReturnType<typeof field>, rects: DOMRect[]) {
    const cost = ([i, j]: Cell) => {
      const l = f.h.left + f.x + i * f.sq, t = f.h.top + f.y + j * f.sq;
      const covered = rects.reduce((sum, r) => sum + Math.max(0, Math.min(l + f.sq, r.right) - Math.max(l, r.left)) * Math.max(0, Math.min(t + f.sq, r.bottom) - Math.max(t, r.top)), 0) / f.sq ** 2;
      return covered > 0.05 ? Infinity : 6 * covered + 0.3 * (been.get(`${i},${j}`) ?? 0) + 0.2 * Math.random();
    };
    const best = cells.map((c) => [cost(c), c] as const).sort((a, b) => a[0] - b[0])[0];
    return best && best[0] < Infinity ? best[1] : null;
  }
  const spot = (f: ReturnType<typeof field>, [i, j]: Cell) => `translate(${f.x + i * f.sq}px, ${f.y + j * f.sq}px)`;
  function stand(f: ReturnType<typeof field>, to: Cell) {
    at = to;
    been.set(`${to}`, (been.get(`${to}`) ?? 0) + 1);
    Object.assign(el.style, { width: `${f.sq}px`, height: `${f.sq}px`, transform: spot(f, to), visibility: "visible" });
  }
  function jump() {
    if (!at) return settle();
    const f = field(), rects = words(f.beside), start = at, open = new Set(f.cells.map(String)), from = new Map<string, Cell | null>([[`${at}`, null]]);
    // One jump if that reaches a clear square, otherwise two or three.
    let edge = [at], to: Cell | null = null;
    for (let n = 0; n < 3 && !to; n++) {
      edge = edge.flatMap((c) => JUMPS.map(([i, j]): Cell => [c[0] + i, c[1] + j]).filter((d) => { const fresh = open.has(`${d}`) && !from.has(`${d}`); if (fresh) from.set(`${d}`, c); return fresh; }));
      to = pick(edge, f, rects);
    }
    if (!to) return settle();
    const path: Cell[] = [];
    for (let c: Cell | null = to; c; c = from.get(`${c}`) ?? null) path.unshift(c);
    stand(f, to);
    if (reducedMotion()) return;
    // Two squares, then one: the long side of each L first.
    const easing = "cubic-bezier(0.33, 0, 0.67, 1)", jumps = path.length - 1, steps: Keyframe[] = [{ transform: spot(f, start), easing }];
    path.slice(1).forEach((c, i) => {
      const [x, y] = path[i], corner: Cell = Math.abs(c[0] - x) > Math.abs(c[1] - y) ? [c[0], y] : [x, c[1]];
      steps.push({ transform: spot(f, corner), offset: (i + 0.6) / jumps, easing }, { transform: spot(f, c), offset: (i + 1) / jumps, easing });
    });
    el.animate(steps, 420 * jumps);
  }
  /** Finds a square from scratch: on arrival, and whenever the page has been resized. */
  function settle(drop = false) {
    const f = field(), to = pick(f.cells, f, words(f.beside));
    if (!to) { at = null; el.style.visibility = "hidden"; return; }
    stand(f, to);
    if (drop) el.animate([{ transform: `translate(${f.x + to[0] * f.sq}px, ${-2 * f.sq - head.offsetTop}px)` }, { transform: spot(f, to) }], { duration: 420, easing: "cubic-bezier(0.33, 0, 0.67, 0.33)" });
  }

  let sized = 0;
  new ResizeObserver(() => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => { if (ready) { been.clear(); settle(); } }); }).observe(board);
  // The list and the fonts are in by now, so it can see where the words are.
  setTimeout(() => { ready = true; settle(!reducedMotion()); }, reducedMotion() ? 0 : 1000);
  return { /** Call with the number of moves played. */ move(n: number) { if (n !== seen) { seen = n; if (ready) jump(); } } };
}
