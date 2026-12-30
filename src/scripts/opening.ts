// One opening on the board: watch it play, or learn it (follow, then from memory).
import { unseen } from "../lib/seen";
import { reducedMotion } from "../lib/motion";
import { cameFrom, fold } from "../lib/list";
import { accountId } from "../lib/account";
import { Chess, type Move } from "chess.js";
import { Board } from "../lib/board";
import { loadBook, type Book } from "../lib/book";
import { keepTrying } from "../lib/again";
import { describe, PIECE } from "../lib/describe";
import { record, when } from "../lib/progress";
import { moveText, movesParam, plyLabel, readMoves, url } from "../lib/text";
import type { Mode, Side } from "../lib/types";
import { replies } from "./replies";
import "./flair";

const root = document.querySelector<HTMLElement>("[data-opening]")!;
const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
const { slug, name: openingName } = root.dataset as { slug: string; name: string };
const home = root.dataset.side as Side;
const select = $<HTMLSelectElement>("line");
const say = $("note");

let line: Move[] = [];
let fens: string[] = [];
let at = 0;
let mode: Mode = "watch";
let side: Side = home;
let stage: "follow" | "recall" | "done" = "follow";
/** Who was signed in when the run began. */
let runner = accountId();
let misses = 0, tries = 0, shown = false;
/** Moves that took more than one go, by their place in the line. */
const missed = new Set<number>();
const miss = () => { misses++; missed.add(at); };
let timer = 0;
let book: Book | null = null;
let nodes: number[] = [];

// Each move stays up long enough to read its reason, stretched or squeezed by the chosen speed.
const SPEEDS = [["slow", 1.6], ["normal", 1], ["fast", 0.4]] as const;
const pause = () => Math.max(1400, (say.textContent ?? "").split(/\s+/).length * 260) * SPEEDS[speed][1];
let speed = 1;

const board = new Board($("board"), { flipped: home === "b", targets, onMove });

const other = replies(root, board, { slug, mine: home, main: select.options[0].value.split("_"), from: +root.dataset.from!, plan: root.dataset.plan! });

// ---- line
function load(moves: string[], start = 0, byLink = false) {
  if (mode === "reply") setMode("watch");
  stop();
  const game = new Chess();
  fens = [game.fen()];
  line = [];
  for (const san of moves) {
    try { line.push(game.move(san)); } catch { break; }
    fens.push(game.fen());
  }
  nodes = book?.walk(line.map((m) => m.san)) ?? [];
  const value = line.map((m) => m.san).join("_");
  // A line reached from a link may have no entry of its own, so give it one.
  select.querySelector("[data-extra]")?.remove();
  if (![...select.options].some((o) => o.value === value)) {
    const sans = line.map((m) => m.san), extra = new Option(sans.length > 6 ? `… ${moveText(sans.slice(-4), sans.length - 4)}` : moveText(sans), value);
    extra.dataset.extra = "";
    select.append(extra);
  }
  // Two entries can hold the same moves, so the one that was picked stays picked.
  if (select.value !== value) select.value = value;
  // A few openings' main line is also a named one, like Fool's Mate. A link means the named one, and its picture.
  if (byLink && !select.selectedOptions[0]?.dataset.picture) { const named = [...select.options].find((o) => o.value === value && o.dataset.picture); if (named) named.selected = true; }
  root.dispatchEvent(new Event("line"));
  for (const s of ["w", "b"] as Side[]) root.querySelector<HTMLButtonElement>(`[data-as="${s}"]`)!.disabled = !own(s);
  if (!own(side)) side = side === "w" ? "b" : "w";
  score();
  if (mode === "learn") begin("follow"); else show(start, false);
}
const own = (s: Side) => line.filter((m) => m.color === s).length;
const lineName = () => {
  const o = select.selectedOptions[0];
  return !o || o.index === 0 ? "Main line" : o.text.replace(/ \(\d+\)$/, "");
};

function score() {
  const rows: HTMLElement[] = [];
  for (let i = 0; i < line.length; i += 2) {
    const li = document.createElement("li"), no = document.createElement("span");
    no.className = "no";
    no.textContent = String(i / 2 + 1);
    li.append(no);
    for (const ply of [i, i + 1]) {
      if (!line[ply]) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mv";
      b.dataset.ply = String(ply + 1);
      b.textContent = line[ply].san;
      b.setAttribute("aria-label", `Go to ${plyLabel(ply)}${line[ply].san}`);
      li.append(b);
    }
    rows.push(li);
  }
  $("score").replaceChildren(...rows);
}

