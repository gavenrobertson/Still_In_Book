// The library: every filter narrows the static list in place, and the address keeps up so a view can be shared.
import { reducedMotion } from "../lib/motion";
import { moveText, movesParam, url } from "../lib/text";

const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-${name}]`)!;
const GROUPS = ["side", "first", "kind", "style", "level", "common", "eco"] as const;
type Group = (typeof GROUPS)[number];
type Item = Record<Group, string[]> & { el: HTMLElement; name: string; text: string; moves: string; n: number; i: number; order: number; codes: string[] };
type Row = [eco: string, name: string, moves: string, family: number];

const lib = $("library"), form = $<HTMLFormElement>("form"), q = $<HTMLInputElement>("q"), sort = $<HTMLSelectElement>("sort"), list = $("list");
const items: Item[] = [...list.children].map((node, order) => {
  const el = node as HTMLElement, d = el.dataset, name = el.querySelector(".name")!.textContent!;
  return {
    el, order, name, i: +d.i!, n: +d.n!, moves: d.moves!, codes: d.codes!.split(" "),
    text: plain(`${name} ${d.aka}`),
    ...(Object.fromEntries(GROUPS.map((g) => [g, d[g]!.split(" ")])) as Record<Group, string[]>),
  };
});
const byIndex = [...items].sort((a, b) => a.i - b.i);
const boxes = [...form.querySelectorAll<HTMLInputElement>("input")];
let view: "openings" | "lines" = "openings";
let page = 1;
let rows: Row[] | null = null, wanted: Promise<void> | null = null, failed = false;

function plain(s: string) { return s.normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase(); }

// ---- what the search box means: moves, an ECO code, or words
type Query = { moves?: string; eco?: string; words?: string[] };
function read(raw: string): Query {
  const s = raw.trim();
  if (!s) return {};
  // "e4" is a move and "E4" is the start of an ECO code.
  if (/^([a-eA-E]\d\d|[A-E]\d)$/.test(s)) return { eco: s.toUpperCase() };
  const tokens = s.replace(/\d+\s*\.+/g, " ").trim().split(/\s+/);
  if (tokens[0] && tokens.every((t) => /^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?|O-O(-O)?|0-0(-0)?)[+#]?$/.test(t))) {
    return { moves: tokens.map((t) => t.replaceAll("0", "O").replace(/[+#]/g, "")).join(" ") };
  }
  return { words: plain(s).split(/\s+/) };
}
const bare = (m: string) => m.replace(/[+#]/g, "") + " ";
function hitItem(it: Item, k: Query) {
  if (k.eco) return it.codes.some((c) => c.startsWith(k.eco!));
  if (k.moves) { const m = bare(it.moves), w = k.moves + " "; return m.startsWith(w) || w.startsWith(m); }
  return !k.words || k.words.every((w) => it.text.includes(w));
}
function hitRow(r: Row, k: Query) {
  if (k.eco) return r[0].startsWith(k.eco);
  if (k.moves) return bare(r[2]).startsWith(k.moves + " ");
  if (!k.words) return true;
  const t = plain(r[1]);
  return k.words.every((w) => t.includes(w));
}

const chosen = () => Object.fromEntries(GROUPS.map((g) => [g, boxes.filter((b) => b.name === g && b.checked).map((b) => b.value)])) as Record<Group, string[]>;
const fits = (it: Item, want: Record<Group, string[]>, skip?: Group, eco?: string) =>
  GROUPS.every((g) => g === skip || !want[g].length || (g === "eco" && eco ? want.eco.includes(eco) : want[g].some((v) => it[g].includes(v))));

// ---- drawing
function update(push = true) {
  const want = chosen(), k = read(q.value), lines = view === "lines", searching = !!q.value.trim();
  lib.classList.toggle("lines-view", lines);
  document.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));

  const shown = items.filter((it) => fits(it, want) && hitItem(it, k));
  const visible = new Set(shown);
  for (const it of items) it.el.hidden = !visible.has(it);
  list.hidden = lines;
  sort.parentElement!.hidden = lines;

  if ((lines || searching) && !rows && !failed) loadRows();
  const found = rows && (lines || searching) ? rows.filter((r) => fits(byIndex[r[3]], want, undefined, r[0][0]) && hitRow(r, k)) : [];
  // The plainest name first, so "najdorf" starts with the Najdorf itself and not one of its branches.
  if (k.words) found.sort((a, b) => a[1].length - b[1].length || a[2].length - b[2].length);
  // When no opening is called that, the named lines are the real answer, so they go first.
  const linesFirst = !!k.words && !!found.length && !shown.some((it) => k.words!.every((w) => plain(it.name).includes(w)));
  if (linesFirst) list.before($("named")); else $("credit").before($("named"));

  // Counts beside each choice: what you'd get by ticking it, keeping the other groups as they are.
  const source = lines && rows ? rows.filter((r) => hitRow(r, k)) : null;
  for (const g of GROUPS) {
    const group = boxes.filter((b) => b.name === g);
    const tally = new Map<string, number>();
    const add = (v: string) => tally.set(v, (tally.get(v) ?? 0) + 1);
    if (source) for (const r of source) { const it = byIndex[r[3]]; if (fits(it, want, g, r[0][0])) (g === "eco" ? [r[0][0]] : it[g]).forEach(add); }
    else for (const it of items) if (fits(it, want, g) && hitItem(it, k)) it[g].forEach(add);
    for (const b of group) {
      const n = tally.get(b.value) ?? 0;
      b.parentElement!.querySelector("[data-n]")!.textContent = n.toLocaleString("en");
      b.disabled = !n && !b.checked;
    }
  }

  const n = lines ? found.length : shown.length;
  const noun = lines ? (n === 1 ? "line" : "lines") : n === 1 ? "opening" : "openings";
  $("count").textContent = lines && !rows ? (failed ? "The named lines didn't load. Check your connection, then try again." : "Opening the book…") : `${n.toLocaleString("en")} ${noun}${!lines && found.length ? `, ${found.length.toLocaleString("en")} ${found.length === 1 ? "line" : "lines"}` : ""}`;
  $("apply").textContent = n ? `Show ${n.toLocaleString("en")} ${noun}` : "Nothing fits. Close filters";
  const active = boxes.filter((b) => b.checked);
  $("active-count").textContent = active.length ? `${active.length} on` : "";
  chips(active);

  drawLines(found, lines, searching);
  $("empty").hidden = failed || !!shown.length && !lines || (lines && (!rows || !!found.length)) || (!lines && !!found.length) || (searching && !rows);
  if (!$("empty").hidden) suggest(k);
  if (push) save(want);
}

// ---- cards glide to their new places when a filter or the order changes ("Filter reflow" from the owner's library)
let moving: Animation[] = [];
const ghosts = new Set<Element>();
/** Not for typing: a list that moves on every letter is slower to read. */
function reflow(change: () => void) {
  if (reducedMotion() || view === "lines") return change();
  const tall = innerHeight, y = scrollY, top = (el: HTMLElement) => el.getBoundingClientRect().top;
  const was = new Map(items.filter((it) => !it.el.hidden).map((it) => [it.el, it.el.getBoundingClientRect()]));
  moving.forEach((a) => a.cancel());
  moving = [];
  ghosts.forEach((g) => g.remove());
  ghosts.clear();
  change();
  // A much shorter list can pull the page up, and then nothing is near where it was.
  if (list.hidden || Math.abs(scrollY - y) > 1) return;
  const now = items.filter((it) => !it.el.hidden).map((it) => ({ el: it.el, at: it.el.getBoundingClientRect() })).filter(({ at }) => at.bottom > 0 && at.top < tall).sort((a, b) => a.at.top - b.at.top);
  const settle = getComputedStyle(document.documentElement).getPropertyValue("--ease-settle");
  now.forEach(({ el, at }, i) => {
    const old = was.get(el), by = old ? Math.max(-tall, Math.min(tall, old.top - at.top)) : 0;
    if (old && !by) return;
    moving.push(el.animate([old ? { transform: `translateY(${by}px)` } : { opacity: 0, transform: "scale(0.9)" }, {}], { duration: 460, delay: i * 22, easing: settle, fill: "backwards" }));
  });
  // What was on screen and doesn't fit any more shrinks away where it stood.
  const from = top(list), end = list.getBoundingClientRect().bottom;
  for (const [el, at] of was) {
    if (!el.hidden || at.bottom <= 0 || at.top >= Math.min(tall, end)) continue;
    const ghost = el.cloneNode(true) as HTMLElement;
    ghost.hidden = false;
    ghost.inert = true;
    ghost.className = "ghost";
    ghost.style.top = `${at.top - from}px`;
    ghosts.add(ghost);
    list.append(ghost);
    ghost.animate([{}, { opacity: 0, transform: "scale(0.9)" }], { duration: 160, easing: "ease-in", fill: "forwards" }).finished.then(() => { ghost.remove(); ghosts.delete(ghost); }, () => {});
  }
  // Nothing on its way in or out shows past the end of the list.
  const mine = moving;
  list.classList.add("moving");
  Promise.allSettled(mine.map((a) => a.finished)).then(() => { if (moving === mine) list.classList.remove("moving"); });
}

// ---- "Did you mean": the closest word the book knows, for names that are hard to spell
let vocab: string[] | null = null;
function suggest(k: Query) {
  vocab ??= [...new Set([...items.map((i) => i.text), ...(rows ?? []).map((r) => plain(r[1]))].join(" ").split(/[\s:,]+/).filter((w) => w.length > 3))];
  const fixed = (k.words ?? []).map((w) => {
    if (w.length < 4 || vocab!.some((v) => v.includes(w))) return w;
    let best = w, dist = w.length > 6 ? 3 : 2;
    for (const v of vocab!) if (Math.abs(v.length - w.length) < dist) { const d = distance(w, v); if (d < dist) { dist = d; best = v; } }
    return best;
  }).join(" ");
  const useful = !!k.words && fixed !== k.words.join(" ");
  $("mean").hidden = !useful;
  $("suggest").textContent = fixed;
}
function distance(a: string, b: string) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j ? Math.min(up + 1, next[j - 1] + 1, row[j - 1] + +(a[i - 1] !== b[j - 1])) : i], []);
  return row[b.length];
}

function drawLines(found: Row[], lines: boolean, searching: boolean) {
  const box = $("named"), more = $<HTMLButtonElement>("more");
  const size = lines ? page * 100 : 8;
  box.hidden = !(lines || searching) || (!found.length && !failed);
  if (box.hidden) return;
  $("named-title").textContent = failed ? "The named lines didn't load. Check your connection and reload." : `${found.length.toLocaleString("en")} named ${found.length === 1 ? "line matches" : "lines match"}`;
  $("lines").hidden = failed;
  $("lines").replaceChildren(...found.slice(0, size).map(([eco, name, moves, fam]) => {
    const li = document.createElement("li"), a = document.createElement("a");
    a.href = `${byIndex[fam].el.querySelector("a")!.getAttribute("href")}?m=${movesParam(moves.split(" "))}`;
    a.dataset.peek = moves.replaceAll(" ", "_");
    a.dataset.peekSide = byIndex[fam].side[0];
    for (const [cls, text] of [["eco", eco], ["who", name], ["san", moveText(moves.split(" "))]]) {
      const s = document.createElement("span");
      s.className = cls;
      s.textContent = text;
      a.append(s);
    }
    li.append(a);
    return li;
  }));
  document.dispatchEvent(new Event("rows"));
  more.hidden = found.length <= size;
  more.textContent = lines ? `Show ${Math.min(100, found.length - size)} more` : `See all ${found.length.toLocaleString("en")} lines`;
}

function chips(active: HTMLInputElement[]) {
  const box = $("chips");
  box.hidden = !active.length;
  const cross = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>`;
  box.replaceChildren(...active.map((b) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const text = b.parentElement!.querySelector("span")!.firstChild!.textContent!;
    btn.textContent = b.name === "eco" ? `ECO ${text}` : text;
    btn.insertAdjacentHTML("beforeend", cross);
    btn.setAttribute("aria-label", `Remove filter: ${text}`);
    btn.addEventListener("click", () => { b.checked = false; page = 1; reflow(update); (box.querySelector("button") ?? q).focus({ preventScroll: true }); });
    return btn;
  }));
  if (active.length > 1) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "all";
    btn.textContent = "Clear all";
    btn.addEventListener("click", () => { boxes.forEach((b) => { b.checked = false; }); page = 1; reflow(update); q.focus({ preventScroll: true }); });
    box.append(btn);
  }
}

