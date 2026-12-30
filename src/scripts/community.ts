import { DATA } from "../lib/data";
import { api, file, JOBS, me, onSwitch, signedIn, type Account, type Job } from "../lib/account";
import { button, el, fit, openingPage, playerPage, ratingText, type Opening, type Player } from "../lib/players";
import { drawDiagram } from "../lib/draw";
import { url } from "../lib/text";

interface Page { total: number; more: boolean; players: Player[] }
const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-${name}]`)!;
const q = $<HTMLInputElement>("q"), rating = $<HTMLSelectElement>("rating"), list = $("people");
let opening = "", openings: Opening[] = [], mine: Account | null = null, shown: Player[] = [], turn = 0, wait = 0;
const find = (slug: string) => openings.find((o) => o.slug === slug);

function read() {
  const p = new URLSearchParams(location.search);
  q.value = p.get("q") ?? "";
  rating.value = p.get("rating") ?? "";
  if (rating.selectedIndex < 0) rating.value = "";
  opening = p.get("opening") ?? "";
}
function params() {
  const p = new URLSearchParams();
  if (q.value.trim()) p.set("q", q.value.trim());
  if (opening) p.set("opening", opening);
  if (rating.value) p.set("rating", rating.value);
  return p;
}

function row(p: Player) {
  const li = el("li"), a = el("a", "person"), words = el("span", "words"), plays = el("span", "plays");
  a.href = playerPage(p.name);
  const best = p.playing.filter((x) => x.rank === 1), first = best.find((x) => x.slug === opening) ?? best[0] ?? p.playing[0], o = first && find(first.slug);
  a.append(drawDiagram(o?.main ?? [], o?.side === "b"));
  words.append(el("span", "name", p.name));
  fit(words, p.name);
  if (p.chess) words.append(el("span", "chess", `${p.chess.name} on Chess.com`), ...(ratingText(p.chess) ? [el("span", "chess", ratingText(p.chess))] : []));
  for (const job of Object.keys(JOBS) as Job[]) {
    const x = p.playing.filter((y) => y.job === job);
    if (!x.length) continue;
    const line = el("span", "play");
    line.append(el("span", "when", JOBS[job]), el("span", "what", x.map((y) => y.opening).join(", ")));
    plays.append(line);
  }
  if (!plays.children.length) plays.append(el("span", "soft", "Hasn't said what they play yet."));
  const own = p.name === mine?.user?.name, both = own ? [] : [...new Set(p.playing.filter((x) => mine?.playing.some((y) => y.slug === x.slug)).map((x) => x.opening))];
  if (own) words.append(el("span", "both", "This is you"));
  else if (both.length) words.append(el("span", "both", `You both play the ${both[0].replace(/^The /, "")}${both.length > 1 ? ` and ${both.length - 1} more` : ""}`));
  // Read out as the name, with the rest as a description.
  const n = words.querySelector(".name")!;
  n.id = `player-${p.name}`;
  plays.id = `plays-${p.name}`;
  a.setAttribute("aria-labelledby", n.id);
  a.setAttribute("aria-describedby", plays.id);
  a.append(words, plays);
  li.append(a);
  return li;
}
function chips() {
  const o = find(opening), box = $("chips");
  box.hidden = !opening;
  if (!opening) return;
  const link = el("a", "", `About the ${(o?.name ?? "opening").replace(/^The /, "")}`), off = button(`Plays the ${(o?.name ?? "opening").replace(/^The /, "")}`, "", () => { opening = ""; load(); q.focus(); });
  off.setAttribute("aria-label", `${off.textContent}. Remove this filter`);
  off.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>');
  link.href = openingPage(opening);
  box.replaceChildren(off, link);
}
function nobody(filtered: boolean) {
  const box = $("none"), only = opening && !q.value.trim() && !rating.value ? find(opening) : undefined;
  const words = only ? [`Nobody here plays the ${only.name.replace(/^The /, "")} yet.`, "Do you? Put it on your Me page and join the community, and the next person who looks will find you."] : filtered ? ["Nobody here fits that.", "Try a shorter name, or part of an opening's name."] : ["Nobody's here yet.", "The community starts with whoever adds themselves first. Choose a username, tick the box on your Me page, and other players can find you."];
  const row = el("p", "actions");
  if (filtered) row.append(button(only ? "See everyone" : "Clear the search", "btn", () => { q.value = ""; rating.value = ""; opening = ""; load(); q.focus(); }));
  else { const a = el("a", "btn primary", "Be the first"); a.href = url("/me/#community"); row.append(a); }
  box.replaceChildren(el("h2", "", words[0]), el("p", "", words[1]), row);
  box.hidden = false;
}

const ask = (p: URLSearchParams) => api<Page>("GET", `/community?${p}`);
/** The first page of players, asked for alongside the openings instead of after them. */
let early: { search: string; page: Promise<Page> } | null = null;
async function load(from = 0) {
  const now = ++turn, p = params(), search = p.toString();
  clearTimeout(wait);
  if (!from) history.replaceState(null, "", location.pathname + (search ? `?${search}` : ""));
  chips();
  if (from) p.set("from", String(from));
  let page: Page;
  const first = early?.search === p.toString() ? early.page : null;
  early = null;
  try { page = await (first ?? ask(p)); }
  catch (e) {
    if (now !== turn) return;
    $("count").textContent = (e as Error).message;
    $("join").hidden = false;
    if (!from) { shown = []; list.replaceChildren(); $("none").hidden = true; }
    $("more").textContent = "Try again";
    $("foot").hidden = false;
    return;
  }
  if (now !== turn) return;
  shown = from ? [...shown, ...page.players] : page.players;
  $("count").textContent = page.total ? `${page.total} ${page.total === 1 ? "player" : "players"}` : "No players";
  if (from) { const next = page.players.map(row); list.append(...next); next[0]?.querySelector("a")?.focus(); }
  else list.replaceChildren(...shown.map(row));
  $("more").textContent = "Show more";
  $("foot").hidden = !page.more;
  $("none").hidden = true;
  $("join").hidden = (!page.total && !opening) || !!mine?.user?.listed;
  if (!page.total) nobody(!!search);
}

const soon = () => { clearTimeout(wait); wait = window.setTimeout(load, 300); };
q.addEventListener("input", soon);
rating.addEventListener("change", () => load());
$("search").addEventListener("submit", (e) => { e.preventDefault(); load(); });
document.querySelectorAll<HTMLElement>("[data-try]").forEach((b) => b.addEventListener("click", () => { q.value = b.dataset.try!; load(); }));
$("more").addEventListener("click", () => load(shown.length));

read();
early = { search: params().toString(), page: ask(params()) };
early.page.catch(() => { /* load() says so. */ });
// The openings give each row its board, and what you play marks the ones you share. The list still works without either.
Promise.all([
  file<Opening[]>(DATA.openings).then((o) => { openings = o; }, () => {}),
  signedIn() ? me().then((a) => { mine = a; }, () => {}) : null,
]).then(() => {
  // A mistyped or outdated link shows everyone.
  if (openings.length && !find(opening)) opening = "";
  load();
});
onSwitch(() => location.reload());
