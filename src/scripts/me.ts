import { DATA } from "../lib/data";
import { api, arrive, dialog, file, JOB_HELP, JOBS, me, onSwitch, para, RANKS, signedIn, signedOutHere, type Account, type Job, type Linked, type Playing } from "../lib/account";
import { display, printPage, warm } from "../lib/display";
import { fresh, inkOf, KINDS, room, type Kind, type Look } from "../lib/look";
import { recentGames, type Recent } from "../lib/games";
import { offer } from "../lib/offer";
import { keyFor } from "../lib/password";
import { live, neatChess, neatName } from "../lib/live";
import { addGoogle, box, checkEmail, checkNew, checkThere, emailBox, form, googleLink, newPassword, resetForm, signInForm } from "../lib/signin";
import { breathe } from "../lib/breathe";
import { fold } from "../lib/list";
import { reducedMotion } from "../lib/motion";
import { lap, pressed, room as makeRoom, seal, seen, working } from "../lib/press";
import { fill, mended, needs, others } from "../lib/username";
import { all, clearAccount, isDue, sync, unsent, when } from "../lib/progress";
import { button, el, fit, jobColumns, jobText, openingPage, playerPage, ratingRow, savedLink, type Opening } from "../lib/players";
import { url } from "../lib/text";

const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-${name}]`)!;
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
const problem = (text: string) => { $("problem").textContent = text; $("problem").hidden = !text; if (text) $("problem").scrollIntoView({ block: "center" }); };
document.addEventListener("unsaid", (e) => problem((e as CustomEvent<string>).detail));
/** Says what went wrong where it was pressed, or on the page if that pop-up has been closed. */
const wrongIn = (d: HTMLDialogElement, bad: HTMLElement, e: unknown) => { if (d.open) bad.textContent = (e as Error).message; else problem((e as Error).message); };
/** Draws a part of the page again and leaves the keyboard where it was in it. */
function redraw(part: HTMLElement, draw: () => void) {
  const at = [...part.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement);
  draw();
  if (at >= 0) ([...part.querySelectorAll("button")][at] ?? part.querySelector("button"))?.focus({ preventScroll: true });
}
const attempt = async (work: () => Promise<void>) => { problem(""); try { await work(); } catch (e) { problem((e as Error).message); } };

// ---- playing now
function choose(job: Job, rank: 1 | 2, now?: Playing) {
  const label = el("label", "", "Opening"), select = el("select"), save = makeRoom(el("button", "btn primary", "Save")), out = makeRoom(el("button", "btn", "Take it out")), bad = para("", "bad"), buttons = el("p", "actions");
  select.append(new Option("Choose one", "", true, !now));
  const pool = openings.filter((o) => o.jobs.includes(job)).sort((a, b) => a.name.localeCompare(b.name));
  // The likely choices come first, and an empty place starts on the best of them: something they've saved or practiced and haven't placed.
  const liked = [...new Set([...account.saved.map((s) => s.slug), ...all().map((l) => l.slug)])], placed = account.playing.filter((p) => p.job === job).map((p) => p.slug);
  const yours = pool.filter((o) => liked.includes(o.slug)), guess = now ? undefined : liked.find((s) => !placed.includes(s) && yours.some((o) => o.slug === s));
  for (const [title, list] of [["You've saved or practiced", yours], ["Most played", pool.filter((o) => o.common === "main" && !yours.includes(o))], ["The rest", pool.filter((o) => o.common !== "main" && !yours.includes(o))]] as const) {
    if (!list.length) continue;
    const g = document.createElement("optgroup");
    g.label = title;
    g.append(...list.map((o) => new Option(o.name, o.slug, false, o.slug === now?.slug)));
    select.append(g);
  }
  if (guess) select.value = guess;
  select.id = label.htmlFor = "ask-opening";
  save.type = out.type = "button";
  bad.setAttribute("role", "alert");
  bad.id = "ask-wrong";
  buttons.append(save, ...(now ? [out] : []));
  const asks = el("div", "asks");
  asks.append(label, select, bad, buttons);
  const mark = (text: string) => { bad.textContent = text; if (text) { select.setAttribute("aria-invalid", "true"); select.setAttribute("aria-describedby", bad.id); } else { select.removeAttribute("aria-invalid"); select.removeAttribute("aria-describedby"); } };
  select.addEventListener("change", () => mark(""));
  const d = dialog(`${RANKS[rank]}, ${jobText(job)}`, para(JOB_HELP[job]), breathe(asks));
  d.addEventListener("close", () => document.querySelector<HTMLElement>(`[data-slot="${job}${rank}"] button`)?.focus({ preventScroll: true }));
  const put = async (b: HTMLElement, slug: string | null) => {
    if (save.dataset.work || out.dataset.work) return;
    mark("");
    try { await pressed(b, async () => { account.playing = (await api<{ playing: Playing[] }>("PUT", "/playing", { job, rank, slug })).playing; }, () => { redraw($("jobs"), jobs); d.close(); }); }
    catch (e) { wrongIn(d, bad, e); }
  };
  save.addEventListener("click", () => { if (select.value) put(save, select.value); else { mark("Choose an opening first."); select.focus(); } });
  out.addEventListener("click", () => put(out, null));
}
function jobs() { $("jobs").replaceChildren(...jobColumns(account.playing, find, choose)); }

// ---- saved
let lineNames: Map<string, string> | null = null, every = false;
const FIRST = 6, FOLD = 240;
async function saved() {
  const list = account.saved;
  counts();
  if (list.some((s) => s.moves) && !lineNames) {
    const rows = await file<[string, string, string][]>(DATA.lines).catch(() => []);
    lineNames = new Map(rows.map((r) => [r[2].replaceAll(" ", "_"), r[1]]));
  }
  $("saved-note").textContent = list.length ? "Newest first." : "Nothing yet.";
  $("more").hidden = list.length <= FIRST;
  $("more").textContent = every ? "Show fewer" : `Show all ${list.length}`;
  $("more").classList.toggle("up", every);
  if (!list.length) {
    const li = el("li", "none"), a = el("a", "", "Browse the openings");
    a.href = url("/openings/");
    li.append("Press Save on any opening, or on a single line inside it. ", a);
    return $("saved").replaceChildren(li);
  }
  $("saved").replaceChildren(...(every ? list : list.slice(0, FIRST)).map((s) => {
    const li = el("li"), { a, name } = savedLink(s, find(s.slug), lineNames), rm = el("button", "link", "Remove");
    rm.type = "button";
    rm.setAttribute("aria-label", `Remove ${name}`);
    rm.addEventListener("click", () => attempt(async () => {
      // It goes at once and comes back if the account couldn't be told. The row folds away first, so a second press can't land on the next one's Remove.
      const at = account.saved.indexOf(s), row = () => $("saved").children[Math.min(at, $("saved").children.length - 1)];
      const told = api("PUT", "/saved", { slug: s.slug, moves: s.moves, on: false }).then(() => null, (e: Error) => e);
      account.saved = account.saved.filter((x) => x !== s);
      li.inert = true;
      li.style.overflow = "clip";
      if (reducedMotion()) li.style.opacity = "0";
      else li.animate({ height: [`${li.offsetHeight}px`, "0px"], opacity: [1, 0] }, { duration: FOLD, easing: "ease-in-out", fill: "forwards" });
      await new Promise((r) => setTimeout(r, FOLD));
      await saved();
      row()?.querySelector("a")?.focus(); // The one that took its place.
      const wrong = await told;
      if (!wrong) return;
      account.saved = [...account.saved, s].sort((a, b) => b.created - a.created);
      const here = document.activeElement === document.body || $("saved").contains(document.activeElement);
      await saved();
      if (here) row()?.querySelector<HTMLElement>("button[aria-label]")?.focus();
      throw wrong;
    }));
    li.append(a, rm);
    return li;
  }));
  document.dispatchEvent(new Event("rows"));
}

// ---- the top of the page
/** Only things that are true of this account. */
function counts() {
  const lines = all(), due = lines.filter((l) => isDue(l)).length, since = new Date(account.user!.created * 1000);
  $("counts").replaceChildren(...[...(lines.length ? [[lines.length, lines.length === 1 ? "line learned" : "lines learned"], [due, "due today"]] : []), ...(account.saved.length ? [[account.saved.length, "saved"]] : []), [since.getFullYear(), `here since ${since.toLocaleDateString("en", { month: "long" })}`]].map(([n, what]) => {
    const d = el("div");
    d.append(el("dt", "", String(what)), el("dd", "", String(n)));
    return d;
  }));
}
/** The new page color spreads out from what was pressed. Browsers that can't do that just change it. */
function wipe(from: Element, change: () => void) {
  if (reducedMotion() || !document.startViewTransition) return change();
  const at = from.getBoundingClientRect(), page = document.documentElement;
  page.style.setProperty("--wipe-x", `${at.left + at.width / 2}px`);
  page.style.setProperty("--wipe-y", `${at.top + at.height / 2}px`);
  page.classList.add("wiping");
  const mine = document.startViewTransition(change);
  wiping = mine;
  mine.ready.catch(() => {}); // Another color was picked before this one had spread.
  mine.finished.finally(() => { if (wiping === mine) page.classList.remove("wiping"); });
}
let wiping: ViewTransition | null = null;
// While it spreads, the browser hands every press to the page as a whole. So finish at once and press what's there.
addEventListener("click", (e) => {
  if (!wiping || e.target !== document.documentElement || !document.documentElement.classList.contains("wiping")) return;
  wiping.skipTransition();
  wiping.finished.finally(() => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("a, button, input, summary, label")?.click());
});
/** The board of pieces and the panel that changes it. A change shows at once and is saved a moment later. */
function dress() {
  const head = $("profile"), panel = $<HTMLFormElement>("look"), note = $("look-note");
  let kept = account.user!.look, timer = 0, sending = false, want: Look | null | undefined;
  const board = display($("display"), kept ?? fresh(), { onChange: (l) => changed(l) });
  const few = (l: Look) => Object.keys(l.set).length === 1;
  const tick = (l: Look, from?: Element) => {
    for (const k of KINDS) { const box = panel.querySelector<HTMLInputElement>(`[value="${k}"]`)!; box.checked = l.set[k] !== undefined; const last = box.checked && few(l); for (const [a, v] of [["aria-disabled", "true"], ["aria-describedby", "last-piece"]]) if (last) box.setAttribute(a, v); else box.removeAttribute(a); box.nextElementSibling!.setAttribute("class", `man in-${inkOf(k, l.paint)}`); }
    $("last").hidden = !few(l);
    const pick = (name: "paint" | "page", value: string) => { panel.querySelector<HTMLInputElement>(`[name="${name}"][value="${value}"]`)!.checked = true; };
    pick("paint", l.paint);
    const page = () => { pick("page", board.look.page); printPage(head, board.look.page); };
    if (l.page === head.dataset.page || !from) return page();
    pick("page", head.dataset.page!); // The old picture keeps the old choice until the new one reaches it.
    wipe(from, page);
  };
  const send = async (l: Look | null) => {
    clearTimeout(timer);
    timer = 0;
    want = l;
    if (sending) return;
    // One at a time, so the last choice is always the one that's kept.
    sending = true;
    let wrong: Error | null = null;
    while (want !== undefined) {
      const next: Look | null = want;
      want = undefined;
      try { await api("PUT", "/me/look", { look: next }); kept = next; wrong = null; } catch (e) { wrong = e as Error; }
    }
    sending = false;
    if (timer) return; // Something newer is about to be saved, and that will say how it went.
    note.textContent = wrong ? wrong.message : "Saved.";
    if (!wrong) note.insertAdjacentHTML("beforeend", `<svg class="drawn-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>`);
    if (wrong) { board.wear(kept ?? fresh()); tick(board.look); $<HTMLDetailsElement>("yours").open = true; }
  };
  function changed(l: Look, from?: Element) { tick(l, from); note.textContent = ""; clearTimeout(timer); timer = window.setTimeout(() => send(l), 700); }
  panel.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement, { name, value, checked } = box, l = structuredClone(board.look), label = box.closest("label")!;
    if (name === "piece") {
      if (!checked && few(l)) { box.checked = true; note.textContent = $("last").textContent; $("last").scrollIntoView({ block: "nearest" }); return; }
      label.classList.toggle("landing", checked);
      if (checked) l.set[value as Kind] = room(l); else delete l.set[value as Kind];
    }
    else if (name === "paint") l.paint = value as Look["paint"];
    else l.page = value as Look["page"];
    board.wear(l);
    changed(l, label);
    if (name === "paint") board.parade();
  });
  // On phones the board stays at the top while this is open, so "Make it yours" can't end up behind it.
  const yours = $<HTMLDetailsElement>("yours"), title = yours.querySelector("summary")!;
  yours.addEventListener("toggle", () => { if (yours.open) setTimeout(() => title.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }), reducedMotion() ? 0 : 440); });
  panel.addEventListener("submit", (e) => e.preventDefault());
  $("undress").addEventListener("click", () => { const l = fresh(); board.wear(l); tick(l, $("undress")); note.textContent = ""; send(null); });
  // Leaving straight after a change still saves it.
  document.addEventListener("visibilitychange", () => { if (document.hidden && timer) send(board.look); });
  tick(board.look);
}

