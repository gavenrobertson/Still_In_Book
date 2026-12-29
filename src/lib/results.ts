// Who won, counted from real games (data/results.tsv).
import type { Side } from "./types";

/** [White won, drawn, Black won] */
export type Results = number[];
export const MONTHS = "rated games played from August to November 2026";
/** Fewer games than this say more about luck than about the opening, so no rate is shown. */
export const ENOUGH = 300;

export const games = (r: Results) => r[0] + r[1] + r[2];
export const winShare = (r: Results, side: Side) => (r[side === "w" ? 0 : 2] / Math.max(1, games(r))) * 100;
/** Whole percents that add up to 100. */
export function percents(r: Results) {
  if (!games(r)) return [0, 0, 0];
  const exact = r.map((n) => (n / Math.max(1, games(r))) * 100), out = exact.map(Math.floor);
  const spare = exact.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < 100 - out[0] - out[1] - out[2]; k++) out[spare[k][1]]++;
  return out;
}
export const share = (r: Results, side: Side) => percents(r)[side === "w" ? 0 : 2];
/** 1,234,567 is "1.2 million"; 45,678 is "45,600"; small counts are exact. */
export const about = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".0", "")} million` : (n >= 1e4 ? Math.floor(n / 100) * 100 : n).toLocaleString("en"));
