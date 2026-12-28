// The same printed diagram as Diagram.astro, for boards that are only known in the browser.
import { diagram } from "./diagram";
const SVG = "http://www.w3.org/2000/svg";
const make = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
export function drawDiagram(moves: string[], flip: boolean) {
  const { pieces, steps } = diagram(moves, flip);
  const svg = make("svg", { class: "diagram thumb", viewBox: "0 0 800 800", "aria-hidden": "true", ...(steps ? { "data-steps": steps } : {}) });
  svg.append(make("rect", { class: "diagram-paper", width: 800, height: 800 }), make("use", { href: "#dark-squares", fill: "var(--red-square)" }));
  for (const p of pieces) svg.append(make("use", { href: `#${p.type}`, x: p.x * 100, y: p.y * 100, width: 100, height: 100, class: p.gone ? `${p.color} gone` : p.color, ...(p.step ? { "data-hops": p.hops } : {}), ...(p.gone ? { "data-gone": p.step } : {}) }));
  return svg;
}
