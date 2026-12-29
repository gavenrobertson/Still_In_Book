export type Side = "w" | "b";
export type Mode = "watch" | "learn" | "reply";

export interface Link { slug: string; name: string; moves: string[]; common: string }
export interface Reply { san: string; name: string; slug: string; n: number; note: string }
export interface Line { eco: string; name: string; v: string; moves: string[] }

export interface Family {
  slug: string; name: string; aka: string; side: Side;
  kind: "opening" | "defense" | "gambit" | "system";
  style: string[]; level: 1 | 2 | 3; common: "main" | "side" | "rare";
  blurb: string; white: string; black: string; tip: string;
  /** Where it came from, and the idea behind it. */
  history: string; intent: string;
  /** Where it can go under "Playing now". */
  jobs: ("white" | "e4" | "d4")[];
  first: string; start: string[]; main: string[]; fen: string;
  eco: string; vols: string; count: number; longest: number;
  /** Games won by White, drawn, and won by Black (data/results.tsv). */
  results: number[];
  replies: Reply[]; into: Link[]; from: Link[];
  groups: { name: string; ids: number[] }[];
  lines: Line[];
}
