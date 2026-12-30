// Checks the generated book. Run `npm run book` first if data or write-ups changed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { percents } from "../src/lib/results.ts";
import { TIPS, pay } from "../src/lib/tip.ts";

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const families = json("src/data/generated/families.json");
const stats = json("src/data/generated/stats.json");
const graph = json("src/data/book/graph.json");
const lines = json("src/data/book/lines.json");
const next = (id, san) => { const m = graph.nodes[id][0].split(" ").find((s) => s.slice(0, s.lastIndexOf(">")) === san); return m && +m.slice(m.lastIndexOf(">") + 1); };
const play = (moves) => { const c = new Chess(); for (const m of moves) c.move(m); return c; };

test("every named line from the source files is in the book once", () => {
  const source = "abcde".split("").flatMap((v) => readFileSync(new URL(`../data/eco/${v}.tsv`, import.meta.url), "utf8").trim().split("\n").slice(1));
  assert.equal(lines.length, source.length);
  assert.equal(stats.lines, source.length);
  assert.equal(families.reduce((n, f) => n + f.lines.length, 0), source.length);
});

test("every opening has a complete write-up and a legal main line", () => {
  assert.equal(new Set(families.map((f) => f.slug)).size, families.length);
  for (const f of families) {
    for (const k of ["blurb", "white", "black", "tip"]) assert.ok(f[k]?.length > 15, `${f.name}: ${k}`);
    assert.ok(["w", "b"].includes(f.side) && [1, 2, 3].includes(f.level) && f.style.length, f.name);
    // Clocks differ when a position is reached by another move order, so compare the position itself.
    assert.equal(play(f.main).fen().split(" ", 3).join(" "), f.fen.split(" ", 3).join(" "), f.name);
    assert.ok(f.start.length, f.name);
  }
});

test("the board can walk every named line", () => {
  for (const [, name, moves] of lines) {
    let id = 0;
    for (const san of moves.split(" ")) { id = next(id, san); assert.notEqual(id, undefined, `${name} breaks at ${san}`); }
  }
});

test("links between openings point at real openings and legal moves", () => {
  const slugs = new Set(families.map((f) => f.slug));
  for (const f of families) for (const l of [...f.into, ...f.from, ...f.replies.map((r) => ({ slug: r.slug, moves: [...f.start, r.san] }))]) {
    assert.ok(slugs.has(l.slug), `${f.name} -> ${l.slug}`);
    assert.doesNotThrow(() => play(l.moves), `${f.name} -> ${l.slug}`);
  }
});

// Claims made in the write-ups that end in mate or won material.
test("tactics quoted in the write-ups work", () => {
  const mates = ["e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#", "d4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 a3 Ngxe5 axb4 Nd3#", "f4 e5 fxe5 d6 exd6 Bxd6 Nc3 Qh4+ g3 Qxg3+ hxg3 Bxg3#"];
  for (const m of mates) assert.ok(play(m.split(" ")).isCheckmate(), m);
  const wins = ["e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6 Nc6+", "d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+", "d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4", "d4 d5 c4 dxc4 e3 b5 a4 c6 axb5 cxb5 Qf3", "e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 Nxe5 Qd4", "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4"];
  for (const w of wins) assert.doesNotThrow(() => play(w.split(" ")), w);
});

test("win rates come from real games, and every opening's add up", () => {
  const counted = readFileSync(new URL("../data/results.tsv", import.meta.url), "utf8").trim().split("\n").slice(1).map((r) => r.split("\t").slice(1).map(Number));
  const sum = (rows) => rows.reduce((t, r) => t.map((x, i) => x + r[i]), [0, 0, 0]), all = (r) => r[0] + r[1] + r[2];
  assert.deepEqual(stats.results, sum(counted));
  const placed = all(sum(families.map((f) => f.results)));
  assert.ok(placed > all(stats.results) * 0.95, `${placed} of ${all(stats.results)} games belong to an opening`);
  assert.ok(all(stats.results) > 1e6);
  assert.ok(families.filter((f) => all(f.results) >= 300).length > 90);
  for (const f of families) {
    const p = percents(f.results);
    if (all(f.results)) assert.ok(p[0] + p[1] + p[2] === 100 && p.every((x, i) => Math.abs(x - (100 * f.results[i]) / all(f.results)) < 1), `${f.name}: ${p}`);
  }
  // Nothing in chess wins this much or this little over thousands of games, so more than this means the count is wrong.
  for (const f of families.filter((x) => all(x.results) > 5000)) { const w = f.results[0] / all(f.results); assert.ok(w > 0.3 && w < 0.7, `${f.name}: ${w}`); }
});

test("a tip goes to the owner's page, with the amount only where the service takes one", () => {
  assert.deepEqual(TIPS.map((t) => t.dollars), [1, 3, 5, 9, undefined]);
  assert.deepEqual(pay(5, "https://www.paypal.com/paypalme/someone/"), { where: "PayPal", href: "https://www.paypal.com/paypalme/someone/5USD", exact: true });
  assert.equal(pay(3, "https://paypal.me/someone").href, "https://paypal.me/someone/3USD");
  assert.equal(pay(undefined, "https://paypal.me/someone").href, "https://paypal.me/someone");
  for (const [to, where] of [["https://ko-fi.com/someone", "Ko-fi"], ["https://buy.stripe.com/abc123", "Stripe"], ["https://notstripe.com/a", "notstripe.com"]])
    assert.deepEqual(pay(5, to), { where, href: to, exact: false });
  for (const wrong of ["http://paypal.me/someone", "https://paypal.me", "https://paypal.me/someone/5", "https://www.paypal.com/paypalme/my/profile", "https://www.paypal.com/donate"]) assert.throws(() => pay(5, wrong), wrong);
});
