// Diagrams play themselves, rules draw and the footer's pieces fall when they first come into view.
const targets = document.querySelectorAll(".diagram[data-plays], .rule, .fallen");
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { if (!e.target.classList.contains("replaying")) e.target.classList.add("played"); seen.unobserve(e.target); }
}, { threshold: 0.35 });
targets.forEach((t) => seen.observe(t));
