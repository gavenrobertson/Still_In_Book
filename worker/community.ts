// Finding other players. Only people who chose to be listed are ever returned, and never their email or account id.
import { json, note, Problem, visitorKey, type Env, type User } from "./env";
import { fillRatings, ratingsOf } from "./chess";
import { lookOf } from "./look";
import { wrongName } from "./names";

type Book = Record<string, [side: "w" | "b", name: string]>;
const PAGE = 20, DAY = 86_400;
/** People on this many networks have to report a username before it's hidden without anyone looking at it. */
const ENOUGH = 5;
const BANDS: Record<string, [from: number, to: number]> = { "0-799": [0, 799], "800-1199": [800, 1199], "1200-1599": [1200, 1599], "1600-": [1600, 9999] };
const REASONS = ["rude", "pretend", "personal"];
const SEEN = "u.listed = 1 AND u.name IS NOT NULL AND NOT EXISTS (SELECT 1 FROM barred b WHERE b.name = u.name)";
const FROM = "FROM users u LEFT JOIN chess c ON c.user_id = u.id AND c.linked = 1";

interface Found { id: string; name: string; chess: string | null; rating: number | null; pace: string | null; ratings: string | null }
interface Plays { user_id: string; job: string; rank: number; slug: string }
/** "Queen's Gambit", "queens gambit" and "Grunfeld defence" should all find what they mean. */
const fold = (s: string) => s.normalize("NFD").toLowerCase().replace("defence", "defense").replace(/[^a-z0-9]/g, "");
let folded: [slug: string, name: string][] | null = null;
const chessOf = (r: Omit<Found, "id" | "name">) => (r.chess ? { name: r.chess, ratings: ratingsOf(r), ...(r.ratings ? {} : { partly: true }) } : null);

export async function community(url: URL, env: Env, book: Book) {
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim();
  const q = get("q").slice(0, 60).toLowerCase(), opening = get("opening"), band = BANDS[get("rating")], from = Math.min(Math.max(parseInt(get("from")) || 0, 0), 2000);
  if (opening && !Object.hasOwn(book, opening)) throw new Problem(400, "We don't know that opening.");
  const plain = fold(q), slugs = plain.length > 2 ? (folded ??= Object.keys(book).map((s) => [s, fold(book[s][1])])).filter(([, n]) => n.includes(plain)).map(([s]) => s) : [];
  // The + keeps SQLite on each player's own few rows. Otherwise it reads everyone who plays the opening, once per player.
  const where = `${SEEN}
    AND (?1 = '' OR instr(lower(u.name), ?1) OR instr(lower(c.name), ?1) OR EXISTS (SELECT 1 FROM playing p WHERE p.user_id = u.id AND +p.slug IN (SELECT value FROM json_each(?2))))
    AND (?3 = '' OR EXISTS (SELECT 1 FROM playing p WHERE p.user_id = u.id AND +p.slug = ?3))
    AND (?4 < 0 OR c.rating BETWEEN ?4 AND ?5 OR EXISTS (SELECT 1 FROM json_each(c.ratings) r WHERE r.key <> 'daily' AND r.value BETWEEN ?4 AND ?5))`;
  const args = [q, JSON.stringify(slugs), opening, band ? band[0] : -1, band ? band[1] : 0];
  const [found, count] = await env.DB.batch([
    env.DB.prepare(`SELECT u.id, u.name, c.name AS chess, c.rating, c.pace, c.ratings ${FROM} WHERE ${where} ORDER BY lower(u.name) = ?1 DESC, EXISTS (SELECT 1 FROM playing p WHERE p.user_id = u.id) DESC, u.listed_at DESC, u.id LIMIT ${PAGE} OFFSET ?6`).bind(...args, from),
    env.DB.prepare(`SELECT count(*) AS n ${FROM} WHERE ${where}`).bind(...args),
  ]);
  const people = found.results as Found[], total = (count.results as { n: number }[])[0].n;
  const plays = people.length ? (await env.DB.prepare("SELECT user_id, job, rank, slug FROM playing WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY rank, job DESC").bind(JSON.stringify(people.map((p) => p.id))).all<Plays>()).results : [];
  return json({
    total, more: from + people.length < total && from + PAGE <= 2000,
    players: people.map(({ id, name, ...c }) => ({ name, chess: chessOf(c), playing: plays.filter((p) => p.user_id === id && Object.hasOwn(book, p.slug)).map(({ job, rank, slug }) => ({ job, rank, slug, opening: book[slug][1] })) })),
  });
}

