import type { Family, Side } from "./types";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
/** Site link that also works when the site is hosted under a sub-path. */
export const url = (path: string) => `${base}${path}`;

export const LEVELS = { 1: "Start here", 2: "A step up", 3: "Needs study" } as const;
export const COMMON = { main: "You'll meet it a lot", side: "Now and then", rare: "Rare" } as const;
export const KINDS = { opening: "Opening", defense: "Defense", gambit: "Gambit", system: "System" } as const;
export const STYLES = { solid: "Solid", sharp: "Sharp", positional: "Slow and strategic", tricky: "Tricky" } as const;
export const SIDES: Record<Side, string> = { w: "White", b: "Black" };

/** "1.e4 e5 2.Nf3" from a list of moves. `from` is the ply the list starts at. */
export function moveText(moves: string[], from = 0) {
  return moves
    .map((san, i) => {
      const ply = from + i;
      if (ply % 2 === 0) return `${ply / 2 + 1}.${san}`;
      return i === 0 ? `${(ply + 1) / 2}...${san}` : san;
    })
    .join(" ");
}

/** Moves for a link. Check and mate signs mean something else in an address, so they're left out. */
export const movesParam = (moves: string[]) => moves.map((m) => m.replace(/[+#]/g, "")).join("_");
export const readMoves = (param: string | null) => (param ?? "").split("_").map((m) => m.trim()).filter(Boolean);

/** The number to print before a single move: "3." for White, "3..." for Black. */
export const plyLabel = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 ? "..." : "."}`;

export const firstMoveGroup = (f: Pick<Family, "first">) =>
  ["e4", "d4", "c4", "Nf3"].includes(f.first) ? f.first : "other";

/** Splits "Sicilian Defense: Najdorf Variation, English Attack" for display. */
export function splitName(name: string): [string, string] {
  const i = name.search(/[:,]/);
  return i < 0 ? [name, ""] : [name.slice(0, i), name.slice(i + 1).trim()];
}
