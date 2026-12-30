// Turns data/eco/*.tsv plus the editorial files into the JSON the site uses.
//   node scripts/build-book.mjs
// Fails loudly if a line is illegal, a family has no write-up, or a write-up has no data.
//
// Output (src/data/generated):
//   families.json  everything the pages need for each family
//   stats.json     counts used in copy
//   slugs.json     each opening and whose it is, for the account server
// Output (src/data/book), fetched by the pages through src/lib/data.ts:
//   graph.json     the position graph walked by the board
//   lines.json     every named line, for search
//   codes.json     a short code per position, to spot transpositions
//   openings.json  name, side and main line of each opening, for the Me page

import { Chess } from "chess.js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { families as editorial } from "../src/data/families.mjs";
import { history } from "../src/data/history.mjs";
import { notes } from "../src/data/notes.mjs";
import { positionCode } from "../src/lib/hash.js";

const root = path.resolve(import.meta.dirname, "..");
const gen = path.join(root, "src/data/generated");
const pub = path.join(root, "src/data/book");

const slugify = (s) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Same layout, side to move, castling rights and a *usable* en passant square = same position.
const keyOf = (chess) => chess.fen().split(" ").slice(0, 4).join(" ");

function readLines() {
  const out = [];
  for (const f of "abcde") {
    const rows = fs.readFileSync(path.join(root, `data/eco/${f}.tsv`), "utf8").trim().split("\n").slice(1);
    for (const row of rows) {
      const [eco, name, pgn] = row.split("\t");
      out.push({ eco, name, moves: pgn.replace(/\d+\.\s*/g, "").trim().split(/\s+/) });
    }
  }
  return out;
}

const problems = [];
const lines = readLines();

// ---- family lookup
const famByDataName = new Map();
for (const f of editorial) {
  f.slug = slugify(f.name);
  for (const n of [f.name, ...(f.merge ?? [])]) famByDataName.set(n, f);
}
const familyOf = (name) => {
  const pulled = editorial.find((f) => f.pull?.test(name));
  if (pulled) return pulled;
  return famByDataName.get(name.split(/[:,]/)[0].trim());
};

// ---- who won, from data/results.tsv (scripts/count-results.mjs): [White, drawn, Black] for each name, and for every game counted
const results = fs.readFileSync(path.join(root, "data/results.tsv"), "utf8").trim().split("\n").slice(1).map((row) => row.split("\t")).map(([name, ...n]) => ({ name, fam: familyOf(name), n: n.map(Number) }));
const total = (rows) => rows.reduce((t, r) => t.map((x, i) => x + r.n[i]), [0, 0, 0]);

// ---- graph
const nodes = []; // { key, fen, name, eco, fam, next: Map(san -> id), depth, path }
const byKey = new Map();
const getNode = (chess, trail) => {
  const key = keyOf(chess);
  let id = byKey.get(key);
  if (id === undefined) {
    id = nodes.length;
    byKey.set(key, id);
    nodes.push({ key, fen: chess.fen(), next: new Map(), depth: trail.length, path: trail });
  } else if (trail.length < nodes[id].depth) {
    nodes[id].depth = trail.length;
    nodes[id].path = trail;
  }
  return id;
};
getNode(new Chess(), []);

// Sorted, so each line only replays the moves that differ from the one before it.
const game = new Chess();
let done = []; // [{ san, id }] for the moves currently on the board
for (const line of [...lines].sort((a, b) => (a.moves.join(" ") < b.moves.join(" ") ? -1 : 1))) {
  let same = 0;
  while (same < done.length && done[same].san === line.moves[same]) same++;
  while (done.length > same) { game.undo(); done.pop(); }
  for (const raw of line.moves.slice(same)) {
    let mv;
    try { mv = game.move(raw); } catch { problems.push(`illegal ${raw} in ${line.eco} ${line.name}`); break; }
    const from = done.at(-1)?.id ?? 0;
    const id = getNode(game, [...done.map((d) => d.san), mv.san]);
    nodes[from].next.set(mv.san, id);
    done.push({ san: mv.san, id });
  }
  const at = done.at(-1).id;
  line.moves = done.map((d) => d.san);
  line.end = at;
  line.ids = done.map((d) => d.id);
  line.fam = familyOf(line.name);
  if (!line.fam) problems.push(`no write-up for "${line.name}"`);
  // Positions can carry two names. Keep the one with the shorter path, which is the usual one.
  const n = nodes[at];
  if (!n.name || line.moves.length < n.nameLen) Object.assign(n, { name: line.name, eco: line.eco, fam: line.fam, nameLen: line.moves.length });
}

