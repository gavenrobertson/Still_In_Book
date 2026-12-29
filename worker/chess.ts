// Linking a Chess.com account. Chess.com has no sign-in we can use, so the player shows it's theirs by putting
// a short code in the Location on their profile, which anyone can read through its public data.
import { json, Problem, random, visitorKey, type Env, type User } from "./env";

const now = () => Math.floor(Date.now() / 1000);
/** A code works for a day. */
const LASTS = 86_400;
const PACES = ["rapid", "blitz", "bullet", "daily"] as const;
const AWAY = "Chess.com isn't answering right now. Try again in a few minutes.";

/** Chess.com would turn us all away if one person could make us ask it over and over. */
async function gently(req: Request, env: Env) {
  if (!(await env.TRIES.limit({ key: `chess ${visitorKey(req)}` })).success || !(await env.SIGNINS.limit({ key: "chess" })).success) throw new Problem(429, "That's a lot of checks. Wait a minute, then try again.");
}

interface Profile { username: string; url: string; player_id: number; location?: string }
interface Row { name: string; player: number; code: string | null; begun: number; linked: number; rating: number | null; pace: string | null; ratings: string | null; checked: number | null }
/** Null when there's no such player. */
async function ask<T>(env: Env, path: string): Promise<T | null> {
  const res = await fetch(`${env.CHESS_API ?? "https://api.chess.com/pub"}${path}`, {
    headers: { "User-Agent": "still-in-book/1.0 (website)", Accept: "application/json" }, signal: AbortSignal.timeout(8000), redirect: "follow",
  }).catch(() => null);
  if (res?.status === 404 || res?.status === 410) { await res.body?.cancel(); return null; }
  if (!res?.ok) { console.error("chess.com", path.split("/").at(-1), res?.status); await res?.body?.cancel(); throw new Problem(502, AWAY); }
  return res.json<T>().catch(() => { throw new Problem(502, AWAY); });
}
const profile = async (env: Env, name: string) => {
  const p = await ask<Profile>(env, `/player/${name.toLowerCase()}`);
  if (p && !(Number.isInteger(p.player_id) && typeof p.username === "string")) throw new Problem(502, AWAY);
  return p;
};
async function rating(env: Env, name: string) {
  const s = await ask<Record<string, { last?: { rating?: number } }>>(env, `/player/${name.toLowerCase()}/stats`);
  const all = PACES.map((pace) => [pace, s?.[`chess_${pace}`]?.last?.rating] as const).filter(([, r]) => Number.isInteger(r));
  return { rating: all[0]?.[1] ?? null, pace: all[0]?.[0] ?? null, ratings: JSON.stringify(Object.fromEntries(all)) };
}
/** Someone linked before we kept every rating has just the one until it's next looked up. */
export const ratingsOf = (r: { rating: number | null; pace: string | null; ratings: string | null }): Record<string, number> => (r.ratings ? JSON.parse(r.ratings) : r.rating && r.pace ? { [r.pace]: r.rating } : {});
/** The profile's address keeps the capitals the player chose. */
const written = (p: Profile) => { const n = p.url?.split("/").at(-1) ?? ""; return n.toLowerCase() === p.username.toLowerCase() ? n : p.username; };

export const chessRow = (env: Env, id: string) => env.DB.prepare("SELECT name, player, code, begun, linked, rating, pace, ratings, checked FROM chess WHERE user_id = ?").bind(id);
/** What the player's own page shows. A code that has run out counts as nothing. */
export const chessView = (r: Row | null | undefined) => (!r || (!r.linked && r.begun < now() - LASTS) ? null : { name: r.name, linked: !!r.linked, code: r.linked ? null : r.code, ratings: ratingsOf(r), checked: r.ratings ? r.checked : null });

/** Names the account and gives out the code. */
export async function claimChess(req: Request, env: Env, user: User, name: unknown) {
  if (typeof name !== "string" || !/^[A-Za-z0-9_-]{3,25}$/.test(name)) throw new Problem(400, "Check the username. It's the one in your Chess.com profile's address.");
  const had = await chessRow(env, user.id).first<Row>();
  if (had?.linked) throw new Problem(409, `${had.name} is linked already. Unlink it first.`);
  await gently(req, env);
  const p = await profile(env, name);
  if (!p) throw new Problem(400, "Chess.com has no player with that username.");
  // The same name again keeps its code, so one already put on the profile still works.
  const same = had && had.player === p.player_id && had.begun > now() - LASTS;
  if (!same) await env.DB.prepare(`INSERT INTO chess (user_id, name, player, code, begun) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET name = excluded.name, player = excluded.player, code = excluded.code, begun = excluded.begun WHERE linked = 0`)
    .bind(user.id, written(p), p.player_id, `book-${random(9).replace(/[-_]/g, "x").toLowerCase().slice(0, 8)}`, now()).run();
  return json({ chess: chessView(await chessRow(env, user.id).first<Row>()) });
}

