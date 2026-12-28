// The account API. Pages are static files; only /api/* reaches this code.
import openings from "../src/data/generated/slugs.json";
import { begin, finish, forgetCookie, providers, signOut, userFor, type Provider } from "./auth";
import { json, Problem, type Env, type User } from "./env";

const BOOK = openings as unknown as Record<string, [side: "w" | "b", name: string]>;
/** Adds the opening's name, and drops any that have since left the book. */
const named = <T extends { slug: string }>(rows: unknown[]) => (rows as T[]).filter((r) => Object.hasOwn(BOOK, r.slug)).map((r) => ({ ...r, opening: BOOK[r.slug][1] }));
const RESERVED = /^(admin|administrator|mod|moderator|official|support|help|staff|system|root|owner|stillinbook|still-in-book|chesscom|chess-com|lichess|me|you|anonymous|deleted)$/i;
const MOVE = "(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?";
const LINE = new RegExp(`^${MOVE}(?:_${MOVE}){0,59}$`);
const LIMITS = { saved: 500, practice: 1000 };

const need = (ok: unknown, message: string) => { if (!ok) throw new Problem(400, message); };
const slugOk = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(BOOK, v);
const lineOk = (v: unknown): v is string => typeof v === "string" && v.length <= 420 && LINE.test(v);
const whole = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

async function body<T>(req: Request, max = 20_000): Promise<Partial<T>> {
  const text = await req.text();
  need(text.length <= max, "That's too much at once.");
  try { const v = JSON.parse(text); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* falls through */ }
  throw new Problem(400, "That request didn't make sense.");
}

async function everything(user: User, env: Env) {
  const q = (sql: string) => env.DB.prepare(sql).bind(user.id);
  const [logins, playing, saved, practice] = await env.DB.batch([
    q("SELECT provider FROM identities WHERE user_id = ? ORDER BY provider"),
    q("SELECT job, rank, slug FROM playing WHERE user_id = ? ORDER BY job, rank"),
    q("SELECT slug, moves, created FROM saved WHERE user_id = ? ORDER BY created DESC"),
    q("SELECT slug, side, moves, name, box, due, misses, at FROM practice WHERE user_id = ? ORDER BY due"),
  ]);
  return {
    user: { name: user.name, listed: !!user.listed, created: user.created, logins: (logins.results as { provider: string }[]).map((r) => r.provider) },
    playing: named(playing.results), saved: named(saved.results), practice: practice.results,
  };
}

async function setName(req: Request, env: Env, user: User) {
  const { name } = await body<{ name: string }>(req);
  need(typeof name === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$/.test(name), "Use 3 to 20 letters, numbers, - or _, starting with a letter or number.");
  need(!RESERVED.test(name!), "That name is kept back. Try another.");
  try { await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, user.id).run(); }
  catch (e) { if (/UNIQUE/i.test((e as Error).message)) throw new Problem(409, "Someone already has that name. Try another."); throw e; }
  return { name };
}

async function setPlaying(req: Request, env: Env, user: User) {
  const { job, rank, slug } = await body<{ job: string; rank: number; slug: string | null }>(req);
  need(job === "white" || job === "e4" || job === "d4", "Pick when you play it.");
  need(rank === 1 || rank === 2, "Pick primary or secondary.");
  if (slug === null) await env.DB.prepare("DELETE FROM playing WHERE user_id = ? AND job = ? AND rank = ?").bind(user.id, job, rank).run();
  else {
    need(slugOk(slug), "We don't know that opening.");
    need((BOOK[slug!][0] === "w") === (job === "white"), job === "white" ? "That one is played by Black." : "That one is played by White.");
    // An opening holds one place per job, so choosing it again moves it.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM playing WHERE user_id = ? AND job = ? AND slug = ?").bind(user.id, job, slug),
      env.DB.prepare("INSERT OR REPLACE INTO playing (user_id, job, rank, slug) VALUES (?, ?, ?, ?)").bind(user.id, job, rank, slug),
    ]);
  }
  return { playing: named((await env.DB.prepare("SELECT job, rank, slug FROM playing WHERE user_id = ? ORDER BY job, rank").bind(user.id).all()).results) };
}

async function setSaved(req: Request, env: Env, user: User) {
  const { slug, moves = "", on } = await body<{ slug: string; moves: string; on: boolean }>(req);
  need(slugOk(slug), "We don't know that opening.");
  need(moves === "" || lineOk(moves), "We can't read that line.");
  if (!on) await env.DB.prepare("DELETE FROM saved WHERE user_id = ? AND slug = ? AND moves = ?").bind(user.id, slug, moves).run();
  else {
    const n = await env.DB.prepare("SELECT count(*) AS n FROM saved WHERE user_id = ?").bind(user.id).first<number>("n");
    need((n ?? 0) < LIMITS.saved, `You can save up to ${LIMITS.saved}. Remove one first.`);
    await env.DB.prepare("INSERT OR IGNORE INTO saved (user_id, slug, moves, created) VALUES (?, ?, ?, ?)").bind(user.id, slug, moves, Date.now()).run();
  }
  return { ok: true };
}