const shortest = new Map();
for (const l of lines) if (!shortest.has(l.name) || l.moves.length < shortest.get(l.name).moves.length) shortest.set(l.name, l);

// ---- transpositions: any legal move that lands on a position already in the book
// This is the slow part (about 250,000 positions), so it's cached until the data changes.
const hash = crypto.createHash("sha1").update(nodes.map((n) => n.key).join("\n")).digest("hex");
const cacheFile = path.join(root, "node_modules/.cache/still-in-book", `${hash}.json`);
let extra;
if (fs.existsSync(cacheFile)) extra = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
else {
  extra = [];
  nodes.forEach((n, i) => {
    for (const mv of new Chess(n.fen).moves({ verbose: true })) {
      if (n.next.has(mv.san)) continue;
      const id = byKey.get(mv.after.split(" ").slice(0, 4).join(" "));
      if (id !== undefined) extra.push([i, mv.san, id]);
    }
  });
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(extra));
}
for (const [i, san, id] of extra) nodes[i].next.set(san, id);
const transpositions = extra.length;

// ---- how many named lines run through each position (used to sort replies)
const weight = new Array(nodes.length).fill(0), used = new Map();
for (const line of lines) {
  let at = 0;
  for (const san of line.moves) {
    const to = nodes[at].next.get(san), edge = `${at}>${to}`;
    used.set(edge, (used.get(edge) ?? 0) + 1);
    weight[to]++;
    at = to;
  }
}

// ---- each position's usual move order: shortest, then the move most named lines play to get there
const byDepth = nodes.map((_, i) => i).sort((a, b) => nodes[a].depth - nodes[b].depth);
const parentOf = nodes.map(() => null);
for (const i of byDepth) nodes[i].next.forEach((to, san) => {
  if (nodes[to].depth !== nodes[i].depth + 1) return;
  const cur = parentOf[to], n = used.get(`${i}>${to}`) ?? 0;
  if (!cur || n > cur.n || (n === cur.n && weight[i] > weight[cur.i])) parentOf[to] = { i, san, n };
});
for (const i of byDepth) if (parentOf[i]) nodes[i].path = [...nodes[parentOf[i].i].path, parentOf[i].san];

// ---- label unnamed positions with the name of the nearest named position before them
for (const i of byDepth) {
  const n = nodes[i];
  if (n.fam) { n.label = i; continue; }
  if (i === 0) { n.label = -1; continue; }
  // follow this position's own shortest path back
  let at = 0, label = -1;
  for (const san of n.path) {
    at = nodes[at].next.get(san);
    if (at === i) break;
    if (nodes[at].name) label = at;
  }
  n.label = label;
}
const famAt = (i) => (nodes[i].label >= 0 ? nodes[nodes[i].label].fam : null);

// ---- notes by position
const noteAt = new Map();
const walk = (moves, what) => {
  let at = 0;
  for (const san of moves) {
    const to = nodes[at].next.get(san);
    if (to === undefined) { problems.push(`${what}: "${moves.join(" ")}" leaves the book at ${san}`); return null; }
    at = to;
  }
  return at;
};
for (const [seq, text] of Object.entries(notes)) {
  const at = walk(seq.split(" "), "note");
  if (at !== null) noteAt.set(at, text);
}

