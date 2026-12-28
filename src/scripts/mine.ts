// Save and "I play this" on an opening page.
import { api, arrive, askToSignIn, dialog, JOBS, me, para, recallThen, remember, signedIn, type Account, type Job, type Playing } from "../lib/account";

const root = document.querySelector<HTMLElement>("[data-opening]")!, box = root.querySelector<HTMLElement>("[data-mine]")!;
const keep = box.querySelector<HTMLButtonElement>("[data-keep]")!, claim = box.querySelector<HTMLButtonElement>("[data-claim]")!, note = box.querySelector<HTMLElement>("[data-mine-note]")!;
const select = root.querySelector<HTMLSelectElement>("[data-line]")!;
const { slug, name, side } = root.dataset as { slug: string; name: string; side: string };
const RANKS = { 1: "Primary", 2: "Secondary" } as const;
let account: Account | null = null;

/** The main line stands for the whole opening. */
const line = () => (select.selectedIndex === 0 ? "" : select.value);
const isSaved = () => !!account?.saved.some((s) => s.slug === slug && s.moves === line());
const say = (text: string) => { note.textContent = text; note.hidden = !text; };

function draw() {
  const saved = isSaved(), what = line() ? "line" : "opening";
  keep.textContent = saved ? "Saved" : `Save ${what}`;
  keep.setAttribute("aria-pressed", String(saved));
  const here = account?.playing.filter((p) => p.slug === slug) ?? [];
  claim.textContent = here.length ? "You play this" : "I play this";
  claim.classList.toggle("primary", !!here.length);
  if (here.length && !note.textContent) say(here.map((p) => `${RANKS[p.rank]} ${JOBS[p.job].replace(/^A/, "a")}`).join(" and ") + ".");
}

async function save(moves = line()) {
  if (!signedIn()) { remember({ do: "save", slug, moves }); return askToSignIn("Save this opening"); }
  keep.disabled = true;
  try {
    account ??= await me();
    if (!account.user) return askToSignIn("Save this opening");
    const on = !account.saved.some((s) => s.slug === slug && s.moves === moves);
    await api("PUT", "/saved", { slug, moves, on });
    account.saved = on ? [{ slug, moves, created: Date.now(), opening: name }, ...account.saved] : account.saved.filter((s) => s.slug !== slug || s.moves !== moves);
    say(on ? "Saved. It's on your Me page." : "Removed from your saved openings.");
  } catch (e) { say((e as Error).message); }
  finally { keep.disabled = false; draw(); }
}

async function choose() {
  if (!signedIn()) { remember({ do: "play" }); return askToSignIn("Say what you play"); }
  try { account ??= await me(); } catch (e) { return say((e as Error).message); }
  if (!account.user) return askToSignIn("Say what you play");
  const list = document.createElement("ul"), problem = para("", "bad");
  list.className = "slots";
  problem.setAttribute("role", "alert");
  const d = dialog(`Where does the ${name} go?`, para("One primary and one secondary for each. Pick a place, or pick it again to take it out."), list, problem);
  d.querySelector(":scope > .link")!.textContent = "Done";
  const fill = () => list.replaceChildren(...(side === "w" ? ["white"] : ["e4", "d4"]).flatMap((job) => ([1, 2] as const).map((rank) => {
    const there = account!.playing.find((p) => p.job === job && p.rank === rank), mine = there?.slug === slug;
    const li = document.createElement("li"), b = document.createElement("button"), t = document.createElement("strong"), s = document.createElement("span");
    b.type = "button";
    b.setAttribute("aria-pressed", String(mine));
    t.textContent = `${RANKS[rank]}, ${JOBS[job as Job].replace(/^A/, "a")}`;
    s.textContent = mine ? "It's here now" : there ? `Replaces ${there.opening}` : "Empty";
    b.append(t, s);
    b.addEventListener("click", async () => {
      list.inert = true;
      problem.textContent = "";
      try { account!.playing = (await api<{ playing: Playing[] }>("PUT", "/playing", { job, rank, slug: mine ? null : slug })).playing; fill(); say(""); draw(); }
      catch (e) { problem.textContent = (e as Error).message; }
      list.inert = false;
      list.querySelectorAll("button")[[...list.children].indexOf(li)]?.focus();
    });
    li.append(b);
    return li;
  })));
  fill();
}

keep.addEventListener("click", () => save());
claim.addEventListener("click", choose);
root.addEventListener("line", () => { say(""); draw(); });

const fresh = arrive(), then = recallThen();
if (signedIn()) {
  me().then((a) => {
    account = a;
    draw();
    // Finish what they pressed before signing in, unless it's already done.
    if (!fresh || !a.user || !then) return;
    if (then.do === "play") choose();
    else if (!a.saved.some((s) => s.slug === slug && s.moves === then.moves)) save(then.moves);
  }, () => {});
}
