// What a player's recent Chess.com games opened with. Our server only hands the games on; they're read here, in the player's browser.
import { loadBook } from "./book";
import { api, type Job } from "./account";

const MOST = 100, MONTHS = 3;
const DRAWS = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);
interface Side { username: string; result: string }
interface Game { rules: string; pgn?: string; initial_setup?: string; end_time: number; white: Side; black: Side }
export interface Tally { slug: string; name: string; games: number; won: number; drawn: number; lost: number }
export type Recent = Record<Job, { games: number; openings: Tally[] }> & { total: number };

/** The first moves of a game, without clocks, comments, move numbers or the result. */
export const movesOf = (pgn: string, most = 40) => pgn.slice(pgn.indexOf("\n\n") + 1).replace(/\{[^}]*\}|\([^)]*\)|\$\d+/g, " ").split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, "").replace(/[!?]+$/, "")).slice(0, most);

export async function recentGames(name: string, find: (slug: string) => { main: string[] } | undefined): Promise<Recent> {
  const who = name.toLowerCase();
  const [book, list] = await Promise.all([loadBook(), api<{ archives: string[] }>("GET", "/chess/games")]);
  const months = (list.archives ?? []).map((a) => a.match(/\/(\d{4}\/\d{2})$/)?.[1]).filter(Boolean).slice(-MONTHS).reverse();
  const games: Game[] = [];
  // One at a time, as Chess.com asks, and only as far back as needed.
  for (const m of months) {
    const month = await api<{ games: Game[] }>("GET", `/chess/games?month=${m}`);
    games.push(...(month.games ?? []).filter((g) => g.rules === "chess" && g.pgn && !/\[SetUp "1"\]/.test(g.pgn)).sort((a, b) => b.end_time - a.end_time));
    if (games.length >= MOST) break;
  }
  const out: Recent = { total: 0, white: { games: 0, openings: [] }, e4: { games: 0, openings: [] }, d4: { games: 0, openings: [] } };
  for (const g of games.slice(0, MOST)) {
    const white = g.white.username.toLowerCase() === who, moves = movesOf(g.pgn!);
    if (moves.length < 2) continue;
    const job: Job = white ? "white" : moves[0] === "e4" ? "e4" : "d4";
    // Move orders can meet in one position, which the book gives a single name. After 1.e4 that name can belong to an
    // opening that starts another way (1.e4 d6 2.Nf3 is also a Zukertort), so those are passed over for the one before.
    const here = book.walk(moves).map((id) => book.at(id)).findLast((p) => p.slug && (moves[0] !== "e4" || (find(p.slug)?.main[0] ?? "e4") === "e4"));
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
