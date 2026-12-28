// Sign-in with Google or Lichess. We keep the provider's id for the person and nothing else.
import { cookie, json, Problem, random, sha256, type Env, type User } from "./env";

const SESSION = "__Host-sib", FLOW = "__Host-sib-flow";
/** Tells our own pages which account is signed in. It proves nothing: only the session cookie does. */
const WHO = "sib-account";
const DAYS = 180, DAY = 86_400;
const set = (name: string, value: string, age: number) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;

const who = (id: string) => (id ? `${WHO}=${id}; Path=/; Secure; SameSite=Lax; Max-Age=${DAYS * DAY}` : `${WHO}=; Path=/; Secure; SameSite=Lax; Max-Age=0`);
/** Puts that note right if it has gone missing or stale. */
export const noteWho = (req: Request, id: string): Record<string, string> => ((cookie(req, WHO) ?? "") === id ? {} : { "Set-Cookie": who(id) });
/** A signed-out reply clears both cookies. */
export function forgetCookies(res: Response) {
  res.headers.append("Set-Cookie", set(SESSION, "", 0));
  res.headers.append("Set-Cookie", who(""));
  return res;
}

export type Provider = "google" | "lichess";
export const providers = (env: Env): Provider[] => (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? ["google", "lichess"] : ["lichess"]);

const lichess = (env: Env) => env.LICHESS_URL ?? "https://lichess.org";
const AGENT = { "User-Agent": "still-in-book (website sign-in)" };

/** Only paths on this site, so a sign-in link can't be used to send people elsewhere. */
function safeNext(next: string | null, origin: string) {
  try {
    const to = new URL(next ?? "", origin);
    // "//somewhere" would be read as another site when it's used as an address again.
    if (next?.startsWith("/") && to.origin === origin && !to.pathname.startsWith("//")) return to.pathname + to.search;
  } catch { /* falls through */ }
  return "/me/";
}

interface Flow { provider: string; state: string; verifier: string; next: string; /** The account a second way in is being added to. */ link?: string }

/** Where to send someone to sign in, and the cookie that ties the answer to this browser. */
async function plan(req: Request, env: Env, provider: Provider, next: string, link?: string) {
  const here = new URL(req.url);
  if (!providers(env).includes(provider)) throw new Problem(404, "That way of signing in isn't set up.");
  const state = random(16), verifier = random(48);
  const flow = btoa(JSON.stringify({ provider, state, verifier, next, link } satisfies Flow));
  const q = new URLSearchParams({
    response_type: "code", state, code_challenge_method: "S256", code_challenge: await sha256(verifier),
    redirect_uri: `${here.origin}/api/auth/${provider}/callback`,
    client_id: provider === "google" ? env.GOOGLE_CLIENT_ID! : here.host,
    // "openid" alone gives an id number: no email address and no real name.
    ...(provider === "google" ? { scope: "openid", nonce: state, prompt: "select_account" } : {}),
  });
  const to = provider === "google" ? env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth" : `${lichess(env)}/oauth`;
  return { to: `${to}?${q}`, cookie: set(FLOW, encodeURIComponent(flow), 600) };
}
export async function begin(req: Request, env: Env, provider: Provider) {
  const here = new URL(req.url), { to, cookie } = await plan(req, env, provider, safeNext(here.searchParams.get("next"), here.origin));
  return new Response(null, { status: 302, headers: { Location: to, "Set-Cookie": cookie, "Cache-Control": "no-store" } });
}
/** Adding a second way in is asked for from the Me page. Signing in never does it by itself. */
export async function beginLink(req: Request, env: Env, user: User, provider: Provider) {
  if (await env.DB.prepare("SELECT 1 FROM identities WHERE user_id = ? AND provider = ?").bind(user.id, provider).first()) throw new Problem(409, "That's already one of your ways to sign in.");
  const { to, cookie } = await plan(req, env, provider, "/me/", user.id);
  return json({ to }, 200, { "Set-Cookie": cookie });
}
/** One way in always has to stay. Other devices are signed out, since they may have used the one being removed. */
export async function unlink(req: Request, env: Env, user: User, provider: Provider) {
  const { meta } = await env.DB.prepare("DELETE FROM identities WHERE user_id = ?1 AND provider = ?2 AND EXISTS (SELECT 1 FROM identities WHERE user_id = ?1 AND provider <> ?2)").bind(user.id, provider).run();
  if (!meta.changes) throw new Problem(400, "That's your only way to sign in, so it has to stay.");
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND hash <> ?").bind(user.id, await sha256(cookie(req, SESSION)!)).run();
  return json({ ok: true });
}

export const backTo = (path: string, cookies: string[] = []) => {
  const headers = new Headers({ Location: path, "Cache-Control": "no-store" });
  for (const c of [set(FLOW, "", 0), ...cookies]) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
};

