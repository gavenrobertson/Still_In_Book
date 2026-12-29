import { reducedMotion } from "../lib/motion";

// ---- the menu: it leaves with the page, then a slimmer one drops in and follows you
const head = document.querySelector<HTMLElement>("[data-head]")!;
const DROP = 90; // Just after the full-size menu is out of sight.
const BACK = 8;  // Here the slim one and the full one end at the same height, so the swap doesn't show.
function follow() {
  const pinned = head.classList.contains("pinned");
  if (!pinned && scrollY > DROP) head.classList.add("pinned");
  else if (pinned && scrollY <= BACK) head.classList.remove("pinned", "still");
}
// Phones held sideways need the full height for the board, so there the menu stays at the top of the page.
const sideways = matchMedia("(min-width: 600px) and (max-height: 500px) and (orientation: landscape)");
function start() {
  document.documentElement.classList.toggle("follows", !sideways.matches);
  head.classList.remove("pinned");
  // A page that opens part way down already has its menu.
  head.classList.toggle("still", scrollY > DROP);
  if (!sideways.matches) follow();
}
if (!reducedMotion()) {
  start();
  sideways.addEventListener("change", start);
  addEventListener("scroll", () => { if (!sideways.matches) follow(); }, { passive: true });
}

// ---- the red line under the current page is ruled across to the link you're on
const nav = head.querySelector("nav")!;
const line = nav.querySelector<HTMLElement>(".head-line")!;
const home = nav.querySelector<HTMLElement>("[aria-current]");
let under: HTMLElement | null = home;

const spot = (a: HTMLElement | null) => {
  // With no current page the line shrinks away where it stands.
  if (!a) return { left: line.offsetLeft, width: 0 };
  return { left: a.getBoundingClientRect().left - nav.getBoundingClientRect().left, width: a.offsetWidth };
};
const px = (s: { left: number; width: number }) => ({ left: `${s.left}px`, width: `${s.width}px` });

function rule(a: HTMLElement | null, animate = true) {
  if (animate && a === under) return;
  const now = { left: line.offsetLeft, width: line.offsetWidth };
  under = a;
  const next = spot(a);
  if (!now.width) now.left = next.left;
  line.getAnimations().forEach((x) => x.cancel());
  Object.assign(line.style, px(next));
  if (!animate || reducedMotion()) return;
  // Halfway, it reaches from the old link to the new one.
  const left = Math.min(now.left, next.left), right = Math.max(now.left + now.width, next.left + next.width);
  line.animate([px(now), { ...px({ left, width: right - left }), offset: 0.45 }, px(next)], { duration: 260, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
}
nav.querySelectorAll("a").forEach((a) => {
  a.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") rule(a); });
  a.addEventListener("focus", () => { if (a.matches(":focus-visible")) rule(a); });
  a.addEventListener("blur", () => rule(home));
});
nav.addEventListener("pointerleave", () => rule(home));
new ResizeObserver(() => rule(under, false)).observe(nav);
nav.classList.add("lined");