// ---- per-family output
const KEEP_FULL = (f) => [f.name, ...(f.merge ?? [])];
const variationOf = (f, name) => {
  for (const n of KEEP_FULL(f)) {
    if (name === n) return n === f.name ? "" : n;
    if (name.startsWith(n + ":")) return name.slice(n.length + 1).trim();
    if (name.startsWith(n + ",")) return name.slice(n.length + 1).trim();
  }
  return name.replace(/^[^:]+:\s*/, "");
};

const out = [];
for (const f of editorial) {
  const own = lines.filter((l) => l.fam === f);
  if (!own.length) { problems.push(`no data for "${f.name}"`); continue; }
  const main = f.main.split(" ");
  const end = walk(main, f.name);
  if (end === null) continue;

  own.sort((a, b) => a.moves.length - b.moves.length || a.name.localeCompare(b.name));
  const root0 = own.find((l) => l.name === f.name) ?? own[0];

  // Where it can go: first move that takes a position of this family into another family.
  const into = new Map();
  nodes.forEach((n, i) => {
    if (famAt(i) !== f) return;
    n.next.forEach((to, san) => {
      const g = famAt(to);
      if (!g || g === f || nodes[to].depth !== n.depth + 1 && nodes[to].depth > n.depth + 1) return;
      const cur = into.get(g);
      if (!cur || n.depth < cur.depth || (n.depth === cur.depth && weight[to] > cur.w)) into.set(g, { depth: n.depth, w: weight[to], moves: [...n.path, san], n: (cur?.n ?? 0) + 1 });
      else cur.n++;
    });
  });
  const from = new Map();
  nodes.forEach((n, i) => {
    const g = famAt(i);
    if (!g || g === f) return;
    n.next.forEach((to, san) => {
      if (famAt(to) !== f) return;
      const cur = from.get(g);
      if (!cur || n.depth < cur.depth || (n.depth === cur.depth && weight[to] > cur.w)) from.set(g, { depth: n.depth, w: weight[to], moves: [...n.path, san] });
    });
  });
  const pack = (m) => [...m].map(([g, v]) => ({ slug: g.slug, name: g.name, moves: v.moves, common: g.common }))
    .sort((a, b) => rank(a.common) - rank(b.common) || a.moves.length - b.moves.length);

  // Variations, grouped by the first part of the name.
  const groups = new Map();
  own.forEach((l, idx) => {
    const v = variationOf(f, l.name);
    const head = v.split(",")[0].trim() || "Main line";
    (groups.get(head) ?? groups.set(head, []).get(head)).push(idx);
  });

  // Replies from the starting position of the opening.
  // That's where the main line first gets this name, or the shortest named line if it never does.
  let start = root0.moves;
  for (let k = 1; k <= main.length; k++) if (famAt(walk(main.slice(0, k), f.name)) === f) { start = main.slice(0, k); break; }
  const startAt = walk(start, f.name);
  const replies = [...nodes[startAt].next]
    .sort((a, b) => weight[b[1]] - weight[a[1]])
    .map(([san, to]) => ({ san, name: nodes[nodes[to].label].name, slug: famAt(to).slug, n: weight[to], note: noteAt.get(to) ?? "" }));

  const ecos = own.map((l) => l.eco).sort();
  // Which of White's first moves a defense answers. A stray line or two the other way doesn't count.
  const e4 = own.filter((l) => l.moves[0] === "e4").length;
  const jobs = f.side === "w" ? ["white"] : [["e4", e4], ["other", own.length - e4]].filter(([k, n]) => n > 2 || (main[0] === "e4") === (k === "e4")).map(([k]) => (k === "e4" ? "e4" : "d4"));
  out.push({
    slug: f.slug, name: f.name, aka: f.aka ?? "", side: f.side, kind: f.kind, style: f.style, level: f.level, common: f.common,
    blurb: f.blurb, white: f.white, black: f.black, tip: f.tip,
    history: history[f.slug]?.[0] ?? "", intent: history[f.slug]?.[1] ?? "",
    first: main[0], jobs, start, replies, main, fen: nodes[end].fen,
    eco: ecos[0] === ecos.at(-1) ? ecos[0] : `${ecos[0]}–${ecos.at(-1)}`,
    vols: [...new Set(ecos.map((e) => e[0]))].join(""),
    count: own.length,
    // Its own lines, and every opening reached through it: a Slav is a Queen's Gambit too.
    results: total(results.filter((r) => r.fam === f || shortest.get(r.name)?.ids.includes(startAt))),
    longest: Math.max(...own.map((l) => l.moves.length)),
    into: pack(into), from: pack(from),
    groups: [...groups].map(([name, ids]) => ({ name, ids })).sort((a, b) => (b.name === "Main line") - (a.name === "Main line") || b.ids.length - a.ids.length || a.name.localeCompare(b.name)),
    lines: own.map((l) => ({ eco: l.eco, name: l.name, v: variationOf(f, l.name), moves: l.moves })),
  });
}
function rank(c) { return { main: 0, side: 1, rare: 2 }[c]; }

