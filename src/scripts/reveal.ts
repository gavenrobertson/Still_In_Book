// Diagrams play themselves and rules draw when they first come into view. Nothing else moves.
const targets = document.querySelectorAll(".diagram[data-plays], .rule");
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { if (!e.target.classList.contains("replaying")) e.target.classList.add("played"); seen.unobserve(e.target); }
}, { threshold: 0.35 });
targets.forEach((t) => seen.observe(t));
