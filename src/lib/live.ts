// Checks a box as you leave it, not only when the form is sent ("Inline validation" from the owner's library).
// It never scolds anyone mid-word: a problem shows once the box is left, and goes the moment it's put right.
import { para } from "./account";

/** What to say about what's in the box. `fix` is offered as something to press, after `bad` if there is one. */
export interface Said { bad?: string; ok?: string; fix?: string }
const TICK = `<svg class="tick-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>`;

let pressing = false;
const lifted: (() => void)[] = [];
addEventListener("pointerdown", () => { pressing = true; }, true);
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => { pressing = false; setTimeout(() => lifted.splice(0).forEach((f) => f())); }, true);
/** A message that appears between a press and its release would move the button out from under the finger. */
const settled = (then: () => void) => { if (pressing) lifted.push(then); else then(); };

/** `host` is the part of the form about this box. `tidy` puts right what we can, so nobody has to. `soon` also checks while typing pauses. */
export function live(input: HTMLInputElement, host: HTMLElement, check: (value: string) => Said | Promise<Said>, { tidy = (v: string) => v, soon = false } = {}) {
  const says = para("", "now small");
  says.id = `${input.id}-now`;
  says.setAttribute("aria-live", "polite");
  host.classList.add("live");
  host.append(says);
  host.insertAdjacentHTML("beforeend", TICK);
  let turn = 0, timer = 0;
  const others = () => (input.getAttribute("aria-describedby") ?? "").split(" ").filter((id) => id && id !== says.id);
  const describe = (on: boolean) => { const ids = [...others(), ...(on ? [says.id] : [])].join(" "); if (ids) input.setAttribute("aria-describedby", ids); else input.removeAttribute("aria-describedby"); };
  function clear() {
    turn++;
    clearTimeout(timer);
    if (host.dataset.state === "bad") input.removeAttribute("aria-invalid");
    delete host.dataset.state;
    says.replaceChildren();
    describe(false);
  }
  function offered(fix: string) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "link";
    b.textContent = fix;
    b.addEventListener("click", () => { input.value = fix; input.focus(); input.dispatchEvent(new Event("input", { bubbles: true })); look(false); });
    return b;
  }
  /** `kindly` keeps a new problem to itself while someone is still typing. */
  async function look(kindly: boolean) {
    const mine = ++turn, value = tidy(input.value);
    if (!value) return clear();
    const said = await check(value);
    if (mine !== turn) return;
    if (said.bad && kindly && host.dataset.state !== "bad") return clear();
    clear();
    if (said.bad) {
      host.dataset.state = "bad";
      input.setAttribute("aria-invalid", "true");
      says.textContent = said.bad;
      if (said.fix) says.append(" Try ", offered(said.fix), ".");
      describe(true);
    } else if (said.fix) {
      says.append("Did you mean ", offered(said.fix), "?");
    } else {
      host.dataset.state = "ok";
      says.textContent = said.ok ?? "";
    }
  }
  input.addEventListener("input", () => { clearTimeout(timer); if (soon) { if (host.dataset.state === "ok") clear(); timer = window.setTimeout(() => look(true), 400); } else look(true); });
  let told = 0;
  input.addEventListener("blur", () => { const was = told; settled(() => {
    if (was !== told) return; // Pressing the button sent the form, which speaks for itself.
    // Sending the form already said what's wrong.
    if (!input.isConnected || (input.getAttribute("aria-invalid") === "true" && host.dataset.state !== "bad")) return;
    const neat = tidy(input.value);
    if (neat !== input.value) input.value = neat;
    look(false);
  }); });
  // The form has its own message for this box now.
  input.addEventListener("told", () => { told++; clear(); });
  return { clear };
}

// ---- email addresses
const HOSTS = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "icloud.com"];
/** Real ones that are a letter away from those. */
const REAL = ["mail.com", "ymail.com", "email.com", "gmx.com"];
/** One letter missing, added, wrong or swapped with the next. */
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
export const neatEmail = (v: string) => v.trim().replace(/^mailto:/i, "").replace(/[\s,;]+$|\.$/g, "");
export function emailSaid(v: string): Said {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return { bad: v.includes("@") ? "Finish the address. It should look like name@example.com." : "An email address needs an @, like name@example.com." };
  const [name, host] = [v.slice(0, v.lastIndexOf("@")), v.slice(v.lastIndexOf("@") + 1).toLowerCase()];
  const meant = HOSTS.includes(host) || REAL.includes(host) ? undefined : HOSTS.find((h) => near(host, h));
  return meant ? { fix: `${name}@${meant}` } : {};
}
/** "@king pawn" is king-pawn, and a link to a Chess.com profile is the name at the end of it. */
export const neatName = (v: string) => v.trim().replace(/^@+/, "").replace(/\s+/g, "-");
export const neatChess = (v: string) => (v.match(/^\s*(?:https?:\/\/)?(?:www\.)?chess\.com\/(?:member\/|@)([\w-]+)/i)?.[1] ?? v.trim()).replace(/^@+/, "");