function practice() {
  counts();
  const lines = all(), due = lines.filter((l) => isDue(l)).length;
  $("go-practice").classList.toggle("primary", !!due);
  $("practice").textContent = !lines.length ? "Finish a line from memory and it's kept here, with the day it's next due."
    : `${lines.length} ${lines.length === 1 ? "line" : "lines"} learned. ${due ? `${due} ${due === 1 ? "is" : "are"} ready to practice now.` : `The next one is due ${when(lines[0].due)}.`}`;
}
function who() {
  const { user, google } = account;
  greet();
  // Most people go by the same name, so that's filled in, and said ("Smart defaults" from the owner's library).
  const same = !user!.name && account.chess?.linked && !needs(account.chess.name) ? account.chess.name : "";
  nameBox.value = user!.name || same;
  if (same) nameHelp("We've filled in your Chess.com name. Change it if you'd like another.");
  fill($("name-meter"), nameBox.value, user!.name ? "yes" : "no");
  gate();
  const way = (name: string, detail: string, ...buttons: [text: string, label: string, press: (b: HTMLElement) => void][]) => {
    const li = el("li"), words = el("span", "way", name);
    if (detail) words.append(el("span", "soft small", detail));
    li.append(words, ...buttons.map(([text, label, press]) => { const b = el("button", "link", text); b.type = "button"; b.setAttribute("aria-label", label); b.addEventListener("click", () => press(b)); return b; }));
    return li;
  };
  const both = !!user!.email && user!.google;
  const dropped = () => { who(); $("add").querySelector("button")?.focus(); };
  const ways = [
    ...(user!.email ? [way("Email and password", user!.email, ["Change", "Change your email or password", password], ...(both ? [["Remove", "Remove email and password as a way to sign in", () => prove("Remove email and password?", "You'll sign in with Google from now on. Your other devices will be signed out.", "Remove it", async (current) => { await api("DELETE", "/auth/password", { current }); user!.email = null; return dropped; })] as [string, string, () => void]] : []))] : []),
    ...(user!.google ? [way("Google", "", ...(both ? [["Remove", "Remove Google as a way to sign in", (b) => attempt(() => pressed(b, () => api("DELETE", "/auth/link"), () => { user!.google = false; dropped(); }))] as [string, string, (b: HTMLElement) => void]] : []))] : []),
  ];
  $("logins").replaceChildren(...ways);
  const more: HTMLElement[] = [];
  if (!user!.email) { const b = makeRoom(el("button", "btn", "Add email and password")); b.type = "button"; b.addEventListener("click", () => attempt(async () => { if (b.dataset.work) return; const it = working(b); try { user!.fresh = !!(await me(true)).user?.fresh; } finally { await it.stop(); } password(); })); more.push(b); }
  if (google && !user!.google) { const b = addGoogle(); b.addEventListener("click", () => prove("Add Google", "Then you'll pick your Google account.", "Go to Google", async (current) => { const { to } = await api<{ to: string }>("POST", "/auth/link", { current }); return (left: boolean) => { if (left) return; location.href = to; return new Promise(() => {}); }; })); more.push(b); }
  const row = el("p", "actions");
  row.append(...more);
  $("add").replaceChildren(...(more.length ? [para("Add another way in, so you're not stuck if you lose this one."), row] : []));
}
/** Asks for the password first, so someone borrowing this device can't change how the account is opened. */
function prove(title: string, text: string, go: string, work: (current: string) => Promise<void | ((left: boolean) => unknown)>) {
  const now = box("prove-now", "Current password", { type: "password", autocomplete: "current-password" });
  const d = dialog(title, para(text), form([now.wrap], makeRoom(el("button", "btn primary", go)), async () => {
    const then = await work(await keyFor(account.user!.email!, checkThere(now.input, "Enter your current password.")));
    return () => { const left = !d.open; d.close(); return then?.(left); };
  }, (m) => (m.includes("current password") ? now.input : null)));
}
function password() {
  const had = account.user!.email;
  if (!had && !account.user!.fresh) return void dialog("Add email and password", para("To keep your account safe, sign in with Google again first. Then come back here."), googleLink("/me/"));
  const email = box("change-email", "Email", { type: "email", autocomplete: "username", inputMode: "email", maxLength: 254, value: had ?? "" });
  const now = box("change-now", "Current password", { type: "password", autocomplete: "current-password" });
  const next = box("change-next", "New password", { type: "password", autocomplete: "new-password" }, had ? "10 characters or more. Leave it empty to keep the one you have." : "10 characters or more.");
  emailBox(email);
  newPassword(next, () => email.input.value);
  const send = makeRoom(el("button", "btn primary", "Save"));
  const d = dialog(had ? "Change your email or password" : "Add email and password", ...(had ? [para("Your other devices will be signed out.")] : []), form([email.wrap, ...(had ? [now.wrap] : []), next.wrap], send, async () => {
    const to = checkEmail(email.input);
    if (had) checkThere(now.input, "Enter your current password.");
    const fresh = had && !next.input.value ? now.input.value : checkNew(next.input, to);
    const [key, current] = await Promise.all([keyFor(to, fresh), had ? keyFor(had, now.input.value) : undefined]);
    account.user!.email = (await api<{ email: string }>("PUT", "/auth/password", { email: to, key, current })).email;
    return () => {
      redraw($("logins"), who);
      d.close();
      $("ways-note").textContent = had ? "Saved. Your other devices have been signed out." : "Saved. You can now sign in with your email too.";
    };
  }, (m) => (m.includes("current password") ? now.input : /email/i.test(m) ? email.input : null)));
  d.addEventListener("close", () => $("logins").querySelector("button")?.focus({ preventScroll: true }));
}

