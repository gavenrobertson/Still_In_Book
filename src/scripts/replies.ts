// "Try replies" on an opening page: pick a move for the other side, and the board shows how this opening's side answers. The name follows.
// It always says White or Black, never "you", because the visitor picks moves for the side the opening isn't for.
import { Chess, type Move } from "chess.js";
import type { Board } from "../lib/board";
import type { Book } from "../lib/book";
import { keepTrying } from "../lib/again";
import { describe, PIECE } from "../lib/describe";
import { reducedMotion } from "../lib/motion";
import { moveText, plyLabel, splitName, url } from "../lib/text";
import type { Side } from "../lib/types";

const SHOWN = 6;
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const SIDE = { w: "White", b: "Black" } as const;
const or = (a: string[]) => (a.length < 2 ? a[0] : `${a.slice(0, -1).join(", ")} or ${a.at(-1)}`);

/** `mine` is the side the opening is for. The visitor plays the other one. */
export function replies(root: HTMLElement, board: Board, { slug, mine, main, from, plan: its }: { slug: string; mine: Side; main: string[]; from: number; plan: string }) {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  // Written for whoever plays the opening. Where it says "you" it would mean the wrong side here.
  const plan = /\byou/i.test(its) ? "" : `${SIDE[mine]}'s plan: ${its}`;
  const them: Side = mine === "w" ? "b" : "w", game = new Chess(), title = $("title"), own = title.textContent!;
  let book: Book | null = null, ids: (number | null)[] = [0], timer = 0, on = false, all = false, coding = false, asked = false, failed = false, fresh = true, home: string[] = [], quiet = false, rest = "";
  addEventListener("pointerdown", (e) => { rest = `${e.clientX},${e.clientY}`; }, { passive: true });

  const here = () => ids.at(-1) ?? null;
  const theirs = () => game.turn() === them;
  /** The answer is on its way, so nothing can be picked. */
  const waiting = () => !!book && !theirs() && here() !== null && !!answer(here()!);
  /** The moves to choose from: the ones with an answer first. */
  const choices = (id: number) => [...book!.moves(id)].sort((a, b) => +!book!.moves(a[1]).size - +!book!.moves(b[1]).size);
  function locate() {
    ids = [0];
    if (!book) return;
    for (const m of game.history({ verbose: true })) { const was = here(); ids.push((was !== null ? book.moves(was).get(m.san) : undefined) ?? book.find(m.after) ?? null); }
    if (book.canFind || coding) return;
    // The same position can come up by another move order. Until this arrives, those just count as out of book.
    coding = true;
    book.loadCodes().then(() => { if (on && here() === null) { locate(); if (here() !== null) { draw(); respond(); } } }, () => { coding = false; });
  }
  /** What to play from a book position: this opening's own main line, then whatever stays in it, then the book's most travelled move. */
  function answer(id: number) {
    const next = [...book!.moves(id)], played = game.history();
    const own = main.length > played.length && played.every((san, i) => san === main[i]) ? next.find(([san]) => san === main[played.length]) : undefined;
    return (own ?? next.find(([, to]) => book!.at(to).slug === slug) ?? next[0])?.[0];
  }

  function play(san: string) {
    clearTimeout(timer);
    try { game.move(san); } catch { return false; }
    all = fresh = false;
    locate();
    draw();
    respond();
    return true;
  }
  /** Answers their move, if the book has an answer. */
  function respond() {
    clearTimeout(timer);
    const id = here(), san = book && !theirs() && id !== null ? answer(id) : undefined;
    if (san) timer = window.setTimeout(() => play(san), reducedMotion() ? 0 : 650);
  }
  /** This page's own opening keeps its name in the headline, even where the book files it under another. */
  function named(name: string, of: string): [string, string] {
    const [family, sub] = splitName(name);
    if (of !== slug) return [family, sub];
    // "Queen's Pawn Game: London System, with e6" on the London page is just "with e6".
    return [own, sub.split(", ").filter((x) => x !== own).join(", ")];
  }
  /** Back to the last time it was their move. */
  function back() {
    clearTimeout(timer);
    do game.undo(); while (!theirs() && game.history().length);
    if (!theirs()) return first();
    locate();
    draw();
  }
  /** Their first move of the game. */
  function first() {
    clearTimeout(timer);
    game.reset();
    fresh = true;
    if (!theirs()) game.move(main[0]);
    locate();
    draw();
  }
  /** Where the opening, or the line that was picked, begins. */
  function again() {
    clearTimeout(timer);
    game.reset();
    fresh = true;
    for (const san of home) game.move(san);
    locate();
    draw();
  }
  /** Some lines end where the book does, so it starts from the last place with something to choose. */
  function settle() {
    if (!fresh || !book) return;
    while (theirs() && game.history().length > 1 && here() !== null && !book.moves(here()!).size) { game.undo(); game.undo(); locate(); }
    home = game.history();
  }

  /** Something of theirs worth taking right now. Only what can be read off the board. */
  function loose(): string {
    if (theirs() || game.inCheck()) return "";
    let best: { m: Move; gain: number } | null = null;
    for (const m of game.moves({ verbose: true })) {
      if (!m.captured || WORTH[m.captured] < 3) continue;
      const guarded = new Chess(m.after).moves({ verbose: true }).some((r) => r.to === m.to), gain = WORTH[m.captured] - (guarded ? WORTH[m.piece] : 0);
      if (gain > 0 && (m.piece !== "k" || !guarded) && (!best || gain > best.gain)) best = { m, gain };
    }
    return best ? `Look at ${best.m.san}: it takes the ${PIECE[best.m.captured!]} on ${best.m.to}.` : "";
  }
  function para(text: string, san = "") {
    const p = document.createElement("p");
    if (san) { const b = document.createElement("span"); b.className = "san"; b.textContent = `${san}  `; p.append(b); }
    p.append(text);
    return p;
  }
  const why = (hist: Move[], i: number) => (ids[i + 1] != null && book!.at(ids[i + 1]!).note) || describe(hist[i], hist[i - 1]);

  function note(hist: Move[]) {
    const n = hist.length, last = hist.at(-1), id = here(), said = (i: number, lead = "") => para(why(hist, i), `${lead}${plyLabel(i)}${hist[i].san}`);
    if (!book) return [para(failed ? "The book didn't load. We'll keep trying." : "Opening the book…")];
    if (last && (game.isCheckmate() || game.isStalemate())) return [said(n - 1), para(game.isCheckmate() ? `That's checkmate. ${SIDE[last.color]} wins.` : "That's stalemate, so the game is a draw.")];
    if (id === null) {
      // The plan only holds while your own moves have been this opening's.
      const kept = plan && hist.every((m) => m.color !== mine || main.includes(m.san)), turn = theirs() ? "" : `Play ${SIDE[mine]}'s answer yourself. `;
      const known = ids.findLastIndex((x) => x !== null), had = [...book.moves(ids[known]!).keys()].slice(0, 3).map((m) => plyLabel(known) + m), tip = loose();
      const text = known < n - 1 ? "Still out of book." : had.length ? `That's out of book. The book has ${or(had)} here.` : "That's further than the book goes.";
      return [said(n - 1, `${SIDE[last!.color]} played `), para(`${text} ${turn}${tip ? `${tip} ` : ""}${kept}`)];
    }
    if (!last) return [para(`This is the start of the game. Pick what ${SIDE[them]} plays, and ${SIDE[mine]} answers.`)];
    if (fresh && theirs() && !book.moves(id).size) return [para(`The board is set up after ${plyLabel(n - 1)}${last.san}, and that's where the book ends. Move ${SIDE[them]} on the board to try something.`)];
    if (fresh && theirs()) return [para(`The board is set up after ${plyLabel(n - 1)}${last.san}. Pick what ${SIDE[them]} plays next, and ${SIDE[mine]} answers.`)];
    if (!theirs()) return [said(n - 1, `${SIDE[them]} played `), ...(book.moves(id).size ? [] : [para(`The book ends here. ${loose()} ${plan}`)])];
    // Their move and the answer to it, together.
    return [...(n > 1 ? [said(n - 2, `${SIDE[them]} played `)] : []), said(n - 1, `${SIDE[mine]} answers `), ...(book.moves(id).size ? [] : [para(`That's the end of this line. ${plan}`)])];
  }

  /** One question at a time: whose turn it is, and what to do about it. */
  function turn(id: number | null): [ask: string, does: string, side: Side] {
    const now = game.turn();
    if (game.isGameOver()) return ["The game is over", "Take a move back to try something else.", now];
    if (id === null) return ["Out of book", theirs() ? `The book doesn't know this position. Move ${SIDE[them]} on the board, or take it back.` : `The book has no answer here. Move ${SIDE[mine]} on the board yourself, or take it back.`, now];
    if (waiting()) return [`${SIDE[mine]} is answering`, "Watch the board.", now];
    if (!book!.moves(id).size) return ["The end of this line", "That's as far as the book goes. Play on for both sides, or take a move back.", now];
    return [`What does ${SIDE[them]} play${fresh ? "" : " next"}?`, `Pick a move here, or move a ${SIDE[them].toLowerCase()} piece on the board.`, now];
  }
  function row(san: string, text: string, press: () => void, name = "") {
    const li = document.createElement("li"), b = document.createElement("button"), mv = document.createElement("span"), label = document.createElement("span");
    b.type = "button";
    mv.className = "san";
    mv.textContent = san;
    label.textContent = text;
    if (name) { const s = document.createElement("small"); s.textContent = name; label.append(s); }
    b.append(mv, label);
    b.addEventListener("click", press);
    li.append(b);
    return li;
  }
  /** The book's moves from a position, by what each one leads to. */
  function rows(id: number, fen: string, press: (san: string) => void, { skip = "", last }: { skip?: string; last?: Move } = {}) {
    const at = book!.at(skip ? here()! : id);
    return choices(id).filter(([san]) => san !== skip).map(([san, to]) => {
      const p = book!.at(to), [family, sub] = splitName(p.name), move = new Chess(fen).move(san);
      const name = p.name === at.name ? "" : p.family === at.family && sub ? sub : sub ? `${family}: ${sub}` : family;
      const li = row(san, describe(move, last), () => { if (waiting()) return; press(san); see(); }, [name, !skip && !book!.moves(to).size && "The book ends here"].filter(Boolean).join(". "));
      if (!skip) point(li.firstElementChild as HTMLElement, move);
      return li;
    });
  }

  /** Pointing at a move shows it on the board. */
  function point(b: HTMLElement, m: Move) {
    // Not when a new list turns up under a mouse that hasn't moved, or takes the keyboard by itself: that would cover the answer.
    let up = false;
    b.addEventListener("pointermove", (e) => { if (up || waiting() || e.pointerType !== "mouse" || rest === `${e.clientX},${e.clientY}`) return; up = true; board.arrow(m.from, m.to); });
    b.addEventListener("focus", () => { if (!quiet && b.matches(":focus-visible")) board.arrow(m.from, m.to); });
    for (const type of ["pointerleave", "blur"]) b.addEventListener(type, () => { up = false; if (!waiting()) board.arrow(); });
  }
  /** The first few moves again, right under the board on phones. */
  function quick(id: number | null, ask: string) {
    const moves = id !== null && theirs() ? choices(id).map(([san]) => san) : [];
    $("try-says").textContent = moves.length ? `${SIDE[them]} plays` : game.isGameOver() ? ask : `Move ${SIDE[game.turn()]} on the board`;
    $("try-quick").replaceChildren(...moves.slice(0, 3).map((san) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = san; b.addEventListener("click", () => { if (waiting()) return; play(san); see(); }); return b; }));
  }
  /** What was pressed has gone or can't be pressed now, so the keyboard goes to the next thing to do. */
  function hold(was: Element | null, inList: boolean) {
    if (!was || was === document.body || (was.isConnected && !(was as HTMLButtonElement).disabled)) return;
    const list = $("try-moves").querySelector("button"), near = $("try-quick").querySelector("button"), seen = (b: HTMLElement | null) => b && b.offsetParent && b;
    quiet = true;
    ((inList ? seen(list) : seen(near)) || seen(list) || seen($("try-undo")) || $("try-back")).focus({ preventScroll: true });
    quiet = false;
  }

  /** The lists are below the board on small screens, so a move chosen there brings the board back into view. */
  function see() {
    const at = root.querySelector("#board")!;
    if (innerWidth < 900 && at.getBoundingClientRect().top < 0) at.scrollIntoView({ block: "start", behavior: reducedMotion() ? "instant" : "smooth" });
  }

  function draw() {
    const hist = game.history({ verbose: true }), last = hist.at(-1), id = here(), known = ids.findLast((x) => x !== null)!, was = document.activeElement, inList = $("tries").contains(was);
    board.set(game.fen());
    board.mark(last ? { from: [last.from], to: [last.to] } : {});
    board.arrow();
    $("note").replaceChildren(...note(hist));
    const least = mine === "w" ? 1 : 0;
    for (const name of ["try-back", "try-undo"]) $<HTMLButtonElement>(name).disabled = fresh || hist.length <= least;
    $<HTMLButtonElement>("try-again").disabled = game.history().join() === home.join();
    $<HTMLButtonElement>("try-first").disabled = hist.length <= least;
    $("try-line").textContent = hist.length > 8 ? `… ${moveText(hist.slice(-6).map((m) => m.san), hist.length - 6)}` : hist.length ? moveText(hist.map((m) => m.san)) : "Starting position";
    $("try-answer").textContent = `Pick a move for ${SIDE[them]}. ${SIDE[mine]} answers.`;
    if (!book) return;
    const [ask, does, side] = turn(id);
    $("try-turn").textContent = ask;
    $("try-does").textContent = does;
    $("try-king").setAttribute("class", side);
    root.classList.toggle("answering", waiting());
    const at = book.at(known), [family, variation] = named(at.name || own, at.slug), link = $<HTMLAnchorElement>("try-read");
    title.textContent = family;
    title.style.setProperty("--len", `${family.length}`);
    $("try-variation").textContent = id === null ? "Out of book. This is the last name it had." : variation || (last ? `After ${plyLabel(hist.length - 1)}${last.san}` : "The starting position");
    $("try-variation").hidden = false;
    if (id === null) $("try-answer").textContent = theirs() ? "Out of book." : `Out of book. Move ${SIDE[mine]} yourself.`;
    else if (last?.color === mine && !fresh) $("try-answer").textContent = `${SIDE[mine]} answers ${plyLabel(hist.length - 1)}${last.san}. ${SIDE[them]}'s turn.`;
    if (id !== null && family !== own && hist.length) { const p = para(`This is now the ${family.replace(/^The /, "")}.`); p.className = "phone san"; $("note").prepend(p); }
    link.hidden = !at.slug || at.slug === slug;
    link.href = url(`/openings/${at.slug}/`);
    link.textContent = `Read about the ${at.family.replace(/^The /, "")}`;

    // The old choices stay where they are until the answer is on the board.
    if (waiting()) return;
    quick(id, ask);
    // What they can do next, and what else could have been answered.
    const next = id !== null && theirs() ? rows(id, game.fen(), play, { last }) : [], before = ids.at(-2), other = !fresh && theirs() && id !== null && hist.length > 1 && before != null ? rows(before, last!.before, (san) => { clearTimeout(timer); game.undo(); play(san); }, { skip: last!.san, last: hist.at(-2) }) : [];
    const shown = all ? next : next.slice(0, SHOWN), panel = $("tries");
    if (shown.length < next.length) { const li = row("", `Show ${next.length - shown.length} more`, () => { if (waiting()) return; all = true; draw(); $("try-moves").querySelectorAll("button")[SHOWN]?.focus({ preventScroll: true }); }); li.firstElementChild!.className = "wide"; li.querySelector(".san")!.remove(); shown.push(li); }
    $<HTMLDetailsElement>("try-other").open = false;
    $("try-next").hidden = !next.length;
    $("try-moves").replaceChildren(...shown);
    $("try-other").hidden = !other.length;
    $("try-others").replaceChildren(...other.slice(0, 3));
    // It keeps the most room it has needed, so what's under it never moves up while someone is pressing.
    if (!all) panel.style.minHeight = `${Math.max(parseFloat(panel.style.minHeight) || 0, panel.offsetHeight)}px`;
    hold(was, inList);
  }

  $("try-back").addEventListener("click", back);
  $("try-undo").addEventListener("click", back);
  $("try-again").addEventListener("click", again);
  $("try-first").addEventListener("click", first);

  return {
    /** Starts from a position in the line on the board, or from where this opening begins. */
    enter(line: string[]) {
      on = fresh = true;
      title.style.setProperty("--len", `${own.length}`);
      all = false;
      game.reset();
      for (const san of line.length ? line : main.slice(0, from)) game.move(san);
      if (!theirs()) { const san = main[game.history().length], onMain = game.history().every((m, i) => m === main[i]); if (onMain && san) game.move(san); else game.undo(); }
      $("tries").style.minHeight = "";
      home = game.history();
      if (!theirs()) first(); else { locate(); settle(); draw(); }
      if (asked) return;
      asked = true;
      keepTrying(loadIt, () => { failed = true; if (on) draw(); }).then((b) => { book = b; if (on) { locate(); settle(); draw(); } });
    },
    leave() {
      on = false;
      clearTimeout(timer);
      root.classList.remove("answering");
      title.textContent = own;
      $("try-variation").hidden = true;
    },
    /** In book you move their side only. Out of it, the board is yours. */
    targets: (sq: string) => (book && (theirs() || here() === null || !book.moves(here()!).size) ? game.moves({ square: sq as never, verbose: true }).map((m) => m.to) : []),
    move(a: string, b: string) {
      const can = game.moves({ verbose: true }).filter((m) => m.from === a && m.to === b), known = here() !== null ? can.find((m) => book!.moves(here()!).has(m.san)) : undefined;
      return play((known ?? can.find((m) => m.promotion === "q") ?? can[0]).san);
    },
  };
}
const loadIt = () => import("../lib/book").then((m) => m.loadBook());
