// A line with a name worth drawing puts its own picture beside the title: a fried liver for the Fried Liver.
const root = document.querySelector<HTMLElement>("[data-opening]")!, select = root.querySelector<HTMLSelectElement>("[data-line]")!;
const spots = [...root.querySelectorAll<SVGElement>("[data-flair]")], own = spots[0]?.cloneNode(true) as SVGElement;
const kept = root.querySelector<HTMLTemplateElement>("[data-pictures]")?.content.children ?? [];
let now = "";
// It rises once. Left on, it would rise again after every hop.
for (const spot of spots) spot.addEventListener("animationend", () => spot.classList.remove("new"));

export function flair() {
  const pick = select.selectedOptions[0]?.dataset.picture ?? "";
  if (pick === now) return;
  now = pick;
  const from = (pick ? kept[+pick] : own) as SVGElement;
  for (const spot of spots) {
    spot.replaceChildren(from.firstElementChild!.cloneNode(true));
    for (const a of ["role", "aria-label", "aria-hidden"]) { const v = from.getAttribute(a); if (v) spot.setAttribute(a, v); else spot.removeAttribute(a); }
    spot.classList.toggle("new", spot.getClientRects().length > 0);
  }
}
root.addEventListener("line", flair);
