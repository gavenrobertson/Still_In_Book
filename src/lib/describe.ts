import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";

export const PIECE: Record<PieceSymbol, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const LONG_DIAGONAL = ["g2", "b2", "g7", "b7"];
const CENTER = ["e4", "d4", "e5", "d5"];

/**
 * A short factual sentence about a move, for the many lines without a hand-written note.
 * It only states things that can be read off the board, never opinions about the move.
 */
export function describe(move: Move, previous?: Move): string {
  const after = new Chess(move.after);
  const them: Color = move.color === "w" ? "b" : "w";
  if (after.isCheckmate()) return "Checkmate.";
  if (move.isKingsideCastle()) return "Castles kingside. The king is safer and the rook joins in.";
  if (move.isQueensideCastle()) return "Castles queenside. The rook lands on the open side of the board.";

  const who = PIECE[move.piece];
  const parts: string[] = [];

  if (move.captured) {
    const back = previous?.captured && previous.to === move.to;
    parts.push(back ? `Takes back on ${move.to} with the ${who}` : `The ${who} takes the ${PIECE[move.captured]} on ${move.isEnPassant() ? move.to[0] + move.from[1] : move.to}`);
  } else if (move.piece === "p") {
    if (CENTER.includes(move.to)) parts.push("Puts a pawn in the center");
    else if (["g3", "b3", "g6", "b6"].includes(move.to)) parts.push("Makes room for the bishop on the long diagonal");
    else parts.push(`Pawn to ${move.to}`);
  } else {
    const home = move.color === "w" ? "1" : "8";
    const develops = (move.piece === "n" || move.piece === "b") && move.from[1] === home;
    if (move.piece === "b" && LONG_DIAGONAL.includes(move.to)) parts.push("Puts the bishop on the long diagonal");
    else if (develops) parts.push(`Develops the ${who} to ${move.to}`);
    else if (move.to[1] === home && move.piece === "n") parts.push(`The knight goes back to ${move.to}`);
    else parts.push(`The ${who} moves to ${move.to}`);
  }
  if (move.promotion) parts.push(`promotes to a ${PIECE[move.promotion]}`);

  if (after.inCheck()) parts.push("gives check");
  else {
    const target = threat(after, move.to, move.color, them);
    if (target) parts.push(`attacks the ${target}`);
  }
  return join(parts) + ".";
}

/** The most valuable thing the moved piece now attacks that is worth attacking. */
function threat(chess: Chess, from: Square, us: Color, them: Color): string {
  const mine = VALUE[chess.get(from)!.type];
  let best: { text: string; value: number } | null = null;
  for (const row of chess.board()) for (const p of row) {
    if (!p || p.color !== them || p.type === "k") continue;
    if (!chess.attackers(p.square, us).includes(from)) continue;
    const guarded = chess.attackers(p.square, them).length > 0;
    if (guarded && VALUE[p.type] <= mine) continue;
    if (!best || VALUE[p.type] > best.value) best = { text: `${PIECE[p.type]} on ${p.square}`, value: VALUE[p.type] };
  }
  return best?.text ?? "";
}

const join = (p: string[]) => (p.length < 2 ? p[0] : `${p.slice(0, -1).join(", ")} and ${p.at(-1)}`);
