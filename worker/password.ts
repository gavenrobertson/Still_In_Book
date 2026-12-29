// Email and password accounts. The browser turns the password into a key slowly (src/lib/password.ts) and sends
// only that, so the password itself never reaches us. We scramble the key again with a random salt before keeping it.
import { endOthers, sessionHash, startSession } from "./auth";
import { json, Problem, random, sha256, type Env, type User } from "./env";

const now = () => Math.floor(Date.now() / 1000);
const LASTS = 1800, AGAIN = 300;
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
async function slow(env: Env, about: string) {
  if (!(await env.TRIES.limit({ key: about })).success) throw new Problem(429, "That's a lot of tries for one account. Wait a minute, then try again.");
}
const taken = (e: unknown) => { if (/UNIQUE/i.test((e as Error).message)) throw new Problem(409, "That email already has an account. Sign in instead."); throw e; };
async function signedIn(req: Request, env: Env, id: string, extra = {}) {
  const res = json({ ok: true, ...extra });
  for (const c of await startSession(req, env, id)) res.headers.append("Set-Cookie", c);
  return res;
}

export async function join(req: Request, env: Env, data: Partial<Entry>) {
  const email = emailOf(data.email), { salt, hash } = await fresh(keyOf(data.key)), id = random(12);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, created) VALUES (?, ?)").bind(id, now()),
    env.DB.prepare("INSERT INTO passwords (user_id, email, salt, hash) VALUES (?, ?, ?, ?)").bind(id, email, salt, hash),
  ]).catch(taken);
  return signedIn(req, env, id);
}

export async function enter(req: Request, env: Env, data: Partial<Entry>) {
  const email = emailOf(data.email), key = keyOf(data.key);
  await slow(env, email);
  const row = await env.DB.prepare("SELECT user_id, salt, hash FROM passwords WHERE email = ?").bind(email).first<{ user_id: string; salt: string; hash: string }>();
  // The same work and the same answer whether or not the address has an account.
  const right = same(await scramble(row?.salt ?? "", key), row?.hash ?? "");
  if (!row || !right) throw new Problem(400, "That email and password don't match an account here.");
  return signedIn(req, env, row.user_id);
}

/** Changes the email, the password or both, or adds them to an account that signs in with Google. */
export async function change(req: Request, env: Env, user: User, data: Partial<Entry>) {
  const email = emailOf(data.email), { salt, hash } = await fresh(keyOf(data.key));
  const had = await env.DB.prepare("SELECT email, salt, hash FROM passwords WHERE user_id = ?").bind(user.id).first<{ email: string; salt: string; hash: string }>();
  if (had) {
    await slow(env, had.email);
    if (!same(await scramble(had.salt, keyOf(data.current)), had.hash)) throw new Problem(400, "That isn't your current password.");
  }
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO passwords (user_id, email, salt, hash) VALUES (?, ?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET confirmed = CASE WHEN email = excluded.email THEN confirmed ELSE 0 END, email = excluded.email, salt = excluded.salt, hash = excluded.hash`).bind(user.id, email, salt, hash),
    env.DB.prepare("DELETE FROM resets WHERE user_id = ?").bind(user.id),
    endOthers(env, user.id, await sessionHash(req)),
  ]).catch((e) => { if (/UNIQUE/i.test((e as Error).message)) throw new Problem(409, "That email already belongs to another account here."); throw e; });
  return json({ email });
}

/** Always gives the same answer, so nobody can use it to find out who has an account. */
export async function forgot(req: Request, env: Env, ctx: ExecutionContext, data: Partial<Entry>) {
  if (!resetsReady(env)) throw new Problem(404, "We can't send reset emails yet.");
  const email = emailOf(data.email);
  await slow(env, email);
  ctx.waitUntil(sendReset(new URL(req.url).origin, env, email).catch((e) => console.error("reset email failed", (e as { code?: string }).code ?? (e as Error).name)));
  return json({ ok: true });
}
async function sendReset(origin: string, env: Env, email: string) {
  const code = random(), t = now();
  // One email every five minutes at most, however often it's asked for.
  const { meta } = await env.DB.prepare(`INSERT INTO resets (user_id, hash, created) SELECT user_id, ?1, ?2 FROM passwords WHERE email = ?3
    ON CONFLICT (user_id) DO UPDATE SET hash = excluded.hash, created = excluded.created WHERE created <= ?2 - ${AGAIN}`).bind(await sha256(code), t, email).run();
  if (!meta.changes) return;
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
    await env.DB.prepare("DELETE FROM resets WHERE hash = ?").bind(await sha256(code)).run();
    throw e;
  }
}

export async function reset(req: Request, env: Env, data: Partial<Entry>) {
  const { salt, hash } = await fresh(keyOf(data.key)), email = emailOf(data.email);
  const row = await env.DB.prepare(`DELETE FROM resets WHERE hash = ? AND created > ? AND user_id = (SELECT user_id FROM passwords WHERE email = ?) RETURNING user_id`)
    .bind(await sha256(String(data.code ?? "")), now() - LASTS, email).first<{ user_id: string }>();
  if (!row) throw new Problem(400, "That link has expired or been used. Ask for a new one.");
  const id = row.user_id;
  // Until now nobody had shown the address was theirs, so any Google sign-in on the account could be someone else's.
  const [dropped] = await env.DB.batch([
    env.DB.prepare("DELETE FROM identities WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM passwords WHERE user_id = ?1 AND confirmed = 0)").bind(id),
    env.DB.prepare("UPDATE passwords SET salt = ?, hash = ?, confirmed = 1 WHERE user_id = ?").bind(salt, hash, id),
    endOthers(env, id),
  ]);
  return signedIn(req, env, id, { dropped: dropped.meta.changes > 0 });
}
