// "Try replies" on an opening page: you move the other side, the opening's name follows, and the board shows how to answer.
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
export function replies(root: HTMLElement, board: Board, { slug, mine, main, from, plan }: { slug: string; mine: Side; main: string[]; from: number; plan: string }) {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const them: Side = mine === "w" ? "b" : "w", game = new Chess(), title = $("title"), own = title.textContent!;
  let book: Book | null = null, ids: (number | null)[] = [0], timer = 0, on = false, all = false, coding = false, asked = false, failed = false;

  const here = () => ids.at(-1) ?? null;
  const theirs = () => game.turn() === them;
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
    all = false;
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
    if (!theirs()) game.move(main[0]);
    locate();
    draw();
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
      const kept = hist.every((m) => m.color !== mine || main.includes(m.san)), turn = theirs() ? "" : `Your move: play ${SIDE[mine]}'s answer yourself. `;
      const known = ids.findLastIndex((x) => x !== null), had = [...book.moves(ids[known]!).keys()].slice(0, 3).map((m) => plyLabel(known) + m), tip = loose();
      const text = hist[known].color === mine ? `That's your own idea: the book has ${or(had) ?? "nothing"} here.` : had.length ? `That's out of book. It had ${or(had)}.` : "That's further than the book goes.";
      return [para(text), para(`${turn}${tip ? `${tip} ` : ""}${kept ? `${tip ? "Otherwise your" : "Your"} plan hasn't changed. ${plan}` : ""}`)];
    }
    if (!last || (n === 1 && last.color === mine)) return [para(`Play any move for ${SIDE[them]}. We'll show how ${SIDE[mine]} answers, and why.`)];
    if (!theirs()) return [said(n - 1), ...(book.moves(id).size ? [] : [para(`The book stops here. ${loose()} ${plan}`)])];
    // Their move and the answer to it, together.
    return [...(n > 1 ? [said(n - 2)] : []), said(n - 1, "You answer "), ...(book.moves(id).size ? [] : [para(`That's the end of this line. ${plan}`)])];
  }

  function row(san: string, text: string, press: () => void) {
    const li = document.createElement("li"), b = document.createElement("button"), mv = document.createElement("span"), label = document.createElement("span");
    b.type = "button";
    mv.className = "san";
    mv.textContent = san;
    label.textContent = text;
    b.append(mv, label);
    b.addEventListener("click", press);
    li.append(b);
    return li;
  }
  /** The book's moves from a position, by what each one leads to. */
  function rows(id: number, fen: string, press: (san: string) => void, { skip = "", last }: { skip?: string; last?: Move } = {}) {
    const at = book!.at(skip ? here()! : id);
    return [...book!.moves(id)].filter(([san]) => san !== skip).map(([san, to]) => {
      const p = book!.at(to), [family, sub] = splitName(p.name);
      return row(san, p.name === at.name ? p.note || describe(new Chess(fen).move(san), last) : p.family === at.family && sub ? sub : sub ? `${family}: ${sub}` : family, () => { press(san); see(); });
    });
  }

  /** The lists are below the board on small screens, so a move chosen there brings the board back into view. */
  function see() {
    const at = root.querySelector("#board")!;
    if (innerWidth < 900 && at.getBoundingClientRect().top < 0) at.scrollIntoView({ block: "start", behavior: reducedMotion() ? "instant" : "smooth" });
  }

  function draw() {
    const hist = game.history({ verbose: true }), last = hist.at(-1), id = here(), known = ids.findLast((x) => x !== null)!;
    board.set(game.fen());
    board.mark(last ? { from: [last.from], to: [last.to] } : {});
    board.arrow();
    $("note").replaceChildren(...note(hist));
    $<HTMLButtonElement>("try-back").disabled = $<HTMLButtonElement>("try-first").disabled = hist.length <= (mine === "w" ? 1 : 0);
    $("try-line").textContent = hist.length > 8 ? `… ${moveText(hist.slice(-6).map((m) => m.san), hist.length - 6)}` : hist.length ? moveText(hist.map((m) => m.san)) : "Starting position";
    $("try-answer").textContent = `You move ${SIDE[them]}. The board shows how to answer.`;
    if (!book) return;
    const at = book.at(known), [family, variation] = named(at.name || own, at.slug), link = $<HTMLAnchorElement>("try-read");
    title.textContent = family;
    title.style.setProperty("--len", `${family.length}`);
    $("try-variation").textContent = id === null ? "Out of book. This is the last name it had." : variation;
    $("try-variation").hidden = false;
    if (id === null) $("try-answer").textContent = theirs() ? "Out of book." : `Out of book. Your move: play ${SIDE[mine]}.`;
    else if (last?.color === mine && hist.length > 1) $("try-answer").textContent = `You answer ${plyLabel(hist.length - 1)}${last.san}. ${variation || `Now move ${SIDE[them]}.`}`;
    if (id !== null && family !== own && hist.length) { const p = para(`This is now the ${family.replace(/^The /, "")}.`); p.className = "phone san"; $("note").prepend(p); }
    link.hidden = !at.slug || at.slug === slug;
    link.href = url(`/openings/${at.slug}/`);
    link.textContent = `Read about the ${at.family.replace(/^The /, "")}`;

    // What they can do next, and what else you could have done.
    const next = id !== null && theirs() ? rows(id, game.fen(), play, { last }) : [], before = ids.at(-2), other = theirs() && id !== null && hist.length > 1 && before != null ? rows(before, last!.before, (san) => { clearTimeout(timer); game.undo(); play(san); }, { skip: last!.san, last: hist.at(-2) }) : [];
    $("try-next").hidden = !next.length;
    $("try-next-title").textContent = `Book moves for ${SIDE[them]}`;
    const shown = all ? next : next.slice(0, SHOWN);
    if (shown.length < next.length) { const li = row("", `Show ${next.length - shown.length} more`, () => { all = true; draw(); $("try-moves").querySelectorAll("button")[SHOWN]?.focus({ preventScroll: true }); }); li.firstElementChild!.className = "wide"; li.querySelector(".san")!.remove(); shown.push(li); }
    // The row that was pressed is gone, so the keyboard goes to the top of the new list.
    const within = $("tries").contains(document.activeElement);
    $("try-moves").replaceChildren(...shown);
    $("try-other").hidden = !other.length;
    $("try-others").replaceChildren(...other.slice(0, 3));
    // While the board answers there's no list yet, so the panel itself holds the keyboard until there is.
    const lost = document.activeElement === $("tries") || !$("tries").contains(document.activeElement), waiting = !theirs() && id !== null && !!answer(id);
    if (within && lost) ($("try-moves").querySelector<HTMLElement>("button") ?? (waiting ? $("tries") : $("try-back"))).focus({ preventScroll: true });
  }

  $("try-back").addEventListener("click", back);
  $("try-first").addEventListener("click", first);

  return {
    /** Starts from a position in the line on the board, or from where this opening begins. */
    enter(line: string[]) {
      on = true;
      title.style.setProperty("--len", `${own.length}`);
      all = false;
      game.reset();
      for (const san of line.length ? line : main.slice(0, from)) game.move(san);
      if (!theirs()) { const san = main[game.history().length], onMain = game.history().every((m, i) => m === main[i]); if (onMain && san) game.move(san); else game.undo(); }
      if (!theirs()) first(); else { locate(); draw(); }
      if (asked) return;
      asked = true;
      keepTrying(loadIt, () => { failed = true; if (on) draw(); }).then((b) => { book = b; if (on) { locate(); draw(); } });
    },
    leave() {
      on = false;
      clearTimeout(timer);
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
