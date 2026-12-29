// Starts the built site with its account server and a fresh database, plus a pretend Google and Chess.com.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const bin = path.resolve("node_modules/.bin/wrangler");
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true", CI: "1" };

/** Whoever `people.next` names is the one who signs in. */
function google(people, chess) {
  const codes = new Map();
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const send = (status, data) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
    if (url.pathname === "/google") {
      const q = Object.fromEntries(url.searchParams), to = new URL(q.redirect_uri);
      to.searchParams.set("state", q.state);
      if (people.next === null) to.searchParams.set("error", "access_denied");
      else { const code = Math.random().toString(36).slice(2); codes.set(code, { ...q, who: people.next }); to.searchParams.set("code", code); }
      res.writeHead(302, { Location: to.href });
      return res.end();
    }
    const played = url.pathname.match(/^\/pub\/player\/([^/]+)\/games\/(archives|\d{4}\/\d{2})$/);
    if (played) {
      const months = chess.down ? null : chess[played[1]]?.months;
      if (!months) return send(chess.down ? 503 : 404, {});
      return played[2] === "archives" ? send(200, { archives: Object.keys(months).map((m) => `https://api.chess.com/pub/player/${played[1]}/games/${m}`) }) : send(200, { games: months[played[2]] ?? [] });
    }
    const who = url.pathname.match(/^\/pub\/player\/([^/]+)(\/stats)?$/);
    if (who) {
      chess.agents.push(req.headers["user-agent"]);
      if (chess.down) return send(503, {});
      const p = chess[who[1]];
      return !p ? send(404, {}) : who[2] ? send(200, p.stats ?? {}) : send(200, { username: who[1], url: `https://www.chess.com/member/${p.name}`, player_id: p.id, location: p.location });
    }
    let raw = "";
    for await (const c of req) raw += c;
    const form = new URLSearchParams(raw);
    const c = codes.get(form.get("code"));
    codes.delete(form.get("code"));
    const proof = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
    if (!c || c.code_challenge !== proof || c.redirect_uri !== form.get("redirect_uri") || c.client_id !== form.get("client_id")) return send(400, { error: "invalid_grant" });
    if (form.get("client_secret") !== "test-secret") return send(401, {});
    const claims = { iss: "https://accounts.google.com", aud: c.client_id, sub: c.who, nonce: people.badNonce ? "wrong" : c.nonce, exp: Date.now() / 1000 + 600 };
    send(200, { id_token: `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x` });
  });
}

export async function startServer(port, more = { RESET_FROM: "hello@example.com" }) {
  // A server left over from a crashed run would answer in place of this one.
  if (await fetch(`http://localhost:${port}/`).then(() => true, () => false)) throw new Error(`Something is already running on port ${port}. Stop it first.`);
  const dir = mkdtempSync(path.join(tmpdir(), "sib-")), people = { next: "alice" }, chess = { agents: [], down: false };
  const made = spawnSync(bin, ["d1", "migrations", "apply", "still-in-book", "--local", "--persist-to", dir], { env, encoding: "utf8" });
  if (made.status) throw new Error(made.stdout + made.stderr);
  const fake = google(people, chess);
  await new Promise((r) => fake.listen(port + 1, "127.0.0.1", r));
  const F = `http://127.0.0.1:${port + 1}`;
  const vars = { GOOGLE_AUTH_URL: `${F}/google`, GOOGLE_TOKEN_URL: `${F}/google-token`, CHESS_API: `${F}/pub`, GOOGLE_CLIENT_ID: "test-id", GOOGLE_CLIENT_SECRET: "test-secret", ...more };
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
  /** The text of the emails sent to an address, oldest first. Wrangler writes them to files instead of sending. */
  const mail = (to) => log.split("send_email binding called").slice(1).filter((m) => m.includes(`To: ${to}\n`)).map((m) => readFileSync(m.match(/Text: (\S+)/)[1], "utf8"));
  /** Changes the database directly, for things that take days. */
  const sql = (command) => { const r = spawnSync(bin, ["d1", "execute", "still-in-book", "--local", "--persist-to", dir, "--command", command], { env, encoding: "utf8" }); if (r.status) throw new Error(r.stdout + r.stderr); };
  return { site, people, chess, sql, log: () => log, mail, stop() { end(); fake.close(); rmSync(dir, { recursive: true, force: true }); } };
}