export async function finish(req: Request, env: Env, provider: Provider) {
  const here = new URL(req.url), leave = backTo;
  let flow: Flow;
  try { flow = JSON.parse(atob(decodeURIComponent(cookie(req, FLOW) ?? ""))); } catch { return leave("/me/?problem=expired"); }
  if (flow.provider !== provider || !flow.state || flow.state !== here.searchParams.get("state")) return leave("/me/?problem=expired");
  const code = here.searchParams.get("code");
  if (!code) return leave("/me/?problem=cancelled");

  let subject: string;
  try { subject = await (provider === "google" ? askGoogle : askLichess)(env, code, flow, `${here.origin}/api/auth/${provider}/callback`, here.host); }
  catch (e) { console.error("sign-in failed", provider, (e as Error).message); return leave("/me/?problem=failed"); }

  const now = Math.floor(Date.now() / 1000);
  const known = await env.DB.prepare("SELECT user_id FROM identities WHERE provider = ? AND subject = ?").bind(provider, subject).first<{ user_id: string }>();
  const current = await userFor(req, env);
  if (flow.link) {
    if (current?.id !== flow.link) return leave("/me/?problem=expired");
    if (known && known.user_id !== current.id) return leave("/me/?problem=taken");
    if (!known) await env.DB.prepare("INSERT OR IGNORE INTO identities (provider, subject, user_id) VALUES (?, ?, ?)").bind(provider, subject, current.id).run();
    return leave("/me/");
  }
  let id = known?.user_id;
  if (!id) {
    id = random(12);
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO users (id, created) VALUES (?, ?)").bind(id, now),
        env.DB.prepare("INSERT INTO identities (provider, subject, user_id) VALUES (?, ?, ?)").bind(provider, subject, id),
      ]);
    } catch (e) {
      // Two tabs finishing at once: the other one made the account.
      const other = await env.DB.prepare("SELECT user_id FROM identities WHERE provider = ? AND subject = ?").bind(provider, subject).first<{ user_id: string }>();
      if (!other) throw e;
      id = other.user_id;
    }
  }
  const token = random(), before = cookie(req, SESSION);
  await env.DB.batch([
    // Whoever was signed in here before is signed out here.
    env.DB.prepare("DELETE FROM sessions WHERE hash = ?").bind(before ? await sha256(before) : ""),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND expires < ?").bind(id, now),
    env.DB.prepare("INSERT INTO sessions (hash, user_id, expires) VALUES (?, ?, ?)").bind(await sha256(token), id, now + DAYS * DAY),
  ]);
  const to = new URL(here.origin + safeNext(flow.next, here.origin));
  to.searchParams.set("welcome", "");
  return leave(to.pathname + to.search, [set(SESSION, token, DAYS * DAY), who(id)]);
}

async function askGoogle(env: Env, code: string, flow: { state: string; verifier: string }, redirect: string) {
  const res = await fetch(env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: flow.verifier, redirect_uri: redirect, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET! }),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  // The token comes straight from Google over HTTPS, so its contents are checked but its signature needn't be.
  const { id_token } = await res.json<{ id_token: string }>();
  const claims = JSON.parse(atob(id_token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))) as { iss: string; aud: string; sub: string; exp: number; nonce: string };
  if (!["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) || claims.aud !== env.GOOGLE_CLIENT_ID || claims.nonce !== flow.state || claims.exp * 1000 < Date.now() || !claims.sub) throw new Error("token contents");
  return claims.sub;
}

async function askLichess(env: Env, code: string, flow: { verifier: string }, redirect: string, client: string) {
  const res = await fetch(`${lichess(env)}/api/token`, {
    method: "POST", headers: AGENT,
    body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: flow.verifier, redirect_uri: redirect, client_id: client }),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const { access_token } = await res.json<{ access_token: string }>();
  const headers = { ...AGENT, Authorization: `Bearer ${access_token}` };
  const who = await fetch(`${lichess(env)}/api/account`, { headers });
  if (!who.ok) throw new Error(`account ${who.status}`);
  const { id } = await who.json<{ id: string }>();
  // We only needed to know who it is, so the key goes straight back.
  await fetch(`${lichess(env)}/api/token`, { method: "DELETE", headers }).catch(() => {});
  if (!id) throw new Error("no account id");
  return id;
}

export async function userFor(req: Request, env: Env): Promise<User | null> {
  const token = cookie(req, SESSION);
  if (!token) return null;
  return env.DB.prepare("SELECT u.id, u.name, u.listed, u.created FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires > ?")
    .bind(await sha256(token), Math.floor(Date.now() / 1000)).first<User>();
}

export async function signOut(req: Request, env: Env) {
  const token = cookie(req, SESSION);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE hash = ?").bind(await sha256(token)).run();
  return forgetCookies(json({ ok: true }));
}