async function rate(env: Env, id: string, row: Row) {
  const r = await rating(env, row.name);
  await env.DB.prepare("UPDATE chess SET rating = ?, pace = ?, ratings = ?, checked = ? WHERE user_id = ? AND player = ? AND linked = 1").bind(r.rating, r.pace, r.ratings, now(), id, row.player).run();
}
/** Someone linked before we kept every rating gets the rest the first time anyone looks at them. After that their own page keeps them up to date. */
export async function fillRatings(env: Env, id: string) {
  const row = await chessRow(env, id).first<Row>();
  if (!row?.linked || row.ratings) return;
  if (!(await env.TRIES.limit({ key: `fill ${id}` })).success || !(await env.SIGNINS.limit({ key: "chess" })).success) return;
  // The name may belong to someone else by now.
  if ((await profile(env, row.name))?.player_id === row.player) await rate(env, id, row);
}

/** Looks for the code, or brings a linked account's rating up to date. */
export async function checkChess(req: Request, env: Env, user: User) {
  const row = await chessRow(env, user.id).first<Row>();
  if (!row || !chessView(row)) throw new Problem(400, "That code has run out. Enter your username again for a new one.");
  if (row.linked && row.ratings && (row.checked ?? 0) > now() - 3600) return json({ chess: chessView(row) });
  await gently(req, env);
  if (row.linked) {
    const p = await profile(env, row.name).catch(() => null);
    if (!p) return json({ chess: chessView(row) });
    // The name now belongs to someone else.
    if (p.player_id !== row.player) return dropChess(env, user);
  } else {
    const p = await profile(env, row.name);
    if (!p || p.player_id !== row.player) throw new Problem(400, "Chess.com has no player with that username now. Enter it again.");
    if (!(typeof p.location === "string" && p.location.toLowerCase().includes(row.code!))) return json({ chess: chessView(row) });
    // Whoever showed it's theirs last has it. The code has to be the one that was just seen.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM chess WHERE player = ?1 AND linked = 1 AND user_id <> ?2 AND EXISTS (SELECT 1 FROM chess WHERE user_id = ?2 AND code = ?3 AND linked = 0)").bind(row.player, user.id, row.code),
      env.DB.prepare("UPDATE chess SET linked = 1, code = NULL WHERE user_id = ? AND code = ?").bind(user.id, row.code),
    ]);
  }
  // Being linked doesn't wait on the rating.
  await rate(env, user.id, row).catch(() => null);
  return json({ chess: chessView(await chessRow(env, user.id).first<Row>()) });
}
/** The linked player's games, handed straight on to their own page: which months there are, or one month's games. We never read or keep them.
 *  Chess.com's answers are reused for ten minutes, so reloading the page doesn't ask it again. */
export async function chessGames(env: Env, user: User, month: string | null) {
  const row = await chessRow(env, user.id).first<Row>();
  if (!row?.linked) throw new Problem(400, "Link your Chess.com account first.");
  if (month !== null && !/^20\d\d\/(0[1-9]|1[0-2])$/.test(month)) throw new Problem(400, "We can't read that month.");
  if (!(await env.WRITES.limit({ key: `games ${user.id}` })).success || !(await env.SIGNINS.limit({ key: "chess games" })).success) throw new Problem(429, "That's a lot of checks. Wait a minute, then try again.");
  const res = await fetch(`${env.CHESS_API ?? "https://api.chess.com/pub"}/player/${row.name.toLowerCase()}/games/${month ?? "archives"}`, {
    headers: { "User-Agent": "still-in-book/1.0 (website)", Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 600 } },
  }).catch(() => null);
  if (res?.status === 404) { await res.body?.cancel(); return json(month ? { games: [] } : { archives: [] }); }
  if (!res?.ok || !res.headers.get("Content-Type")?.startsWith("application/json")) { console.error("chess.com games", res?.status); await res?.body?.cancel(); throw new Problem(502, AWAY); }
  return new Response(res.body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
export async function dropChess(env: Env, user: User) {
  await env.DB.prepare("DELETE FROM chess WHERE user_id = ?").bind(user.id).run();
  return json({ chess: null });
}
