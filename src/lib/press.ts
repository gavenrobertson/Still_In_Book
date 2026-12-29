// A button that shows it's working, then that it's done, right where you pressed it
// ("Button to progress" and "Checkmark draw" from the owner's library).
import { reducedMotion } from "./motion";

/** What a button says while it works, and once it has. */
const SAYS: Record<string, [doing: string, done: string]> = {
  "Save": ["Saving", "Saved"],
  "Save name": ["Saving", "Saved"],
  "Take it out": ["Taking it out", "Taken out"],
  "Create account": ["Creating it", "You're in"],
  "Sign in": ["Signing in", "You're in"],
  "Save and sign in": ["Saving", "You're in"],
  "Email me a link": ["Sending", "Sent"],
  "Link it": ["Finding you", "Found you"],
  "Check": ["Looking", "Linked"],
  "Unlink": ["Unlinking", "Unlinked"],
  "Remove it": ["Removing", "Removed"],
  "Go to Google": ["Opening Google", "Opening Google"],
  "Continue with Google": ["Opening Google", "Opening Google"],
  "Add it to my account": ["Adding it", "Added"],
  "Add them to my account": ["Adding them", "Added"],
  "Sign out": ["Signing out", "Signed out"],
  "Sign out anyway": ["Signing out", "Signed out"],
  "Delete everything": ["Deleting", "Deleted"],
  "Send the report": ["Sending", "Sent"],
};
/** Long enough to see that it's working, and then that it's done. */
const LEAST = 500, REST = 600;
const wait = (ms: number) => (ms > 0 && !reducedMotion() ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

/** A square going round a board of four, like a rook. */
export function lap() { const i = document.createElement("i"); i.className = "lap"; i.setAttribute("aria-hidden", "true"); return i; }
const tick = () => { const t = document.createElement("template"); t.innerHTML = `<svg class="drawn-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>`; return t.content.firstChild!; };
/** Waits until something that began at `since` has been on screen long enough to read. */
export const seen = (since: number) => wait(LEAST - (performance.now() - since));

const going = new Set<{ stop(now?: boolean): Promise<void> }>();
// Coming back to a page the browser kept, nothing on it is still working.
addEventListener("pageshow", (e) => { if (e.persisted) going.forEach((w) => w.stop(true)); });

export function working(b: HTMLElement) {
  const before = [...b.childNodes], [doing, done] = SAYS[b.textContent!.trim()] ?? ["One moment", "Done"], since = performance.now();
  let glide: Animation | undefined;
  const show = (state: "busy" | "done" | null, ...inside: Node[]) => {
    const from = b.offsetWidth;
    glide?.cancel();
    if (state) b.dataset.work = state; else delete b.dataset.work;
    b.replaceChildren(...inside);
    if (!reducedMotion() && b.offsetWidth !== from) glide = b.animate({ width: [`${from}px`, `${b.offsetWidth}px`] }, { duration: 260, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
  };
  const it = {
    async done() { await seen(since); show("done", tick(), new Text(done)); await wait(REST); },
    async stop(now = false) {
      if (!now) await seen(since);
      if (!going.delete(it)) return;
      b.removeAttribute("aria-disabled");
      show(null, ...before);
      if (now) glide?.cancel();
    },
  };
  going.add(it);
  // Not `disabled`, which would throw the keyboard back to the top of the page.
  b.setAttribute("aria-disabled", "true");
  show("busy", lap(), new Text(doing));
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
