// Sessions, and sign-in with Google. We keep Google's id for the person and nothing else from there. Passwords are in password.ts.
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

export const googleReady = (env: Env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/** Only paths on this site, so a sign-in link can't be used to send people elsewhere. */
function safeNext(next: string | null, origin: string) {
  try {
    const to = new URL(next ?? "", origin);
    // "//somewhere" would be read as another site when it's used as an address again.
    if (next?.startsWith("/") && to.origin === origin && !to.pathname.startsWith("//")) return to.pathname + to.search;
  } catch { /* falls through */ }
  return "/me/";
}

interface Flow { state: string; verifier: string; next: string; /** The account Google is being added to. */ link?: string }

/** Where to send someone to sign in, and the cookie that ties the answer to this browser. */
async function plan(req: Request, env: Env, next: string, link?: string) {
  if (!googleReady(env)) throw new Problem(404, "Google sign-in isn't set up.");
  const state = random(16), verifier = random(48);
  const flow = btoa(JSON.stringify({ state, verifier, next, link } satisfies Flow));
  const q = new URLSearchParams({
    response_type: "code", state, code_challenge_method: "S256", code_challenge: await sha256(verifier),
    redirect_uri: `${new URL(req.url).origin}/api/auth/google/callback`, client_id: env.GOOGLE_CLIENT_ID!,
    // "openid" alone gives an id number: no email address and no real name.
    scope: "openid", nonce: state, prompt: "select_account",
  });
  return { state, to: `${env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth"}?${q}`, cookie: set(FLOW, encodeURIComponent(flow), 600) };
}
export async function begin(req: Request, env: Env) {
  const here = new URL(req.url), { to, cookie } = await plan(req, env, safeNext(here.searchParams.get("next"), here.origin));
  return new Response(null, { status: 302, headers: { Location: to, "Set-Cookie": cookie, "Cache-Control": "no-store" } });
}
/** Adding Google is asked for from the Me page, once the password has been checked. Signing in never does it by itself. */
export async function beginLink(req: Request, env: Env, user: User) {
  if (await env.DB.prepare("SELECT 1 FROM identities WHERE user_id = ?").bind(user.id).first()) throw new Problem(409, "Google is already one of your ways to sign in.");
  const { to, cookie, state } = await plan(req, env, "/me/", user.id);
  // Kept on our side too: the cookie alone could be made up.
  await env.DB.prepare("UPDATE sessions SET linking = ?, linking_until = ? WHERE hash = ?").bind(await sha256(state), Math.floor(Date.now() / 1000) + 600, await sessionHash(req)).run();
  return json({ to }, 200, { "Set-Cookie": cookie });
}
/** One way in always has to stay. Other devices are signed out, since they may have used the one being removed. */
export async function unlink(req: Request, env: Env, user: User, way: "google" | "email", checked = "") {
  const [from, other] = way === "google" ? ["identities", "passwords"] : ["passwords", "identities"];
  const here = await sessionHash(req);
  const [gone] = await env.DB.batch([
    // A password goes only if it's still the one that was checked.
    env.DB.prepare(`DELETE FROM ${from} WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM ${other} WHERE user_id = ?1) AND EXISTS (SELECT 1 FROM sessions WHERE hash = ?2 AND user_id = ?1)${checked && " AND hash = ?3"}`).bind(user.id, here, ...(checked ? [checked] : [])),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND hash <> ?2 AND NOT EXISTS (SELECT 1 FROM ${from} WHERE user_id = ?1)`).bind(user.id, here),
  ]);
  if (!gone.meta.changes) throw new Problem(400, "That's your only way to sign in, so it has to stay.");
  return json({ ok: true });
}

export const sessionHash = async (req: Request) => sha256(cookie(req, SESSION) ?? "");
/** Signs this browser in, and whoever was signed in here before out. Returns the cookies to set. `by` is what was just checked: if it has changed since, nobody is signed in. */
export async function startSession(req: Request, env: Env, id: string, by: { password: string } | { google: string }) {
  const token = random(), now = Math.floor(Date.now() / 1000);
  const [still, proof] = "password" in by ? ["passwords WHERE user_id = ?2 AND hash = ?4", by.password] : ["identities WHERE user_id = ?2 AND subject = ?4", by.google];
  const [made] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO sessions (hash, user_id, expires) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM ${still})`).bind(await sha256(token), id, now + DAYS * DAY, proof),
    env.DB.prepare("DELETE FROM sessions WHERE hash = ? OR (user_id = ? AND expires < ?)").bind(await sessionHash(req), id, now),
    env.DB.prepare("DELETE FROM resets WHERE created < ?").bind(now - DAY),
    env.DB.prepare("UPDATE reports SET network = NULL WHERE created < ? AND network IS NOT NULL").bind(now - 30 * DAY),
  ]);
  if (!made.meta.changes) throw new Problem(409, "Your sign-in details changed just now. Try again.");
  return [set(SESSION, token, DAYS * DAY), who(id)];
}

