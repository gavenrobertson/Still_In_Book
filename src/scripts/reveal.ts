// Diagrams play themselves, rules draw and an opening's picture rises when they first come into view.
const targets = document.querySelectorAll(".diagram[data-plays], .rule, .picture");
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { if (!e.target.classList.contains("replaying")) e.target.classList.add("played"); seen.unobserve(e.target); }
}, { threshold: 0.35 });
targets.forEach((t) => seen.observe(t));

// The footer's pieces fall once their strip of board has been on screen for a moment.
// The wait matters: on a page that's still filling in, the footer shows for an instant and is then pushed down.
// So it's longer still for someone who hasn't scrolled yet.
const fallen = document.querySelector<HTMLElement>(".fallen")!;
let hold = 0;
fallen.classList.add("waits");
new IntersectionObserver(([e], watch) => {
  clearTimeout(hold);
  if (e.isIntersecting) hold = window.setTimeout(() => {
    watch.disconnect();
    fallen.classList.replace("waits", "played");
    Promise.allSettled(fallen.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => fallen.dispatchEvent(new Event("landed")));
  }, scrollY ? 200 : 1200);
}, { threshold: 0.6 }).observe(fallen.querySelector(".floor")!);
