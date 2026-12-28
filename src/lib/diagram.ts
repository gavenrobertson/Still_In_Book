// Works out where every piece came from, so a printed diagram can play itself into position.
import { Chess, type Color, type PieceSymbol } from "chess.js";

export interface DiagramPiece { type: PieceSymbol; color: Color; x: number; y: number; dx: number; dy: number; step: number; gone: boolean; hops: string }

/** Every square a piece stood on, with the move that put it there. */
interface Tracked { type: PieceSymbol; color: Color; from: string; at: string; step: number; path: [step: number, square: string][] }

export function diagram(moves: string[], flip = false): { pieces: DiagramPiece[]; steps: number } {
  const chess = new Chess();
  const live = new Map<string, Tracked>();
  const taken: Tracked[] = [];
  for (const row of chess.board()) for (const p of row) if (p) live.set(p.square, { type: p.type, color: p.color, from: p.square, at: p.square, step: 0, path: [[0, p.square]] });

  const shift = (a: string, b: string, step: number) => {
    const p = live.get(a)!;
    live.delete(a);
    Object.assign(p, { at: b, step });
    p.path.push([step, b]);
    live.set(b, p);
    return p;
  };
  moves.forEach((san, i) => {
    const m = chess.move(san);
    if (m.captured) {
      const sq = m.isEnPassant() ? m.to[0] + m.from[1] : m.to;
      const victim = live.get(sq)!;
      live.delete(sq);
      taken.push({ ...victim, step: i + 1 });
    }
    const p = shift(m.from, m.to, i + 1);
    if (m.promotion) p.type = m.promotion;
    const rank = m.from[1];
    if (m.isKingsideCastle()) shift("h" + rank, "f" + rank, i + 1);
    if (m.isQueensideCastle()) shift("a" + rank, "d" + rank, i + 1);
  });

  const xy = (sq: string) => {
    const x = sq.charCodeAt(0) - 97, y = 8 - +sq[1];
    return flip ? [7 - x, 7 - y] : [x, y];
  };
  const out = (p: Tracked, gone: boolean): DiagramPiece => {
    const [x, y] = xy(p.at), [fx, fy] = xy(p.from);
    return { type: p.type, color: p.color, x, y, dx: fx - x, dy: fy - y, step: p.step, gone, hops: p.path.map(([n, sq]) => [n, ...xy(sq)].join()).join(";") };
  };
  return { pieces: [...taken.map((p) => out(p, true)), ...[...live.values()].map((p) => out(p, false))], steps: moves.length };
}
