// What a player's recent Chess.com games opened with. The browser asks Chess.com itself, so the games never pass through us.
import { loadBook } from "./book";
import type { Job } from "./account";

const API = "https://api.chess.com/pub/player/", MOST = 100, MONTHS = 3;
const DRAWS = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);
interface Side { username: string; result: string }
interface Game { rules: string; pgn?: string; initial_setup?: string; end_time: number; white: Side; black: Side }
export interface Tally { slug: string; name: string; games: number; won: number; drawn: number; lost: number }
export type Recent = Record<Job, { games: number; openings: Tally[] }> & { total: number };

/** The first moves of a game, without clocks, comments, move numbers or the result. */
export const movesOf = (pgn: string, most = 40) => pgn.slice(pgn.indexOf("\n\n") + 1).replace(/\{[^}]*\}|\([^)]*\)|\$\d+/g, " ").split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, "").replace(/[!?]+$/, "")).slice(0, most);

async function get<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { signal, referrerPolicy: "no-referrer", credentials: "omit" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Chess.com ${res.status}`);
  return res.json();
}

export async function recentGames(name: string): Promise<Recent> {
  const who = name.toLowerCase(), signal = AbortSignal.timeout(20_000), base = API + encodeURIComponent(who);
  const [book, list] = await Promise.all([loadBook(), get<{ archives: string[] }>(`${base}/games/archives`, signal)]);
  const months = (list?.archives ?? []).map((a) => a.match(/\/(\d{4}\/\d{2})$/)?.[1]).filter(Boolean).slice(-MONTHS).reverse();
  const games: Game[] = [];
  // One at a time, as Chess.com asks, and only as far back as needed.
  for (const m of months) {
    const month = await get<{ games: Game[] }>(`${base}/games/${m}`, signal);
    games.push(...(month?.games ?? []).filter((g) => g.rules === "chess" && g.pgn && !/\[SetUp "1"\]/.test(g.pgn)).sort((a, b) => b.end_time - a.end_time));
    if (games.length >= MOST) break;
  }
  const out: Recent = { total: 0, white: { games: 0, openings: [] }, e4: { games: 0, openings: [] }, d4: { games: 0, openings: [] } };
  for (const g of games.slice(0, MOST)) {
    const white = g.white.username.toLowerCase() === who, moves = movesOf(g.pgn!);
    if (moves.length < 2) continue;
    const job: Job = white ? "white" : moves[0] === "e4" ? "e4" : "d4";
    const here = book.walk(moves).map((id) => book.at(id)).findLast((p) => p.slug);
    out[job].games++;
    out.total++;
    if (!here) continue;
    let t = out[job].openings.find((x) => x.slug === here.slug);
    if (!t) out[job].openings.push(t = { slug: here.slug, name: here.family, games: 0, won: 0, drawn: 0, lost: 0 });
    const r = (white ? g.white : g.black).result;
    t.games++;
    t[r === "win" ? "won" : DRAWS.has(r) ? "drawn" : "lost"]++;
  }
  for (const job of ["white", "e4", "d4"] as const) out[job].openings.sort((a, b) => b.games - a.games || b.won - a.won);
  return out;
}
