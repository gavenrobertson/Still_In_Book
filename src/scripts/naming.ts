// The naming board: play anything, see what it's called, find out when you've left book.
import { Chess, type Move } from "chess.js";
import { Board, reducedMotion } from "../lib/board";
import { rover } from "./rover";
import { fold, settle } from "../lib/list";
import { loadBook, type Book } from "../lib/book";
import { keepTrying } from "../lib/again";
import { describe } from "../lib/describe";
import { moveText, movesParam, plyLabel, readMoves, splitName, url } from "../lib/text";

const root = document.querySelector<HTMLElement>("[data-naming]")!;
const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
const walk = root.querySelector<HTMLElement>("[data-walk]");
// Beside the big headline there's room for three moves, so the pawn's walk stays on the first screen.
const roomy = matchMedia("(min-width: 900px)");
const limit = () => (walk && roomy.matches ? 3 : Number(root.dataset.limit));
// Explore's list ends level with the board's side of the page, so it shows as many moves as fit beside it.
const level = walk ? null : matchMedia("(min-width: 700px), (min-width: 600px) and (max-height: 500px) and (orientation: landscape)");
const keepsUrl = location.pathname.endsWith("/explore/");

const game = new Chess();
let book: Book | null = null;
let ids: (number | null)[] = [0]; // the book position after each move, or null while out of book
let timer = 0;
let all = false, few = 0; // "Show more" was pressed for this position, and how many it showed before
let codes: "" | "loading" | "failed" = "";

const knight = walk && rover(root);
const board = new Board($("board"), {
  targets: (from) => game.moves({ square: from as never, verbose: true }).map((m) => m.to),
  onMove: (from, to) => { stop(); return play(pick(from, to)); },
});

/** A pawn reaching the end becomes whatever the book says, or a queen. */
function pick(from: string, to: string): string {
  const options = game.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
  const known = book && inBook() ? options.find((m) => book!.moves(ids.at(-1)!).has(m.san)) : undefined;
  return (known ?? options.find((m) => m.promotion === "q") ?? options[0]).san;
}

const inBook = () => ids.at(-1) !== null;
/** How many moves had been played at the last book position. */
const lastIn = () => ids.findLastIndex((id) => id !== null);

/** Finds each move's place in the book. A game can leave and come back by another move order. */
function locate() {
  ids = [0];
  if (!book) return;
  for (const m of game.history({ verbose: true })) {
    const prev = ids.at(-1) ?? null;
    ids.push((prev !== null ? book.moves(prev).get(m.san) : undefined) ?? book.find(m.after) ?? null);
  }
  // Fetched with the first move, so it's here before a game can leave book.
  if (game.history().length && !book.canFind && codes !== "loading") {
    codes = "loading";
    book.loadCodes().then(() => { codes = ""; if (!inBook()) render(); }, () => { codes = "failed"; step(); /* Coming back into book just goes unnoticed. */ });
  }
}

function play(san: string) {
  try { game.move(san); } catch { return false; }
  render();
  return true;
}

function undo(n = 1) {
  while (n-- > 0 && game.undo()) { /* step back */ }
  render();
}

function render() {
  all = false;
  locate();
  const hist = game.history({ verbose: true });
  const last = hist.at(-1);
  board.set(game.fen());
  board.mark(last ? { from: [last.from], to: [last.to] } : {});
  $<HTMLButtonElement>("undo").disabled = $<HTMLButtonElement>("reset").disabled = !hist.length;
  if (book) { name(book, hist); step(); }
  $("note").textContent = note(hist);
  knight?.look();
  if (keepsUrl) history.replaceState(null, "", hist.length ? `?m=${movesParam(hist.map((m) => m.san))}` : location.pathname);
}

function note(hist: Move[]) {
  const last = hist.at(-1);
  if (!last) return "Play any first move and we'll name it. Drag a piece, or tap it and then tap a square.";
  const text = (book && inBook() && book.at(ids.at(-1)!).note) || describe(last, hist.at(-2));
  if (book && !inBook() && ids.at(-2) !== null) return `${plyLabel(hist.length - 1)}${last.san}  That's out of book. Your game starts here.`;
  const back = inBook() && ids.at(-2) === null ? " You're back in book: a different move order, the same position." : "";
  return `${plyLabel(hist.length - 1)}${last.san}  ${text}${back}`;
}