function arrange() {
  const by: Record<string, (a: Item, b: Item) => number> = {
    common: (a, b) => a.order - b.order,
    easy: (a, b) => +a.level[0] - +b.level[0] || a.order - b.order,
    az: (a, b) => a.name.localeCompare(b.name),
    lines: (a, b) => b.n - a.n,
  };
  list.append(...[...items].sort(by[sort.value] ?? by.common).map((i) => i.el));
}

function loadRows() {
  wanted ??= fetch(url("/data/lines.json"))
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((data: Row[]) => { rows = data; })
    .catch(() => { failed = true; })
    .then(() => update(false));
}

const retry = () => { if (failed) { failed = false; wanted = null; } };
addEventListener("online", () => { if (failed) { retry(); update(false); } });

// ---- address bar
function save(want: Record<Group, string[]>) {
  const p = new URLSearchParams();
  if (q.value.trim()) p.set("q", q.value.trim());
  for (const g of GROUPS) if (want[g].length) p.set(g, want[g].join(","));
  if (view === "lines") p.set("view", "lines");
  if (sort.value !== "common") p.set("sort", sort.value);
  const s = p.toString().replaceAll("%2C", ",");
  history.replaceState(null, "", s ? `?${s}` : location.pathname);
}
function restore() {
  const p = new URLSearchParams(location.search);
  q.value = p.get("q") ?? "";
  view = p.get("view") === "lines" ? "lines" : "openings";
  if (p.get("sort")) sort.value = p.get("sort")!;
  if (!sort.value) sort.value = "common";
  for (const b of boxes) b.checked = p.getAll(b.name).join(",").split(",").includes(b.value);
}

