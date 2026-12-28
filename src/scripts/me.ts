import { api, arrive, dialog, file, JOB_HELP, JOBS, me, onSwitch, para, PROMISE, PROVIDERS, RANKS, signedOutHere, signInButtons, type Account, type Job, type Playing, type Provider } from "../lib/account";
import { drawDiagram } from "../lib/draw";
import { offer } from "../lib/offer";
import { all, clearAccount, isDue, sync, unsent, when } from "../lib/progress";
import { moveText, movesParam, url } from "../lib/text";
import type { Side } from "../lib/types";

interface Opening { slug: string; name: string; side: Side; jobs: Job[]; common: "main" | "side" | "rare"; main: string[] }
const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-${name}]`)!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const PROBLEMS: Record<string, string> = {
  expired: "That sign-in took too long or was started in another tab. Try again.",
  cancelled: "You didn't finish signing in. Nothing was changed.",
  failed: "The other site didn't confirm who you are. Try again in a minute.",
  busy: "Lots of people are signing in from your network. Wait a minute, then try again.",
  taken: "That sign-in already belongs to a different account here, so we left both alone.",
};
let account: Account, openings: Opening[] = [];
const find = (slug: string) => openings.find((o) => o.slug === slug);
const page = (slug: string, moves: string[] = [], learn?: Side) => url(`/openings/${slug}/`) + (moves.length || learn ? `?${[moves.length && `m=${movesParam(moves)}`, learn && `learn=${learn}`].filter(Boolean).join("&")}` : "");
const problem = (text: string) => { $("problem").textContent = text; $("problem").hidden = !text; if (text) $("problem").scrollIntoView({ block: "center" }); };
const attempt = async (work: () => Promise<void>) => { problem(""); try { await work(); } catch (e) { problem((e as Error).message); } };

// ---- playing now
function choose(job: Job, rank: 1 | 2, now?: Playing) {
  const label = el("label", "", "Opening"), select = el("select"), save = el("button", "btn primary", "Save"), out = el("button", "btn", "Take it out"), bad = para("", "bad"), buttons = el("p", "actions");
  select.append(new Option("Choose one", "", true, !now));
  const pool = openings.filter((o) => o.jobs.includes(job)).sort((a, b) => a.name.localeCompare(b.name));
  for (const [title, list] of [["Most played", pool.filter((o) => o.common === "main")], ["The rest", pool.filter((o) => o.common !== "main")]] as const) {
    const g = document.createElement("optgroup");
    g.label = title;
    g.append(...list.map((o) => new Option(o.name, o.slug, false, o.slug === now?.slug)));
    select.append(g);
  }
  select.id = label.htmlFor = "ask-opening";
  save.type = out.type = "button";
  bad.setAttribute("role", "alert");
  buttons.append(save, ...(now ? [out] : []));
  const d = dialog(`${RANKS[rank]}, ${JOBS[job].replace(/^A/, "a")}`, para(JOB_HELP[job]), label, select, bad, buttons);
  d.addEventListener("close", () => document.querySelector<HTMLElement>(`[data-slot="${job}${rank}"] button`)?.focus({ preventScroll: true }));
  const put = async (slug: string | null) => {
    save.disabled = out.disabled = true;
    try { account.playing = (await api<{ playing: Playing[] }>("PUT", "/playing", { job, rank, slug })).playing; jobs(); d.close(); }
    catch (e) { bad.textContent = (e as Error).message; save.disabled = out.disabled = false; }
  };
  save.addEventListener("click", () => { if (select.value) put(select.value); else { bad.textContent = "Choose an opening first."; select.focus(); } });
  out.addEventListener("click", () => put(null));
}
function jobs() {
  $("jobs").replaceChildren(...(Object.keys(JOBS) as Job[]).map((job) => {
    const col = el("section", "job");
    col.append(el("h3", "", JOBS[job]), para(JOB_HELP[job], "soft"));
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
      const change = el("button", "link", now ? "Change" : "Choose one");
      change.type = "button";
      change.setAttribute("aria-label", `${now ? "Change" : "Choose"} your ${RANKS[rank].toLowerCase()} opening ${JOBS[job].replace(/^A/, "a")}`);
      change.addEventListener("click", () => choose(job, rank, now));
      words.append(change);
      slot.append(words);
      col.append(slot);
    }
    return col;
  }));
}

// ---- saved
let lineNames: Map<string, string> | null = null, every = false;
const FIRST = 6;
async function saved() {
  const list = account.saved;
  if (list.some((s) => s.moves) && !lineNames) {
    const rows = await file<[string, string, string][]>("/data/lines.json").catch(() => []);
    lineNames = new Map(rows.map((r) => [r[2].replaceAll(" ", "_"), r[1]]));
  }
  $("saved-note").textContent = list.length ? "Newest first." : "Nothing yet.";
  $("more").hidden = every || list.length <= FIRST;
  $("more").textContent = `Show all ${list.length}`;
  if (!list.length) {
    const li = el("li", "none"), a = el("a", "", "Browse the openings");
    a.href = url("/openings/");
    li.append("Press Save on any opening, or on a single line inside it. ", a);
    return $("saved").replaceChildren(li);
  }
  $("saved").replaceChildren(...(every ? list : list.slice(0, FIRST)).map((s) => {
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
  $("go-practice").classList.toggle("primary", !!due);
  $("practice").textContent = !lines.length ? "Finish a line from memory and it's kept here, with the day it's next due."
    : `${lines.length} ${lines.length === 1 ? "line" : "lines"} learned. ${due ? `${due} ${due === 1 ? "is" : "are"} ready to practice now.` : `The next one is due ${when(lines[0].due)}.`}`;
}
function who() {
  const { user, providers } = account;
  greet();
  $("name-form").querySelector("input")!.value = user!.name ?? "";
  $("logins").replaceChildren(...user!.logins.map((l) => {
    const li = el("li", "", PROVIDERS[l]);
    if (user!.logins.length > 1) {
      const rm = el("button", "link", "Remove");
      rm.type = "button";
      rm.setAttribute("aria-label", `Remove ${PROVIDERS[l]} as a way to sign in`);
      rm.addEventListener("click", () => attempt(async () => { await api("DELETE", "/auth/link", { provider: l }); user!.logins = user!.logins.filter((x) => x !== l); who(); $("add").querySelector("button")?.focus(); }));
      li.append(rm);
    }
    return li;
  }));
  const more = providers.filter((p) => !user!.logins.includes(p));
  $("add").replaceChildren(...(more.length ? [para("Add another, so you can still get in if you lose one."), signInButtons(more, "/me/", add)] : []));
}
const add = (p: Provider) => attempt(async () => { location.href = (await api<{ to: string }>("POST", "/auth/link", { provider: p })).to; });

const greet = () => { $("lead").textContent = `${account.user!.name ? `Signed in as ${account.user!.name}. ` : ""}${account.playing.length ? "What you play, what's due, and what you've saved." : "Start with one opening for White. You can change it whenever you like."}`; };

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
  try { openings = await file("/data/openings.json"); } catch { problem("Some of this page didn't load, so your openings may be missing below. Reload to try again."); }
  who(); jobs(); practice();
  $("in").hidden = false;
  await saved();
  await sync().catch((e) => problem(e.message));
  practice();
  offer($("offer"), () => { practice(); onward(); });
}

$("name-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("name-form").querySelector("input")!, help = $("name-help");
  help.classList.remove("bad");
  try {
    account.user!.name = (await api<{ name: string }>("PUT", "/me/name", { name: input.value.trim() })).name;
    help.textContent = "Saved.";
    greet();
  } catch (err) { help.textContent = (err as Error).message; help.classList.add("bad"); input.focus(); }
});
/** The offer's buttons go away when used, so focus moves on to Practice. */
const onward = () => { const h = document.getElementById("practice-title")!; h.focus({ preventScroll: true }); h.scrollIntoView({ block: "center" }); };
$("more").addEventListener("click", async () => { every = true; await saved(); $("saved").querySelectorAll<HTMLElement>("a[data-peek]")[FIRST]?.focus(); });
function leave() { clearAccount(account.user!.id); signedOutHere(); location.href = url("/me/"); }
const signOut = () => attempt(async () => { await api("POST", "/signout"); leave(); });
$("signout").addEventListener("click", async () => {
  await sync().catch(() => {});
  const n = unsent(account.user!.id).length;
  if (!n) return signOut();
  const go = el("button", "btn", "Sign out anyway");
  go.type = "button";
  const d = dialog("Some practice hasn't been saved", para(`${n === 1 ? "One line hasn't" : `${n} lines haven't`} reached your account yet. Signing out now loses ${n === 1 ? "it" : "them"}.`), go);
  go.addEventListener("click", () => { d.close(); signOut(); });
  const stay = d.querySelector<HTMLElement>(":scope > .link")!;
  stay.textContent = "Stay signed in";
  stay.focus();
});
$("delete").addEventListener("click", () => {
  const b = el("button", "btn primary", "Delete everything"), bad = para("", "bad");
  b.type = "button";
  bad.setAttribute("role", "alert");
  b.addEventListener("click", async () => { b.disabled = true; try { await api("DELETE", "/me"); leave(); } catch (e) { bad.textContent = (e as Error).message; b.disabled = false; } });
  const no = dialog("Delete your account?", para("This removes your username, what you play, your saved openings and your practice. It can't be undone."), b, bad).querySelector<HTMLElement>(":scope > .link")!;
  no.textContent = "Keep my account";
  no.focus();
});
start();
onSwitch(() => location.reload());
// Going Back after signing out mustn't show the old page.
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
