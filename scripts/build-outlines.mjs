// Traces the flat pieces once, so the solid ones on a profile don't have to do it on every visit (that took over half a second).
// Run it with the site being served if a piece in src/components/Sprite.astro changes: node scripts/build-outlines.mjs [url]
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH }), page = await browser.newPage();
await page.goto(process.argv[2] ?? "http://localhost:4321/");
/** 260 points round each piece as x, y, x, y..., with its foot at zero and its middle on the axis. */
const outlines = await page.evaluate(() => Object.fromEntries(["k", "q", "r", "b", "n", "p"].map((kind) => {
  const path = document.querySelector(`#${kind} .pb`), long = path.getTotalLength(), group = path.parentElement.transform?.baseVal.consolidate()?.matrix, round = (n) => Math.round(n * 100) / 100;
  return [kind, Array.from({ length: 260 }, (_, i) => { const p = path.getPointAtLength((long * i) / 260), q = group ? p.matrixTransform(group) : p; return [round(q.x - 70), round(127.5 - q.y)]; }).flat()];
})));
writeFileSync(new URL("../src/data/outlines.json", import.meta.url), `${JSON.stringify(outlines)}\n`);
await browser.close();
