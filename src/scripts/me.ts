import { api, arrive, dialog, file, JOB_HELP, JOBS, me, onSwitch, para, RANKS, signedOutHere, type Account, type Job, type Playing } from "../lib/account";
import { drawDiagram } from "../lib/draw";
import { offer } from "../lib/offer";
import { keyFor } from "../lib/password";
import { addGoogle, box, checkEmail, checkNew, checkThere, form, googleLink, resetForm, signInForm } from "../lib/signin";
import { all, clearAccount, isDue, sync, unsent, when } from "../lib/progress";
import { moveText, movesParam, url } from "../lib/text";
import type { Side } from "../lib/types";

interface Opening { slug: string; name: string; side: Side; jobs: Job[]; common: "main" | "side" | "rare"; main: string[] }
const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-${name}]`)!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const PROBLEMS: Record<string, string> = {
  expired: "That sign-in took too long or was started in another tab. Try again.",
  cancelled: "You didn't finish signing in. Nothing was changed.",
  failed: "Google didn't confirm who you are. Try again in a minute.",
  busy: "Lots of people are signing in from your network. Wait a minute, then try again.",
  dropped: "Your new password is saved. We took Google off this account, because this is the first time you've shown the email is yours. You can add it again below.",
  google: "Your new password is saved. Google can still open this account too. If you didn't add it, remove it below, under Ways to sign in.",
  taken: "That Google account already belongs to a different account here, so we left both alone.",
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
  const { user, google } = account;
  greet();
  $("name-form").querySelector("input")!.value = user!.name ?? "";
  const way = (name: string, detail: string, ...buttons: [text: string, label: string, press: () => void][]) => {
    const li = el("li"), words = el("span", "way", name);
    if (detail) words.append(el("span", "soft small", detail));
    li.append(words, ...buttons.map(([text, label, press]) => { const b = el("button", "link", text); b.type = "button"; b.setAttribute("aria-label", label); b.addEventListener("click", press); return b; }));
    return li;
  };
  const both = !!user!.email && user!.google;
  const dropped = () => { who(); $("add").querySelector("button")?.focus(); };
  const ways = [
    ...(user!.email ? [way("Email and password", user!.email, ["Change", "Change your email or password", password], ...(both ? [["Remove", "Remove email and password as a way to sign in", () => prove("Remove email and password?", "You'll sign in with Google from now on. Your other devices will be signed out.", "Remove it", async (current) => { await api("DELETE", "/auth/password", { current }); user!.email = null; dropped(); })] as [string, string, () => void]] : []))] : []),
    ...(user!.google ? [way("Google", "", ...(both ? [["Remove", "Remove Google as a way to sign in", () => attempt(async () => { await api("DELETE", "/auth/link"); user!.google = false; dropped(); })] as [string, string, () => void]] : []))] : []),
  ];
  $("logins").replaceChildren(...ways);
  const more: HTMLElement[] = [];
  if (!user!.email) { const b = el("button", "btn", "Add email and password"); b.type = "button"; b.addEventListener("click", () => attempt(async () => { user!.fresh = !!(await me(true)).user?.fresh; password(); })); more.push(b); }
  if (google && !user!.google) { const b = addGoogle(); b.addEventListener("click", () => prove("Add Google", "Then you'll pick your Google account.", "Go to Google", async (current) => { location.href = (await api<{ to: string }>("POST", "/auth/link", { current })).to; })); more.push(b); }
  const row = el("p", "actions");
  row.append(...more);
  $("add").replaceChildren(...(more.length ? [para("Add another way in, so you're not stuck if you lose this one."), row] : []));
}
/** Asks for the password first, so someone borrowing this device can't change how the account is opened. */
function prove(title: string, text: string, go: string, work: (current: string) => Promise<void>) {
  const now = box("prove-now", "Current password", { type: "password", autocomplete: "current-password" });
  const d = dialog(title, para(text), form([now.wrap], el("button", "btn primary", go), async () => {
    await work(await keyFor(account.user!.email!, checkThere(now.input, "Enter your current password.")));
    d.close();
  }, (m) => (m.includes("current password") ? now.input : null)));
}
function password() {
  const had = account.user!.email;
  if (!had && !account.user!.fresh) return void dialog("Add email and password", para("To keep your account safe, sign in with Google again first. Then come back here."), googleLink("/me/"));
  const email = box("change-email", "Email", { type: "email", autocomplete: "username", inputMode: "email", maxLength: 254, value: had ?? "" });
  const now = box("change-now", "Current password", { type: "password", autocomplete: "current-password" });
  const next = box("change-next", "New password", { type: "password", autocomplete: "new-password" }, had ? "10 characters or more. Leave it empty to keep the one you have." : "10 characters or more.");
  const send = el("button", "btn primary", "Save");
  const d = dialog(had ? "Change your email or password" : "Add email and password", ...(had ? [para("Your other devices will be signed out.")] : []), form([email.wrap, ...(had ? [now.wrap] : []), next.wrap], send, async () => {
    const to = checkEmail(email.input);
    if (had) checkThere(now.input, "Enter your current password.");
    const fresh = had && !next.input.value ? now.input.value : checkNew(next.input, to);
    const [key, current] = await Promise.all([keyFor(to, fresh), had ? keyFor(had, now.input.value) : undefined]);
    account.user!.email = (await api<{ email: string }>("PUT", "/auth/password", { email: to, key, current })).email;
    who();
    d.close();
    $("ways-note").textContent = had ? "Saved. Your other devices have been signed out." : "Saved. You can now sign in with your email too.";
  }, (m) => (m.includes("current password") ? now.input : /email/i.test(m) ? email.input : null)));
  d.addEventListener("close", () => $("logins").querySelector("button")?.focus({ preventScroll: true }));
}

const greet = () => { $("lead").textContent = `${account.user!.name ? `Signed in as ${account.user!.name}. ` : ""}${account.playing.length ? "What you play, what's due, and what you've saved." : "Start with one opening for White. You can change it whenever you like."}`; };

async function start() {
  const params = new URLSearchParams(location.search), said = params.get("problem");
  arrive();
  // The link from a reset email. The code leaves the address bar straight away.
  const sent = location.hash.match(/^#reset=([\w-]+)\.(.+)$/);
  if (sent) {
    history.replaceState(null, "", location.pathname);
    let email = "";
    try { email = decodeURIComponent(sent[2]); } catch { /* a broken link, which the server refuses */ }
    document.querySelector("h1")!.textContent = "Choose a new password";
    $("lead").textContent = "Then you're signed in, and everything you saved is still here.";
    return $("enter").replaceChildren(resetForm(sent[1], email, () => attempt(async () => {
      account = await me();
      const f = signInForm(account, "/me/", { mode: account.resets ? "forgot" : "in", email });
      $("enter").replaceChildren(f);
      f.querySelector("input")!.focus();
    })));
  }
  if (said) history.replaceState(null, "", location.pathname);
  const tell = () => { if (said) problem(PROBLEMS[said] ?? PROBLEMS.failed); };
  try { account = await me(); }
  catch (e) { $("out").hidden = false; return problem((e as Error).message); }
  if (!account.user) {
    $("enter").replaceChildren(signInForm(account, "/me/"));
    $("out").hidden = false;
    return tell();
  }
  try { openings = await file("/data/openings.json"); } catch { problem("Some of this page didn't load, so your openings may be missing below. Reload to try again."); }
  who(); jobs(); practice();
  $("in").hidden = false;
  tell();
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
// The same tab can already be on this page when the link from the email is opened.
addEventListener("hashchange", () => { if (location.hash.startsWith("#reset=")) location.reload(); });
onSwitch(() => location.reload());
// Going Back after signing out mustn't show the old page.
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
