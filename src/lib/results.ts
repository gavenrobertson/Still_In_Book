// Who won, counted from real games (data/results.tsv).
import type { Side } from "./types";

/** [White won, drawn, Black won] */
export type Results = number[];
export const SOURCE = "rated blitz, rapid and classical games", MONTHS = "August to November 2026";
/** Fewer games than this say more about luck than about the opening, so no rate is shown. */
export const ENOUGH = 300;

export const games = (r: Results) => r[0] + r[1] + r[2];
export const winShare = (r: Results, side: Side) => (r[side === "w" ? 0 : 2] / Math.max(1, games(r))) * 100;
/** Whole percents that add up to 100. */
export function percents(r: Results) {
  if (!games(r)) return [0, 0, 0];
  const exact = r.map((n) => (n / Math.max(1, games(r))) * 100), out = exact.map(Math.floor);
  const spare = exact.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0]);
  const left = 100 - (out[0] + out[1] + out[2]);
  for (let k = 0; k < left; k++) out[spare[k][1]]++;
  return out;
}
export const share = (r: Results, side: Side) => percents(r)[side === "w" ? 0 : 2];
/** How far a side's wins are above or below what that side usually gets, in points. */
export const edge = (r: Results, all: Results, side: Side) => winShare(r, side) - winShare(all, side);
/** A gap only counts as one when it's over a point and too big to be luck. */
export function against(r: Results, all: Results, side: Side) {
  const gap = edge(r, all, side), p = winShare(r, side) / 100, luck = 200 * Math.sqrt((p * (1 - p)) / Math.max(1, games(r)));
  return Math.abs(gap) <= Math.max(1, luck) ? "about the same as" : gap > 0 ? "more than" : "less than";
}
/** 1,234,567 is "1.2 million"; 45,678 is "45,600"; small counts are exact. */
export const about = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".0", "")} million` : (n >= 1e4 ? Math.floor(n / 100) * 100 : n).toLocaleString("en"));