let wait = 0;
q.addEventListener("input", () => { clearTimeout(wait); wait = window.setTimeout(() => { page = 1; retry(); update(); }, 120); });
form.addEventListener("change", () => { page = 1; reflow(update); });
form.addEventListener("submit", (e) => e.preventDefault());
sort.addEventListener("change", () => reflow(() => { arrange(); update(); }));
document.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => b.addEventListener("click", () => { view = b.dataset.view as typeof view; page = 1; retry(); update(); }));
document.querySelectorAll<HTMLElement>("[data-try]").forEach((b) => b.addEventListener("click", () => { q.value = b.dataset.try!; page = 1; update(); }));
$("more").addEventListener("click", () => { if (view === "lines") page++; else { view = "lines"; page = 1; lib.scrollIntoView(); } update(); });
$("clear").addEventListener("click", () => { q.value = ""; boxes.forEach((b) => { b.checked = false; }); page = 1; reflow(update); });

$("suggest").addEventListener("click", () => { q.value = $("suggest").textContent!; page = 1; update(); q.focus({ preventScroll: true }); });

const filters = $<HTMLDetailsElement>("filters"), wide = matchMedia("(min-width: 1000px)");
const fit = () => { filters.open = wide.matches; };
wide.addEventListener("change", fit);
fit();
filters.addEventListener("toggle", () => { if (filters.open && !wide.matches && filters.getBoundingClientRect().top < 64) filters.parentElement!.scrollIntoView(); });
$("apply").addEventListener("click", () => { filters.open = false; lib.scrollIntoView(); filters.querySelector("summary")!.focus({ preventScroll: true }); });
restore();
arrange();
update(false);