export async function player(name: string, env: Env, book: Book, ctx: ExecutionContext) {
  const read = () => env.DB.prepare(`SELECT u.id, u.name, u.created, u.look, c.name AS chess, c.rating, c.pace, c.ratings ${FROM} WHERE ${SEEN} AND u.name = ?`).bind(name).first<Found & { created: number; look: string | null }>();
  let u = await read();
  if (u?.chess && !u.ratings) {
    const fill = fillRatings(env, u.id).catch((e) => console.error(e));
    ctx.waitUntil(fill);
    // The page doesn't wait long for Chess.com. If it's slow, the next look has them.
    await Promise.race([fill, new Promise((r) => setTimeout(r, 2500))]);
    u = await read();
  }
  if (!u) throw new Problem(404, "No player in the community has that name.");
  const [playing, saved] = await env.DB.batch([
    env.DB.prepare("SELECT job, rank, slug FROM playing WHERE user_id = ? ORDER BY job DESC, rank").bind(u.id),
    env.DB.prepare("SELECT slug, moves, created FROM saved WHERE user_id = ? ORDER BY created DESC LIMIT 100").bind(u.id),
  ]);
  const named = (rows: unknown[]) => (rows as { slug: string }[]).filter((r) => Object.hasOwn(book, r.slug)).map((r) => ({ ...r, opening: book[r.slug][1] }));
  // The month is enough for "since", and says less than the day.
  return json({ name: u.name, since: new Date(u.created * 1000).toISOString().slice(0, 7), look: lookOf(u.look), chess: chessOf(u), playing: named(playing.results), saved: named(saved.results).map(({ created: _, ...s }: Record<string, unknown>) => s) });
}

export async function setListed(env: Env, user: User, on: unknown) {
  if (typeof on !== "boolean") throw new Problem(400, "Say whether to list you.");
  if (on && !user.name) throw new Problem(400, "Choose a username first.");
  if (on && wrongName(user.name)) throw new Problem(409, "That username can't be shown to other players. Choose another first.");
  if (on && (await isBarred(env, user.name!))) throw new Problem(409, "Other players reported this username. Choose another to be listed.");
  await env.DB.prepare("UPDATE users SET listed = ?1, listed_at = CASE ?1 WHEN 1 THEN ?2 END WHERE id = ?3 AND listed <> ?1").bind(on ? 1 : 0, Math.floor(Date.now() / 1000), user.id).run();
  return json({ listed: on });
}
export const isBarred = async (env: Env, name: string) => !!(await env.DB.prepare("SELECT 1 FROM barred WHERE name = ?").bind(name).first());

export async function report(req: Request, env: Env, user: User, data: Partial<{ name: string; reason: string }>) {
  if (typeof data.name !== "string" || !REASONS.includes(data.reason!)) throw new Problem(400, "Say what's wrong with the name.");
  if (data.name.toLowerCase() === user.name?.toLowerCase()) throw new Problem(400, "That's you.");
  const there = await env.DB.prepare(`SELECT u.id, u.name FROM users u WHERE ${SEEN} AND u.name = ?`).bind(data.name).first<{ id: string; name: string }>();
  if (!there) throw new Problem(404, "No player in the community has that name.");
  const t = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO reports (user_id, about, name, reason, network, created) VALUES (?, ?, ?, ?, ?, ?)").bind(user.id, there.id, there.name, data.reason, await note(env, visitorKey(req)), t),
    // Accounts made today don't count, so a name can't be hidden by signing up a few times in a row.
    env.DB.prepare(`INSERT OR IGNORE INTO barred (name, created) SELECT ?1, ?2 WHERE (SELECT count(DISTINCT r.network) FROM reports r JOIN users u ON u.id = r.user_id WHERE r.about = ?3 AND r.name = ?1 AND u.created < ?2 - ${DAY}) >= ${ENOUGH}`).bind(there.name, t, there.id),
  ]);
  return json({ ok: true });
}