// ---- the community
function community() {
  const { user } = account, tick = $<HTMLInputElement>("listed"), view = $<HTMLAnchorElement>("view");
  tick.checked = user!.listed;
  tick.disabled = !user!.name;
  $("listed-note").textContent = !user!.name ? "Choose a username first." : user!.barred ? "Other players reported this username, so you're hidden for now. Choose another to come back." : "";
  $("listed-note").classList.toggle("bad", user!.barred);
  view.hidden = !user!.name || !user!.listed || user!.barred;
  if (user!.name) view.href = playerPage(user!.name);
}
// While it's saving, the box stays put and keeps the keyboard, but can't be changed.
$("listed").addEventListener("click", (e) => { if ((e.currentTarget as HTMLElement).hasAttribute("aria-disabled")) e.preventDefault(); });
$("listed").addEventListener("change", async () => {
  const tick = $<HTMLInputElement>("listed"), on = tick.checked, note = $("listed-note"), since = performance.now();
  tick.setAttribute("aria-disabled", "true");
  note.classList.remove("bad");
  note.replaceChildren(lap(), "Saving");
  try { account.user!.listed = (await api<{ listed: boolean }>("PUT", "/me/listed", { on })).listed; await seen(since); community(); note.textContent = on ? "You're in the community now." : "You're private again. Nobody else can see your page."; }
  catch (e) { community(); note.textContent = (e as Error).message; note.classList.add("bad"); }
  tick.removeAttribute("aria-disabled");
});

