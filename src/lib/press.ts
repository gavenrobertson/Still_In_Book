// A button that shows it's working, then that it's done, right where you pressed it
// ("Button to progress", "Pulse to confirm", "Send button" and "Checkmark draw" from the owner's library).
import { reducedMotion } from "./motion";

/** What a button says while it works, once it has, if the answer is no, and if there was no answer. */
const SAYS: Record<string, [doing: string, done: string, no?: string, none?: string]> = {
  "Save": ["Saving", "Saved"],
  "Save name": ["Saving", "Saved"],
  "Take it out": ["Taking it out", "Taken out"],
  "Create account": ["Creating it", "You're in"],
  "Sign in": ["Signing in", "You're in"],
  "Save and sign in": ["Saving", "You're in"],
  "Email me a link": ["Sending", "Sent"],
  "Link it": ["Finding you", "Found you"],
  "Check": ["Looking", "Linked", "Not there yet", "Couldn't check"],
  "Unlink": ["Unlinking", "Unlinked"],
  "Remove it": ["Removing", "Removed"],
  "Go to Google": ["Opening Google", "Opening Google"],
  "Continue with Google": ["Opening Google", "Opening Google"],
  "Add it to my account": ["Adding it", "Added"],
  "Add them to my account": ["Adding them", "Added"],
  "Sign out": ["Signing out", "Signed out"],
  "Sign out anyway": ["Signing out", "Signed out"],
  "Remove": ["Removing", "Removed"],
  "Make it your primary": ["Saving", "Saved"],
  "Use a different account": ["Going back", "Ready"],
  "Delete everything": ["Deleting", "Deleted"],
  "Send the report": ["Sending", "Sent"],
};
/** These have a paper plane, which flies off once the message has gone. */
const SENDS = ["Email me a link", "Send the report"];
/** Long enough to see that it's working, and then that it's done. */
const LEAST = 500, REST = 900;
const rest = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const wait = (ms: number) => (ms > 0 && !reducedMotion() ? rest(ms) : Promise.resolve());

/** A square going round a board of four, like a rook. */
export function lap() { const i = document.createElement("i"); i.className = "lap"; i.setAttribute("aria-hidden", "true"); return i; }
const svg = (cls: string, inside: string) => { const t = document.createElement("template"); t.innerHTML = `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${inside}</svg>`; return t.content.firstElementChild!; };
/** A tick that draws itself on a round seal. */
export const seal = () => svg("drawn-tick seal", `<circle cx="12" cy="12" r="11"/><path d="M7 12.500l3.500 3.500L17 8.500"/>`);
const plane = (cls = "") => svg(`plane ${cls}`, `<path d="M22 2L2 9.500L9 13Z"/><path d="M22 2L9 13L10.500 21.500L14 16.500Z"/>`);
/** Gives a button room for everything it will say, so nothing beside it moves when it's pressed. */
export function room<T extends HTMLElement>(b: T): T {
  const text = b.textContent!.trim(), says = SAYS[text];
  if (!says || b.dataset.room || b.children.length || !b.classList.contains("btn")) return b;
  b.dataset.room = says.reduce<string>((a, x) => (x && x.length > a.length ? x : a), text);
  if (SENDS.includes(text)) { const s = document.createElement("span"); s.className = "says"; s.append(text, plane()); b.replaceChildren(s); }
  return b;
}
/** Waits until something that began at `since` has been on screen long enough to read. */
export const seen = (since: number) => wait(LEAST - (performance.now() - since));

/** Says it aloud too. Inside a pop-up, because the rest of the page is out of reach while one is open. */
function aloud(b: HTMLElement) {
  const s = document.createElement("span");
  s.className = "vh";
  s.setAttribute("role", "status");
  (b.closest("dialog") ?? document.body).append(s);
  return { say: (text: string) => { setTimeout(() => { s.textContent = text; }, 60); }, end: () => { setTimeout(() => s.remove(), 1500); } };
}

const going = new Set<{ stop(now?: boolean): Promise<void> }>();
// Coming back to a page the browser kept, nothing on it is still working.
addEventListener("pageshow", (e) => { if (e.persisted) going.forEach((w) => w.stop(true)); });

export function working(b: HTMLElement) {
  const before = [...b.childNodes], text = b.textContent!.trim(), [doing, done, no = "", none = ""] = SAYS[text] ?? ["One moment", "Done"], sends = SENDS.includes(text), since = performance.now(), name = b.getAttribute("aria-label"), voice = aloud(b);
  let glide: Animation | undefined;
  const show = (state: "busy" | "done" | "no" | null, ...inside: Node[]) => {
    const from = b.offsetWidth;
    b.style.whiteSpace = "nowrap"; // So it stays on one line while its width changes.
    glide?.cancel();
    if (state) b.dataset.work = state; else delete b.dataset.work;
    if (state) { const s = document.createElement("span"); s.className = "says"; s.append(...inside); inside = [s, ...(state === "done" && sends ? [plane("fly")] : [])]; }
    b.replaceChildren(...inside);
    if (!reducedMotion() && b.offsetWidth !== from) glide = b.animate({ width: [`${from}px`, `${b.offsetWidth}px`] }, { duration: 260, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    if (!state) { if (glide?.playState === "running") glide.onfinish = () => { b.style.whiteSpace = ""; }; else b.style.whiteSpace = ""; }
  };
  const it = {
    async done() { await seen(since); show("done", seal(), new Text(done)); voice.say(done); await wait(REST); },
    /** The answer is no, or none came. It's the only place that says so, so it stays long enough to read with reduced motion too. */
    async no(answered = true) { const text = answered ? no : none; await seen(since); show("no", new Text(text)); voice.say(text); await rest(REST); await it.stop(true); },
    async stop(now = false) {
      if (!now) await seen(since);
      if (!going.delete(it)) return;
      voice.end();
      if (b.closest("dialog:not([open])")) return; // It's sliding shut, so it keeps its tick.
      if (name) b.setAttribute("aria-label", name);
      b.removeAttribute("aria-disabled");
      show(null, ...before);
      if (now) { glide?.cancel(); b.style.whiteSpace = ""; }
    },
  };
  going.add(it);
  // Not `disabled`, which would throw the keyboard back to the top of the page.
  b.setAttribute("aria-disabled", "true");
  b.removeAttribute("aria-label");
  if (sends) b.dataset.sends = "";
  show("busy", ...(sends ? [new Text(doing), plane()] : [lap(), new Text(doing)]));
  voice.say(doing);
  return it;
}
/** Does the work behind a button. A second press while it's at it does nothing. `then` runs once the tick has been seen. */
export async function pressed<T>(b: HTMLElement, work: () => Promise<T>, then?: (got: T) => unknown) {
  if (b.dataset.work) return;
  const it = working(b);
  let got: T;
  // Something to put right in the form is said at once: nothing was sent.
  try { got = await work(); } catch (e) { await it.stop(!!(e as { quick?: boolean }).quick); throw e; }
  await it.done();
  await then?.(got);
  await it.stop(true);
}
