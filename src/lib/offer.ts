// Offers to bring lines practiced before signing in over to the account. Shown on the Me and Learn pages.
import { para } from "./account";
import { pressed } from "./press";
import { bringOver, leftBehind } from "./progress";

export function offer(box: HTMLElement, done: () => void) {
  const n = leftBehind().length;
  box.hidden = !n;
  if (!n) return;
  const h = document.createElement("h2"), actions = para("", "actions"), yes = document.createElement("button"), no = document.createElement("button"), bad = para("", "bad");
  h.textContent = n === 1 ? "Bring over the line you've learned?" : `Bring over the ${n} lines you've learned?`;
  yes.type = no.type = "button";
  yes.className = "btn primary";
  yes.textContent = n === 1 ? "Add it to my account" : "Add them to my account";
  no.className = "link";
  no.textContent = "Not now";
  bad.setAttribute("role", "alert");
  yes.addEventListener("click", async () => {
    bad.textContent = "";
    try { await pressed(yes, bringOver, () => { box.hidden = true; done(); }); }
    catch (e) { bad.textContent = (e as Error).message; }
  });
  no.addEventListener("click", () => { box.hidden = true; done(); });
  actions.append(yes, no);
  box.replaceChildren(h, para(`${n === 1 ? "It was" : "They were"} saved in this browser before you signed in.`), actions, bad);
}