// ---- Chess.com
const PUBLIC = "If you're in the community, everyone can see your Chess.com name and ratings.";
let looking = 0, tries = 0;
/** How far along you are ("Show progress" from the owner's library). The words above it say the same. */
const steps = (n: number) => { const p = el("p", "steps"); p.setAttribute("aria-hidden", "true"); p.append(...[1, 2].map((i) => el("i", i > n ? "" : i === n ? "met now-on" : "met"))); return p; };
/** One place shows the username box, the code to put on Chess.com, or the linked account. */
function chess(focus = false, just = false) {
  const spot = $("chess"), c = account.chess;
  clearTimeout(looking);
  if (c?.linked) {
    const words = el("p", "way"), a = el("a", "", c.name), row = el("div", "linked"), off: HTMLButtonElement = button("Unlink", "link", () => attempt(() => pressed(off, () => api("DELETE", "/chess"), () => { account.chess = null; chess(true); games(); })));
    a.href = `https://www.chess.com/member/${c.name}`;
    a.rel = "noopener noreferrer";
    words.append(a);
    const rated = el("dl", "ratings"), sure = el("p", "sure");
    rated.setAttribute("aria-label", "Chess.com ratings");
    rated.append(...ratingRow(c));
    sure.append(seal(), `${c.name} is linked. You can take the code out of your Chess.com profile now.`);
    off.setAttribute("aria-label", `Unlink ${c.name}`);
    row.append(words, off);
    spot.replaceChildren(...(just ? [sure] : []), row, rated, para(PUBLIC, "soft small"));
    if (focus) { spot.tabIndex = -1; spot.focus(); }
    return;
  }
  if (c) {
    const code = el("code", "code", c.code!), said = para("Press Check once you've saved it there.", "soft small heard"), todo = el("ol", "todo"), row = el("p", "actions");
    said.setAttribute("role", "status");
    const settings = el("a", "", "your Chess.com profile settings");
    settings.href = "https://www.chess.com/settings";
    settings.target = "_blank";
    settings.rel = "noopener noreferrer";
    const one = el("li"), two = el("li"), copy = button("Copy", "link", async () => { try { await navigator.clipboard.writeText(c.code!); copy.textContent = "Copied"; } catch { getSelection()?.selectAllChildren(code); } });
    copy.setAttribute("aria-label", "Copy the code");
    one.append("Copy this code: ", code, " ", copy);
    two.append("Open ", settings, ", paste it into Location, and save.");
    todo.append(one, two, el("li", "", "Come back and press Check. Once it's linked you can take the code out."));
    const look = async (asked: boolean) => {
      if (check.dataset.work) return;
      const it = asked ? working(check) : null;
      if (asked) { tries = 0; said.classList.remove("bad"); said.textContent = "Reading your Chess.com profile."; }
      try {
        account.chess = (await api<{ chess: Linked | null }>("POST", "/chess")).chess;
        if (account.chess?.linked) { await it?.done(); chess(asked, true); return games(); }
        said.classList.remove("bad");
        said.textContent = `Last checked at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, and it isn't there yet. Chess.com can take up to half an hour to show a change. We'll keep looking while this page is open.`;
        await it?.no();
      } catch (e) { said.classList.add("bad"); said.textContent = (e as Error).message; await it?.no(false); }
      again();
    };
    const again = () => { clearTimeout(looking); if (tries++ < 40) looking = window.setTimeout(() => (document.hidden ? again() : look(false)), 60_000); };
    const check = button("Check", "btn", () => look(true));
    const other: HTMLButtonElement = button("Use a different account", "link", () => attempt(() => pressed(other, () => api("DELETE", "/chess"), () => { account.chess = null; chess(true); })));
    row.append(check, other);
    spot.replaceChildren(para("Step 2 of 2: show it's you", "rank"), steps(2), para(`To show that ${c.name} is yours:`), todo, row, said);
    if (focus) copy.focus();
    if (account.chess === c) again();
    return;
  }
  const name = box("chess-name", "Chess.com username", { autocomplete: "off", autocapitalize: "none", spellcheck: false, maxLength: 200 });
  const f = form([name.wrap], button("Link it", "btn", () => {}), async () => {
    account.chess = (await api<{ chess: Linked | null }>("PUT", "/chess", { name: neatChess(checkThere(name.input, "Enter your Chess.com username.")) })).chess;
    return () => chess(true);
  }, () => name.input);
  f.querySelector<HTMLButtonElement>(".btn")!.type = "submit";
  name.input.addEventListener("blur", () => { name.input.value = neatChess(name.input.value); });
  spot.replaceChildren(para("Step 1 of 2: who you are there", "rank"), steps(1), para("See which openings your recent games really reached. We'll never ask for your Chess.com password.", "soft small"), para(PUBLIC, "soft small"), f);
  if (focus) name.input.focus();
}

