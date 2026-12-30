import { reducedMotion } from "../lib/motion";

// ---- the menu: a wide island at the top of the page that draws in to a small one as soon as you scroll
const root = document.documentElement;
const head = document.querySelector<HTMLElement>("[data-head]")!;
const bar = head.querySelector<HTMLElement>(".head-bar")!;
const AFTER = 24;
/** How wide the small one needs to be. It's measured, because a width can only be animated to a number. */
function measure() {
  const small = head.classList.contains("drawn-in");
  head.classList.add("drawn-in", "measuring");
  bar.style.width = "max-content";
  head.style.setProperty("--snug", `${Math.ceil(bar.getBoundingClientRect().width)}px`);
  bar.style.width = "";
  head.classList.toggle("drawn-in", small);
  void bar.offsetWidth;
  head.classList.remove("measuring");
}
// Phones held sideways need the full height for the board, so there the menu stays at the top of the page.
const sideways = matchMedia("(min-width: 600px) and (max-height: 500px) and (orientation: landscape)");
function follow() {
  const small = !sideways.matches && scrollY > AFTER;
  if (small === head.classList.contains("drawn-in")) return;
  // While the page loads, the browser may be putting it back where it was left. The menu is then simply the right size, not seen changing.
  const loading = document.readyState !== "complete";
  if (loading) head.classList.add("measuring");
  head.classList.toggle("drawn-in", small);
  if (!loading) return;
  void bar.offsetWidth;
  head.classList.remove("measuring");
}
function start() {
  root.classList.toggle("follows", !sideways.matches);
  measure();
  follow();
}
if (!reducedMotion()) {
  start();
  sideways.addEventListener("change", start);
  addEventListener("scroll", follow, { passive: true });
  // The logo changes size at some widths while the links stay the same.
  addEventListener("resize", () => { if (root.classList.contains("follows")) measure(); });
}

// ---- the ink square under the current page glides to the link you're on, like a rook along a rank
const nav = head.querySelector("nav")!;
const marker = nav.querySelector<HTMLElement>(".marker")!;
const home = nav.querySelector<HTMLElement>("[aria-current]");
let under: HTMLElement | null = null;
/** Where the square rests: on the link the keyboard is on, or else on the current page. */
const rest = () => nav.querySelector<HTMLElement>("a:not(.head-join):focus-visible") ?? home;

/** Shows the square under a link. With nowhere to be, it closes up where it stands. */
function mark(a: HTMLElement | null, slide = true) {
  const left = (el: HTMLElement) => el.getBoundingClientRect().left - nav.getBoundingClientRect().left;
  const show = (l: number, w: number) => { marker.style.setProperty("--l", `${l}px`); marker.style.setProperty("--r", `${marker.offsetWidth - l - w}px`); };
  const shut = (el: HTMLElement) => show(left(el) + el.offsetWidth / 2, 0);
  marker.classList.toggle("slides", slide);
  marker.classList.toggle("on", !!a?.offsetWidth);
  nav.querySelectorAll("a").forEach((x) => x.classList.toggle("has-square", x === a));
  if (a && a.offsetWidth) {
    if (!under) { marker.classList.remove("slides"); shut(a); void marker.offsetWidth; marker.classList.toggle("slides", slide); }
    else marker.classList.toggle("back", left(a) < left(under));
    show(left(a), a.offsetWidth);
    under = a;
  } else {
    if (under) shut(under); else show(0, 0);
    under = null;
  }
}
nav.querySelectorAll<HTMLElement>("a").forEach((a) => {
  const to = () => (a.classList.contains("head-join") ? rest() : a); // The red button is already a square of its own.
  a.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") mark(to()); });
  a.addEventListener("focus", () => { if (a.matches(":focus-visible")) mark(to()); });
  a.addEventListener("blur", () => mark(home));
});
nav.addEventListener("pointerleave", () => mark(rest()));
nav.classList.add("marked");
// Its width changes with the screen, the fonts and signing in.
new ResizeObserver(() => { mark(under ?? home, false); if (root.classList.contains("follows")) measure(); }).observe(nav);

// ---- "Sign up" or "Me": the cookie says which, and it can change in another tab
const who = () => { try { root.classList.toggle("signed-in", /(?:^|; )sib-account=[\w-]/.test(document.cookie)); } catch { /* blocked */ } };
addEventListener("pageshow", (e) => { if (e.persisted) who(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) who(); });
