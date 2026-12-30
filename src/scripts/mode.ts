import { wipe } from "../lib/wipe";

// ---- light and dark. The head script in layouts/Base.astro picks one before anything is drawn; the pawn in the menu changes it.
const KEY = "still-in-book:mode";
const root = document.documentElement, pawn = document.querySelector<HTMLElement>("[data-mode]")!;
const ink = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
const device = matchMedia("(prefers-color-scheme: dark)");
let chosen: string | null = null;
const read = () => { try { chosen = localStorage.getItem(KEY) ?? chosen; } catch { /* blocked: it lasts as long as this page */ } };

function show(dark: boolean) {
  root.classList.toggle("dark", dark);
  pawn.setAttribute("aria-checked", String(dark));
  ink.content = ink.dataset[dark ? "dark" : "light"]!;
  document.dispatchEvent(new Event("mode")); // The solid pieces aren't drawn with CSS.
}
/** What was chosen here or in another tab, or else what the device is set to. */
function follow() {
  read();
  const dark = chosen ? chosen === "dark" : device.matches;
  if (dark !== root.classList.contains("dark")) show(dark);
}

pawn.setAttribute("aria-checked", String(root.classList.contains("dark")));
pawn.addEventListener("click", () => {
  const dark = !root.classList.contains("dark");
  chosen = dark ? "dark" : "light";
  try { localStorage.setItem(KEY, chosen); } catch { /* blocked */ }
  wipe(pawn, () => { root.classList.add("hops"); show(dark); }, true);
});
pawn.addEventListener("animationend", () => root.classList.remove("hops"));
device.addEventListener("change", follow);
addEventListener("storage", (e) => { if (e.key === KEY) follow(); });
addEventListener("pageshow", (e) => { if (e.persisted) follow(); });
