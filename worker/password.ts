// Email and password accounts. The browser turns the password into a key slowly (src/lib/password.ts) and sends
// only that, so the password itself never reaches us. We scramble the key again with a random salt before keeping it.
import { beginLink, sessionHash, startSession, unlink } from "./auth";
import { json, Problem, random, sha256, visitorKey, type Env, type User } from "./env";

const now = () => Math.floor(Date.now() / 1000);
const LASTS = 1800, AGAIN = 300, DAY = 86_400;
/** Reset emails a day: to one address, and in all, so a flood can't run up a bill. */
const MOST = { each: 5, all: 200 };
export const resetsReady = (env: Env) => !!(env.EMAIL && env.RESET_FROM);

export interface Entry { email: string; key: string; current: string; code: string }
function emailOf(v: unknown) {
  const email = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@<>()[\]\\,;:"\p{C}]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z0-9-]{2,}$/u.test(email)) throw new Problem(400, "Check the email address. It should look like name@example.com.");
  return email;
}
function keyOf(v: unknown) {
  if (typeof v !== "string" || !/^[\w-]{43}$/.test(v)) throw new Problem(400, "Enter your password.");
  return v;
}
const scramble = (salt: string, key: string) => sha256(`${salt}.${key}`);
const same = (a: string, b: string) => { const [x, y] = [a, b].map((t) => new TextEncoder().encode(t)); return x.length === y.length && crypto.subtle.timingSafeEqual(x, y); };
async function fresh(key: string) { const salt = random(16); return { salt, hash: await scramble(salt, key) }; }
async function slow(limit: RateLimit, key: string) {
  if (!(await limit.limit({ key })).success) throw new Problem(429, "That's a lot of tries. Wait a minute, then try again.");
}
const taken = (e: unknown) => { if (/UNIQUE/i.test((e as Error).message)) throw new Problem(409, "That email already has an account. Sign in instead."); throw e; };
async function signedIn(req: Request, env: Env, id: string, hash: string, extra = {}) {
  const res = json({ ok: true, ...extra });
  for (const c of await startSession(req, env, id, { password: hash })) res.headers.append("Set-Cookie", c);
  return res;
}
interface Row { user_id: string; email: string; salt: string; hash: string }
/** For changes a borrowed, signed-in device mustn't be able to make: the password, if there is one. */
async function prove(env: Env, user: User, current: unknown) {
  const had = await env.DB.prepare("SELECT user_id, email, salt, hash FROM passwords WHERE user_id = ?").bind(user.id).first<Row>();
  if (!had) return null;
  await slow(env.TRIES, `change ${user.id}`);
  if (!same(await scramble(had.salt, keyOf(current)), had.hash)) throw new Problem(400, "That isn't your current password.");
  return had;
}

export async function join(req: Request, env: Env, data: Partial<Entry>) {
  const email = emailOf(data.email), { salt, hash } = await fresh(keyOf(data.key)), id = random(12);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, created) VALUES (?, ?)").bind(id, now()),
    env.DB.prepare("INSERT INTO passwords (user_id, email, salt, hash) VALUES (?, ?, ?, ?)").bind(id, email, salt, hash),
  ]).catch(taken);
  return signedIn(req, env, id, hash);
}

export async function enter(req: Request, env: Env, data: Partial<Entry>) {
  const email = emailOf(data.email), key = keyOf(data.key);
  // Tight for one visitor, loose for everyone together, so a stranger guessing can't easily lock the owner out.
  await slow(env.TRIES, `enter ${email} ${visitorKey(req)}`);
  await slow(env.SIGNINS, `enter ${email}`);
  const row = await env.DB.prepare("SELECT user_id, email, salt, hash FROM passwords WHERE email = ?").bind(email).first<Row>();
  // The same work and the same answer whether or not the address has an account.
  const right = same(await scramble(row?.salt ?? "", key), row?.hash ?? "");
  if (!row || !right) throw new Problem(400, "That email and password don't match an account here.");
  return signedIn(req, env, row.user_id, row.hash);
}