const record = (t: { games: number; won: number; drawn: number; lost: number }) => `${t.games} ${t.games === 1 ? "game" : "games"}: won ${t.won}, drew ${t.drawn}, lost ${t.lost}`;
async function games() {
  const root = $("games"), c = account.chess;
  root.hidden = !c?.linked;
  if (!c?.linked) return;
  const note = $("games-note"), spot = $("games-list");
  note.replaceChildren(lap(), "Reading your recent games from Chess.com");
  spot.replaceChildren();
  let seen: Recent;
  try { seen = await recentGames(c.name, find); }
  catch { note.textContent = "Chess.com isn't answering right now."; return spot.replaceChildren(button("Try again", "btn", games)); }
  if (account.chess?.name !== c.name) return;
  if (!seen.total) { note.textContent = "No games on Chess.com in the last few months you played."; return; }
  note.textContent = `Your last ${seen.total} ${seen.total === 1 ? "game" : "games"} as ${c.name}, by the opening each one reached. Your opponent has a say in that too.`;
  const draw = () => spot.replaceChildren(...(Object.keys(JOBS) as Job[]).map((job) => {
    const col = el("section", "job"), list = el("ul", "tallies"), { games: n, openings: all } = seen[job], first = account.playing.find((p) => p.job === job && p.rank === 1);
    col.append(el("h3", "", JOBS[job]));
    if (!n) { col.append(para("No games.", "soft")); return col; }
    if (first) {
      const hit = all.find((t) => t.slug === first.slug)?.games ?? 0;
      col.append(para(`You chose the ${first.opening.replace(/^The /, "")}. It came up in ${hit} of your ${n === 1 ? "one game" : `${n} games`}.`, "said"));
    }
    // The other side has a say too, so only openings that are this player's to choose can be made primary.
    const offer = first ? undefined : all.find((t) => find(t.slug)?.jobs.includes(job));
    list.append(...all.slice(0, 4).map((t) => {
      const li = el("li"), a = el("a", "", t.name);
      a.href = openingPage(t.slug);
      li.append(a, el("span", "soft small", record(t)));
      if (t === offer) {
        const b: HTMLButtonElement = button("Make it your primary", "link", () => attempt(async () => { if (b.dataset.work) return; await pressed(b, async () => { account.playing = (await api<{ playing: Playing[] }>("PUT", "/playing", { job, rank: 1, slug: t.slug })).playing; }, () => { jobs(); draw(); greet(); }); $("games").querySelector("h2")!.focus({ preventScroll: true }); }));
        b.setAttribute("aria-label", `Make the ${t.name} your primary opening ${jobText(job)}`);
        li.append(b);
      }
      return li;
    }));
    col.append(list);
    return col;
  }));
  draw();
}

