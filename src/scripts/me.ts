import { api, arrive, clearFlag, dialog, JOBS, me, para, PROMISE, PROVIDERS, signInButtons, type Account, type Job, type Playing } from "../lib/account";
import { drawDiagram } from "../lib/draw";
import { all, bringOver, clearAccount, isDue, leftBehind, sync, when } from "../lib/progress";
import { moveText, movesParam, url } from "../lib/text";
import type { Side } from "../lib/types";

interface Opening { slug: string; name: string; side: Side; first: string; common: "main" | "side" | "rare"; main: string[] }
const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-${name}]`)!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const PROBLEMS: Record<string, string> = {
  expired: "That sign-in took too long or was started in another tab. Try again.",
  cancelled: "You didn't finish signing in. Nothing was changed.",
  failed: "The other site didn't confirm who you are. Try again in a minute.",
  taken: "That sign-in already belongs to a different account here, so we left both alone.",
};
const RANKS = { 1: "Primary", 2: "Secondary" } as const;
let account: Account, openings: Opening[] = [];
const find = (slug: string) => openings.find((o) => o.slug === slug);
const page = (slug: string, moves: string[] = [], learn?: Side) => url(`/openings/${slug}/`) + (moves.length || learn ? `?${[moves.length && `m=${movesParam(moves)}`, learn && `learn=${learn}`].filter(Boolean).join("&")}` : "");
const problem = (text: string) => { $("problem").textContent = text; $("problem").hidden = !text; if (text) $("problem").scrollIntoView({ block: "center" }); };
const attempt = async (work: () => Promise<void>) => { problem(""); try { await work(); } catch (e) { problem((e as Error).message); } };

// ---- playing now
function picker(job: Job, rank: 1 | 2, now?: Playing) {
  const label = el("label", "choose"), select = el("select");
  label.append(el("span", "", now ? "Change" : "Choose one"), select);
  select.setAttribute("aria-label", `${RANKS[rank]} opening ${JOBS[job]}`);
  select.append(new Option(now ? now.opening : "Choose an opening", now?.slug ?? "", true, true));
  if (now) select.append(new Option("Take it out", "-"));
  const pool = openings.filter((o) => (o.side === "w") === (job === "white") && o.slug !== now?.slug).sort((a, b) => a.name.localeCompare(b.name));
  // The openings that really answer that first move come first.
  const suits = (o: Opening) => (job === "white" ? o.common === "main" : (o.first === "e4") === (job === "e4"));
  for (const [title, list] of [[job === "white" ? "Most played" : `${JOBS[job]}`, pool.filter(suits)], ["Everything else", pool.filter((o) => !suits(o))]] as const) {
    const g = document.createElement("optgroup");
    g.label = title;
    g.append(...list.map((o) => new Option(o.name, o.slug)));
    select.append(g);
  }
  select.addEventListener("change", () => attempt(async () => {
    select.disabled = true;
    try { account.playing = (await api<{ playing: Playing[] }>("PUT", "/playing", { job, rank, slug: select.value === "-" ? null : select.value })).playing; }
    finally { jobs(); }
    document.querySelector<HTMLElement>(`[data-slot="${job}${rank}"] select`)?.focus({ preventScroll: true });
  }));
  return label;
}
function jobs() {
  $("jobs").replaceChildren(...(Object.keys(JOBS) as Job[]).map((job) => {
    const col = el("section", "job");
    col.append(el("h3", "", JOBS[job]));
    for (const rank of [1, 2] as const) {
      const now = account.playing.find((p) => p.job === job && p.rank === rank), o = now && find(now.slug);
      const slot = el("div", `slot rank${rank}`), words = el("div");
      slot.dataset.slot = job + rank;
      if (o) {
        const pic = el("a", "pic");
        pic.href = page(o.slug);
        pic.tabIndex = -1;
        pic.setAttribute("aria-hidden", "true");
        pic.append(drawDiagram(o.main, o.side === "b"));
        slot.append(pic);
      } else slot.append(drawDiagram([], job !== "white"));
      words.append(el("p", "rank", RANKS[rank]));
      if (o) {
        const name = el("p", "slot-name"), a = el("a", "", o.name), learn = el("a", "link", "Learn it");
        a.href = page(o.slug);
        learn.href = page(o.slug, [], o.side);
        learn.setAttribute("aria-label", `Learn the ${o.name}`);
        name.append(a);
        words.append(name, learn);
      }
      words.append(picker(job, rank, now));
      slot.append(words);
      col.append(slot);
    }
    return col;
  }));
}

// ---- saved
let lineNames: Map<string, string> | null = null;
async function saved() {
  const list = account.saved;
  if (list.some((s) => s.moves) && !lineNames) {
    const rows = await fetch(url("/data/lines.json")).then((r) => r.json(), () => []) as [string, string, string][];
    lineNames = new Map(rows.map((r) => [r[2].replaceAll(" ", "_"), r[1]]));
  }
  $("saved-note").textContent = list.length ? `${list.length} ${list.length === 1 ? "opening or line" : "openings and lines"}.` : "Nothing yet.";
  if (!list.length) {
    const li = el("li", "none"), a = el("a", "", "Browse the openings");
    a.href = url("/openings/");
    li.append("Press Save on any opening, or on a single line inside it. ", a);
    return $("saved").replaceChildren(li);
  }
  $("saved").replaceChildren(...list.map((s) => {
    const o = find(s.slug), moves = s.moves ? s.moves.split("_") : o?.main ?? [];
    const li = el("li"), a = el("a"), rm = el("button", "link", "Remove"), name = (s.moves && lineNames?.get(s.moves)) || s.opening;
    a.href = page(s.slug, s.moves ? moves : []);
    a.dataset.peek = moves.join("_");
    a.dataset.peekSide = o?.side ?? "w";
    a.append(el("span", "who", name), el("span", "san", moveText(moves)));
    rm.type = "button";
    rm.setAttribute("aria-label", `Remove ${name}`);
    rm.addEventListener("click", () => attempt(async () => {
      rm.disabled = true;
      try { await api("PUT", "/saved", { slug: s.slug, moves: s.moves, on: false }); account.saved = account.saved.filter((x) => x !== s); }
      finally { await saved(); }
      ($("saved").querySelector("a") ?? $("saved-note")).focus();
    }));
    li.append(a, rm);
    return li;
  }));
  document.dispatchEvent(new Event("rows"));
}

function practice() {
  const lines = all(), due = lines.filter((l) => isDue(l)).length;
  $("practice").textContent = !lines.length ? "Finish a line from memory and it's kept here, with the day it's next due."
    : `${lines.length} ${lines.length === 1 ? "line" : "lines"} learned. ${due ? `${due} ${due === 1 ? "is" : "are"} ready to practice now.` : `The next one is due ${when(lines[0].due)}.`}`;
}
function offer() {
  const n = leftBehind().length;
  $("offer").hidden = !n;
  $("offer-title").textContent = n === 1 ? "Bring over the line you've learned?" : `Bring over the ${n} lines you've learned?`;
}
function who() {
  const { user, providers } = account;
  $("title").textContent = user!.name ?? "Your openings";
  $("name-form").querySelector("input")!.value = user!.name ?? "";
  $("logins").textContent = user!.logins.map((l) => PROVIDERS[l]).join(" and ");
  const more = providers.filter((p) => !user!.logins.includes(p));
  $("add").replaceChildren(...(more.length ? [para("Add another, so you can still get in if you lose one."), signInButtons(more, "/me/")] : []));
}

