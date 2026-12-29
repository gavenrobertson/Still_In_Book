// The account API. Pages are static files; only /api/* reaches this code.
import openings from "../src/data/generated/slugs.json";
import { backTo, begin, finish, forgetCookies, googleReady, noteWho, signOut, unlink, userFor } from "./auth";
import { checkChess, chessGames, chessRow, chessView, claimChess, dropChess } from "./chess";
import { community, isBarred, player, report, setListed } from "./community";
import { lookOf, setLook } from "./look";
import { wrongName } from "./names";
import { addGoogle, change, enter, forgot, join, removePassword, reset, resetsReady, type Entry } from "./password";
import { json, Problem, visitorKey, type Env, type User } from "./env";

const BOOK = openings as unknown as Record<string, [side: "w" | "b", name: string]>;
/** Adds the opening's name, and drops any that have since left the book. */
const named = <T extends { slug: string }>(rows: unknown[]) => (rows as T[]).filter((r) => Object.hasOwn(BOOK, r.slug)).map((r) => ({ ...r, opening: BOOK[r.slug][1] }));
const MOVE = "(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?";
const LINE = new RegExp(`^${MOVE}(?:_${MOVE}){0,59}$`);
const LIMITS = { saved: 500, practice: 1000 };

const need = (ok: unknown, message: string) => { if (!ok) throw new Problem(400, message); };
const slugOk = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(BOOK, v);
/** Rows can be removed even if their opening has since left the book. */
const slugLike = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{1,100}$/.test(v);
const lineOk = (v: unknown): v is string => typeof v === "string" && v.length <= 420 && LINE.test(v);
const whole = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

async function body<T>(req: Request, max = 20_000): Promise<Partial<T>> {
  const text = await req.text();
  need(text.length <= max, "That's too much at once.");
  try { const v = JSON.parse(text); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* falls through */ }
  throw new Problem(400, "That request didn't make sense.");
}

async function rows(user: User, env: Env) {
  const q = (sql: string) => env.DB.prepare(sql).bind(user.id);
  const [google, password, playing, saved, practice, chess, reports] = await env.DB.batch([
    q("SELECT provider, subject FROM identities WHERE user_id = ?"),
    q("SELECT email FROM passwords WHERE user_id = ?"),
    q("SELECT job, rank, slug FROM playing WHERE user_id = ? ORDER BY job, rank"),
    q("SELECT slug, moves, created FROM saved WHERE user_id = ? ORDER BY created DESC"),
    q("SELECT slug, side, moves, name, box, due, misses, at FROM practice WHERE user_id = ? ORDER BY due"),
    chessRow(env, user.id),
    q("SELECT name, reason, created FROM reports WHERE user_id = ?"),
  ]);
  return { user: { id: user.id, name: user.name, listed: !!user.listed, created: user.created, look: lookOf(user.look) }, email: (password.results as { email: string }[])[0]?.email ?? null, google: (google.results as { subject: string }[])[0]?.subject ?? null, playing: playing.results, saved: saved.results, practice: practice.results, chess: (chess.results as Parameters<typeof chessView>[0][])[0] ?? null, reports: reports.results };
}
async function everything(user: User, env: Env) {
  const all = await rows(user, env);
  return {
    user: { ...all.user, email: all.email, google: !!all.google, fresh: user.age < 600, barred: !!user.name && (await isBarred(env, user.name)) },
    chess: chessView(all.chess),
    playing: named(all.playing), saved: named(all.saved), practice: all.practice,
  };
}

async function setName(req: Request, env: Env, user: User) {
  const { name } = await body<{ name: string }>(req);
  const wrong = wrongName(name);
  need(!wrong, wrong);
  need(!(await isBarred(env, name!)), "Other players would see that name. Try another.");
  try { await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, user.id).run(); }
  catch (e) { if (/UNIQUE/i.test((e as Error).message)) throw new Problem(409, "Someone already has that name. Try another."); throw e; }
  return { name };
}

/** Whether a username could be taken right now, so the page can say before it's saved. */
async function tryName(name: string, env: Env, user: User) {
  const wrong = wrongName(name);
  if (wrong) return { wrong };
  if (await isBarred(env, name)) return { wrong: "Other players would see that name. Try another." };
  const there = await env.DB.prepare("SELECT 1 FROM users WHERE name = ? AND id <> ?").bind(name, user.id).first();
  return { wrong: there ? "Someone already has that name. Try another." : "" };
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
  need(on ? slugOk(slug) : slugLike(slug), "We don't know that opening.");
  need(moves === "" || lineOk(moves), "We can't read that line.");
  if (!on) await env.DB.prepare("DELETE FROM saved WHERE user_id = ? AND slug = ? AND moves = ?").bind(user.id, slug, moves).run();
  else {
    const n = await env.DB.prepare("SELECT count(*) AS n FROM saved WHERE user_id = ?").bind(user.id).first<number>("n");
    need((n ?? 0) < LIMITS.saved, `You can save up to ${LIMITS.saved}. Remove one first.`);
    await env.DB.prepare("INSERT OR IGNORE INTO saved (user_id, slug, moves, created) VALUES (?, ?, ?, ?)").bind(user.id, slug, moves, Date.now()).run();
  }
  return { ok: true };
}

