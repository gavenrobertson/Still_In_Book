// The naming board: play anything, see what it's called, find out when you've left book.
import { Chess, type Move } from "chess.js";
import { Board, reducedMotion } from "../lib/board";
import { loadBook, type Book } from "../lib/book";
import { describe } from "../lib/describe";
import { moveText, plyLabel, splitName, url } from "../lib/text";

const root = document.querySelector<HTMLElement>("[data-naming]")!;
const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
const limit = Number(root.dataset.limit);
const keepsUrl = location.pathname.endsWith("/explore/");

const game = new Chess();
let book: Book | null = null;
let ids = [0]; // book positions reached so far; shorter than the game once we've left book
let timer = 0;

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

const inBook = () => ids.length === game.history().length + 1;

function play(san: string) {
  const wasIn = inBook();
  try { game.move(san); } catch { return false; }
  const to = wasIn ? book?.moves(ids.at(-1)!).get(game.history().at(-1)!) : undefined;
  if (to !== undefined) ids.push(to);
  render();
  return true;
}

function undo(n = 1) {
  while (n-- > 0 && game.undo()) { /* step back */ }
  ids.length = Math.min(ids.length, game.history().length + 1);
  render();
}

function render() {
  const hist = game.history({ verbose: true });
  const last = hist.at(-1);
  board.set(game.fen());
  board.mark(last ? { from: [last.from], to: [last.to] } : {});
  $<HTMLButtonElement>("undo").disabled = $<HTMLButtonElement>("reset").disabled = !hist.length;
  if (book) name(book, hist);
  $("note").textContent = note(hist);
  if (keepsUrl) history.replaceState(null, "", hist.length ? `?m=${hist.map((m) => m.san).join("_")}` : location.pathname);
}

function note(hist: Move[]) {
  const last = hist.at(-1);
  if (!last) return "White moves first. Drag a piece, or tap it and then tap a square.";
  const text = (book && inBook() && book.at(ids.at(-1)!).note) || describe(last, hist.at(-2));
  return `${plyLabel(hist.length - 1)}${last.san}  ${text}`;
}

function name(b: Book, hist: Move[]) {
  const here = b.at(ids.at(-1)!);
  const left = !inBook();
  const sans = hist.map((m) => m.san);
  $("idle").hidden = hist.length > 0;
  $("said").hidden = hist.length === 0;
  if (hist.length) {
    const [family, variation] = splitName(here.name || "No name yet");
    $("line").textContent = left ? `You left book on move ${Math.ceil(ids.length / 2)}. Last known as:` : sans.length > 8 ? `… ${moveText(sans.slice(-6), sans.length - 6)}` : moveText(sans);
    $("family").textContent = family;
    $("variation").textContent = variation;
    const say = left ? `Out of book. Last known as ${here.name}.` : here.name;
    if ($("live").textContent !== say) $("live").textContent = say;
  }

  $("in-book").hidden = left;
  $("off").hidden = !left;
  const read = here.slug ? url(`/openings/${here.slug}/`) : url("/openings/");
  if (left) {
    const at = ids.length - 1;
    const expected = [...b.moves(ids[at]).keys()].slice(0, 3);
    $("off-text").textContent = expected.length
      ? `Your game starts here. The book had ${list(expected.map((m) => plyLabel(at) + m))} instead of ${sans[at]}.`
      : at ? `Your game starts here. No named line goes any further than ${plyLabel(at - 1)}${sans[at - 1]}.` : "Your game starts here.";
    $<HTMLAnchorElement>("read-off").href = read;
    return;
  }

  const next = [...b.moves(here.id)];
  const white = hist.length % 2 === 0;
  $("next-title").textContent = !hist.length ? "Popular first moves" : next.length ? `Book moves for ${white ? "White" : "Black"}` : "The book ends here";
  const show = root.classList.contains("all") ? next : next.slice(0, limit);
  const items = show.map(([san, to]) => {
    const p = b.at(to);
    const li = document.createElement("li"), btn = document.createElement("button"), mv = document.createElement("span"), label = document.createElement("span");
    btn.type = "button";
    mv.className = "san";
    mv.textContent = san;
    const [fam, sub] = splitName(p.name);
    label.textContent = p.family === here.family && sub ? sub : p.name === here.name ? "Same opening, one move deeper" : sub ? `${fam}: ${sub}` : fam;
    btn.append(mv, label);
    btn.addEventListener("click", () => { stop(); play(san); });
    li.append(btn);
    return li;
  });
  if (next.length > show.length) {
    const li = document.createElement("li"), btn = document.createElement("button");
    btn.type = "button";
    btn.style.gridTemplateColumns = "1fr";
    btn.textContent = `Show ${next.length - show.length} more`;
    btn.addEventListener("click", () => { root.classList.add("all"); name(b, hist); root.classList.remove("all"); });
    li.append(btn);
    items.push(li);
  }
  $("replies").replaceChildren(...items);
  const link = $<HTMLAnchorElement>("read");
  link.hidden = !hist.length;
  link.href = read;
  link.textContent = `Read about the ${here.family}`;
}

const list = (a: string[]) => (a.length < 2 ? a[0] : `${a.slice(0, -1).join(", ")} or ${a.at(-1)}`);

// ---- autoplay: follows the book, mostly along the well-travelled moves
function stop() {
  if (!timer) return;
  clearTimeout(timer);
  timer = 0;
  $("auto").querySelector("span")!.textContent = "Play it for me";
}
function step() {
  if (!book || !inBook()) return stop();
  const next = [...book.moves(ids.at(-1)!).keys()];
  if (!next.length || game.history().length >= 24) return stop();
  const i = Math.min(next.length - 1, Math.floor(Math.random() ** 2.5 * Math.min(6, next.length)));
  play(next[i]);
  timer = window.setTimeout(step, 1100);
}

$("auto").addEventListener("click", () => {
  if (timer) return stop();
  if (!book) return;
  if (!inBook()) undo(game.history().length - ids.length + 1);
  if (!book.moves(ids.at(-1)!).size) undo(game.history().length);
  $("auto").querySelector("span")!.textContent = "Pause";
  timer = window.setTimeout(step, 150);
});
$("undo").addEventListener("click", () => { stop(); undo(); });
$("reset").addEventListener("click", () => { stop(); undo(game.history().length); });
$("return").addEventListener("click", () => { stop(); undo(game.history().length - ids.length + 1); });
$("flip").addEventListener("click", () => { board.flip(); });

// ---- set up the pieces once, back rank first
if (!reducedMotion()) {
  const el = $("board");
  el.querySelectorAll<SVGElement>(".piece").forEach((p, i) => p.style.setProperty("--in", `${(i % 16) * 24}ms`));
  el.classList.add("intro");
  setTimeout(() => el.classList.remove("intro"), 900);
}

loadBook().then((b) => {
  book = b;
  const wanted = keepsUrl ? new URLSearchParams(location.search).get("m") : null;
  if (wanted) for (const san of wanted.split("_")) { try { game.move(san); } catch { break; } }
  ids = b.walk(game.history());
  render();
}).catch(() => {
  $("note").textContent = "The opening names didn't load. Check your connection and reload the page. The board still works.";
});
