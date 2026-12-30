// The little board on a profile: solid pieces you can pick up, move, spin and turn. Every piece is a real button laid over the picture.
import { COLS, inkOf, KINDS, NAMES, ROWS, squareName, type Kind, type Look } from "./look";
import { reducedMotion } from "./motion";
import type { Solid, Spot } from "./solid";

type Scene = Pick<Solid, "dress" | "where" | "square" | "lift" | "twirl" | "turnBy" | "step" | "onPlace"> & { still: boolean };

/** The same board drawn flat, for browsers that can't draw solids. */
class Flat implements Scene {
  still = true;
  onPlace = () => {};
  private look!: Look;
  constructor(private floor: HTMLElement) { floor.classList.add("flat"); new ResizeObserver(() => this.onPlace()).observe(floor); }
  private cell() { const b = this.floor.getBoundingClientRect(), side = Math.min(b.width / COLS, b.height / ROWS); return { side, left: (b.width - side * COLS) / 2, top: (b.height - side * ROWS) / 2, box: b }; }
  dress(look: Look) { this.look = look; this.onPlace(); }
  where(kind: Kind): Spot { const { side, left, top } = this.cell(), at = this.look.set[kind]!; return { left: left + (at % COLS) * side, top: top + Math.floor(at / COLS) * side, width: side, height: side, depth: 0 }; }
  square(x: number, y: number, near = false) {
    const { side, left, top, box } = this.cell(), c = Math.floor((x - box.left - left) / side), r = Math.floor((y - box.top - top) / side);
    return near || (c >= 0 && c < COLS && r >= 0 && r < ROWS) ? Math.max(0, Math.min(ROWS - 1, r)) * COLS + Math.max(0, Math.min(COLS - 1, c)) : null;
  }
  lift(kind: Kind, x0: number, y0: number) {
    const el = this.floor.querySelector<HTMLElement>(`[data-kind="${kind}"]`)!;
    return { to: (x: number, y: number) => { el.style.translate = `${x - x0}px ${y - y0}px`; return this.square(x, y, true)!; }, drop: () => { el.style.translate = ""; } };
  }
  twirl() {}
  turnBy() {}
  step(right: number, down: number): [number, number] { return [right, down]; }
}

/** Fetches what draws the solid pieces. Asked for early, it's there by the time there's a board to draw. */
export const warm = () => import("./solid").then((m) => { m.castAll(); return m; });

