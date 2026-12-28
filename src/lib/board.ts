import type { Color, PieceSymbol } from "chess.js";
import { arrowPath, center } from "./arrow";
import { PIECE } from "./describe";

const SVG = "http://www.w3.org/2000/svg";
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

interface Piece { el: SVGSVGElement; type: PieceSymbol; color: Color; square: string }
export type Mark = "from" | "to" | "miss" | "hint";

export interface BoardOptions {
  /** Squares the piece on `from` may go to. Return [] to make the board read-only. */
  targets?: (from: string) => string[];
  /** Called when the visitor makes a move. Return false to send the piece back. */
  onMove?: (from: string, to: string) => boolean;
  flipped?: boolean;
}

/** A chess board that can be dragged, tapped (piece, then square) or driven with the arrow keys. */
export class Board {
  private squares = new Map<string, HTMLButtonElement>();
  private pieces: Piece[] = [];
  private layer = document.createElement("div");
  private arrows = document.createElementNS(SVG, "svg");
  private picked: string | null = null;
  private focused = "e2";
  private marks: Partial<Record<Mark, string[]>> = {};
  private shaft: [string?, string?] = [];
  private pressed: number | null = null;
  private drag: { piece: Piece; from: string; x: number; y: number; moved: boolean; wasPicked: boolean; id: number } | null = null;
  flipped: boolean;

  constructor(private root: HTMLElement, private opts: BoardOptions = {}) {
    this.flipped = opts.flipped ?? false;
    root.replaceChildren();
    root.classList.add("board-live");
    const grid = document.createElement("div");
    grid.className = "squares";
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", "Chess board. Use the arrow keys to move around and Enter to pick up or put down a piece.");
    for (let i = 0; i < 64; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.tabIndex = -1;
      grid.append(b);
    }
    this.layer.className = "pieces";
    this.layer.setAttribute("aria-hidden", "true");
    this.arrows.setAttribute("class", "arrows");
    this.arrows.setAttribute("viewBox", "0 0 800 800");
    this.arrows.setAttribute("aria-hidden", "true");
    root.append(grid, this.layer, this.arrows);
    this.layout();

    grid.addEventListener("keydown", (e) => this.key(e));
    grid.addEventListener("click", (e) => { if (e.detail === 0) this.tap(this.squareOf(e.target)); });
    grid.addEventListener("pointerdown", (e) => this.down(e));
    grid.addEventListener("pointermove", (e) => this.move(e));
    grid.addEventListener("pointerup", (e) => this.up(e));
    grid.addEventListener("pointercancel", () => this.cancel());
    this.set(START, false);
  }

  /** Shows a position. Pieces slide from where they were unless `animate` is false. */
  set(fen: string, animate = true) {
    const want: { type: PieceSymbol; color: Color; square: string }[] = [];
    fen.split(" ")[0].split("/").forEach((row, y) => {
      let x = 0;
      for (const c of row) {
        if (/\d/.test(c)) { x += +c; continue; }
        want.push({ type: c.toLowerCase() as PieceSymbol, color: c === c.toLowerCase() ? "b" : "w", square: "abcdefgh"[x] + (8 - y) });
        x++;
      }
    });
    this.root.classList.toggle("still", !animate);

    // Keep pieces that didn't move, then match the rest to the nearest one of the same kind.
    const pool = [...this.pieces], keep: Piece[] = [], open: typeof want = [];
    for (const w of want) {
      const i = pool.findIndex((p) => p.type === w.type && p.color === w.color && p.square === w.square);
      if (i >= 0) keep.push(pool.splice(i, 1)[0]); else open.push(w);
    }
    for (const w of open) {
      let best = -1, dist = 99;
      pool.forEach((p, i) => {
        if (p.type !== w.type || p.color !== w.color) return;
        const d = Math.abs(p.square.charCodeAt(0) - w.square.charCodeAt(0)) + Math.abs(+p.square[1] - +w.square[1]);
        if (d < dist) { dist = d; best = i; }
      });
      const p = best >= 0 ? pool.splice(best, 1)[0] : this.make(w.type, w.color);
      p.square = w.square;
      keep.push(p);
    }
    for (const p of pool) p.el.remove();
    this.pieces = keep;
    this.pick(null);
    for (const p of keep) this.place(p);
    this.label();
  }

  mark(marks: Partial<Record<Mark, string[]>>) {
    this.marks = marks;
    for (const [sq, el] of this.squares) {
      for (const m of ["from", "to", "miss", "hint"] as Mark[]) el.classList.toggle(m, marks[m]?.includes(sq) ?? false);
    }
  }

  arrow(from?: string, to?: string) {
    this.shaft = [from, to];
    this.arrows.replaceChildren();
    if (!from || !to) return;
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", arrowPath(center(from, this.flipped), center(to, this.flipped)));
    this.arrows.append(p);
  }

  flip(flipped = !this.flipped) {
    if (flipped === this.flipped) return;
    this.flipped = flipped;
    this.layout();
    this.root.classList.add("still");
    for (const p of this.pieces) this.place(p);
    this.label();
    this.mark(this.marks);
    this.arrow(...this.shaft);
    this.pick(this.picked);
  }

  /** Call when whose turn it is, or what's allowed, has changed. */
  refresh() { this.label(); }

  private make(type: PieceSymbol, color: Color): Piece {
    const el = document.createElementNS(SVG, "svg");
    el.setAttribute("class", `piece ${color}`);
    el.setAttribute("viewBox", "0 0 140 140");
    const use = document.createElementNS(SVG, "use");
    use.setAttribute("href", `#${type}`);
    el.append(use);
    this.layer.append(el);
    return { el, type, color, square: "" };
  }

