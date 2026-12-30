// A line with a name worth drawing puts its own picture beside the title: a fried liver for the Fried Liver.
const root = document.querySelector<HTMLElement>("[data-opening]")!, select = root.querySelector<HTMLSelectElement>("[data-line]")!;
const spots = [...root.querySelectorAll<SVGElement>("[data-flair]")], own = spots[0]?.cloneNode(true) as SVGElement;
const kept = root.querySelector<HTMLTemplateElement>("[data-pictures]")?.content.children ?? [];
let now = "";

export function flair() {
  const pick = select.selectedOptions[0]?.dataset.picture ?? "";
  if (pick === now) return;
  now = pick;
  const from = (pick ? kept[+pick] : own) as SVGElement;
  for (const spot of spots) {
    spot.replaceChildren(from.firstElementChild!.cloneNode(true));
    spot.setAttribute("aria-label", from.getAttribute("aria-label")!);
    spot.classList.add("new");
  }
}
root.addEventListener("line", flair);
