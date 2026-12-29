// Choosing a username: what's still needed, said as what to do next, and the four bars that fill as you get there
// ("Inline validation", "Errors explain the fix" and "Explain disabled buttons" from the owner's library).
// The server has the last word (worker/names.ts).

const plural = (n: number) => (n === 1 ? "letter or number" : "letters or numbers");
const RULES: [met: (v: string) => boolean, next: (v: string) => string][] = [
  [(v) => /^[A-Za-z0-9]/.test(v), () => "Start with a letter or a number."],
  [(v) => !!v && /^[A-Za-z0-9_-]+$/.test(v), (v) => `Take out the ${[...new Set(v.replace(/[A-Za-z0-9_-]/g, ""))].slice(0, 3).map((c) => `“${c}”`).join(" and ")}. Letters, numbers, - and _ are fine.`],
  [(v) => v.length > 2, (v) => `Add ${3 - v.length} more ${plural(3 - v.length)}.`],
];
/** What to do next, or nothing when it only has to be free. */
export const needs = (v: string) => { const r = RULES.find(([met]) => !met(v)); return r ? r[1](v) : ""; };
/** The same name with only what's allowed left in it, if that leaves enough. */
export const mended = (v: string) => { const m = v.normalize("NFD").replace(/[^A-Za-z0-9_-]/g, "").replace(/^[_-]+/, "").slice(0, 20); return m !== v && !needs(m) ? m : undefined; };
/** Ones to try when a name is taken. There are 64 squares on a board. */
export const others = (v: string) => ["64", "-e4", "-plays"].map((end) => v.slice(0, 20 - end.length) + end);
/** Fills a bar for each rule that's met. The last one is whether it's free. */
export function fill(meter: HTMLElement, v: string, free: "yes" | "no" | "asking") {
  [...meter.children].forEach((bar, i) => {
    bar.classList.toggle("met", i < 3 ? RULES[i][0](v) : free === "yes");
    bar.classList.toggle("asking", i === 3 && free === "asking");
  });
}