  private xy(sq: string): [number, number] {
    const x = sq.charCodeAt(0) - 97, y = 8 - +sq[1];
    return this.flipped ? [7 - x, 7 - y] : [x, y];
  }

  private place(p: Piece) {
    const [x, y] = this.xy(p.square);
    p.el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  private layout() {
    const buttons = this.root.querySelectorAll<HTMLButtonElement>(".squares button");
    this.squares.clear();
    buttons.forEach((b, i) => {
      const x = i % 8, y = (i - x) / 8;
      const sq = this.flipped ? "hgfedcba"[x] + (y + 1) : "abcdefgh"[x] + (8 - y);
      b.dataset.sq = sq;
      b.className = (x + y) % 2 ? "dark" : "light";
      b.toggleAttribute("data-rank", x === 0);
      b.toggleAttribute("data-file", y === 7);
      b.dataset.r = sq[1];
      b.dataset.f = sq[0];
      this.squares.set(sq, b);
    });
  }

  private label() {
    for (const [sq, el] of this.squares) {
      const p = this.pieces.find((q) => q.square === sq);
      const can = !!p && this.targets(sq).length > 0;
      el.setAttribute("aria-label", p ? `${sq}, ${p.color === "w" ? "white" : "black"} ${PIECE[p.type]}` : sq);
      el.classList.toggle("mine", can);
      el.tabIndex = sq === this.focused ? 0 : -1;
    }
  }

  private targets(sq: string) { return this.opts.targets?.(sq) ?? []; }
  private squareOf(t: EventTarget | null) { return (t as HTMLElement | null)?.closest<HTMLElement>("[data-sq]")?.dataset.sq ?? null; }
  private under(e: PointerEvent) {
    const r = this.root.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return this.flipped ? "hgfedcba"[x] + (y + 1) : "abcdefgh"[x] + (8 - y);
  }

  private pick(sq: string | null) {
    this.picked = sq;
    const to = sq ? this.targets(sq) : [];
    for (const [s, el] of this.squares) {
      el.classList.toggle("picked", s === sq);
      el.classList.toggle("target", to.includes(s));
      el.classList.toggle("take", to.includes(s) && this.pieces.some((p) => p.square === s));
    }
  }

  private tap(sq: string | null) {
    if (!sq) return;
    if (this.picked && this.picked !== sq && this.targets(this.picked).includes(sq)) return this.commit(this.picked, sq);
    this.pick(this.picked === sq || !this.targets(sq).length ? null : sq);
  }

  private commit(from: string, to: string) {
    this.pick(null);
    if (this.opts.onMove?.(from, to) === false) for (const p of this.pieces) this.place(p);
  }

  private down(e: PointerEvent) {
    if (e.button !== 0 || this.drag) return;
    this.pressed = e.pointerId;
    const sq = this.squareOf(e.target);
    if (!sq) return;
    this.focused = sq;
    const piece = this.pieces.find((p) => p.square === sq);
    if (!piece || !this.targets(sq).length) return;
    const wasPicked = this.picked === sq;
    if (this.picked && !wasPicked && this.targets(this.picked).includes(sq)) return;
    this.pick(sq);
    this.drag = { piece, from: sq, x: e.clientX, y: e.clientY, moved: false, wasPicked, id: e.pointerId };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    d.moved = true;
    this.root.classList.remove("still");
    d.piece.el.classList.add("held");
    const r = this.root.getBoundingClientRect(), s = r.width / 8;
    d.piece.el.style.transform = `translate(${((e.clientX - r.left) / s - 0.5) * 100}%, ${((e.clientY - r.top) / s - 0.5) * 100}%)`;
    const over = this.under(e);
    for (const [sq, el] of this.squares) el.classList.toggle("over", sq === over && el.classList.contains("target"));
  }

  private up(e: PointerEvent) {
    const d = this.drag;
    // Only a press that began on the board counts, so a right click never moves a piece.
    const ours = this.pressed === e.pointerId && e.button === 0;
    if (ours) this.pressed = null;
    if (!d) { if (ours) this.tap(this.squareOf(e.target)); return; }
    if (e.pointerId !== d.id) return;
    this.release();
    if (!d.moved) { if (d.wasPicked) this.pick(null); return; }
    const to = this.under(e);
    if (to && this.targets(d.from).includes(to)) this.commit(d.from, to);
    else { this.place(d.piece); this.pick(null); }
  }

  private cancel() {
    this.pressed = null;
    if (!this.drag) return;
    const { piece } = this.drag;
    this.release();
    this.place(piece);
    this.pick(null);
  }

  private release() {
    this.drag?.piece.el.classList.remove("held");
    for (const el of this.squares.values()) el.classList.remove("over");
    this.drag = null;
  }

  private key(e: KeyboardEvent) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === "Escape") return this.pick(null);
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const [x, y] = this.xy(this.squareOf(e.target) ?? this.focused);
    const nx = Math.min(7, Math.max(0, x + step[0])), ny = Math.min(7, Math.max(0, y + step[1]));
    this.focused = this.flipped ? "hgfedcba"[nx] + (ny + 1) : "abcdefgh"[nx] + (8 - ny);
    for (const [sq, el] of this.squares) el.tabIndex = sq === this.focused ? 0 : -1;
    this.squares.get(this.focused)!.focus();
  }
}

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