const why = (ply: number) => (nodes.length > ply + 1 && book!.at(nodes[ply + 1]).note) || describe(line[ply], line[ply - 1]);

function put(...parts: (string | [string, string])[]) {
  say.replaceChildren(...parts.map((p) => {
    const el = document.createElement("p");
    if (typeof p === "string") el.textContent = p;
    else { el.className = p[0]; el.textContent = p[1]; }
    return el;
  }));
}
function moveNote(ply: number, lead = "") {
  const p = document.createElement("p"), b = document.createElement("span");
  b.className = "san";
  b.textContent = `${lead}${plyLabel(ply)}${line[ply].san}  `;
  p.append(b, why(ply));
  return p;
}

// ---- watch
function show(ply: number, animate = true) {
  at = Math.max(0, Math.min(line.length, ply));
  board.set(fens[at], animate);
  const last = line[at - 1];
  board.mark(last ? { from: [last.from], to: [last.to] } : {});
  board.arrow();
  root.querySelectorAll<HTMLElement>("[data-ply]").forEach((b) => {
    const on = +b.dataset.ply! === at;
    if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    if (on) { const s = $("score"); s.scrollTop = Math.max(0, b.offsetTop - s.offsetTop - s.clientHeight / 2); }
  });
  $<HTMLButtonElement>("start").disabled = $<HTMLButtonElement>("back").disabled = at === 0;
  $<HTMLButtonElement>("end").disabled = $<HTMLButtonElement>("forward").disabled = at === line.length;
  $("learn-now").hidden = at < line.length;
  if (mode === "watch") {
    if (at) say.replaceChildren(moveNote(at - 1));
    else put("Press play to watch it, or step through one move at a time. Every move comes with a reason.");
  }
}
function stop() {
  clearTimeout(timer);
  timer = 0;
  $("play").querySelector("span")!.textContent = at && at === line.length ? "Replay" : "Play";
  $("play").querySelector("path")!.setAttribute("d", "M5 3l13 8-13 8z");
}
function tick() {
  if (at >= line.length) return stop();
  show(at + 1);
  if (at >= line.length) return stop();
  timer = window.setTimeout(tick, pause());
}
const go = (ply: number) => { stop(); show(ply); stop(); };

