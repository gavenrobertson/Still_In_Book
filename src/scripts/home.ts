import { Chess } from "chess.js";
import { Board, reducedMotion } from "../lib/board";

// ---- the name gets longer: each step that reaches the middle of the screen plays its moves
const board = new Board(document.querySelector<HTMLElement>("[data-grow-board]")!);
document.querySelector("[data-grow-board] .squares")!.setAttribute("inert", "");
const steps = [...document.querySelectorAll<HTMLElement>("[data-moves]")];
const last = steps.at(-1)!.dataset.moves!.split("_");
const game = new Chess();
const plies = [{ fen: game.fen(), from: "", to: "" }, ...last.map((san) => { const m = game.move(san); return { fen: game.fen(), from: m.from as string, to: m.to as string }; })];
// Every step is a point along one line of moves.
const stops = steps.map((s) => s.dataset.moves!.split("_").length);
let at = 0, goal = 0, timer = 0;

function show(n: number) {
  at = n;
  const p = plies[at];
  board.set(p.fen, !reducedMotion());
  board.mark(at ? { from: [p.from], to: [p.to] } : {});
}
function walk() {
  timer = 0;
  if (at === goal) return;
  if (reducedMotion()) return show(goal);
  show(at + Math.sign(goal - at));
  timer = window.setTimeout(walk, Math.abs(goal - at) > 3 ? 110 : 190);
}
const seen = new IntersectionObserver(() => {
  const line = innerHeight * (innerWidth < 900 ? 0.82 : 0.62);
  goal = 0;
  steps.forEach((s, i) => { if (s.getBoundingClientRect().top < line) goal = stops[i]; });
  if (!timer) walk();
}, { rootMargin: innerWidth < 900 ? "0px 0px -18% 0px" : "0px 0px -38% 0px", threshold: 0 });
steps.forEach((s) => seen.observe(s));

// ---- the sentence keeps its button honest
const form = document.querySelector<HTMLFormElement>("[data-suits]")!;
const all = JSON.parse(form.dataset.all!) as [string, string[], number][];
const button = form.querySelector<HTMLButtonElement>("[data-count]")!;
function count() {
  const f = new FormData(form);
  const n = all.filter(([s, y, l]) => s === f.get("side") && y.includes(f.get("style") as string) && l === +f.get("level")!).length;
  button.textContent = n ? `Show ${n} ${n === 1 ? "opening" : "openings"}` : "Nothing fits. Change a word.";
  button.disabled = !n;
}
form.addEventListener("change", count);
count();
