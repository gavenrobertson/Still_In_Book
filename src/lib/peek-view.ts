// The board inside the pop-up: plays a line once, with its moves written beside it.
import { Chess } from "chess.js";
import { Board } from "./board";
import { reducedMotion } from "./motion";
import type { Side } from "./types";

const START = new Chess().fen();

export class PeekView {
  readonly el = document.createElement("div");
  private name = document.createElement("p");
  private list = document.createElement("ol");
  private board: Board;
  private cells: HTMLElement[] = [];
  private line: { fen: string; from: string; to: string }[] = [];
  private timer = 0;
  private side: Side = "w";

  constructor() {
    this.el.className = "peek-view";
    this.name.className = "peek-name";
    this.list.className = "peek-moves";
    const holder = document.createElement("div");
    holder.className = "board";
    this.el.append(this.name, holder, this.list);
    this.board = new Board(holder);
    holder.querySelector(".squares")!.setAttribute("inert", "");
  }

  /** `glide` slides the pieces back to the start, for a board that is already on screen. */
  play(name: string, moves: string[], side: Side, glide = false) {
    this.stop();
    const chess = new Chess();
    this.line = [];
    const said: string[] = [];
    for (const san of moves) {
      try { const m = chess.move(san); said.push(m.san); this.line.push({ fen: chess.fen(), from: m.from, to: m.to }); }
      catch { break; }
    }
    this.name.textContent = name;
    this.cells = [];
    this.list.replaceChildren(...said.flatMap((san, i) => {
      const cell = document.createElement("span");
      cell.textContent = san;
      this.cells.push(cell);
      if (i % 2) return [];
      const li = document.createElement("li"), no = document.createElement("span");
      no.className = "no";
      no.textContent = String(i / 2 + 1);
      li.append(no, cell);
      return [li];
    }));
    this.cells.forEach((c, i) => { if (i % 2) this.cells[i - 1].parentElement!.append(c); });
    // Turned around, every piece would cross the board, so they're set in place instead.
    this.board.flip(side === "b");
    this.again(glide && side === this.side);
    this.side = side;
  }

  again(glide = true) {
    this.stop();
    if (reducedMotion()) return this.show(this.line.length, false);
    this.show(0, glide);
    const pace = Math.max(420, Math.min(700, 9000 / this.line.length));
    let at = 0;
    const next = () => { this.show(++at); if (at < this.line.length) this.timer = window.setTimeout(next, pace); };
    if (this.line.length) this.timer = window.setTimeout(next, 500);
  }

  stop() { clearTimeout(this.timer); }

  private show(at: number, animate = true) {
    const m = this.line[at - 1];
    this.board.set(m?.fen ?? START, animate);
    this.board.mark(m ? { from: [m.from], to: [m.to] } : {});
    this.cells.forEach((c, i) => c.classList.toggle("on", i === at - 1));
    // Long lines scroll inside the pop-up only, never the page.
    const row = this.cells[at - 1]?.parentElement;
    this.list.scrollTop = row ? row.offsetTop - this.list.clientHeight + row.offsetHeight : 0;
  }
}