interface Practice { slug: string; side: string; moves: string; name: string; box: number; due: number; misses: number; at: number }
async function putPractice(req: Request, env: Env, user: User) {
  const { lines } = await body<{ lines: Practice[] }>(req, 200_000);
  need(Array.isArray(lines) && lines.length > 0 && lines.length <= 200, "Send between 1 and 200 lines.");
  const far = Date.now() + 90 * 86_400_000;
  for (const l of lines!) {
    need(l && slugOk(l.slug) && lineOk(l.moves) && (l.side === "w" || l.side === "b"), "We can't read one of those lines.");
    need(typeof l.name === "string" && l.name.length <= 160 && whole(l.box, 9) && whole(l.misses, 999) && whole(l.due, far) && whole(l.at, Date.now() + 86_400_000), "We can't read one of those lines.");
  }
  const n = await env.DB.prepare("SELECT count(*) AS n FROM practice WHERE user_id = ?").bind(user.id).first<number>("n");
  need((n ?? 0) + lines!.length <= LIMITS.practice, "That's more practice lines than an account can hold.");
  // The most recent run wins, whichever device it came from.
  await env.DB.batch(lines!.map((l) => env.DB.prepare(
    `INSERT INTO practice (user_id, slug, side, moves, name, box, due, misses, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, slug, side, moves) DO UPDATE SET name = excluded.name, box = excluded.box, due = excluded.due, misses = excluded.misses, at = excluded.at WHERE excluded.at > practice.at`,
  ).bind(user.id, l.slug, l.side, l.moves, l.name, l.box, l.due, l.misses, l.at)));
  return { ok: true };
}
async function dropPractice(req: Request, env: Env, user: User) {
  const { slug, side, moves } = await body<Practice>(req);
  need(slugOk(slug) && lineOk(moves) && (side === "w" || side === "b"), "We can't read that line.");
  await env.DB.prepare("DELETE FROM practice WHERE user_id = ? AND slug = ? AND side = ? AND moves = ?").bind(user.id, slug, side, moves).run();
  return { ok: true };
}

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url), path = url.pathname.replace(/\/$/, ""), at = `${req.method} ${path}`;

  const auth = path.match(/^\/api\/auth\/(google|lichess)(\/callback)?$/);
  if (auth && req.method === "GET") {
    const { success } = await env.SIGNINS.limit({ key: req.headers.get("CF-Connecting-IP") ?? "local" });
    if (!success) throw new Problem(429, "Too many tries. Wait a minute, then sign in again.");
    return (auth[2] ? finish : begin)(req, env, auth[1] as Provider);
  }

  if (req.method !== "GET") {
    // Changes are only accepted from our own pages.
    if (req.headers.get("Origin") !== url.origin) throw new Problem(403, "That request came from another site.");
  }
  const user = await userFor(req, env);
  if (at === "GET /api/me") return json({ providers: providers(env), ...(user ? await everything(user, env) : { user: null }) });
  if (at === "POST /api/signout") return signOut(req, env);
  if (!user) throw new Problem(401, "Sign in first.");

  if (at === "GET /api/me/export") {
    return json({ exported: new Date().toISOString(), ...(await everything(user, env)) }, 200, { "Content-Disposition": 'attachment; filename="still-in-book.json"' });
  }
  const { success } = await env.WRITES.limit({ key: user.id });
  if (!success) throw new Problem(429, "That's a lot of changes at once. Wait a minute, then try again.");
  switch (at) {
    case "PUT /api/me/name": return json(await setName(req, env, user));
    case "PUT /api/playing": return json(await setPlaying(req, env, user));
    case "PUT /api/saved": return json(await setSaved(req, env, user));
    case "PUT /api/practice": return json(await putPractice(req, env, user));
    case "DELETE /api/practice": return json(await dropPractice(req, env, user));
    case "DELETE /api/me":
      // Everything else belongs to the user row and goes with it.
      await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
      return json({ ok: true }, 200, forgetCookie);
  }
  throw new Problem(404, "There's nothing here.");
}

export default {
  async fetch(req, env) {
    if (!new URL(req.url).pathname.startsWith("/api/")) return env.ASSETS!.fetch(req);
    try { return await route(req, env); }
    catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Something went wrong on our side. Try again in a minute." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
