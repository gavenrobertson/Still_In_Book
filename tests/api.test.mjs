// The account server, end to end. Needs a build first: npm run build
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { startServer } from "./server.mjs";

let s;
before(async () => { s = await startServer(8810); });
after(() => s?.stop());

/** Stands in for the slow key the browser makes. */
const key = (password) => createHash("sha256").update(password).digest("base64url");
const mailTo = async (to, n = 1) => { for (let i = 0; i < 40; i++) { const all = s.mail(to); if (all.length >= n) return all; await new Promise((r) => setTimeout(r, 100)); } return s.mail(to); };
const codeIn = (mail) => mail.match(/#reset=([\w-]+)\./)[1];

/** A tiny browser: keeps cookies and follows the sign-in redirects. */
let visitors = 0;
function visitor() {
  const jar = new Map(), ip = `10.0.${++visitors >> 8}.${visitors & 255}`;
  const go = async (url, opts = {}) => {
    const res = await fetch(new URL(url, s.site), { redirect: "manual", ...opts, headers: { "CF-Connecting-IP": ip, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...opts.headers } });
    for (const c of res.headers.getSetCookie()) { const [pair] = c.split(";"), i = pair.indexOf("="); if (/Max-Age=0/.test(c)) jar.delete(pair.slice(0, i)); else jar.set(pair.slice(0, i), pair.slice(i + 1)); }
    return res;
  };
  const self = { id: "" };
  const send = (method, path, data, headers = {}) => go(path, { method, body: data && JSON.stringify(data), headers: { Origin: s.site, "Content-Type": "application/json", "X-Account": self.id, ...headers } });
  const me = async () => (await go("/api/me")).json();
  const follow = async (to) => {
    const back = await fetch(to, { redirect: "manual" });
    const end = (await go(back.headers.get("location"))).headers.get("location");
    self.id = (await me()).user?.id ?? "";
    return end;
  };
  return Object.assign(self, {
    jar, go, send, me,
    /** Joins, or signs in if the address already has an account. */
    async signIn(who, password = "correct horse") {
      const entry = { email: `${who}@example.com`, key: key(password) };
      let res = await send("POST", "/api/auth/join", entry);
      if (res.status === 409) res = await send("POST", "/api/auth/enter", entry);
      self.id = (await me()).user?.id ?? "";
      return res.status;
    },
    /** A link from the email that was sent. */
    async reset(email, code, password) { const r = await send("POST", "/api/auth/reset", { email, code, key: key(password) }); self.id = (await me()).user?.id ?? ""; return [r.status, await r.json()]; },
    async google(who, next = "/me/") {
      s.people.next = who;
      return follow((await go(`/api/auth/google?next=${encodeURIComponent(next)}`)).headers.get("location"));
    },
    async addGoogle(who, password = "correct horse") {
      s.people.next = who;
      const res = await send("POST", "/api/auth/link", { current: key(password) });
      return res.ok ? follow((await res.json()).to) : res.status;
    },
  });
}
const line = (over = {}) => ({ slug: "italian-game", side: "w", moves: "e4_e5_Nf3_Nc6_Bc4", name: "Italian Game", box: 0, due: 1000, misses: 0, at: 1000, ...over });

test("joining, coming back, and signing out", async () => {
  const a = visitor();
  assert.deepEqual(await a.me(), { google: true, resets: true, user: null });
  assert.equal(await a.signIn("alice"), 200);
  await a.send("PUT", "/api/me/name", { name: "alice_plays" });
  const again = visitor();
  assert.equal((await again.send("POST", "/api/auth/enter", { email: "  ALICE@example.com ", key: key("correct horse") })).status, 200, "capitals and spaces don't matter");
  const { user } = await again.me();
  assert.deepEqual([user.name, user.email, user.google], ["alice_plays", "alice@example.com", false]);
  assert.equal((await a.send("POST", "/api/signout")).status, 200);
  assert.equal((await a.me()).user, null);
  assert.equal((await a.send("POST", "/api/signout")).status, 200, "signing out twice is fine");
  assert.equal(a.jar.has("sib-account"), false);
  assert.equal((await again.me()).user.name, "alice_plays", "other devices stay signed in");
});

test("wrong details, bad details, taken addresses and too many guesses", async () => {
  const a = visitor(), b = visitor();
  await a.signIn("walt");
  const says = async (path, data, headers) => { const r = await b.send("POST", `/api/auth/${path}`, data, headers); return [r.status, (await r.json()).error]; };
  const wrong = await says("enter", { email: "walt@example.com", key: key("nope") });
  assert.equal(wrong[0], 400);
  assert.deepEqual(await says("enter", { email: "nobody@example.com", key: key("nope") }), wrong, "the same answer whether or not the address is known");
  assert.equal((await says("join", { email: "Walt@example.com", key: key("mine now") }))[0], 409);
  for (const email of ["", "x", "a@b", "a b@example.com", "<x@example.com>", "a@example.com, b@example.com", "a\nBcc:b@example.com", "a@exa\nmple.com", 5, null, `${"a".repeat(250)}@example.com`]) assert.equal((await says("join", { email, key: key("x") }))[0], 400, String(email));
  for (const k of ["", "short", "plain password sent by mistake", null, "a".repeat(44)]) assert.equal((await says("join", { email: "keys@example.com", key: k }))[0], 400, String(k));
  for (const path of ["join", "enter", "forgot", "reset"]) assert.equal((await says(path, { email: "walt@example.com", key: key("correct horse") }, { Origin: "https://evil.example" }))[0], 403, path);
  assert.equal((await b.me()).user, null);
  const guesses = await Promise.all(Array.from({ length: 30 }, (_, i) => visitor().send("POST", "/api/auth/enter", { email: "walt@example.com", key: key(`guess ${i}`) }).then((r) => r.status)));
  assert.equal(guesses.filter((g) => g === 429).length, 0, "strangers can't quickly lock the owner out");
  const one = visitor(), fast = await Promise.all(Array.from({ length: 30 }, (_, i) => one.send("POST", "/api/auth/enter", { email: "walt@example.com", key: key(`guess ${i}`) }).then((r) => r.status)));
  assert.ok(fast.includes(429), "one visitor guessing is slowed down");
  const block = await Promise.all(Array.from({ length: 30 }, (_, i) => visitor().send("POST", "/api/auth/enter", { email: "walt@example.com", key: key(`guess ${i}`) }, { "CF-Connecting-IP": `2001:db8::${i + 1}` }).then((r) => r.status)));
  assert.ok(block.includes(429), "a block of IPv6 addresses counts as one visitor");
  assert.equal(await visitor().signIn("someone-else"), 200, "nobody else is held up");
});

test("changing the email or password needs the current one, and signs other devices out", async () => {
  const a = visitor(), other = visitor(), thief = visitor();
  await a.signIn("mover"); await other.signIn("mover"); await thief.signIn("holder");
  const put = (who, data) => who.send("PUT", "/api/auth/password", data).then((r) => r.status);
  assert.equal(await put(a, { email: "mover@example.com", key: key("new words here") }), 400);
  assert.equal(await put(a, { email: "mover@example.com", key: key("new words here"), current: key("wrong") }), 400);
  assert.equal(await put(a, { email: "holder@example.com", key: key("x"), current: key("correct horse") }), 409);
  assert.ok((await other.me()).user, "a refused change signs nobody out");
  assert.equal(await put(a, { email: "Moved@example.com", key: key("new words here"), current: key("correct horse") }), 200);
  assert.equal((await a.me()).user.email, "moved@example.com");
  assert.equal((await other.me()).user, null);
  assert.equal((await visitor().send("POST", "/api/auth/enter", { email: "mover@example.com", key: key("correct horse") })).status, 400);
  assert.equal(await visitor().signIn("moved", "new words here"), 200);
});

test("a reset link works once, for the right address, and signs every device out", async () => {
  const a = visitor(), b = visitor();
  await a.signIn("forgetful");
  assert.equal((await b.send("POST", "/api/auth/forgot", { email: "unknown@example.com" })).status, 200, "never says who has an account");
  assert.equal((await b.send("POST", "/api/auth/forgot", { email: "Forgetful@example.com" })).status, 200);
  assert.equal((await b.send("POST", "/api/auth/forgot", { email: "forgetful@example.com" })).status, 200);
  const mail = await mailTo("forgetful@example.com"), code = codeIn(mail[0]);
  assert.ok(mail[0].includes(`${s.site}/me/#reset=`));
  const put = (data) => b.send("POST", "/api/auth/reset", { email: "forgetful@example.com", key: key("a fresh start"), code, ...data }).then((r) => r.status);
  assert.equal(await put({ code: "guess" }), 400);
  assert.equal(await put({ code: undefined }), 400);
  assert.equal(await put({ email: "alice@example.com" }), 400);
  assert.equal(await put({ key: "" }), 400);
  assert.equal(await put({}), 200);
  assert.equal((await b.me()).user.id, a.id);
  assert.equal((await a.me()).user, null);
  assert.equal(await put({}), 400, "only once");
  assert.equal((await visitor().send("POST", "/api/auth/enter", { email: "forgetful@example.com", key: key("correct horse") })).status, 400);
  assert.equal(s.mail("forgetful@example.com").length, 1, "asking twice sends one email");
  assert.equal(s.mail("unknown@example.com").length, 0);
});

test("someone who joined with your address first can't block your reset, and is locked out by it", async () => {
  const squatter = visitor(), owner = visitor(), back = visitor(), email = "victim@example.com";
  await squatter.signIn("victim");
  await squatter.addGoogle("squatter-g");
  await owner.send("POST", "/api/auth/forgot", { email });
  const code = codeIn((await mailTo(email))[0]);
  assert.equal((await squatter.send("PUT", "/api/auth/password", { email, key: key("correct horse"), current: key("correct horse") })).status, 200);
  assert.deepEqual(await owner.reset(email, code, "really mine"), [200, { ok: true, dropped: true, google: false }]);
  assert.equal(owner.id, squatter.id);
  assert.equal((await squatter.me()).user, null);
  await back.google("squatter-g");
  assert.notEqual(back.id, owner.id, "their Google sign-in no longer opens it");
});

test("a reset link survives the squatter deleting and rejoining", async () => {
  const squatter = visitor(), owner = visitor(), email = "rejoin@example.com";
  await squatter.signIn("rejoin");
  await owner.send("POST", "/api/auth/forgot", { email });
  const code = codeIn((await mailTo(email))[0]);
  await squatter.send("DELETE", "/api/me");
  assert.equal((await owner.reset(email, code, "really mine"))[0], 400, "no account, nothing to open");
  await squatter.signIn("rejoin");
  assert.equal((await owner.reset(email, code, "really mine"))[0], 200);
  assert.equal(owner.id, squatter.id);
  // Now the address is proved, so its owner can call off a later link.
  assert.equal((await squatter.me()).user, null);
});

test("one address gets one email every five minutes, whatever is done to the account", async () => {
  const a = visitor(), email = "flooded@example.com";
  await a.signIn("flooded");
  const ask = () => visitor().send("POST", "/api/auth/forgot", { email });
  await ask();
  await a.send("PUT", "/api/auth/password", { email, key: key("correct horse"), current: key("correct horse") });
  await ask();
  await a.send("DELETE", "/api/me");
  await a.signIn("flooded");
  await ask();
  await new Promise((r) => setTimeout(r, 800));
  assert.equal((await mailTo(email)).length, 1);
});

test("one network can't use up everyone's reset emails", async () => {
  const names = Array.from({ length: 10 }, (_, i) => `crowd${i}`), greedy = visitor();
  await Promise.all(names.map((n) => visitor().signIn(n)));
  for (const n of names) await greedy.send("POST", "/api/auth/forgot", { email: `${n}@example.com` });
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(names.filter((n) => s.mail(`${n}@example.com`).length).length, 8);
  await visitor().send("POST", "/api/auth/forgot", { email: "crowd9@example.com" });
  assert.equal((await mailTo("crowd9@example.com")).length, 1, "someone else still gets theirs");
});

test("a borrowed device can't change how the account is opened", async () => {
  const a = visitor(), g = visitor();
  await a.signIn("lender");
  s.people.next = "borrower";
  for (const current of [undefined, key("guess")]) {
    assert.equal((await a.send("POST", "/api/auth/link", { current })).status, 400);
    assert.equal((await a.send("DELETE", "/api/auth/password", { current })).status, 400);
    assert.equal((await a.send("PUT", "/api/auth/password", { email: "borrower@example.com", key: key("mine now"), current })).status, 400);
  }
  // Skipping the server's check by writing the cookie by hand.
  const start = await visitor().go("/api/auth/google"), q = new URL(start.headers.get("location"));
  const flow = JSON.parse(atob(decodeURIComponent(start.headers.getSetCookie()[0].match(/flow=([^;]+)/)[1])));
  a.jar.set("__Host-sib-flow", encodeURIComponent(btoa(JSON.stringify({ ...flow, link: a.id }))));
  const back = await fetch(q, { redirect: "manual" });
  assert.equal((await a.go(back.headers.get("location"))).headers.get("location"), "/me/?problem=expired");
  assert.equal((await a.me()).user.google, false);
  // Permission to add Google covers one attempt.
  assert.equal(await a.addGoogle("lender-g"), "/me/");
  const flows = await visitor().google("lender-g");
  assert.equal(flows, "/me/?welcome=");
  await g.google("only-google");
  assert.equal((await g.me()).user.fresh, true, "a Google account can add a password soon after signing in");
});

test("a Google sign-in can't be forged, replayed or sent to another site", async () => {
  const a = visitor();
  assert.equal((await a.go("/api/auth/google/callback?code=x&state=y")).headers.get("location"), "/me/?problem=expired");
  s.people.next = "mallory";
  const start = await a.go("/api/auth/google");
  const back = await fetch(start.headers.get("location"), { redirect: "manual" });
  const victim = visitor();
  assert.equal((await victim.go(back.headers.get("location"))).headers.get("location"), "/me/?problem=expired");
  assert.equal((await victim.me()).user, null);
  assert.equal(await visitor().google("gail", "/openings/italian-game/?m=e4_e5"), "/openings/italian-game/?m=e4_e5&welcome=");
  for (const next of ["https://evil.example/", "//evil.example/", "/\\evil.example", "javascript:alert(1)", "/.//evil.example/a", "/.//x//evil.example/a", "/x/..//evil.example"]) assert.equal(await visitor().google("gail", next), "/me/?welcome=", next);
  assert.equal(await visitor().google(null), "/me/?problem=cancelled");
  s.people.badNonce = true;
  assert.equal(await visitor().google("gail"), "/me/?problem=failed");
  s.people.badNonce = false;
  assert.equal((await a.go("/api/auth/lichess")).status, 401, "Lichess is gone");
});

test("two ways in reach one account, and nobody can take another's", async () => {
  const a = visitor(), b = visitor(), elsewhere = visitor(), c = visitor();
  await a.signIn("bob");
  assert.equal((await a.send("DELETE", "/api/auth/password", { current: key("correct horse") })).status, 400, "the only way in stays");
  assert.equal(await a.addGoogle("bob@g"), "/me/");
  assert.equal((await a.me()).user.google, true);
  assert.equal(await a.addGoogle("other"), 409, "one of each");
  await b.signIn("carol");
  assert.equal(await b.addGoogle("bob@g"), "/me/?problem=taken");
  assert.equal((await b.me()).user.google, false);
  await elsewhere.google("bob@g");
  assert.equal(elsewhere.id, a.id);
  assert.equal((await a.send("DELETE", "/api/auth/password", { current: key("correct horse") })).status, 200);
  assert.equal((await elsewhere.me()).user, null, "a device that may have used it is signed out");
  assert.equal((await a.me()).user.email, null);
  assert.equal((await a.send("DELETE", "/api/auth/link")).status, 400, "the last way in stays");
  assert.equal((await a.send("PUT", "/api/auth/password", { email: "carol@example.com", key: key("x") })).status, 409);
  assert.equal((await a.send("PUT", "/api/auth/password", { email: "bob2@example.com", key: key("second try") })).status, 200, "a Google account can add a password");
  assert.equal((await a.send("DELETE", "/api/auth/link")).status, 200);
  await c.signIn("bob2", "second try");
  assert.equal(c.id, a.id);
});

test("signing in while someone else is signed in switches account and never joins them", async () => {
  const a = visitor();
  await a.signIn("first");
  const first = a.id, old = a.jar.get("__Host-sib");
  await a.google("second");
  assert.notEqual(a.id, first);
  assert.equal((await a.me()).user.email, null);
  const ghost = visitor();
  ghost.jar.set("__Host-sib", old);
  assert.equal((await ghost.me()).user, null, "the earlier sign-in here has ended");
  // Asked for by one account, finished after another has signed in.
  await a.signIn("first");
  s.people.next = "joiner";
  const { to } = await (await a.send("POST", "/api/auth/link", { current: key("correct horse") })).json();
  const flow = a.jar.get("__Host-sib-flow");
  await a.signIn("third");
  a.jar.set("__Host-sib-flow", flow);
  const back = await fetch(to, { redirect: "manual" });
  assert.equal((await a.go(back.headers.get("location"))).headers.get("location"), "/me/?problem=expired");
});

test("a page showing another account can't change this one", async () => {
  const a = visitor(), b = visitor();
  await a.signIn("stale-a"); await b.signIn("stale-b");
  for (const id of [a.id, ""]) for (const [m, p] of [["DELETE", "/api/me"], ["PUT", "/api/me/name"], ["PUT", "/api/saved"], ["PUT", "/api/practice"], ["POST", "/api/auth/link"], ["PUT", "/api/auth/password"], ["POST", "/api/signout"]]) assert.equal((await b.send(m, p, {}, { "X-Account": id })).status, 409, `${m} ${p}`);
  assert.equal((await b.me()).user.id, b.id);
});

test("usernames: rules, reserved names and duplicates in any case", async () => {
  const a = visitor(), b = visitor();
  await a.signIn("dave"); await b.signIn("erin");
  for (const name of ["ab", "a".repeat(21), "has space", "<b>hi</b>", "_x_", "", null, "Admin"]) assert.equal((await a.send("PUT", "/api/me/name", { name })).status, 400, String(name));
  assert.equal((await a.send("PUT", "/api/me/name", { name: "Dave-1" })).status, 200);
  assert.equal((await b.send("PUT", "/api/me/name", { name: "dave-1" })).status, 409);
});

test("a username can be checked before it's saved", async () => {
  const a = visitor(), b = visitor();
  await a.signIn("checker"); await b.signIn("checked");
  await b.send("PUT", "/api/me/name", { name: "Taken-One" });
  const ask = async (name) => (await (await a.go(`/api/me/name?try=${encodeURIComponent(name)}`)).json()).wrong;
  assert.equal(await ask("Free-One"), "");
  assert.match(await ask("taken-one"), /already has that name/);
  assert.match(await ask("a!"), /3 to 20/);
  assert.match(await ask("Admin"), /./);
  assert.equal((await visitor().go("/api/me/name?try=abc")).status, 401);
  assert.equal((await a.me()).user.name, null, "asking doesn't take it");
});

test("how a page looks: kept whole, checked, public only once listed", async () => {
  const a = visitor(), other = visitor();
  await a.signIn("decorator");
  const look = { set: { k: 7, n: 0 }, paint: "mixed", page: "ink", still: true }, put = async (l) => (await a.send("PUT", "/api/me/look", { look: l })).status;
  assert.equal((await a.me()).user.look, null);
  assert.equal(await put(look), 200);
  assert.deepEqual((await a.me()).user.look, look);
  for (const bad of [{}, "x", 3, [], { ...look, set: {} }, { ...look, set: { k: 7, q: 7 } }, { ...look, set: { k: 15 } }, { ...look, set: { k: 1.5 } }, { ...look, set: { k: 1, x: 2 } }, { ...look, paint: "green" }, { ...look, page: "url(x)" }, { ...look, still: "yes" }]) assert.equal(await put(bad), 400, JSON.stringify(bad));
  assert.equal(await put({ ...look, extra: "<b>" }), 200);
  assert.deepEqual((await a.me()).user.look, look, "nothing else is kept");
  await a.send("PUT", "/api/me/name", { name: "Decorator" });
  assert.equal((await other.go("/api/players/Decorator")).status, 404);
  await a.send("PUT", "/api/me/listed", { on: true });
  assert.deepEqual((await (await other.go("/api/players/Decorator")).json()).look, look);
  assert.deepEqual((await (await a.go("/api/me/export")).json()).user.look, look);
  assert.equal(await put(null), 200);
  assert.equal((await a.me()).user.look, null);
  assert.equal((await visitor().send("PUT", "/api/me/look", { look })).status, 401);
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
  const mixed = await (await a.send("PUT", "/api/practice", { lines: [line({ side: "x" }), line({ box: -1 }), line({ due: 1e15 }), line({ name: 5 }), null, line({ slug: "ruy-lopez", at: Date.now() + 9e8, due: Date.now() + 9e9 })] })).json();
  assert.deepEqual(mixed.refused, [0, 1, 2, 3, 4]);
  assert.equal(mixed.practice.length, 2, "a good line gets through beside bad ones");
  const fast = mixed.practice.find((l) => l.slug === "ruy-lopez");
  assert.ok(fast.at <= Date.now(), "a fast clock is put right");
  await a.send("DELETE", "/api/practice", line({ slug: "ruy-lopez" }));
  await a.send("DELETE", "/api/practice", line());
  assert.equal((await a.me()).practice.length, 0);
});

test("a device that's behind can't undo practice progress, and a full account still updates", async () => {
  const a = visitor(), DAY = 86_400_000, T = Date.now() - 100 * DAY;
  await a.signIn("nina");
  const run = async (over) => (await (await a.send("PUT", "/api/practice", { lines: [line(over)] })).json()).practice[0];
  await run({ box: 3, at: T, due: T + 21 * DAY });
  let l = await run({ box: 0, at: T + 22 * DAY, due: T + 23 * DAY });
  assert.deepEqual([l.box, l.due], [4, T + 82 * DAY], "a clean run on a new device counts on from the last");
  l = await run({ box: 0, at: T + 30 * DAY, due: T + 31 * DAY });
  assert.deepEqual([l.box, l.due], [4, T + 82 * DAY], "a second run before it's due changes nothing");
  l = await run({ box: 0, misses: 2, at: T + 40 * DAY, due: T + 41 * DAY });
  assert.deepEqual([l.box, l.due], [0, T + 41 * DAY], "misses start it again");
  l = await run({ box: 1, at: T + 42 * DAY, due: T + 45 * DAY, base: T });
  assert.deepEqual([l.box, l.due], [1, T + 45 * DAY], "a stale page counts from the account, where the line had been missed");
  l = await run({ box: 0, at: T + 46 * DAY, due: T + 47 * DAY, base: 0, reset: true });
  assert.deepEqual([l.box, l.due], [0, T + 47 * DAY], "a miss before a clean repeat still starts it again");
  l = await run({ box: 2, at: T + 48 * DAY, due: T + 55 * DAY, base: T + 46 * DAY });
  assert.deepEqual([l.box, l.due], [2, T + 55 * DAY], "a page that was up to date is taken at its word");
  const squares = ["a3", "a4", "b3", "b4", "c3", "c4", "d3", "d4", "e3", "e4"];
  const many = squares.flatMap((x) => squares.flatMap((y) => squares.map((z) => line({ moves: `${x}_${y}_${z}` }))));
  const sent = await Promise.all([0, 200, 400, 600, 800].map((i) => a.send("PUT", "/api/practice", { lines: many.slice(i, i + 200) }).then((r) => r.json())));
  assert.ok(sent.every((r) => !r.refused.length));
  while ((await a.me()).practice.length < 1000) await a.send("PUT", "/api/practice", { lines: many.slice(800) });
  const last = await (await a.send("PUT", "/api/practice", { lines: [line({ slug: "ruy-lopez" }), line({ misses: 1, at: T + 50 * DAY })] })).json();
  assert.equal(last.full, 1);
  assert.equal(last.practice.find((p) => p.moves === line().moves).at, T + 50 * DAY);
});

test("only the owner, from our own pages, can read or change an account", async () => {
  const a = visitor(), b = visitor(), out = visitor();
  await a.signIn("heidi"); await b.signIn("ivan");
  await a.send("PUT", "/api/saved", { slug: "ruy-lopez", on: true });
  assert.equal((await b.me()).saved.length, 0);
  await b.send("PUT", "/api/saved", { slug: "ruy-lopez", on: false });
  assert.equal((await a.me()).saved.length, 1);
  for (const [m, p] of [["PUT", "/api/me/name"], ["PUT", "/api/playing"], ["PUT", "/api/saved"], ["PUT", "/api/practice"], ["DELETE", "/api/practice"], ["DELETE", "/api/me"], ["PUT", "/api/auth/password"], ["DELETE", "/api/auth/password"], ["GET", "/api/me/export"]]) {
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
  assert.equal(data.email, "judy@example.com");
  assert.doesNotMatch(JSON.stringify(data), /salt|hash/);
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
  const tries = await Promise.all(Array.from({ length: 130 }, () => a.go("/api/auth/google").then((r) => r.headers.get("location"))));
  assert.ok(tries.includes("/me/?problem=busy") && tries.some((t) => t.includes("/google?")));
});

const find = async (search = "", who = visitor()) => (await who.go(`/api/community?${search}`)).json();
/** A player who's in the community. */
async function listed(name, { white, e4 } = {}) {
  const a = visitor();
  await a.signIn(name);
  assert.equal((await a.send("PUT", "/api/me/name", { name })).status, 200);
  if (white) await a.send("PUT", "/api/playing", { job: "white", rank: 1, slug: white });
  if (e4) await a.send("PUT", "/api/playing", { job: "e4", rank: 2, slug: e4 });
  assert.equal((await a.send("PUT", "/api/me/listed", { on: true })).status, 200);
  return a;
}

test("only people who chose to be listed are found, and nothing private is shown", async () => {
  const shy = visitor();
  await shy.signIn("shy");
  assert.equal((await shy.send("PUT", "/api/me/listed", { on: true })).status, 400, "a username comes first");
  await shy.send("PUT", "/api/me/name", { name: "shy_one" });
  await shy.send("PUT", "/api/playing", { job: "white", rank: 1, slug: "vienna-game" });
  assert.equal((await find("q=shy_one")).total, 0);
  assert.equal((await find("opening=vienna-game")).total, 0);
  assert.equal((await visitor().go("/api/players/shy_one")).status, 404);
  await shy.send("PUT", "/api/saved", { slug: "ruy-lopez", moves: "", on: true });
  await shy.send("PUT", "/api/practice", { lines: [line()] });
  await shy.send("PUT", "/api/me/listed", { on: true });
  const seen = await (await visitor().go("/api/players/SHY_ONE")).json();
  assert.deepEqual(Object.keys(seen).sort(), ["chess", "look", "name", "playing", "saved", "since"]);
  assert.match(seen.since, /^\d{4}-\d{2}$/);
  assert.deepEqual(seen.saved, [{ slug: "ruy-lopez", moves: "", opening: "Ruy Lopez" }]);
  const all = JSON.stringify([seen, await find("q=shy_one")]);
  for (const secret of [shy.id, "example.com", "listed", "Nf3"]) assert.ok(!all.includes(secret), secret);
  await shy.send("PUT", "/api/me/listed", { on: false });
  assert.equal((await visitor().go("/api/players/shy_one")).status, 404);
  assert.equal((await find("q=shy_one")).total, 0);
});

test("searching by username and by opening", async () => {
  await listed("search_ann", { white: "london-system", e4: "caro-kann-defense" });
  await listed("searchxbob", { white: "london-system" });
  assert.deepEqual((await find("q=search_")).players.map((p) => p.name), ["search_ann"], "_ and % are ordinary characters");
  assert.equal((await find("q=%25")).total, 0);
  assert.deepEqual((await find("q=LONDON")).players.map((p) => p.name).sort(), ["search_ann", "searchxbob"]);
  assert.deepEqual((await find("q=search&opening=caro-kann-defense")).players.map((p) => p.name), ["search_ann"]);
  assert.deepEqual((await find("q=search_ann")).players[0].playing.map((p) => [p.job, p.rank, p.opening]), [["white", 1, "London System"], ["e4", 2, "Caro-Kann Defense"]]);
  assert.equal((await visitor().go("/api/community?opening=nope")).status, 400);
  assert.equal((await find("q=search_ann&rating=1200-1599")).total, 0, "no rating, no match");
  assert.equal((await find("q=' OR 1=1 --")).total, 0);
  for (const q of ["caro kann", "Caro–Kann defence", "CARO"]) assert.ok((await find(`q=${encodeURIComponent(q)}`)).players.some((p) => p.name === "search_ann"), q);
  for (const q of ["a".repeat(60), "_".repeat(40), "é".repeat(60)]) assert.equal((await visitor().go(`/api/community?q=${encodeURIComponent(q)}`)).status, 200);
});

test("a long list comes a page at a time, each player once", async () => {
  await Promise.all(Array.from({ length: 23 }, (_, i) => listed(`crowded${i}`)));
  const one = await find("q=crowded"), two = await find("q=crowded&from=20");
  assert.deepEqual([one.total, one.players.length, one.more, two.players.length, two.more], [23, 20, true, 3, false]);
  assert.equal(new Set([...one.players, ...two.players].map((p) => p.name)).size, 23);
  assert.deepEqual((await find("q=crowded&from=-5")).players.length, 20);
});

test("usernames other people would mind are refused, ordinary ones aren't", async () => {
  const a = visitor();
  await a.signIn("namer2");
  for (const name of ["Admin", "still_in_book", "f_u_c_k", "sh1tposter", "Big_Dick", "dick99", "a55", "s1ut", "assho1e", "h1t1er", "nlgger", "chinks", "cocksucker", "BIGDICK", "adm1n", "m0derator", "chesscom_support", "fuuuuck"]) assert.equal((await a.send("PUT", "/api/me/name", { name })).status, 400, name);
  for (const name of ["Dickens", "peacock", "classy", "skyscraper", "chess_therapist", "Essex_king", "Titania", "grass-hopper", "Harshit", "Akshita", "Ishita", "Ignazio", "push_it", "badminton", "Will1234", "modern_benoni", "Billy"]) assert.equal((await a.send("PUT", "/api/me/name", { name })).status, 200, name);
});

test("a username several people report is hidden until it's changed", async () => {
  const bad = await listed("reported_one"), names = ["rep_a", "rep_b", "rep_c", "rep_new", "rep_d", "rep_e"], reporters = names.map(() => visitor());
  await Promise.all(reporters.map((r, i) => r.signIn(names[i])));
  const report = (r, reason = "rude") => r.send("POST", "/api/reports", { name: "Reported_One", reason }).then((x) => x.status);
  assert.equal((await visitor().send("POST", "/api/reports", { name: "reported_one", reason: "rude" })).status, 401);
  assert.equal(await report(bad), 400);
  assert.equal(await report(reporters[0], "nonsense"), 400);
  s.sql(`UPDATE users SET created = created - 90000 WHERE id IN ('${reporters.filter((_, i) => i !== 3).map((r) => r.id).join("','")}')`);
  for (const r of [0, 0, 0, 3, 1, 2, 4]) assert.equal(await report(reporters[r]), 200);
  assert.equal((await find("q=reported_one")).total, 1, "four older accounts and a new one aren't enough");
  assert.equal(await report(reporters[5]), 200);
  assert.equal((await find("q=reported_one")).total, 0);
  assert.equal((await visitor().go("/api/players/reported_one")).status, 404);
  assert.equal((await bad.me()).user.barred, true);
  assert.equal((await visitor().signIn("copycat")), 200);
  assert.equal((await bad.send("PUT", "/api/me/name", { name: "REPORTED_ONE" })).status, 400);
  await bad.send("PUT", "/api/me/name", { name: "better_name" });
  assert.equal((await bad.me()).user.barred, false);
  assert.equal((await find("q=better_name")).total, 1);
  // A name taken over from someone else starts with a clean slate.
  s.sql("DELETE FROM barred");
  const next = await listed("new_holder");
  assert.equal((await next.send("PUT", "/api/me/name", { name: "reported_one" })).status, 200);
  assert.equal(await report(reporters[5]), 200);
  assert.equal((await next.me()).user.barred, false);
  // Names from before these rules can't be shown either.
  s.sql(`UPDATE users SET name = 'fuck_you', listed = 0 WHERE id = '${next.id}'`);
  assert.equal((await next.send("PUT", "/api/me/listed", { on: true })).status, 409);
});

test("linking Chess.com takes proof, and the newest proof wins", async () => {
  const a = await listed("linker"), b = await listed("linker2");
  s.chess.magnus99 = { name: "Magnus99", id: 7001, location: "Oslo", stats: { chess_blitz: { last: { rating: 1500 } }, chess_daily: { best: {} }, chess_rapid: { last: { rating: 1310 } } } };
  assert.equal((await a.send("PUT", "/api/chess", { name: "nobody-here" })).status, 400);
  assert.equal((await a.send("PUT", "/api/chess", { name: "../stats" })).status, 400);
  assert.equal((await a.send("POST", "/api/chess")).status, 400, "nothing to check yet");
  const { chess } = await (await a.send("PUT", "/api/chess", { name: "MAGNUS99" })).json();
  assert.match(chess.code, /^book-[a-z0-9]{8}$/);
  assert.equal((await (await a.send("PUT", "/api/chess", { name: "magnus99" })).json()).chess.code, chess.code, "asking again keeps the code");
  assert.equal((await (await a.send("POST", "/api/chess")).json()).chess.linked, false);
  assert.equal((await find("q=magnus99")).total, 0, "not shown until it's proved");
  s.chess.magnus99.location = `Oslo ${chess.code}`;
  const done = (await (await a.send("POST", "/api/chess")).json()).chess;
  assert.deepEqual([done.name, done.linked, done.code, done.ratings], ["Magnus99", true, null, { rapid: 1310, blitz: 1500 }]);
  assert.deepEqual((await find("q=magnus99")).players[0].chess, { name: "Magnus99", ratings: { rapid: 1310, blitz: 1500 } });
  assert.equal((await find("q=magnus99&rating=1200-1599")).total, 1);
  assert.equal((await find("q=magnus99&rating=1600-")).total, 0);
  assert.equal((await a.send("PUT", "/api/chess", { name: "magnus99" })).status, 409);
  // Someone else can't use the code that's still sitting there, but can link with their own.
  const other = (await (await b.send("PUT", "/api/chess", { name: "magnus99" })).json()).chess;
  assert.equal((await (await b.send("POST", "/api/chess")).json()).chess.linked, false);
  assert.equal((await a.me()).chess.linked, true);
  s.chess.magnus99.location = other.code;
  assert.equal((await (await b.send("POST", "/api/chess")).json()).chess.linked, true);
  assert.equal((await a.me()).chess, null);
  const before = s.chess.agents.length;
  await b.send("POST", "/api/chess");
  assert.equal(s.chess.agents.length, before, "a rating is looked up once an hour at most");
  // Someone linked before we kept all their ratings still shows the one we had, and gets the rest straight away.
  s.sql(`UPDATE chess SET ratings = NULL WHERE user_id = '${b.id}'`);
  const old = (await b.me()).chess;
  assert.deepEqual([old.ratings, old.checked], [{ rapid: 1310 }, null]);
  assert.deepEqual((await find("q=magnus99")).players[0].chess, { name: "Magnus99", ratings: { rapid: 1310 }, partly: true }, "the ones we never looked up aren't called unrated");
  assert.equal((await find("q=magnus99&rating=1200-1599")).total, 1);
  const seen = async () => (await (await fetch(`${s.site}/api/players/${(await b.me()).user.name}`)).json()).chess;
  s.chess.down = true;
  assert.deepEqual(await seen(), { name: "Magnus99", ratings: { rapid: 1310 }, partly: true }, "the page still opens when Chess.com is down");
  s.chess.down = false;
  assert.deepEqual(await seen(), { name: "Magnus99", ratings: { rapid: 1310, blitz: 1500 } }, "anyone's look fills in the rest");
  s.sql(`UPDATE chess SET ratings = NULL WHERE user_id = '${b.id}'`);
  assert.deepEqual((await (await b.send("POST", "/api/chess")).json()).chess.ratings, { rapid: 1310, blitz: 1500 });
  s.sql(`UPDATE chess SET checked = 0 WHERE user_id = '${b.id}'`);
  s.chess.down = true;
  assert.equal((await b.send("POST", "/api/chess")).status, 200, "a linked account survives Chess.com being down");
  assert.equal((await a.send("PUT", "/api/chess", { name: "magnus99" })).status, 502);
  s.chess.down = false;
  const greedy = visitor();
  await greedy.signIn("greedy");
  const asks = await Promise.all(Array.from({ length: 25 }, () => greedy.send("PUT", "/api/chess", { name: "magnus99" }).then((r) => r.status)));
  assert.ok(asks.includes(429), "one network can't make us flood Chess.com");
  assert.ok(s.chess.agents.every((x) => x === "still-in-book/1.0 (website)"));
  // The name passes to another player on Chess.com.
  s.chess.magnus99.id = 7999;
  assert.equal((await (await b.send("POST", "/api/chess")).json()).chess, null);
  await b.send("DELETE", "/api/chess");
  assert.equal((await b.me()).chess, null);
});

test("games are handed on only to the player who linked the account", async () => {
  const a = visitor(), game = { rules: "chess", pgn: "x" };
  await a.signIn("gamer");
  s.chess.gamer1 = { name: "Gamer1", id: 7100, months: { "2026/12": [game] } };
  assert.equal((await visitor().go("/api/chess/games")).status, 401);
  assert.equal((await a.go("/api/chess/games")).status, 400);
  const { chess } = await (await a.send("PUT", "/api/chess", { name: "gamer1" })).json();
  assert.equal((await a.go("/api/chess/games")).status, 400, "not before it's proved");
  s.chess.gamer1.location = chess.code;
  await a.send("POST", "/api/chess");
  assert.equal((await (await a.go("/api/chess/games")).json()).archives.length, 1);
  assert.deepEqual((await (await a.go("/api/chess/games?month=2026/12")).json()).games, [game]);
  for (const m of ["../../erik", "2026/13", "", "2026/12/pgn"]) assert.equal((await a.go(`/api/chess/games?month=${encodeURIComponent(m)}`)).status, 400, m);
  s.chess.down = true;
  assert.equal((await a.go("/api/chess/games")).status, 502);
  s.chess.down = false;
});

test("a code runs out after a day", async () => {
  const a = visitor();
  await a.signIn("slowlink");
  s.chess.slowpoke = { name: "slowpoke", id: 7002 };
  const { chess } = await (await a.send("PUT", "/api/chess", { name: "slowpoke" })).json();
  s.chess.slowpoke.location = chess.code;
  s.sql(`UPDATE chess SET begun = begun - 90000 WHERE user_id = '${a.id}'`);
  assert.equal((await a.me()).chess, null);
  assert.equal((await a.send("POST", "/api/chess")).status, 400);
  assert.notEqual((await (await a.send("PUT", "/api/chess", { name: "slowpoke" })).json()).chess.code, chess.code);
});

test("the file and deletion cover the community and Chess.com", async () => {
  const a = await listed("leaver2"), b = await listed("stayer2");
  s.chess.leaver = { name: "Leaver", id: 7003 };
  await a.send("PUT", "/api/chess", { name: "leaver" });
  await a.send("POST", "/api/reports", { name: "stayer2", reason: "pretend" });
  const file = await (await a.go("/api/me/export")).json();
  assert.equal(file.chess.name, "Leaver");
  assert.deepEqual([file.reports[0].name, file.reports[0].reason], ["stayer2", "pretend"]);
  await a.send("DELETE", "/api/me");
  assert.equal((await visitor().go("/api/players/leaver2")).status, 404);
  assert.equal((await b.me()).user.name, "stayer2");
});

test("players' addresses open the same page, and odd ones don't", async () => {
  const v = visitor();
  assert.equal((await v.go("/players/anyone/")).status, 200);
  assert.match(await (await v.go("/players/anyone/")).text(), /name="robots" content="noindex"/);
  const bare = await v.go("/players/anyone");
  assert.deepEqual([bare.status, new URL(bare.headers.get("location")).pathname], [308, "/players/anyone/"]);
  assert.equal((await v.go("/players/a/b/")).status, 404);
});