// ---- learn
function begin(next: "follow" | "recall") {
  clearTimeout(timer);
  stage = next;
  misses = 0;
  missed.clear();
  runner = accountId();
  board.flip(side === "b");
  root.querySelectorAll<HTMLElement>("[data-as]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.as === side)));
  show(0, true);
  steps();
  turn();
}
function steps() {
  $("step-no").textContent = stage === "done" ? "Done." : stage === "follow" ? "Step 1 of 2: follow along." : "Step 2 of 2: from memory.";
  $("step-does").textContent = stage === "done" ? "Go again, or pick another line." : stage === "follow" ? "We show each move and why. You play it." : "Same moves, no arrows. We play the other side.";
  tally();
  $("hint").hidden = stage !== "recall";
  const cta = $("go");
  cta.hidden = stage === "recall";
  cta.textContent = stage === "follow" ? "Skip to memory" : "Go again from memory";
  cta.classList.toggle("primary", stage === "done");
  $("again").textContent = stage === "done" ? "Follow along again" : "Start again";
}
let waits: Promise<void> | null = null;
function turn() {
  steps();
  tries = 0;
  shown = false;
  if (at >= line.length) return finish();
  const m = line[at], before = at ? moveNote(at - 1) : null;
  if (m.color !== side) {
    // Nobody's watching yet, so the first move waits.
    if (unseen) { waits ??= unseen.then(() => { waits = null; turn(); }); return; }
    if (before) say.replaceChildren(before);
    else put("White moves first.");
    clearTimeout(timer);
    timer = window.setTimeout(() => { show(at + 1); turn(); }, at ? 1000 : 700);
    return;
  }
  board.refresh();
  if (stage === "follow") {
    board.arrow(m.from, m.to);
    say.replaceChildren(...(before ? [before] : []), moveNote(at, "Your move: "));
  } else {
    const p = document.createElement("p");
    p.textContent = at ? `${side === "w" ? "Black" : "White"} played ${plyLabel(at - 1)}${line[at - 1].san}. What's your move?` : "You start. What's the first move?";
    say.replaceChildren(p);
  }
}
function finish() {
  if (stage === "follow") {
    stage = "done";
    steps();
    put("That's the whole line. Now play it without the arrows.");
    $("go").textContent = "Play it from memory";
    $("again").textContent = "Follow along again";
    return;
  }
  stage = "done";
  const saved = record({ slug, name: lineName() === "Main line" ? openingName : `${openingName}: ${lineName()}`, moves: line.map((m) => m.san).join("_"), side }, misses, runner);
  steps();
  put(misses ? `Done, with ${misses} ${misses === 1 ? "miss" : "misses"}. Go again while it's fresh.` : `Done. You played all ${own(side)} from memory.`,
    saved ? `Saved to your practice. We'll ask you again ${when(saved.due)}.` : "Your browser is blocking storage, so this wasn't saved.");
}
function hint() {
  if (stage !== "recall" || shown || line[at]?.color !== side) return;
  if (!tries) miss();
  shown = true;
  board.mark({ hint: [line[at].from] });
  board.arrow(line[at].from, line[at].to);
  say.replaceChildren(moveNote(at, "It's "));
  tries = Math.max(tries, 1);
  tally();
}
/** One square for each of your moves: filled once it's played, hatched if it took more than one go. */
function tally() {
  const plies = line.flatMap((m, i) => (m.color === side ? [i] : [])), done = plies.filter((i) => i < at).length, run = $("run");
  if (run.childElementCount !== plies.length) run.replaceChildren(...plies.map(() => document.createElement("li")));
  plies.forEach((ply, i) => { run.children[i].className = missed.has(ply) ? "missed" : ply < at ? "done" : ply === at ? "now" : ""; });
  $("tally").textContent = `${done} of ${plies.length} ${plies.length === 1 ? "move" : "moves"}${stage !== "follow" && misses ? `, ${misses} ${misses === 1 ? "miss" : "misses"}` : ""}`;
}

// ---- moves made on the board
function targets(from: string): string[] {
  if (mode === "reply") return other.targets(from);
  if (!fens.length) return [];
  if (mode === "learn" && (stage === "done" || line[at]?.color !== side)) return [];
  return new Chess(fens[at]).moves({ square: from as never, verbose: true }).map((m) => m.to);
}
function onMove(from: string, to: string): boolean {
  if (mode === "reply") return other.move(from, to);
  const next = line[at];
  if (next && next.from === from && next.to === to) {
    if (mode === "watch") go(at + 1);
    else { show(at + 1); turn(); }
    return true;
  }
  if (mode === "watch") {
    stop();
    const san = new Chess(fens[at]).move({ from, to, promotion: "q" }).san;
    const p = document.createElement("p"), a = document.createElement("a");
    a.href = `${url("/explore/")}?m=${movesParam([...line.slice(0, at).map((m) => m.san), san])}`;
    a.textContent = `See ${plyLabel(at)}${san} in Explore`;
    p.append("That's a different line. ", a, ".");
    say.replaceChildren(p);
    return false;
  }
  if (!tries && stage === "recall") miss();
  tries++;
  board.mark({ miss: [to], ...(tries > 1 ? { hint: [next.from] } : {}) });
  const piece = PIECE[next.piece];
  const clue = next.isKingsideCastle() || next.isQueensideCastle() ? "It's time to get your king safe." : tries > 1 ? `Move the ${piece} on ${next.from}.` : `The book moves ${piece === "king" || piece === "queen" ? "the" : "a"} ${piece} here.`;
  if (stage === "follow") {
    const keep = moveNote(at, "Your move: "), bad = document.createElement("p");
    bad.className = "bad";
    bad.textContent = "Not this one. Follow the arrow.";
    say.replaceChildren(bad, keep);
  } else put(["bad", "Not this one."], clue);
  if (stage === "recall") tally();
  return false;
}

// ---- switching
function setMode(next: Mode) {
  if (next === mode) return;
  const bar = root.querySelector<HTMLElement>(".head .modes")!, under = $("board").offsetParent ? $("board") : bar;
  bar.style.marginTop = "";
  const was = under.getBoundingClientRect().top;
  stop();
  if (mode === "reply") other.leave();
  mode = next;
  root.dataset.now = mode;
  root.querySelectorAll<HTMLElement>("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  root.querySelectorAll<HTMLElement>("[data-for]").forEach((el) => { el.hidden = el.dataset.for !== mode; });
  if (mode === "learn") return begin("follow");
  board.flip(home === "b");
  if (mode === "reply") other.enter((at || select.selectedIndex === 0 ? line.slice(0, at) : line).map((m) => m.san)); else go(0);
  // The name takes one line in Try replies. Whatever room that saves stays above the buttons, so the board doesn't jump up.
  if (mode === "reply" && innerWidth < 900) {
    $("try-variation").hidden = false; // Its room is there before the book loads.
    const up = was - under.getBoundingClientRect().top;
    if (up > 0) bar.style.marginTop = `${parseFloat(getComputedStyle(bar).marginTop) + up}px`;
  }
}
// Turning the phone lays the words out afresh.
let wide = innerWidth;
addEventListener("resize", () => { if (innerWidth !== wide) { wide = innerWidth; root.querySelector<HTMLElement>(".head .modes")!.style.marginTop = ""; } });
/** On a phone the board sits above the buttons, so bring it back into view. */
function toBoard() {
  const r = $("board").getBoundingClientRect();
  if (r.top < 60 || r.top > innerHeight * 0.45) root.scrollIntoView({ block: "start" });
}

root.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  const d = b.dataset;
  if (d.mode) { setMode(d.mode as Mode); toBoard(); }
  else if (d.ply) go(+d.ply);
  else if (d.as && d.as !== side) { side = d.as as Side; begin("follow"); toBoard(); }
  else if ("play" in d) {
    if (timer) return stop();
    if (at === line.length) show(0);
    b.querySelector("span")!.textContent = "Pause";
    b.querySelector("path")!.setAttribute("d", "M5 3h4v16H5zM13 3h4v16h-4z");
    timer = window.setTimeout(tick, 350);
  }
  else if ("learnNow" in d) { setMode("learn"); toBoard(); }
  else if ("start" in d) go(0);
  else if ("back" in d) go(at - 1);
  else if ("forward" in d) go(at + 1);
  else if ("end" in d) go(line.length);
  else if ("flip" in d) board.flip();
  else if ("speed" in d) { speed = (speed + 1) % SPEEDS.length; b.textContent = `Speed: ${SPEEDS[speed][0]}`; }
  else if ("hint" in d) hint();
  else if ("go" in d) { begin("recall"); $("hint").focus({ preventScroll: true }); }
  else if ("again" in d) begin(stage === "recall" ? "recall" : "follow");
});
select.addEventListener("change", () => load(select.value.split("_")));
document.addEventListener("keydown", (e) => {
  if (mode !== "watch" || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest("input, select, .squares, .score")) return;
  if (e.key === "ArrowRight") go(at + 1);
  else if (e.key === "ArrowLeft") go(at - 1);
});

