// Counts who won in games from Lichess's open database (CC0, https://database.lichess.org), by the opening name on each game.
//   node scripts/count-results.mjs 2026-11 > part-11.tsv        slices spread evenly through one month
//   node scripts/count-results.mjs part-*.tsv > data/results.tsv   the parts added up
// Rated blitz, rapid and classical games between people, played to a finish. Bullet and bots are left out.
// The names are the ones in data/eco, so scripts/build-book.mjs can add them up for each opening.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import zlib from "node:zlib";

const SLICES = 16, SIZE = 40e6;
const tally = new Map(), args = process.argv.slice(2);
const add = (name, w, d, b) => { const t = tally.get(name) ?? [0, 0, 0]; t[0] += w; t[1] += d; t[2] += b; tally.set(name, t); };

/** The file is thousands of separate zstd frames, each after a marker that holds its size, so a slice from anywhere can be read. */
function* frames(b) {
  const marker = Buffer.from([0x50, 0x2a, 0x4d, 0x18, 4, 0, 0, 0]);
  for (let at = b.indexOf(marker); at >= 0 && at + 12 < b.length;) {
    const size = b.readUInt32LE(at + 8), to = at + 12 + size;
    if (b.readUInt32LE(at + 12) !== 0xfd2fb528) { at = b.indexOf(marker, at + 1); continue; }
    if (to > b.length) return;
    yield zlib.zstdDecompressSync(b.subarray(at + 12, to)).toString("latin1");
    at = b.indexOf(marker, to);
  }
}
let game = {};
function finish() {
  const { Event, Result, Opening, Termination, bot } = game;
  game = {};
  // Read as single bytes for speed, so names with accents are put back together here.
  const name = Opening && Buffer.from(Opening, "latin1").toString();
  if (!Opening || Opening === "?" || bot || !/^Rated (Blitz|Rapid|Classical)/.test(Event) || !/^(Normal|Time forfeit)$/.test(Termination)) return;
  if (Result === "1-0") add(name, 1, 0, 0); else if (Result === "0-1") add(name, 0, 0, 1); else if (Result === "1/2-1/2") add(name, 0, 1, 0);
}
function read(text) {
  let at = 0;
  for (let to; (to = text.indexOf("\n", at)) >= 0; at = to + 1) {
    const c = text[at];
    if (c === "[") {
      const tag = text.slice(at + 1, text.indexOf(" ", at));
      if (tag === "Event" || tag === "Result" || tag === "Opening" || tag === "Termination") game[tag] = text.slice(at + tag.length + 3, to - 2);
      else if ((tag === "WhiteTitle" || tag === "BlackTitle") && text.slice(at, to).includes("BOT")) game.bot = true;
    } else if (c !== "\n") finish(); // The moves, or a result with none.
  }
  return text.slice(at);
}

if (/^\d{4}-\d\d$/.test(args[0])) {
  const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${args[0]}.pgn.zst`;
  const curl = (...a) => execFileSync("curl", ["-sfS", "--retry", "3", ...a, url], { maxBuffer: 2 * SIZE });
  const total = +[...String(curl("-I")).matchAll(/content-length: (\d+)/gi)].at(-1)[1];
  for (let i = 0; i < SLICES; i++) {
    const from = Math.floor((total - SIZE) * i / (SLICES - 1));
    let rest = "";
    game = {};
    for (const text of frames(curl("-r", `${from}-${from + SIZE}`))) rest = read(rest + text);
  }
} else for (const f of args) for (const row of fs.readFileSync(f, "utf8").trim().split("\n").slice(1)) { const [n, ...t] = row.split("\t"); add(n, ...t.map(Number)); }

console.error(`${[...tally.values()].flat().reduce((a, b) => a + b, 0)} games, ${tally.size} names`);
console.log(["name\twhite\tdraw\tblack", ...[...tally].sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, t]) => [n, ...t].join("\t"))].join("\n"));