const greet = () => { document.querySelector("h1")!.textContent = account.user!.name || "Your openings"; fit(document.querySelector("h1")!, account.user!.name || ""); $("lead").textContent = account.playing.length ? "What you play, what's due, and what you've saved." : "Start with one opening for White. You can change it whenever you like."; };

async function start() {
  const params = new URLSearchParams(location.search), said = params.get("problem");
  arrive();
  // The link from a reset email. The code leaves the address bar straight away.
  const sent = location.hash.match(/^#reset=([\w-]+)\.(.+)$/);
  if (sent) {
    history.replaceState(null, "", location.pathname);
    let email = "";
    $("profile").classList.add("bare");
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
  // The menu's "Sign up" and "Sign in" each open their own form.
  const sign = params.get("sign");
  if (said || sign) history.replaceState(null, "", location.pathname);
  const tell = () => { if (said) problem(PROBLEMS[said] ?? PROBLEMS.failed); };
  if (signedIn()) warm().catch(() => {}); // The board tries again and draws flat pieces if it has to.
  const early = signedIn() ? file<Opening[]>(DATA.openings).catch(() => null) : null;
  try { account = await me(); }
  catch (e) { $("wait").remove(); $("out").hidden = false; $("profile").classList.add("bare"); return problem((e as Error).message); }
  if (!account.user) {
    $("wait").remove();
    const f = signInForm(account, "/me/", sign === "in" || sign === "up" ? { mode: sign === "in" ? "in" : "new" } : {});
    $("enter").replaceChildren(f);
    if (sign && !said) f.querySelector("input")!.focus({ preventScroll: matchMedia("(min-width: 900px)").matches });
    $("out").hidden = false;
    if (matchMedia("(min-width: 1000px)").matches) display($("display"), fresh());
    return tell();
  }
  try { openings = await early ?? await file(DATA.openings); } catch { problem("Some of this page didn't load, so your openings may be missing below. Reload to try again."); }
  dress(); who(); jobs(); practice(); community(); chess();
  const shaped = getComputedStyle($("wait").firstElementChild!).visibility === "visible";
  $("wait").remove();
  $("in").hidden = false;
  if (shaped) $("in").classList.add("handed");
  tell();
  await saved();
  await sync().catch((e) => problem(e.message));
  practice();
  offer($("offer"), () => { practice(); onward(); });
  games();
  // Once a day is enough for a rating.
  const c = account.chess;
  if (c?.linked && (c.checked ?? 0) < Date.now() / 1000 - 86_400) api<{ chess: Linked | null }>("POST", "/chess").then((r) => { account.chess = r.chess; chess(); }, () => {});
}

for (const part of ["name-form", "chess", "logins", "saved"]) breathe($(part));
document.querySelectorAll<HTMLElement>("[data-in] .btn, .profile .btn").forEach((b) => makeRoom(b));
breathe($("offer"), true);
const nameBox = $("name-form").querySelector("input")!, saveName = $("name-form").querySelector<HTMLElement>("button[type=submit]")!;
const nameHelp = (text: string, bad = false) => { const help = $("name-help"); help.textContent = text; help.classList.toggle("bad", bad); };
const NAME_RULES = $("name-help").textContent!;
/** Why Save name has nothing to save yet. */
const notYet = () => { const v = neatName(nameBox.value); return !v ? "Type a username first." : v === account.user!.name ? "That's your username already. Change it to save a new one." : needs(v); };
/** The button stays where the keyboard can reach it, and says what's missing if it's pressed too early. */
function gate() { if (saveName.dataset.work) return; if (notYet()) saveName.setAttribute("aria-disabled", "true"); else saveName.removeAttribute("aria-disabled"); }
live(nameBox, $("name-form"), async (name) => {
  if (name === account.user!.name) { fill($("name-meter"), name, "yes"); return {}; }
  const next = needs(name);
  if (next) { fill($("name-meter"), name, "no"); return { bad: next, fix: mended(name) }; }
  fill($("name-meter"), name, "asking");
  const free = async (n: string) => (await api<{ wrong: string }>("GET", `/me/name?try=${encodeURIComponent(n)}`)).wrong;
  try {
    const wrong = await free(name), now = neatName(nameBox.value) === name;
    if (now) fill($("name-meter"), name, wrong ? "no" : "yes");
    if (!wrong) return { ok: `${name} is free. Press Save name to take it.` };
    // Someone has it, so here's one like it that nobody does.
    if (/taken|has/i.test(wrong) && now) for (const other of others(name)) if (!(await free(other))) return { bad: wrong.replace(/ Try another\.$/, ""), fix: other };
    return { bad: wrong };
  } catch { fill($("name-meter"), name, "no"); return {}; } // Saving says so if something's wrong.
}, { tidy: neatName, soon: true });
nameBox.addEventListener("input", () => {
  const v = neatName(nameBox.value);
  nameBox.removeAttribute("aria-invalid");
  nameHelp(v && v !== nameBox.value && !needs(v) ? `We'll save it as ${v}.` : NAME_RULES);
  fill($("name-meter"), v, v && v === account.user!.name ? "yes" : "no");
  gate();
});
$("name-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = nameBox, why = notYet();
  if (saveName.dataset.work) return;
  input.value = neatName(input.value);
  input.dispatchEvent(new Event("told"));
  input.removeAttribute("aria-invalid");
  const wrong = (text: string) => { nameHelp(text, true); input.setAttribute("aria-invalid", "true"); input.focus(); };
  if (why) { if (input.value && input.value === account.user!.name) { nameHelp(why); return input.focus(); } return wrong(why); }
  nameHelp(NAME_RULES);
  try {
    await pressed(saveName, async () => {
      account.user!.name = (await api<{ name: string }>("PUT", "/me/name", { name: input.value.trim() })).name;
      account.user!.barred = false;
    }, () => {
      input.dispatchEvent(new Event("told")); // Leaving the box while it saved may have said the name is free.
      nameHelp("Saved.");
      fill($("name-meter"), account.user!.name!, "yes");
      greet();
      community();
    });
  } catch (err) { fill($("name-meter"), input.value, "no"); wrong((err as Error).message); }
  gate();
});
/** The offer's buttons go away when used, so focus moves on to Practice. */
const onward = () => { const h = document.getElementById("practice-title")!; h.focus({ preventScroll: true }); h.scrollIntoView({ block: "center" }); };
$("more").addEventListener("click", () => { every = !every; fold($("saved"), () => { void saved(); }); if (every) $("saved").querySelectorAll<HTMLElement>("a[data-peek]")[FIRST]?.focus({ preventScroll: true }); });
function leave() { clearAccount(account.user!.id); signedOutHere(); location.href = url("/me/"); return new Promise<void>(() => {}); }
const signOut = (b: HTMLElement) => attempt(() => pressed(b, () => api("POST", "/signout"), leave));
$("signout").addEventListener("click", async () => {
  const b = $("signout");
  if (b.dataset.work) return;
  problem("");
  const it = working(b);
  await sync().catch(() => {});
  const n = unsent(account.user!.id).length;
  if (!n) {
    try { await api("POST", "/signout"); } catch (e) { await it.stop(); return problem((e as Error).message); }
    await it.done();
    return leave();
  }
  await it.stop();
  const go = makeRoom(el("button", "btn", "Sign out anyway"));
  go.type = "button";
  const d = dialog("Some practice hasn't been saved", para(`${n === 1 ? "One line hasn't" : `${n} lines haven't`} reached your account yet. Signing out now loses ${n === 1 ? "it" : "them"}.`), go);
  go.addEventListener("click", async () => { await signOut(go); d.close(); });
  const stay = d.querySelector<HTMLElement>(":scope > .link")!;
  stay.textContent = "Stay signed in";
  stay.focus();
});
$("delete").addEventListener("click", () => {
  const b = makeRoom(el("button", "btn primary", "Delete everything")), bad = para("", "bad");
  b.type = "button";
  bad.setAttribute("role", "alert");
  b.addEventListener("click", async () => { bad.textContent = ""; try { await pressed(b, () => api("DELETE", "/me"), leave); } catch (e) { wrongIn(d, bad, e); } });
  const asks = el("div", "asks");
  asks.append(b, bad);
  const d = dialog("Delete your account?", para("This removes your username, what you play, your saved openings and your practice. It can't be undone."), breathe(asks)), no = d.querySelector<HTMLElement>(":scope > .link")!;
  no.textContent = "Keep my account";
  no.focus();
});
start();
// The same tab can already be on this page when the link from the email is opened.
addEventListener("hashchange", () => { if (location.hash.startsWith("#reset=")) location.reload(); });
onSwitch(() => location.reload());
// Going Back after signing out mustn't show the old page.
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
