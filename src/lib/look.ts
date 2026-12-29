// How someone's profile looks: which pieces stand on their little board, where, in which ink, and the color of the page.
// The server checks the same shape before it keeps one (worker/look.ts).
export const COLS = 5, ROWS = 3;
export const KINDS = ["k", "q", "r", "b", "n", "p"] as const;
export type Kind = (typeof KINDS)[number];
export const NAMES: Record<Kind, string> = { k: "King", q: "Queen", r: "Rook", b: "Bishop", n: "Knight", p: "Pawn" };
export type Paint = "white" | "black" | "red" | "mixed";
export type Page = "red" | "ink" | "paper";
export interface Look {
  /** One of each piece at most, and the square it's on: 0 is the far left, counting along each row. */
  set: Partial<Record<Kind, number>>;
  paint: Paint; page: Page; still: boolean;
}
export const START: Look = { set: { r: 1, q: 3, k: 7, n: 10, p: 14 }, paint: "white", page: "red", still: false };
export const fresh = (): Look => structuredClone(START);

export const squareName = (at: number) => "abcde"[at % COLS] + (ROWS - Math.floor(at / COLS));
/** The ink a piece is printed in. A mixed set has some of each. */
export const inkOf = (kind: Kind, paint: Paint): "white" | "black" | "red" => (paint === "mixed" ? (["white", "black", "red"] as const)[KINDS.indexOf(kind) % 3] : paint);
/** The nearest empty square to the middle, for a piece that's being added. */
export function room(look: Look) {
  const taken = Object.values(look.set);
  return [7, 6, 8, 2, 12, 11, 13, 1, 3, 5, 9, 10, 14, 0, 4].find((at) => !taken.includes(at))!;
}