export function display(root: HTMLElement, first: Look, { owner = "", onChange = (_: Look) => {} } = {}) {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const floor = $("plinth"), holds = $("holds"), canvas = root.querySelector("canvas")!, still = $<HTMLButtonElement>("still"), buttons = new Map<Kind, HTMLButtonElement>();
  let look = first, scene: Scene | null = null, picked: Kind | null = null;
  if (owner) holds.setAttribute("aria-label", `${owner}'s pieces. Arrow keys move one, Enter spins it.`);

  const say = (text: string) => { $("moved").textContent = text; };
  const label = (kind: Kind) => buttons.get(kind)?.setAttribute("aria-label", `${NAMES[kind]} on ${squareName(look.set[kind]!)}`);
  /** What's drawn. Someone who has asked for less motion always gets it still. */
  const shown = () => (reducedMotion() ? { ...look, still: true } : look);
  /** The piece a tap on a square will send there. */
  function pick(kind: Kind | null) { picked = kind; for (const [k, b] of buttons) b.classList.toggle("picked", k === kind); }
  function place(kind: Kind, to: number) {
    const from = look.set[kind], there = KINDS.find((k) => k !== kind && look.set[k] === to);
    pick(null);
    if (from === undefined) return; // It was taken off the board in the meantime.
    if (from !== to) {
      look = { ...look, set: { ...look.set, [kind]: to, ...(there ? { [there]: from } : {}) } };
      label(kind);
      if (there) label(there);
      say(there ? `${NAMES[kind]} and ${NAMES[there].toLowerCase()} swapped. ${NAMES[kind]} on ${squareName(to)}.` : `${NAMES[kind]} to ${squareName(to)}.`);
    }
    scene!.dress(shown(), look.page, reducedMotion());
    if (from !== to) onChange(look);
  }

  function hold(kind: Kind) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hold";
    b.dataset.kind = kind;
    let from: { x: number; y: number; id: number } | null = null, held: ReturnType<Scene["lift"]> | null = null, to = 0, dragged = false;
    b.addEventListener("pointerdown", (e) => { if (e.button || !e.isPrimary) return; b.setPointerCapture(e.pointerId); from = { x: e.clientX, y: e.clientY, id: e.pointerId }; dragged = false; });
    b.addEventListener("pointermove", (e) => {
      if (!from || !scene || e.pointerId !== from.id) return;
      if (!held && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) return;
      held ??= scene.lift(kind, from.x, from.y);
      dragged = true;
      root.classList.add("holding");
      to = held.to(e.clientX, e.clientY);
    });
    const end = (keep: boolean) => { from = null; if (!held) return; held.drop(); held = null; root.classList.remove("holding"); place(kind, keep ? to : look.set[kind]!); };
    b.addEventListener("pointerup", (e) => { if (e.pointerId === from?.id) end(true); });
    b.addEventListener("pointercancel", (e) => { if (e.pointerId === from?.id) end(false); });
    b.addEventListener("click", () => { if (dragged) { dragged = false; return; } pick(picked === kind ? null : kind); if (!reducedMotion()) scene?.twirl(kind); });
    b.addEventListener("keydown", (e) => {
      const go = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
      if (!go || !scene) return;
      e.preventDefault();
      const [c, r] = scene.step(...go), at = look.set[kind]!, col = (at % COLS) + c, row = Math.floor(at / COLS) + r;
      if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return say("That's the edge of the board.");
      place(kind, row * COLS + col);
    });
    return b;
  }
  function lay() {
    for (const [kind, b] of buttons) {
      if (!scene || look.set[kind] === undefined) continue;
      const s = scene.where(kind);
      Object.assign(b.style, { left: `${s.left}px`, top: `${s.top}px`, width: `${s.width}px`, height: `${s.height}px`, zIndex: `${Math.round((1 - s.depth) * 1e5)}` });
    }
  }
  function draw(at_once = reducedMotion()) {
    if (picked && look.set[picked] === undefined) pick(null);
    for (const kind of KINDS) {
      const on = look.set[kind] !== undefined;
      if (!on) { buttons.get(kind)?.remove(); buttons.delete(kind); }
      else if (!buttons.has(kind)) { const b = hold(kind); buttons.set(kind, b); holds.append(b); }
      label(kind);
      const b = buttons.get(kind);
      if (b && scene instanceof Flat) b.innerHTML = `<svg viewBox="0 0 140 140" class="in-${inkOf(kind, look.paint)}" aria-hidden="true"><use href="#${kind}"/></svg>`;
    }
    still.textContent = look.still ? "Let them move" : "Keep them still";
    still.hidden = reducedMotion() || scene instanceof Flat;
    scene?.dress(shown(), look.page, at_once);
  }

  // The board itself: drag it round, or tap a square to send the piece you last tapped there.
  let turning: { x: number; y: number; id: number; moved: boolean } | null = null;
  canvas.addEventListener("pointerdown", (e) => { if (e.button || !e.isPrimary) return; canvas.setPointerCapture(e.pointerId); turning = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }; });
  canvas.addEventListener("pointermove", (e) => {
    if (turning?.id !== e.pointerId || (!turning.moved && Math.abs(e.clientX - turning.x) < 6)) return;
    scene?.turnBy((e.clientX - turning.x) * 0.009, true);
    turning = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: true };
  });
  canvas.addEventListener("pointerup", (e) => { if (turning?.id !== e.pointerId) return; const tap = !turning.moved, at = tap ? scene?.square(e.clientX, e.clientY) : null; turning = null; if (picked && at !== null && at !== undefined) place(picked, at); });
  canvas.addEventListener("pointercancel", (e) => { if (turning?.id === e.pointerId) turning = null; });
  $("turn").addEventListener("click", () => scene?.turnBy(Math.PI / 4, reducedMotion()));
  still.addEventListener("click", () => { look = { ...look, still: !look.still }; draw(); onChange(look); });

  const start = async () => {
    try { scene = new (await warm()).Solid(canvas); }
    catch { scene = new Flat(floor); $("turn").hidden = true; root.querySelector(".handy span")!.textContent = "Drag a piece to move it."; }
    scene.onPlace = lay;
    draw();
    root.classList.add("ready");
  };
  draw();
  start();
  document.addEventListener("mode", () => scene?.dress(shown(), look.page, reducedMotion()));
  return { get look() { return look; }, wear(next: Look) { look = next; draw(); },
    /** Every piece turns round once, one after another. */
    parade() { if (!reducedMotion() && !look.still) KINDS.filter((k) => look.set[k] !== undefined).forEach((k, i) => setTimeout(() => { if (look.set[k] !== undefined) scene?.twirl(k); }, i * 70)); } };
}

/** Prints the top of a profile in the ink its owner chose. */
export function printPage(head: HTMLElement, page: Look["page"]) {
  head.dataset.page = page;
  head.classList.toggle("on-red", page !== "paper");
}
