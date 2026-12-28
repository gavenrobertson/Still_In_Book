// The account server, end to end. Needs a build first: npm run build
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./server.mjs";

let s;
before(async () => { s = await startServer(8810); });
after(() => s?.stop());

/** A tiny browser: keeps cookies and follows the sign-in redirects. */
let visitors = 0;
function visitor() {
  const jar = new Map(), ip = `10.0.0.${++visitors}`;
  const go = async (url, opts = {}) => {
    const res = await fetch(new URL(url, s.site), { redirect: "manual", ...opts, headers: { "CF-Connecting-IP": ip, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...opts.headers } });
    for (const c of res.headers.getSetCookie()) { const [pair] = c.split(";"), i = pair.indexOf("="); if (/Max-Age=0/.test(c)) jar.delete(pair.slice(0, i)); else jar.set(pair.slice(0, i), pair.slice(i + 1)); }
    return res;
  };
  const send = (method, path, data, headers = {}) => go(path, { method, body: data && JSON.stringify(data), headers: { Origin: s.site, "Content-Type": "application/json", ...headers } });
  return {
    jar, go, send,
    me: async () => (await go("/api/me")).json(),
    async signIn(who, provider = "lichess", next = "/me/") {
      s.people.next = who;
      const start = await go(`/api/auth/${provider}?next=${encodeURIComponent(next)}`);
      const back = await fetch(start.headers.get("location"), { redirect: "manual" });
      return (await go(back.headers.get("location"))).headers.get("location");
    },
  };
}
const line = (over = {}) => ({ slug: "italian-game", side: "w", moves: "e4_e5_Nf3_Nc6_Bc4", name: "Italian Game", box: 0, due: 1000, misses: 0, at: 1000, ...over });

test("signing in, coming back, and signing out", async () => {
  const a = visitor();
  assert.deepEqual(await a.me(), { providers: ["google", "lichess"], user: null });
  assert.equal(await a.signIn("alice", "lichess", "/openings/italian-game/?m=e4_e5"), "/openings/italian-game/?m=e4_e5&welcome=");
  assert.equal(s.people.revoked, 1, "the Lichess key is handed back");
  await a.send("PUT", "/api/me/name", { name: "alice_plays" });
  const again = visitor();
  await again.signIn("alice");
  assert.equal((await again.me()).user.name, "alice_plays");
  assert.equal((await a.send("POST", "/api/signout")).status, 200);
  assert.equal((await a.me()).user, null);
  assert.equal((await again.me()).user.name, "alice_plays", "other devices stay signed in");
});

test("a sign-in can't be forged, replayed or sent to another site", async () => {
  const a = visitor();
  assert.equal((await a.go("/api/auth/lichess/callback?code=x&state=y")).headers.get("location"), "/me/?problem=expired");
  s.people.next = "mallory";
  const start = await a.go("/api/auth/lichess");
  const back = await fetch(start.headers.get("location"), { redirect: "manual" });
  const victim = visitor();
  assert.equal((await victim.go(back.headers.get("location"))).headers.get("location"), "/me/?problem=expired");
  assert.equal((await victim.me()).user, null);
  for (const next of ["https://evil.example/", "//evil.example/", "/\\evil.example", "javascript:alert(1)"]) assert.equal(await visitor().signIn("alice", "lichess", next), "/me/?welcome=", next);
  assert.equal(await visitor().signIn(null), "/me/?problem=cancelled");
  s.people.badNonce = true;
  assert.equal(await visitor().signIn("gail", "google"), "/me/?problem=failed");
  s.people.badNonce = false;
});

test("two ways in reach one account, and nobody can take another's", async () => {
  const a = visitor();
  await a.signIn("bob");
  await a.signIn("bob@g", "google");
  assert.deepEqual((await a.me()).user.logins, ["google", "lichess"]);
  const b = visitor();
  await b.signIn("carol");
  assert.equal(await b.signIn("bob@g", "google"), "/me/?problem=taken");
  assert.deepEqual((await b.me()).user.logins, ["lichess"]);
});

test("usernames: rules, reserved names and duplicates in any case", async () => {
  const a = visitor(), b = visitor();
  await a.signIn("dave"); await b.signIn("erin");
  for (const name of ["ab", "a".repeat(21), "has space", "<b>hi</b>", "_x_", "", null, "Admin"]) assert.equal((await a.send("PUT", "/api/me/name", { name })).status, 400, String(name));
  assert.equal((await a.send("PUT", "/api/me/name", { name: "Dave-1" })).status, 200);
  assert.equal((await b.send("PUT", "/api/me/name", { name: "dave-1" })).status, 409);
});

test("playing now: primary and secondary, right side only, no doubles", async () => {
  const a = visitor();
  await a.signIn("frank");
  const put = async (job, rank, slug) => { const r = await a.send("PUT", "/api/playing", { job, rank, slug }); return [r.status, (await r.json()).playing?.map(({ opening, ...p }) => { assert.ok(opening); return p; })]; };
  assert.deepEqual(await put("white", 1, "italian-game"), [200, [{ job: "white", rank: 1, slug: "italian-game" }]]);
  assert.deepEqual((await put("white", 2, "italian-game"))[1], [{ job: "white", rank: 2, slug: "italian-game" }], "choosing it again moves it");
  assert.equal((await put("white", 1, "sicilian-defense"))[0], 400);
  assert.equal((await put("e4", 1, "italian-game"))[0], 400);
  assert.equal((await put("e4", 3, "sicilian-defense"))[0], 400);
  assert.equal((await put("e4", 1, "constructor"))[0], 400);
  assert.equal((await put("e4", 1, "sicilian-defense"))[0], 200);
  assert.deepEqual((await put("white", 2, null))[1], [{ job: "e4", rank: 1, slug: "sicilian-defense" }]);
});

