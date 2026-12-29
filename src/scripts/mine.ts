// Save and "I play this" on an opening page.
import { api, arrive, dialog, JOB_HELP, JOBS, me, onSwitch, para, RANKS, recallThen, remember, signedIn, type Account, type Job, type Playing } from "../lib/account";
import { askToSignIn } from "../lib/signin";
import { adopt } from "../lib/progress";
import { movesParam } from "../lib/text";

const root = document.querySelector<HTMLElement>("[data-opening]")!, box = root.querySelector<HTMLElement>("[data-mine]")!;
const keep = box.querySelector<HTMLButtonElement>("[data-keep]")!, claim = box.querySelector<HTMLButtonElement>("[data-claim]")!, note = box.querySelector<HTMLElement>("[data-mine-note]")!;
const select = root.querySelector<HTMLSelectElement>("[data-line]")!;
const { slug, name } = root.dataset as { slug: string; name: string };
const places = root.dataset.jobs!.split(" ") as Job[];
/** The line a message is about, so choosing another line clears it. */
let about: string | null = null;
let account: Account | null = null;
/** Lines whose Save is on its way. A new account starts with none. */
let sending = new Set<string>();

/** The main line stands for the whole opening. */
const line = () => (select.selectedIndex === 0 ? "" : select.value);
const isSaved = () => !!account?.saved.some((s) => s.slug === slug && s.moves === line());
const say = (text: string) => { note.textContent = text; note.hidden = !text; };

function draw() {
  const saved = isSaved(), what = line() ? "line" : "opening";
  keep.textContent = saved ? "Saved" : `Save ${what}`;
  if (saved) keep.insertAdjacentHTML("beforeend", `<svg class="drawn-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>`);
  keep.setAttribute("aria-pressed", String(saved));
  const here = account?.playing.filter((p) => p.slug === slug) ?? [];
  claim.textContent = here.length ? "You play this" : "I play this";
  claim.classList.toggle("primary", !!here.length);
  if (here.length && !note.textContent) say(here.map((p) => `${RANKS[p.rank]} ${JOBS[p.job].replace(/^A/, "a")}`).join(" and ") + ".");
}

async function save(moves = line()) {
  // Coming back from signing in, the page opens on the same line.
  const ask = () => { remember({ do: "save", slug, moves }); return askToSignIn(moves ? "Save this line" : "Save this opening", location.pathname + (moves ? `?m=${movesParam(moves.split("_"))}` : "")); };
  if (!signedIn()) return ask();
  if (!account) {
    keep.disabled = true;
    try { account = await me(); } catch (e) { return say((e as Error).message); } finally { keep.disabled = false; }
  }
  if (!account.user) return ask();
  // The button answers at once and the account hears about it after. If that fails, the button goes back and says why.
  const mine = account, on = () => mine.saved.some((s) => s.slug === slug && s.moves === moves);
  const turn = (to: boolean) => { if (to !== on()) mine.saved = to ? [{ slug, moves, created: Date.now(), opening: name }, ...mine.saved] : mine.saved.filter((s) => s.slug !== slug || s.moves !== moves); };
  let told = on();
  turn(!told);
  about = moves;
  say("");
  draw();
  // Pressed again while the last change is on its way: the loop below sends whichever way it ended up.
  const busy = sending;
  if (busy.has(moves)) return;
  busy.add(moves);
  try {
    // Only ever for the account that pressed it: another tab may have signed in as someone else by now.
    while (told !== on() && account === mine) { const to = on(); await api("PUT", "/saved", { slug, moves, on: to }); told = to; }
    if (account === mine && about === moves) say(told ? "Saved. It's on your Me page." : "Removed from your saved openings.");
  } catch (e) { turn(told); if (account === mine) { about = moves; say((e as Error).message); } }
  finally { busy.delete(moves); draw(); }
}

async function choose() {
  const ask = () => { remember({ do: "play" }); return askToSignIn("Say what you play"); };
  if (!signedIn()) return ask();
  try { account ??= await me(); } catch (e) { return say((e as Error).message); }
  if (!account.user) return ask();
  const list = document.createElement("ul"), status = para("");
  list.className = "slots";
  status.setAttribute("role", "status");
  const put = async (job: Job, rank: 1 | 2, to: string | null) => {
    const was = account!.playing.find((p) => p.job === job && p.rank === rank);
    list.inert = true;
    status.className = "";
    status.textContent = "";
    try {
      account!.playing = (await api<{ playing: Playing[] }>("PUT", "/playing", { job, rank, slug: to })).playing;
      if (was && to && was.slug !== slug && was.slug !== to) {
        const back = document.createElement("button");
        back.type = "button";
        back.className = "link";
        back.textContent = "Put it back";
        back.addEventListener("click", () => put(job, rank, was.slug));
        status.append(`${was.opening} was here. `, back);
      }
      say("");
      draw();
    } catch (e) { status.className = "bad"; status.textContent = (e as Error).message; }
    fill();
    list.inert = false;
    list.querySelector<HTMLElement>(`[data-place="${job}${rank}"]`)?.focus();
  };
  const fill = () => list.replaceChildren(...places.flatMap((job) => ([1, 2] as const).map((rank) => {
    const there = account!.playing.find((p) => p.job === job && p.rank === rank), mine = there?.slug === slug;
    const li = document.createElement("li"), b = document.createElement("button"), t = document.createElement("strong"), s = document.createElement("span");
    b.type = "button";
    b.dataset.place = job + rank;
    b.setAttribute("aria-pressed", String(mine));
    t.textContent = `${RANKS[rank]}, ${JOBS[job].replace(/^A/, "a")}`;
    s.textContent = mine ? "It's here. Press to take it out" : there ? `Replaces ${there.opening}` : "Empty";
    b.append(t, s);
    b.addEventListener("click", () => put(job, rank, mine ? null : slug));
    li.append(b);
    return li;
  })));
  fill();
  const help = places.length > 1 ? "It works whatever White starts with." : places[0] === "white" ? "" : JOB_HELP[places[0]];
  dialog(`When do you play the ${name.replace(/^The /, "")}?`, para(`Primary is your first choice, secondary is your backup.${help && ` ${help}`} You'll see it on your Me page.`), list, status)
    .querySelector(":scope > .link")!.textContent = "Done";
}

keep.addEventListener("click", () => save());
claim.addEventListener("click", choose);
root.addEventListener("line", () => { if (line() !== about) { about = null; say(""); } draw(); });

draw();
const fresh = arrive(), then = recallThen();
if (fresh || signedIn()) {
  me().then(async (a) => {
    account = a;
    // So a run finished here counts on from the last one, wherever that was.
    if (a.user) adopt(a.practice);
    draw();
    if (a.user) api<{ total: number }>("GET", `/community?opening=${slug}`).then(({ total }) => { if (total) root.querySelector("[data-who-plays]")!.textContent = `${total} ${total === 1 ? "player" : "players"} in the community ${total === 1 ? "plays" : "play"} this`; }, () => {});
    // Finish what they pressed before signing in, unless it's already done.
    if (!fresh || !a.user || !then) return;
    if (then.do === "play") choose();
    else {
      if (a.saved.some((s) => s.slug === slug && s.moves === then.moves)) { about = then.moves; say("Already saved. It's on your Me page."); }
      else await save(then.moves);
      box.scrollIntoView({ block: "center" });
      keep.focus({ preventScroll: true });
    }
  }, () => {});
}
onSwitch(async () => {
  account = null;
  sending = new Set();
  say("");
  draw();
  if (signedIn()) try { account = await me(); adopt(account.practice); draw(); } catch { /* the buttons ask again when pressed */ }
});