// ---- the list of named lines
document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-load]");
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  const moves = a.dataset.load!.split("_");
  // Back returns to this place in the list, with the line that was on the board.
  history.replaceState({ y: scrollY, at: a.dataset.load, line: line.map((m) => m.san) } satisfies Left, "");
  load(moves, 0, true);
  history.pushState({ line: moves } satisfies Left, "", a.href);
  toBoard();
  if (mode === "watch") $("play").click();
});
// "The story behind it" glides there. The link still does the moving, so the address, Back and the keyboard's place work as they always do.
document.querySelector('a[href="#story"]')?.addEventListener("click", () => {
  if (reducedMotion()) return;
  const page = document.documentElement, from = scrollY, over = new AbortController(), done = () => { page.style.scrollBehavior = ""; over.abort(); };
  // Back on the way down stops the glide and returns to where it began. The link itself counts as a popstate too, with the story's address.
  addEventListener("popstate", () => { if (location.hash === "#story") return; done(); const back = () => scrollTo({ top: from, behavior: "instant" }); back(); requestAnimationFrame(() => { back(); requestAnimationFrame(back); }); }, { signal: over.signal });
  page.style.scrollBehavior = "smooth";
  addEventListener("scrollend", done, { signal: over.signal });
  setTimeout(done, 1500); // Already there, or a browser that doesn't say when it's finished.
});
interface Left { y?: number; at?: string; line: string[] }
addEventListener("popstate", (e) => {
  const was = e.state as Left | null;
  if (!was?.line) return;
  // The same line is already up when all that changed is the place on the page, as with "The story behind it".
  const same = was.line.join() === line.map((m) => m.san).join();
  const named = new URLSearchParams(location.search).has("m");
  if (!same) load(was.line, 0, named);
  else if (!named && select.selectedIndex && select.value === select.options[0].value) { select.selectedIndex = 0; root.dispatchEvent(new Event("line")); }
  if (was.y === undefined) { if (!same) toBoard(); return; }
  history.replaceState({ line: was.line } satisfies Left, ""); // The place is only good for one return.
  requestAnimationFrame(() => {
    const row = document.querySelector<HTMLElement>(`[data-groups] a[data-load="${CSS.escape(was.at!)}"]`);
    for (let p: HTMLElement | null = row?.parentElement ?? null; p && p.id !== "lines"; p = p.parentElement) { if (p.classList.contains("short")) shorten(p, false); if (p instanceof HTMLDetailsElement) p.open = true; }
    scrollTo({ top: was.y, behavior: "instant" });
    row?.focus({ preventScroll: true });
    cameFrom(row);
  });
});
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-open-up]"), list = b?.parentElement!.previousElementSibling as HTMLElement | undefined;
  if (!list) return;
  const short = !list.classList.contains("short"), first = [...list.children].findIndex((x) => !(x as HTMLElement).offsetHeight);
  fold(list, () => shorten(list, short));
  if (!short) list.children[first]?.querySelector<HTMLElement>("summary, a")?.focus({ preventScroll: true });
});
/** Its button says what the next press does. */
function shorten(list: HTMLElement, short: boolean) {
  const b = list.nextElementSibling!.querySelector<HTMLElement>("[data-open-up]")!;
  b.dataset.openUp ||= b.textContent!;
  b.textContent = short ? b.dataset.openUp : "Show fewer";
  b.classList.toggle("up", !short);
  list.classList.toggle("short", short);
}
const find = document.querySelector<HTMLInputElement>("[data-find]");
find?.addEventListener("input", () => {
  const q = find.value.trim().toLowerCase().replace(/\s+/g, " ");
  let hits = 0;
  document.querySelector("[data-groups]")!.classList.toggle("finding", !!q);
  document.querySelectorAll<HTMLElement>("[data-groups] > *").forEach((g) => {
    const title = g.querySelector("summary span")?.textContent?.toLowerCase() ?? "";
    let any = false;
    g.querySelectorAll<HTMLElement>("li").forEach((li) => {
      const ok = !q || `${title} ${li.textContent!.toLowerCase()} ${li.querySelector("a")!.dataset.load!.replaceAll("_", " ").toLowerCase()}`.includes(q);
      li.hidden = !ok;
      if (ok) { any = true; hits++; }
    });
    g.hidden = !any;
    if (g instanceof HTMLDetailsElement) g.open = !!q && any;
  });
  document.querySelector("[data-found]")!.textContent = !q ? "" : hits ? `${hits} ${hits === 1 ? "line" : "lines"}` : "No line matches that. Try fewer words.";
});

// ---- start
const params = new URLSearchParams(location.search);
const asked = readMoves(params.get("m"));
if (asked.length) load(asked, asked.length, true);
if (!line.length) load(select.options[0].value.split("_"));
stop();
const as = params.get("learn");
if (params.has("try")) setMode("reply");
else if (as) { if (as === "w" || as === "b") side = as; setMode("learn"); if (params.has("recall")) begin("recall"); }
// Until it loads, moves get their computed description.
keepTrying(loadBook).then((b) => {
  book = b;
  nodes = b.walk(line.map((m) => m.san));
  if (mode === "watch" && at) say.replaceChildren(moveNote(at - 1));
  else if (mode === "learn" && stage === "follow" && line[at]?.color === side) say.replaceChildren(...(at ? [moveNote(at - 1)] : []), moveNote(at, "Your move: "));
});