for (const f of out) if (!f.history || !f.intent) problems.push(`${f.name} has no history in history.mjs`);
for (const slug of Object.keys(history)) if (!out.some((f) => f.slug === slug)) problems.push(`history.mjs: no opening called ${slug}`);

if (problems.length) {
  console.error(`build-book: ${problems.length} problem(s)`);
  for (const p of problems.slice(0, 60)) console.error("  - " + p);
  process.exit(1);
}

// ---- write
fs.rmSync(pub, { recursive: true, force: true });
for (const d of [gen, pub]) fs.mkdirSync(d, { recursive: true });
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data));

write(path.join(gen, "families.json"), out);
write(path.join(gen, "slugs.json"), Object.fromEntries(out.map((f) => [f.slug, [f.side, f.name]])));
write(path.join(pub, "openings.json"), out.map((f) => ({ slug: f.slug, name: f.name, side: f.side, jobs: f.jobs, common: f.common, main: f.main })));
write(path.join(gen, "stats.json"), {
  results: total(results),
  lines: lines.length, families: out.length, positions: nodes.length, transpositions,
  defenses: out.filter((f) => f.side === "b").length,
  openings: out.filter((f) => f.side === "w").length,
  deepest: Math.max(...lines.map((l) => l.moves.length)),
});

// Graph: names and families are indexed; moves are "san>node" pairs, most-travelled first.
const names = [], nameId = new Map();
const idOf = (s) => nameId.get(s) ?? (nameId.set(s, names.length), names.push(s) - 1);
const slugs = out.map((f) => f.slug);
write(path.join(pub, "graph.json"), {
  slugs, families: out.map((f) => f.name),
  nodes: nodes.map((n, i) => {
    const lab = n.label >= 0 ? nodes[n.label] : null;
    const mv = [...n.next].sort((a, b) => weight[b[1]] - weight[a[1]]).map(([san, to]) => `${san}>${to}`).join(" ");
    const row = [mv, lab ? idOf(lab.name) : -1, lab ? slugs.indexOf(lab.fam.slug) : -1, lab ? lab.eco : ""];
    if (noteAt.has(i)) row.push(noteAt.get(i));
    return row;
  }),
  names,
});
// Position codes, loaded only when a game leaves book, to notice when it comes back by another move order.
const codes = nodes.map((n) => positionCode(n.fen));
if (new Set(codes).size !== codes.length) { console.error("build-book: two positions share a code"); process.exit(1); }
write(path.join(pub, "codes.json"), codes);
write(path.join(pub, "lines.json"), lines.map((l) => [l.eco, l.name, l.moves.join(" "), slugs.indexOf(l.fam.slug)]));
console.log(`build-book: ${lines.length} lines, ${out.length} openings, ${nodes.length} positions, ${transpositions} extra transpositions`);
