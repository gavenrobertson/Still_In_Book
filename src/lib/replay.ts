// Plays a printed diagram's real moves in place, one at a time.
interface Actor { el: SVGElement; x: number; y: number; hops: number[][]; gone: number }
const running = new Map<SVGElement, number>();

function actors(svg: SVGElement): Actor[] {
  return [...svg.querySelectorAll<SVGElement>("[data-hops]")].map((el) => ({
    el, x: +el.getAttribute("x")! / 100, y: +el.getAttribute("y")! / 100,
    hops: el.dataset.hops!.split(";").map((h) => h.split(",").map(Number)),
    gone: +(el.dataset.gone ?? Infinity),
  }));
}

export function replay(svg: SVGElement) {
  if (running.has(svg)) return;
  const cast = actors(svg), steps = +svg.dataset.steps!;
  // From here on the script moves the pieces, so the scroll-in animation steps aside for good.
  svg.removeAttribute("data-plays");
  svg.classList.remove("played");
  svg.classList.add("replaying");
  const pace = Math.max(280, Math.min(480, 5000 / steps));
  let at = 0;
  const show = () => {
    for (const a of cast) {
      const [, hx, hy] = a.hops.findLast((h) => h[0] <= at)!;
      a.el.style.transform = `translate(${(hx - a.x) * 100}px, ${(hy - a.y) * 100}px)`;
      a.el.style.opacity = at < a.gone ? "1" : "";
    }
    if (at++ < steps) running.set(svg, window.setTimeout(show, at === 1 ? 450 : pace));
  };
  running.set(svg, 0);
  show();
}

/** Puts the diagram back to the position it prints. */
export function settle(svg: SVGElement) {
  if (!running.has(svg)) return;
  clearTimeout(running.get(svg));
  running.delete(svg);
  for (const el of svg.querySelectorAll<SVGElement>("[data-hops]")) { el.style.transform = ""; el.style.opacity = ""; }
}