function name(b: Book, hist: Move[]) {
  const known = lastIn(), here = b.at(ids[known]!);
  const left = !inBook();
  const sans = hist.map((m) => m.san);
  $("idle").hidden = hist.length > 0;
  $("said").hidden = hist.length === 0;
  if (hist.length) {
    const [family, variation] = splitName(here.name || "Starting position");
    $("line").textContent = left ? `You left book on move ${Math.ceil((known + 1) / 2)}. Last known as:` : sans.length > 8 ? `… ${moveText(sans.slice(-6), sans.length - 6)}` : moveText(sans);
    $("family").textContent = family;
    $("family").style.setProperty("--long", `${Math.max(...family.split(/\s|(?<=-)/).map((w) => w.length))}`);
    $("variation").textContent = variation;
    const say = left ? `Out of book. Last known as ${here.name || "the starting position"}.` : here.name || "Starting position";
    if ($("live").textContent !== say) $("live").textContent = say;
  }

  root.classList.toggle("left", left);
  $("in-book").hidden = left;
  $("off").hidden = !left;
  const read = here.slug ? url(`/openings/${here.slug}/`) : url("/openings/");
  if (left) {
    const at = known;
    const expected = [...b.moves(here.id).keys()].slice(0, 3);
    $("off-text").textContent = expected.length
      ? `Your game starts here. The book had ${list(expected.map((m) => plyLabel(at) + m))} instead of ${sans[at]}.`
      : at ? `Your game starts here. No named line goes any further than ${plyLabel(at - 1)}${sans[at - 1]}.` : "Your game starts here.";
    $<HTMLAnchorElement>("read-off").href = read;
    return;
  }
  const link = $<HTMLAnchorElement>("read");
  link.hidden = !hist.length || !here.family;
  link.href = read;
  link.textContent = `Read about the ${here.family}`;
  replies(b, hist);
}

/** Lists the book's moves from here. With keep, focus stays at the same place in the list. */
function replies(b: Book, hist: Move[], keep = false) {
  const el = $("replies"), n = b.moves(ids.at(-1)!).size;
  settle($("moves"));
  el.classList.remove("full");
  if (!level?.matches || all) return rowsFor(b, hist, keep);
  const link = $("read").hidden ? 0 : $("read").parentElement!.offsetHeight;
  const room = root.querySelector(".stage")!.getBoundingClientRect().bottom - el.getBoundingClientRect().top - link;
  // The last row is for "Show more". Long names take two lines, so it may take a try or two.
  const least = innerHeight > 500 ? 4 : 3;
  let rows = Math.max(least, Math.floor(room / 44));
  for (; ; rows--) { rowsFor(b, hist, keep, n <= rows ? n : rows - 1); if (rows === least || el.scrollHeight <= room + 1) break; }
  el.classList.toggle("full", n >= rows);
}
function rowsFor(b: Book, hist: Move[], keep: boolean, most = limit()) {
  const here = b.at(ids.at(-1)!);
  const next = [...b.moves(here.id)];
  const white = hist.length % 2 === 0;
  $("next-title").textContent = !hist.length ? "First moves in the book" : next.length ? `Book moves for ${white ? "White" : "Black"}` : "The book ends here";
  const show = all ? next : next.slice(0, most);
  const items = show.map(([san, to]) => {
    const p = b.at(to);
    const li = document.createElement("li"), btn = document.createElement("button"), mv = document.createElement("span"), label = document.createElement("span");
    btn.type = "button";
    mv.className = "san";
    mv.textContent = san;
    const [fam, sub] = splitName(p.name);
    label.textContent = p.family === here.family && sub ? sub : p.name === here.name ? "Same opening, one move deeper" : sub ? `${fam}: ${sub}` : fam;
    btn.append(mv, label);
    btn.addEventListener("click", () => { stop(); play(san); toBoard(); });
    li.append(btn);
    return li;
  });
  const rest = $("rest");
  rest.hidden = next.length <= show.length && !(all && next.length > few);
  rest.textContent = all ? "Show fewer" : `Show ${next.length - show.length} more`;
  rest.classList.toggle("up", all);
  rest.onclick = () => { if (!all) few = show.length; all = !all; fold($("moves"), () => replies(b, hist, true)); };
  const buttons = () => [...$("replies").querySelectorAll<HTMLElement>("button:not([hidden])")];
  const focused = buttons().indexOf(document.activeElement as HTMLElement);
  $("moves").replaceChildren(...items);
  if (focused >= 0) (buttons()[keep ? Math.min(focused, buttons().length - 1) : 0] ?? $("undo")).focus({ preventScroll: true });
}