async function start() {
  const params = new URLSearchParams(location.search), said = params.get("problem");
  arrive();
  if (said) { problem(PROBLEMS[said] ?? PROBLEMS.failed); history.replaceState(null, "", location.pathname); }
  try { account = await me(); }
  catch (e) { $("out").hidden = false; return problem((e as Error).message); }
  if (!account.user) {
    $("enter").replaceChildren(signInButtons(account.providers, "/me/"), para(PROMISE, "soft"));
    $("out").hidden = false;
    return;
  }
  openings = await fetch(url("/data/openings.json")).then((r) => r.json(), () => []);
  $("lead").textContent = account.playing.length ? "What you play, what you've saved, and what's due." : "Start with one opening for White. You can change any of these whenever you like.";
  who(); jobs(); practice(); offer();
  $("in").hidden = false;
  await saved();
  sync().then(practice, () => {});
}

$("name-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("name-form").querySelector("input")!, help = $("name-help");
  help.classList.remove("bad");
  try {
    account.user!.name = (await api<{ name: string }>("PUT", "/me/name", { name: input.value.trim() })).name;
    help.textContent = "Saved.";
    $("title").textContent = account.user!.name;
  } catch (err) { help.textContent = (err as Error).message; help.classList.add("bad"); input.focus(); }
});
$("bring").addEventListener("click", () => attempt(async () => { await bringOver(); practice(); offer(); $("practice").scrollIntoView({ block: "center" }); }));
$("leave").addEventListener("click", () => { $("offer").hidden = true; });
function leave() { clearAccount(); clearFlag(); location.href = url("/me/"); }
$("signout").addEventListener("click", () => attempt(async () => { await sync().catch(() => {}); await api("POST", "/signout"); leave(); }));
$("delete").addEventListener("click", () => {
  const b = el("button", "btn primary", "Delete everything"), bad = para("", "bad");
  b.type = "button";
  bad.setAttribute("role", "alert");
  b.addEventListener("click", async () => { b.disabled = true; try { await api("DELETE", "/me"); leave(); } catch (e) { bad.textContent = (e as Error).message; b.disabled = false; } });
  dialog("Delete your account?", para("This removes your username, what you play, your saved openings and your practice. It can't be undone."), b, bad).querySelector(":scope > .link")!.textContent = "Keep my account";
});
start();
