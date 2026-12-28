import { arrive, lapsed, me, onSwitch, signedIn, signedOutHere } from "../lib/account";
import { offer } from "../lib/offer";
import { all, forget, isDue, sync, when, type Saved } from "../lib/progress";
import { moveText, movesParam, url } from "../lib/text";

const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-${name}]`)!;
const link = (s: Saved) => `${url(`/openings/${s.slug}/`)}?m=${movesParam(s.moves.split("_"))}&learn=${s.side}&recall`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.textContent = text;
  return e;
}

function render() {
  const lines = all(), due = lines.filter((s) => isDue(s));
  $("saved").hidden = !lines.length;
  $("next").hidden = !due.length;
  $("start-title").textContent = lines.length ? "Learn another one" : "Start with one of these";
  if (lines.length) {
    $("lead").textContent = due.length
      ? `${due.length === 1 ? "One line is" : `${due.length} lines are`} ready to practice again.`
      : `Nothing to practice today. The next one comes back ${when(lines[0].due)}.`;
    if (due.length) $("next").querySelector("a")!.href = link(due[0]);
  }
  $("list").replaceChildren(...lines.map((s) => {
    const li = el("li", ""), a = el("a", "who", s.name), rm = el("button", "link", "Remove");
    a.href = link(s);
    a.dataset.peek = s.moves;
    a.dataset.peekSide = s.side;
    rm.type = "button";
    rm.setAttribute("aria-label", `Remove ${s.name}`);
    rm.addEventListener("click", async () => {
      rm.disabled = true;
      try { await forget(s); render(); $(all().length ? "saved" : "start-title").scrollIntoView({ block: "nearest" }); }
      catch (e) { rm.disabled = false; $("where").textContent = (e as Error).message; }
    });
    const d = isDue(s);
    li.append(a, el("span", "moves san", moveText(s.moves.split("_"))), el("span", "side", s.side === "w" ? "As White" : "As Black"), el("span", d ? "due now" : "due", d ? "Practice now" : when(s.due)), rm);
    return li;
  }));
  document.dispatchEvent(new Event("rows"));
}
const fresh = arrive();
render();
const trouble = (e: Error) => { render(); $("trouble").textContent = e.message; $("trouble").hidden = false; };
const out = () => { signedOutHere(); trouble(new Error("You've been signed out. Sign in on the Me page to see your account's practice.")); };
if (lapsed) out();
if (fresh || signedIn()) {
  $("where").textContent = "Saved to your account.";
  const done = () => { render(); $("start-title").scrollIntoView({ block: "nearest" }); };
  sync().then(async () => {
    render();
    if ((await me()).user) offer($("offer"), done);
    else out();
  }).catch(trouble);
}
onSwitch(() => location.reload());