/** Changes the email, the password or both, or adds them to an account that signs in with Google. */
export async function change(req: Request, env: Env, user: User, data: Partial<Entry>) {
  const email = emailOf(data.email), { salt, hash } = await fresh(keyOf(data.key)), had = await prove(env, user, data.current), here = await sessionHash(req);
  if (!had && !user.fresh) throw new Problem(403, "To keep your account safe, sign in with Google again first.");
  const LIVE = "EXISTS (SELECT 1 FROM sessions WHERE user_id = ?1 AND hash = ?5)";
  const [wrote] = await env.DB.batch([
    // Only if the password that was checked is still the password.
    had ? env.DB.prepare(`UPDATE passwords SET confirmed = CASE WHEN email = ?2 THEN confirmed ELSE 0 END, email = ?2, salt = ?3, hash = ?4 WHERE user_id = ?1 AND hash = ?6 AND ${LIVE}`).bind(user.id, email, salt, hash, here, had.hash)
      : env.DB.prepare(`INSERT INTO passwords (user_id, email, salt, hash) SELECT ?1, ?2, ?3, ?4 WHERE ${LIVE} AND NOT EXISTS (SELECT 1 FROM passwords WHERE user_id = ?1)`).bind(user.id, email, salt, hash, here),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND hash <> ?2 AND EXISTS (SELECT 1 FROM passwords WHERE user_id = ?1 AND hash = ?3)").bind(user.id, here, hash),
    // Someone who has shown the address is theirs can call off a link. Someone who hasn't might be blocking its real owner.
    env.DB.prepare("UPDATE resets SET used = 1 WHERE about = ?1 AND EXISTS (SELECT 1 FROM passwords WHERE user_id = ?2 AND hash = ?3 AND confirmed = 1)").bind(await sha256(email), user.id, hash),
  ]).catch((e) => { if (/UNIQUE/i.test((e as Error).message)) throw new Problem(409, "That email already belongs to another account here."); throw e; });
  if (!wrote.meta.changes) throw new Problem(409, "Your sign-in details changed just now. Reload the page and try again.");
  return json({ email });
}
export async function removePassword(req: Request, env: Env, user: User, data: Partial<Entry>) {
  await prove(env, user, data.current);
  return unlink(req, env, user, "email");
}
export async function addGoogle(req: Request, env: Env, user: User, data: Partial<Entry>) {
  await prove(env, user, data.current);
  return beginLink(req, env, user);
}

/** Always gives the same answer, so nobody can use it to find out who has an account. */
export async function forgot(req: Request, env: Env, ctx: ExecutionContext, data: Partial<Entry>) {
  if (!resetsReady(env)) throw new Problem(404, "We can't send reset emails yet.");
  const email = emailOf(data.email);
  await slow(env.TRIES, `forgot ${visitorKey(req)}`);
  ctx.waitUntil(sendReset(new URL(req.url).origin, env, email).catch((e) => console.error("reset email failed", (e as { code?: string }).code ?? (e as Error).name)));
  return json({ ok: true });
}
async function sendReset(origin: string, env: Env, email: string) {
  const code = random(), hash = await sha256(code), t = now();
  const [, made] = await env.DB.batch([
    env.DB.prepare("DELETE FROM resets WHERE created < ?").bind(t - DAY),
    env.DB.prepare(`INSERT INTO resets (hash, about, created) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM passwords WHERE email = ?4)
      AND NOT EXISTS (SELECT 1 FROM resets WHERE about = ?2 AND created > ?3 - ${AGAIN})
      AND (SELECT count(*) FROM resets WHERE about = ?2) < ${MOST.each} AND (SELECT count(*) FROM resets) < ${MOST.all}`).bind(hash, await sha256(email), t, email),
  ]);
  if (!made.meta.changes) return;
  // After the # so it stays in the browser and out of any server's logs.
  const link = `${origin}/me/#reset=${code}.${encodeURIComponent(email)}`;
  try {
    await env.EMAIL!.send({
      to: email, from: { email: env.RESET_FROM!, name: "Still in Book" }, subject: "Choose a new password",
      text: `Someone asked for a new password for your Still in Book account.\n\nChoose one here:\n${link}\n\nThe link works once, for 30 minutes. If it wasn't you, ignore this email and nothing changes.`,
      html: `<p>Someone asked for a new password for your Still in Book account.</p><p><a href="${link.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}">Choose a new password</a></p><p>The link works once, for 30 minutes. If it wasn't you, ignore this email and nothing changes.</p>`,
    });
  } catch (e) {
    // So asking again tries again.
    await env.DB.prepare("DELETE FROM resets WHERE hash = ?").bind(hash).run();
    throw e;
  }
}

/** The link belongs to the address, so it opens whichever account has that address now. All of it happens, or none. */
export async function reset(req: Request, env: Env, data: Partial<Entry>) {
  const { salt, hash } = await fresh(keyOf(data.key)), email = emailOf(data.email);
  const link = [await sha256(String(data.code ?? "")), await sha256(email), now() - LASTS, email];
  const GOOD = "EXISTS (SELECT 1 FROM resets WHERE hash = ?1 AND about = ?2 AND created > ?3 AND used = 0)";
  const [dropped, , wrote] = await env.DB.batch<{ user_id: string }>([
    // Until now nobody had shown the address was theirs, so any Google sign-in on the account could be someone else's.
    env.DB.prepare(`DELETE FROM identities WHERE user_id = (SELECT user_id FROM passwords WHERE email = ?4 AND confirmed = 0) AND ${GOOD}`).bind(...link),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id = (SELECT user_id FROM passwords WHERE email = ?4) AND ${GOOD}`).bind(...link),
    env.DB.prepare(`UPDATE passwords SET salt = ?5, hash = ?6, confirmed = 1 WHERE email = ?4 AND ${GOOD} RETURNING user_id`).bind(...link, salt, hash),
    env.DB.prepare(`UPDATE resets SET used = 1 WHERE about = ?2 AND ${GOOD} AND EXISTS (SELECT 1 FROM passwords WHERE email = ?4)`).bind(...link),
  ]);
  const id = wrote.results[0]?.user_id;
  if (!id) throw new Problem(400, "That link has expired or been used. Ask for a new one.");
  return signedIn(req, env, id, hash, { dropped: dropped.meta.changes > 0 });
}