export const backTo = (path: string, cookies: string[] = []) => {
  const headers = new Headers({ Location: path, "Cache-Control": "no-store" });
  for (const c of [set(FLOW, "", 0), ...cookies]) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
};

export async function finish(req: Request, env: Env) {
  const here = new URL(req.url), leave = backTo;
  let flow: Flow;
  try { flow = JSON.parse(atob(decodeURIComponent(cookie(req, FLOW) ?? ""))); } catch { return leave("/me/?problem=expired"); }
  if (!flow.state || flow.state !== here.searchParams.get("state")) return leave("/me/?problem=expired");
  const code = here.searchParams.get("code");
  if (!code) return leave("/me/?problem=cancelled");

  let subject: string;
  try { subject = await askGoogle(env, code, flow, `${here.origin}/api/auth/google/callback`); }
  catch (e) { console.error("sign-in failed", (e as Error).message); return leave("/me/?problem=failed"); }

  const now = Math.floor(Date.now() / 1000);
  const known = await env.DB.prepare("SELECT user_id FROM identities WHERE provider = 'google' AND subject = ?").bind(subject).first<{ user_id: string }>();
  const current = await userFor(req, env);
  if (flow.link) {
    if (current?.id !== flow.link) return leave("/me/?problem=expired");
    if (known && known.user_id !== current.id) return leave("/me/?problem=taken");
    // Only the session that proved itself, and only for this attempt.
    const here = await sessionHash(req);
    const [{ meta }] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO identities (provider, subject, user_id) SELECT 'google', ?1, ?2
        WHERE EXISTS (SELECT 1 FROM sessions WHERE hash = ?3 AND user_id = ?2 AND linking = ?4 AND linking_until > ?5) AND NOT EXISTS (SELECT 1 FROM identities WHERE user_id = ?2 OR subject = ?1)`)
        .bind(subject, current.id, here, await sha256(flow.state), now),
      env.DB.prepare("UPDATE sessions SET linking = NULL, linking_until = NULL WHERE hash = ?").bind(here),
    ]);
    if (!meta.changes && !known) return leave("/me/?problem=expired");
    return leave("/me/");
  }
  let id = known?.user_id;
  if (!id) {
    id = random(12);
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO users (id, created) VALUES (?, ?)").bind(id, now),
        env.DB.prepare("INSERT INTO identities (provider, subject, user_id) VALUES ('google', ?, ?)").bind(subject, id),
      ]);
    } catch (e) {
      // Two tabs finishing at once: the other one made the account.
      const other = await env.DB.prepare("SELECT user_id FROM identities WHERE provider = 'google' AND subject = ?").bind(subject).first<{ user_id: string }>();
      if (!other) throw e;
      id = other.user_id;
    }
  }
  const to = new URL(here.origin + safeNext(flow.next, here.origin));
  to.searchParams.set("welcome", "");
  return leave(to.pathname + to.search, await startSession(req, env, id, { google: subject }));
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

export async function userFor(req: Request, env: Env): Promise<User | null> {
  const token = cookie(req, SESSION);
  if (!token) return null;
  return env.DB.prepare("SELECT u.id, u.name, u.listed, u.created, u.look, ? - s.expires AS age FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires > ?")
    .bind(Math.floor(Date.now() / 1000) + DAYS * DAY, await sha256(token), Math.floor(Date.now() / 1000)).first<User>();
}

export async function signOut(req: Request, env: Env) {
  const token = cookie(req, SESSION);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE hash = ?").bind(await sha256(token)).run();
  return forgetCookies(json({ ok: true }));
}
