// Finding other players. Only people who chose to be listed are ever returned, and never their email or account id.
import { json, Problem, sha256, visitorKey, type Env, type User } from "./env";

type Book = Record<string, [side: "w" | "b", name: string]>;
const PAGE = 20, DAY = 86_400;
/** People on this many networks have to report a username before it's hidden without anyone looking at it. */
const ENOUGH = 3;
const BANDS: Record<string, [from: number, to: number]> = { "0-799": [0, 799], "800-1199": [800, 1199], "1200-1599": [1200, 1599], "1600-": [1600, 9999] };
const REASONS = ["rude", "pretend", "personal"];
const SEEN = "u.listed = 1 AND u.name IS NOT NULL AND NOT EXISTS (SELECT 1 FROM barred b WHERE b.name = u.name)";
const FROM = "FROM users u LEFT JOIN chess c ON c.user_id = u.id AND c.linked = 1";

interface Found { id: string; name: string; chess: string | null; rating: number | null; pace: string | null }
interface Plays { user_id: string; job: string; rank: number; slug: string }
const chessOf = (r: Omit<Found, "id" | "name">) => (r.chess ? { name: r.chess, rating: r.rating, pace: r.pace } : null);

export async function community(url: URL, env: Env, book: Book) {
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim();
  const q = get("q").slice(0, 60).toLowerCase(), opening = get("opening"), band = BANDS[get("rating")], from = Math.min(Math.max(parseInt(get("from")) || 0, 0), 2000);
  if (opening && !Object.hasOwn(book, opening)) throw new Problem(400, "We don't know that opening.");
  const slugs = q.length > 2 ? Object.keys(book).filter((s) => book[s][1].toLowerCase().includes(q)) : [];
  const where = `${SEEN}
    AND (?1 = '' OR u.name LIKE ?2 ESCAPE '\\' OR c.name LIKE ?2 ESCAPE '\\' OR EXISTS (SELECT 1 FROM playing p WHERE p.user_id = u.id AND p.slug IN (SELECT value FROM json_each(?3))))
    AND (?4 = '' OR EXISTS (SELECT 1 FROM playing p WHERE p.user_id = u.id AND p.slug = ?4))
    AND (?5 < 0 OR c.rating BETWEEN ?5 AND ?6)`;
  const args = [q, `%${q.replace(/[\\%_]/g, "\\$&")}%`, JSON.stringify(slugs), opening, band ? band[0] : -1, band ? band[1] : 0];
  const [found, count] = await env.DB.batch([
    env.DB.prepare(`SELECT u.id, u.name, c.name AS chess, c.rating, c.pace ${FROM} WHERE ${where} ORDER BY lower(u.name) = ?1 DESC, u.listed_at DESC, u.id LIMIT ${PAGE} OFFSET ?7`).bind(...args, from),
    env.DB.prepare(`SELECT count(*) AS n ${FROM} WHERE ${where}`).bind(...args),
  ]);
  const people = found.results as Found[], total = (count.results as { n: number }[])[0].n;
  const plays = people.length ? (await env.DB.prepare("SELECT user_id, job, rank, slug FROM playing WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY rank, job DESC").bind(JSON.stringify(people.map((p) => p.id))).all<Plays>()).results : [];
  return json({
    total, more: from + people.length < total && from + PAGE <= 2000,
    players: people.map(({ id, name, ...c }) => ({ name, chess: chessOf(c), playing: plays.filter((p) => p.user_id === id && Object.hasOwn(book, p.slug)).map(({ job, rank, slug }) => ({ job, rank, slug, opening: book[slug][1] })) })),
  });
}

export async function player(name: string, env: Env, book: Book) {
  const u = await env.DB.prepare(`SELECT u.id, u.name, u.created, c.name AS chess, c.rating, c.pace ${FROM} WHERE ${SEEN} AND u.name = ?`).bind(name).first<Found & { created: number }>();
  if (!u) throw new Problem(404, "No player in the community has that name.");
  const [playing, saved] = await env.DB.batch([
    env.DB.prepare("SELECT job, rank, slug FROM playing WHERE user_id = ? ORDER BY job DESC, rank").bind(u.id),
    env.DB.prepare("SELECT slug, moves, created FROM saved WHERE user_id = ? ORDER BY created DESC LIMIT 100").bind(u.id),
  ]);
  const named = (rows: unknown[]) => (rows as { slug: string }[]).filter((r) => Object.hasOwn(book, r.slug)).map((r) => ({ ...r, opening: book[r.slug][1] }));
  // The month is enough for "since", and says less than the day.
  return json({ name: u.name, since: new Date(u.created * 1000).toISOString().slice(0, 7), chess: chessOf(u), playing: named(playing.results), saved: named(saved.results).map(({ created: _, ...s }: Record<string, unknown>) => s) });
}

export async function setListed(env: Env, user: User, on: unknown) {
  if (typeof on !== "boolean") throw new Problem(400, "Say whether to list you.");
  if (on && !user.name) throw new Problem(400, "Choose a username first.");
  if (on && (await isBarred(env, user.name!))) throw new Problem(409, "Other players reported this username. Choose another to be listed.");
  await env.DB.prepare("UPDATE users SET listed = ?1, listed_at = CASE ?1 WHEN 1 THEN ?2 END WHERE id = ?3 AND listed <> ?1").bind(on ? 1 : 0, Math.floor(Date.now() / 1000), user.id).run();
  return json({ listed: on });
}
export const isBarred = async (env: Env, name: string) => !!(await env.DB.prepare("SELECT 1 FROM barred WHERE name = ?").bind(name).first());

export async function report(req: Request, env: Env, user: User, data: Partial<{ name: string; reason: string }>) {
  if (typeof data.name !== "string" || !REASONS.includes(data.reason!)) throw new Problem(400, "Say what's wrong with the name.");
  if (data.name.toLowerCase() === user.name?.toLowerCase()) throw new Problem(400, "That's you.");
  const there = await env.DB.prepare(`SELECT u.name FROM users u WHERE ${SEEN} AND u.name = ?`).bind(data.name).first<{ name: string }>();
  if (!there) throw new Problem(404, "No player in the community has that name.");
  const t = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO reports (user_id, name, reason, network, created) VALUES (?, ?, ?, ?, ?)").bind(user.id, there.name, data.reason, await sha256(visitorKey(req)), t),
    // Accounts made today don't count, so a name can't be hidden by signing up a few times in a row.
    env.DB.prepare(`INSERT OR IGNORE INTO barred (name, created) SELECT ?1, ?2 WHERE (SELECT count(DISTINCT r.network) FROM reports r JOIN users u ON u.id = r.user_id WHERE r.name = ?1 AND u.created < ?2 - ${DAY}) >= ${ENOUGH}`).bind(there.name, t),
  ]);
  return json({ ok: true });
}