/** The pawn walks one square for every move that's in the book, and falls over on the first that isn't. */
function step() {
  if (!walk || !book) return;
  // It may be a book position by another move order: wait for the list before falling.
  if (!inBook() && codes === "loading") return;
  const deepest = Number(walk.dataset.walk), known = lastIn(), left = !inBook();
  const at = Math.min(left ? known + 1 : known, deepest);
  const track = $("track"), pawn = track.querySelector(".pawn")!;
  track.querySelectorAll("i").forEach((sq, i) => {
    const lost = i <= known ? ids[i] === null : left;
    sq.classList.toggle("lost", (lost && i <= at) || (left && i === at));
    sq.classList.toggle("trod", i <= known && !sq.classList.contains("lost"));
  });
  pawn.classList.toggle("down", left);
  pawn.classList.toggle("edge", at === deepest); // no room ahead of the last square, so it falls back
  walk.classList.toggle("begun", known > 0 || left);
  track.style.setProperty("--at", `${at}`);
  // Narrow screens show part of the strip, so it slides along to keep a few squares ahead of the pawn.
  const shown = Number(getComputedStyle(walk).getPropertyValue("--shown"));
  track.style.setProperty("--slide", `${Math.max(0, Math.min(deepest + 1 - shown, at - shown + 4))}`);
  walk.classList.toggle("late", at > 20);
  const moves = known === 1 ? "half a move" : `${known > 1 ? Math.floor(known / 2) : 0}${known % 2 ? "½" : ""} ${known === 2 ? "move" : "moves"}`;
  const strayed = ids.slice(0, known).includes(null); // left book and came back by another move order
  $("walk-note").textContent = left && strayed ? `You left book again on move ${Math.ceil((known + 1) / 2)}`
    : left ? `You stayed in book for ${moves}`
    : !known ? `The longest line in the book is ${deepest / 2} moves`
    : known > deepest ? `Still in book after ${moves}`
    : strayed ? `Move ${Math.ceil(known / 2)} of ${deepest / 2}, back in book`
    : !book.moves(ids.at(-1)!).size ? `You played this line to its end: ${moves}`
    : `Move ${Math.ceil(known / 2)} of ${deepest / 2}, still in book`;
}

/** On a phone the list sits below the board, so go back up to see what the move did. */
function toBoard() {
  if ($("board").getBoundingClientRect().top < 0) root.scrollIntoView({ block: "start" });
}

const list = (a: string[]) => (a.length < 2 ? a[0] : `${a.slice(0, -1).join(", ")} or ${a.at(-1)}`);

// ---- autoplay: follows the book, mostly along the well-travelled moves
function stop() {
  if (!timer) return;
  clearTimeout(timer);
  timer = 0;
  $("auto").querySelector("span")!.textContent = "Play it for me";
}
function advance() {
  if (!book || !inBook()) return stop();
  const next = [...book.moves(ids.at(-1)!).keys()];
  if (!next.length || game.history().length >= 24) return stop();
  const i = Math.min(next.length - 1, Math.floor(Math.random() ** 2.5 * Math.min(6, next.length)));
  play(next[i]);
  timer = window.setTimeout(advance, 1100);
}

$("auto").addEventListener("click", () => {
  if (timer) return stop();
  if (!book) return;
  if (!inBook()) undo(game.history().length - lastIn());
  if (!book.moves(ids.at(-1)!).size) undo(game.history().length);
  $("auto").querySelector("span")!.textContent = "Pause";
  timer = window.setTimeout(advance, 150);
});
$("undo").addEventListener("click", () => { stop(); undo(); });
$("reset").addEventListener("click", () => { stop(); undo(game.history().length); });
$("return").addEventListener("click", () => { stop(); undo(game.history().length - lastIn()); });
$("flip").addEventListener("click", () => { board.flip(); });

if (walk) { roomy.addEventListener("change", () => { if (book && inBook()) replies(book, game.history({ verbose: true }), true); }); addEventListener("resize", step); }

if (level) new ResizeObserver(() => { if (book && inBook() && !all) replies(book, game.history({ verbose: true }), true); }).observe(root.querySelector(".stage")!);

// ---- set up the pieces once, back rank first
if (!reducedMotion()) {
  const el = $("board");
  el.querySelectorAll<SVGElement>(".piece").forEach((p, i) => {
    // On the home page they fall from above the screen, a file at a time. Pieces come in reading order: ranks 8, 7, 2, 1.
    const row = [0, 1, 6, 7][i >> 3];
    p.style.setProperty("--in", walk ? `${(i % 8) * 60 + (3 - (i >> 3)) * 55}ms` : `${(i % 16) * 24}ms`);
    p.style.setProperty("--drop", `${row + 3}`);
  });
  el.classList.add("intro");
  setTimeout(() => el.classList.remove("intro"), walk ? 1050 : 900);
}

keepTrying(loadBook, () => {
  $("note").textContent = "The opening names didn't load. We'll keep trying. The board still works.";
}).then((b) => {
  book = b;
  if (keepsUrl && !game.history().length) for (const san of readMoves(new URLSearchParams(location.search).get("m"))) { try { game.move(san); } catch { break; } }
  render();
});
