// Starts the built site with its account server and a fresh database, plus a pretend Google and Lichess.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const bin = path.resolve("node_modules/.bin/wrangler");
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true", CI: "1" };

/** Whoever `people.next` names is the one who signs in. */
function providers(people) {
  const codes = new Map(), tokens = new Map();
  people.revoked = 0;
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const send = (status, data) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
    if (["/oauth", "/google"].includes(url.pathname)) {
      const q = Object.fromEntries(url.searchParams), to = new URL(q.redirect_uri);
      to.searchParams.set("state", q.state);
      if (people.next === null) to.searchParams.set("error", "access_denied");
      else { const code = Math.random().toString(36).slice(2); codes.set(code, { ...q, who: people.next }); to.searchParams.set("code", code); }
      res.writeHead(302, { Location: to.href });
      return res.end();
    }
    let raw = "";
    for await (const c of req) raw += c;
    const form = new URLSearchParams(raw), bearer = (req.headers.authorization ?? "").replace("Bearer ", "");
    if (url.pathname === "/api/token" && req.method === "DELETE") { people.revoked += tokens.delete(bearer); return send(204, null); }
    if (url.pathname === "/api/account") return tokens.has(bearer) ? send(200, { id: tokens.get(bearer), username: "x" }) : send(401, {});
    const c = codes.get(form.get("code"));
    codes.delete(form.get("code"));
    const proof = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
    if (!c || c.code_challenge !== proof || c.redirect_uri !== form.get("redirect_uri") || c.client_id !== form.get("client_id")) return send(400, { error: "invalid_grant" });
    if (url.pathname === "/api/token") { const t = Math.random().toString(36).slice(2); tokens.set(t, c.who); return send(200, { access_token: t }); }
    if (form.get("client_secret") !== "test-secret") return send(401, {});
    const claims = { iss: "https://accounts.google.com", aud: c.client_id, sub: c.who, nonce: people.badNonce ? "wrong" : c.nonce, exp: Date.now() / 1000 + 600 };
    send(200, { id_token: `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x` });
  });
}

export async function startServer(port) {
  // A server left over from a crashed run would answer in place of this one.
  if (await fetch(`http://localhost:${port}/`).then(() => true, () => false)) throw new Error(`Something is already running on port ${port}. Stop it first.`);
  const dir = mkdtempSync(path.join(tmpdir(), "sib-")), people = { next: "alice" };
  const made = spawnSync(bin, ["d1", "migrations", "apply", "still-in-book", "--local", "--persist-to", dir], { env, encoding: "utf8" });
  if (made.status) throw new Error(made.stdout + made.stderr);
  const fake = providers(people);
  await new Promise((r) => fake.listen(port + 1, "127.0.0.1", r));
  const F = `http://127.0.0.1:${port + 1}`;
  const vars = { LICHESS_URL: F, GOOGLE_AUTH_URL: `${F}/google`, GOOGLE_TOKEN_URL: `${F}/google-token`, GOOGLE_CLIENT_ID: "test-id", GOOGLE_CLIENT_SECRET: "test-secret" };
  const proc = spawn(bin, ["dev", "--port", String(port), "--inspector-port", String(port + 2), "--ip", "127.0.0.1", "--persist-to", dir, ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], { env, detached: true });
  const end = () => { try { process.kill(-proc.pid); } catch { /* already gone */ } };
  process.once("exit", end);
  let log = "";
  proc.stdout.on("data", (d) => { log += d; });
  proc.stderr.on("data", (d) => { log += d; });
  const site = `http://localhost:${port}`;
  for (let i = 0; ; i++) {
    if (await fetch(`${site}/api/me`).then((r) => r.ok, () => false)) break;
    if (i > 120) throw new Error(`The server didn't start.\n${log}`);
    await new Promise((r) => setTimeout(r, 250));
  }
  return { site, people, log: () => log, stop() { end(); fake.close(); rmSync(dir, { recursive: true, force: true }); } };
}