interface Practice { slug: string; side: string; moves: string; name: string; box: number; due: number; misses: number; at: number;
  /** When the account's copy this run was built on was last played, and whether any run since then had a miss. */
  base?: number; reset?: boolean }
/** Days until the next practice, by box. The same steps as src/lib/progress.ts. */
const GAPS = [1, 3, 7, 21, 60], DAY = 86_400_000;
const key = (l: Practice) => `${l.slug}|${l.side}|${l.moves}`;

/** Fits a run into what the account already knows, so a device that's behind can't undo progress. */
function fit(l: Practice, had?: Practice): Practice {
  // Nothing newer here, or a miss started the line again: the device has the whole story.
  if (!had || l.misses || l.reset || l.base === had.at) return l;
  if (had.due > l.at) return { ...l, box: had.box, due: had.due };
  const box = Math.min(had.box + 1, GAPS.length - 1);
  return { ...l, box, due: l.due + (GAPS[box] - GAPS[l.box]) * DAY };
}
async function putPractice(req: Request, env: Env, user: User) {
  const { lines } = await body<{ lines: Practice[] }>(req, 200_000);
  need(Array.isArray(lines) && lines.length > 0 && lines.length <= 200, "Send between 1 and 200 lines.");
  const list = () => env.DB.prepare("SELECT slug, side, moves, name, box, due, misses, at FROM practice WHERE user_id = ? ORDER BY due").bind(user.id).all<Practice>();
  const known = new Map((await list()).results.map((l) => [key(l), l]));
  const now = Date.now(), keep: Practice[] = [];
  const refused: number[] = [];
  let full = 0, room = LIMITS.practice - known.size;
  for (const [i, l] of lines!.entries()) {
    // One unreadable line doesn't hold up the others.
    if (!(l && slugOk(l.slug) && lineOk(l.moves) && (l.side === "w" || l.side === "b") && typeof l.name === "string" && l.name.length <= 160 && whole(l.box, GAPS.length - 1) && whole(l.misses, 999) && whole(l.due, 1e14) && whole(l.at, 1e14) && whole(l.base ?? 0, 1e14))) { refused.push(i); continue; }
    const had = known.get(key(l));
    if (!had && room-- <= 0) { full++; continue; }
    // A device with a fast clock can't lock a line in the future.
    const at = Math.min(l.at, now), run = fit({ ...l, at, due: Math.min(l.due, at + 62 * DAY) }, had);
    if (had && had.at >= at) continue;
    known.set(key(l), run);
    keep.push(run);
  }
  if (keep.length) await env.DB.batch(keep.map((l) => env.DB.prepare(
    `INSERT INTO practice (user_id, slug, side, moves, name, box, due, misses, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, slug, side, moves) DO UPDATE SET name = excluded.name, box = excluded.box, due = excluded.due, misses = excluded.misses, at = excluded.at WHERE excluded.at > practice.at`,
  ).bind(user.id, l.slug, l.side, l.moves, l.name, l.box, l.due, l.misses, l.at)));
  return { refused, full, practice: (await list()).results };
}
async function dropPractice(req: Request, env: Env, user: User) {
  const { slug, side, moves } = await body<Practice>(req);
  need(slugLike(slug) && lineOk(moves) && (side === "w" || side === "b"), "We can't read that line.");
  await env.DB.prepare("DELETE FROM practice WHERE user_id = ? AND slug = ? AND side = ? AND moves = ?").bind(user.id, slug, side, moves).run();
  return { ok: true };
}

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url), path = url.pathname.replace(/\/$/, ""), at = `${req.method} ${path}`;

  const visitor = () => env.SIGNINS.limit({ key: visitorKey(req) });
  if (at === "GET /api/auth/google" || at === "GET /api/auth/google/callback") {
    // These are pages a person lands on, so problems go to the Me page, which explains them.
    try {
      return (await visitor()).success ? await (path.endsWith("/callback") ? finish : begin)(req, env) : backTo("/me/?problem=busy");
    } catch (e) { console.error(e); return backTo("/me/?problem=failed"); }
  }

  if (req.method !== "GET") {
    // Changes are only accepted from our own pages.
    if (req.headers.get("Origin") !== url.origin) throw new Problem(403, "That request came from another site.");
  }
  const door = { "POST /api/auth/join": join, "POST /api/auth/enter": enter, "POST /api/auth/reset": reset, "POST /api/auth/forgot": (r: Request, e: Env, d: Partial<Entry>) => forgot(r, e, ctx, d) }[at];
  if (door) {
    if (!(await visitor()).success) throw new Problem(429, "Lots of people are signing in from your network. Wait a minute, then try again.");
    return door(req, env, await body<Entry>(req, 2000));
  }
  const profile = path.match(/^\/api\/players\/([A-Za-z0-9_-]{3,20})$/);
  if (req.method === "GET" && (profile || path === "/api/community")) {
    if (!(await env.LOOKS.limit({ key: visitorKey(req) })).success) throw new Problem(429, "That's a lot of searches. Wait a minute, then try again.");
    return profile ? player(profile[1], env, BOOK, ctx) : community(url, env, BOOK);
  }
  const user = await userFor(req, env);
  if (at === "GET /api/me") return json({ google: googleReady(env), resets: resetsReady(env), ...(user ? await everything(user, env) : { user: null }) }, 200, noteWho(req, user?.id ?? ""));
  // Signing out when already signed out just finishes the job.
  if (!user && at === "POST /api/signout") return signOut(req, env);
  if (!user) throw new Problem(401, "You've been signed out. Sign in again to carry on.");
  // A page left open from before someone else signed in must not touch their account.
  if (req.method !== "GET" && req.headers.get("X-Account") !== user.id) throw new Problem(409, "A different account is signed in now. Reload the page to carry on.");
  if (at === "POST /api/signout") return signOut(req, env);

  if (at === "GET /api/me/export") {
    return json({ exported: new Date().toISOString(), ...(await rows(user, env)) }, 200, { "Content-Disposition": 'attachment; filename="still-in-book.json"' });
  }
  if (at === "GET /api/me/name") {
    if (!(await env.LOOKS.limit({ key: user.id })).success) throw new Problem(429, "That's a lot of names at once. Wait a minute, then try again.");
    return json(await tryName(url.searchParams.get("try") ?? "", env, user));
  }
  if (at === "GET /api/chess/games") return chessGames(env, user, url.searchParams.get("month"));
  const { success } = await env.WRITES.limit({ key: user.id });
  if (!success) throw new Problem(429, "That's a lot of changes at once. Wait a minute, then try again.");
  switch (at) {
    case "PUT /api/me/name": return json(await setName(req, env, user));
    case "PUT /api/me/listed": return setListed(env, user, (await body<{ on: boolean }>(req)).on);
    case "PUT /api/me/look": return setLook(env, user, (await body<{ look: unknown }>(req, 2000)).look);
    case "POST /api/reports": return report(req, env, user, await body(req, 2000));
    case "PUT /api/chess": return claimChess(req, env, user, (await body<{ name: string }>(req, 2000)).name);
    case "POST /api/chess": return checkChess(req, env, user);
    case "DELETE /api/chess": return dropChess(env, user);
    case "PUT /api/playing": return json(await setPlaying(req, env, user));
    case "PUT /api/saved": return json(await setSaved(req, env, user));
    case "PUT /api/practice": return json(await putPractice(req, env, user));
    case "DELETE /api/practice": return json(await dropPractice(req, env, user));
    case "PUT /api/auth/password": return change(req, env, user, await body<Entry>(req, 2000));
    case "DELETE /api/auth/password": return removePassword(req, env, user, await body<Entry>(req, 2000));
    case "POST /api/auth/link": return addGoogle(req, env, user, await body<Entry>(req, 2000));
    case "DELETE /api/auth/link": return unlink(req, env, user, "google");
    case "DELETE /api/me":
      // Everything else belongs to the user row and goes with it.
      await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
      return forgetCookies(json({ ok: true }));
  }
  throw new Problem(404, "There's nothing here.");
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // Every player's page is the same file, which reads the name from the address.
    if (/^\/players\/[A-Za-z0-9_-]{3,20}\/$/.test(url.pathname)) return env.ASSETS!.fetch(new Request(new URL("/players/", url), req));
    if (/^\/players\/[A-Za-z0-9_-]{3,20}$/.test(url.pathname)) return Response.redirect(`${url.origin}${url.pathname}/`, 308);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS!.fetch(req);
    try { return await route(req, env, ctx); }
    catch (e) {
      if (e instanceof Problem) return e.status === 401 ? forgetCookies(json({ error: e.message }, 401)) : json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Something went wrong on our side. Try again in a minute." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