test("saved lines and practice, with the latest run winning", async () => {
  const a = visitor();
  await a.signIn("grace");
  assert.equal((await a.send("PUT", "/api/saved", { slug: "ruy-lopez", on: true })).status, 200);
  assert.equal((await a.send("PUT", "/api/saved", { slug: "ruy-lopez", on: true })).status, 200);
  assert.equal((await a.send("PUT", "/api/saved", { slug: "ruy-lopez", moves: "e4_e5_Nf3_Nc6_Bb5+_O-O", on: true })).status, 200);
  assert.equal((await a.send("PUT", "/api/saved", { slug: "ruy-lopez", moves: "<script>", on: true })).status, 400);
  assert.equal((await a.me()).saved.length, 2);
  await a.send("PUT", "/api/saved", { slug: "ruy-lopez", on: false });
  assert.deepEqual((await a.me()).saved.map((x) => x.moves), ["e4_e5_Nf3_Nc6_Bb5+_O-O"]);

  await a.send("PUT", "/api/practice", { lines: [line({ at: 2000, box: 3 })] });
  await a.send("PUT", "/api/practice", { lines: [line({ at: 1000, box: 1 })] });
  assert.equal((await a.me()).practice[0].box, 3);
  for (const bad of [line({ side: "x" }), line({ box: -1 }), line({ due: 1e15 }), line({ name: 5 }), null]) assert.equal((await a.send("PUT", "/api/practice", { lines: [bad] })).status, 400);
  await a.send("DELETE", "/api/practice", line());
  assert.equal((await a.me()).practice.length, 0);
});

test("only the owner, from our own pages, can read or change an account", async () => {
  const a = visitor(), b = visitor(), out = visitor();
  await a.signIn("heidi"); await b.signIn("ivan");
  await a.send("PUT", "/api/saved", { slug: "ruy-lopez", on: true });
  assert.equal((await b.me()).saved.length, 0);
  await b.send("PUT", "/api/saved", { slug: "ruy-lopez", on: false });
  assert.equal((await a.me()).saved.length, 1);
  for (const [m, p] of [["PUT", "/api/me/name"], ["PUT", "/api/playing"], ["PUT", "/api/saved"], ["PUT", "/api/practice"], ["DELETE", "/api/practice"], ["DELETE", "/api/me"], ["GET", "/api/me/export"]]) {
    assert.equal((await (m === "GET" ? out.go(p) : out.send(m, p, {}))).status, 401, `${m} ${p} signed out`);
    if (m !== "GET") for (const Origin of ["https://evil.example", "null"]) assert.equal((await a.send(m, p, {}, { Origin })).status, 403, `${m} ${p} from ${Origin}`);
  }
  out.jar.set("__Host-sib", "guess");
  assert.equal((await out.me()).user, null);
});

test("export has everything, and delete leaves nothing", async () => {
  const a = visitor(), second = visitor();
  await a.signIn("judy"); await second.signIn("judy");
  await a.send("PUT", "/api/me/name", { name: "judy" });
  await a.send("PUT", "/api/playing", { job: "white", rank: 1, slug: "italian-game" });
  await a.send("PUT", "/api/saved", { slug: "ruy-lopez", on: true });
  await a.send("PUT", "/api/practice", { lines: [line()] });
  const file = await a.go("/api/me/export"), data = await file.json();
  assert.match(file.headers.get("content-disposition"), /attachment/);
  assert.deepEqual([data.user.name, data.playing.length, data.saved.length, data.practice.length], ["judy", 1, 1, 1]);
  assert.equal((await a.send("DELETE", "/api/me")).status, 200);
  assert.equal((await second.me()).user, null, "every device is signed out");
  await a.signIn("judy");
  const fresh = await a.me();
  assert.deepEqual([fresh.user.name, fresh.playing, fresh.saved, fresh.practice], [null, [], [], []]);
  assert.equal((await a.send("PUT", "/api/me/name", { name: "judy" })).status, 200, "the name is free again");
});

test("pages are still served as files, and too many changes are slowed down", async () => {
  assert.match(await (await fetch(`${s.site}/openings/italian-game/`)).text(), /Italian Game/);
  assert.equal((await fetch(`${s.site}/nope/`)).status, 404);
  const a = visitor();
  await a.signIn("ken");
  const codes = await Promise.all(Array.from({ length: 80 }, () => a.send("PUT", "/api/saved", { slug: "ruy-lopez", on: true }).then((r) => r.status)));
  assert.ok(codes.includes(429));
  const tries = await Promise.all(Array.from({ length: 40 }, () => a.go("/api/auth/lichess").then((r) => r.status)));
  assert.ok(tries.includes(302) && tries.includes(429));
});
