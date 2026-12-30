// Drives the built site in a browser. Start it first: npm run build && npm run preview
import { after, before, describe, it as test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { faint, ring } from "./contrast.mjs";

const SITE = process.env.SITE_URL || "http://localhost:4321";
let browser;
before(async () => { browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}); });
after(() => browser.close());

async function open(path, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce", ...opts });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(SITE + path, { waitUntil: "networkidle" });
  return page;
}
const sq = (page, s) => page.locator(`[data-board] [data-sq="${s}"]`);
const tap = async (page, from, to) => { await sq(page, from).click(); await sq(page, to).click(); };
const drag = async (page, from, to) => {
  const [a, b] = [await sq(page, from).boundingBox(), await sq(page, to).boundingBox()];
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
  await page.mouse.up();
};
const text = (page, sel) => page.locator(sel).first().innerText();

describe("site", { concurrency: 4 }, () => {
test("naming board: drag, tap and keyboard all play, and leaving book is announced", async () => {
  const page = await open("/");
  await drag(page, "e2", "e4");
  assert.equal(await text(page, "[data-family]"), "King's Pawn Game");
  await tap(page, "c7", "c5");
  assert.equal(await text(page, "[data-family]"), "Sicilian Defense");
  await sq(page, "g1").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  assert.match(await text(page, "[data-line]"), /2\.Nf3/);
  await tap(page, "h7", "h5");
  assert.ok(await page.locator("[data-off]").isVisible());
  await page.click("[data-return]");
  assert.ok(await page.locator("[data-replies] button").first().isVisible());
  await drag(page, "e4", "a4"); // illegal: the piece goes back
  assert.match(await text(page, "[data-line]"), /2\.Nf3$/);
  assert.deepEqual(page.errors, []);
});

test("naming board plays by itself and pauses", async () => {
  const page = await open("/explore/");
  await page.click("[data-auto]");
  await page.waitForFunction(() => (new URLSearchParams(location.search).get("m") ?? "").split("_").length >= 3);
  await page.click("[data-auto]");
  const at = page.url();
  await page.waitForTimeout(1500);
  assert.equal(page.url(), at);
});

test("library filters combine, stay in the address and clear", async () => {
  const page = await open("/openings/");
  const shown = () => page.locator("[data-list] > li:visible").count();
  assert.equal(await shown(), 103);
  await page.locator('input[name="side"][value="b"]').check({ force: true });
  await page.locator('input[name="first"][value="e4"]').check({ force: true });
  await page.locator('input[name="style"][value="solid"]').check({ force: true });
  const n = await shown();
  assert.ok(n > 0 && n < 20, `${n} shown`);
  assert.match(page.url(), /side=b&first=e4&style=solid/);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await shown(), n);
  await page.click(".chips .all");
  assert.equal(await shown(), 103);
  await page.fill("[data-q]", "1. e4 c6");
  await page.waitForFunction(() => document.querySelectorAll("[data-lines] li").length > 0);
  assert.equal(await text(page, "[data-list] > li:visible .name"), "Caro-Kann Defense");
  await page.fill("[data-q]", "zzzz");
  await page.waitForSelector("[data-empty]:visible");
  await page.click("[data-clear]");
  assert.equal(await shown(), 103);
  await page.click('[data-view="lines"]');
  assert.equal(await page.locator("[data-lines] li").count(), 12);
  await page.click("[data-more]");
  assert.equal(await page.locator("[data-lines] li").count(), 52);
  assert.deepEqual(page.errors, []);
});

test("an opening plays itself to the end, and a named line loads on the board", async () => {
  const page = await open("/openings/italian-game/");
  await page.click("[data-speed]");
  await page.click("[data-play]");
  await page.waitForFunction(() => document.querySelector("[data-play]").innerText.trim() === "Replay", null, { timeout: 15000 });
  assert.match(await text(page, "[data-note]"), /5\.d3/);
  await page.fill("[data-find]", "fried liver attack");
  await page.locator("[data-groups] li:visible a").first().click();
  assert.match(page.url(), /m=e4_e5/);
  assert.match(await page.locator("[data-line] option:checked").innerText(), /Fried Liver/);
  assert.deepEqual(page.errors, []);
});

test("learn: follow, then from memory with a miss and a hint, then saved for practice", async () => {
  const page = await open("/openings/italian-game/");
  await page.click('[data-mode="learn"]');
  const mine = [["e2", "e4"], ["g1", "f3"], ["f1", "c4"], ["c2", "c3"], ["d2", "d3"]];
  const ready = (n) => page.waitForFunction((k) => document.querySelector("[data-tally]").innerText.startsWith(`${k} of 5`) && [...document.querySelectorAll("[data-board] .can-move")].length > 0, n);
  for (const [i, [a, b]] of mine.entries()) { await ready(i); await tap(page, a, b); }
  await page.waitForFunction(() => /whole line/.test(document.querySelector("[data-note]").innerText));
  await page.click("[data-go]");
  for (const [i, [a, b]] of mine.entries()) {
    await ready(i);
    if (i === 1) { await tap(page, "b1", "c3"); assert.match(await text(page, "[data-note]"), /Not this one/); }
    if (i === 2) { await page.click("[data-hint]"); assert.match(await text(page, "[data-note]"), /Bc4/); }
    await tap(page, a, b);
  }
  await page.waitForFunction(() => /Done, with 2 misses/.test(document.querySelector("[data-note]").innerText));
  await page.goto(`${SITE}/learn/`, { waitUntil: "networkidle" });
  assert.match(await text(page, "[data-list]"), /Italian Game/);
  assert.match(await text(page, "[data-list]"), /tomorrow/);
  await page.evaluate(() => { const k = "still-in-book:v1", s = JSON.parse(localStorage.getItem(k)); for (const v of Object.values(s)) v.due = 0; localStorage.setItem(k, JSON.stringify(s)); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("[data-next] a");
  await page.locator("[data-note]", { hasText: "first move" }).waitFor();
  await page.goto(`${SITE}/learn/`);
  await page.click("[data-list] button");
  assert.ok(await page.locator("[data-saved]").isHidden());
  assert.deepEqual(page.errors, []);
});

test("learn as Black: the computer opens, and every opening page starts without errors", async () => {
  const page = await open("/openings/caro-kann-defense/?learn=b");
  await page.waitForFunction(() => document.querySelectorAll("[data-board] .can-move").length > 0);
  assert.match(await text(page, "[data-note]"), /1\.\.\.c6/);
  const { slugs } = JSON.parse(readFileSync(new URL("../src/data/book/graph.json", import.meta.url), "utf8"));
  await Promise.all([0, 1, 2, 3].map(async (k) => {
    const p = await open("/");
    for (const slug of slugs.filter((_, i) => i % 4 === k)) {
      await p.goto(`${SITE}/openings/${slug}/`, { waitUntil: "load" });
      assert.equal(await p.locator("[data-board] .piece").count(), 32, slug);
      await p.click("[data-end]");
      assert.equal(await p.locator('[data-score] [aria-current="true"]').count(), 1, slug);
    }
    assert.deepEqual(p.errors, []);
  }));
});

test("links with checks and mates load the whole line", async () => {
  const page = await open("/openings/?q=bogo-indian&view=lines");
  await page.waitForSelector("[data-lines] a");
  const href = await page.locator("[data-lines] a").first().getAttribute("href");
  assert.match(href, /Bb4$/);
  await page.goto(SITE + href, { waitUntil: "networkidle" });
  assert.equal(await page.locator("[data-score] button").count(), 6);
  await page.goto(`${SITE}/openings/bogo-indian-defense/?m=d4_Nf6_c4_e6_Nf3_Bb4+`, { waitUntil: "networkidle" }); // an older link
  assert.equal(await page.locator("[data-score] button").count(), 6);
  await page.goto(`${SITE}/openings/italian-game/?m=foo`, { waitUntil: "networkidle" });
  assert.equal(await page.locator("[data-score] button").count(), 9);
});

test("a game that comes back into book by another move order is recognised", async () => {
  const page = await open("/explore/?m=d4_d5_Nc3_c6_e4");
  await page.waitForFunction(() => document.querySelector("[data-family]").innerText === "Caro-Kann Defense");
  assert.ok(await page.locator("[data-off]").isHidden());
  assert.match(await text(page, "[data-note]"), /back in book/);
  await page.goto(`${SITE}/explore/?m=e4_e6_Nc3_d5`, { waitUntil: "networkidle" });
  assert.equal(await text(page, "[data-family]"), "French Defense");
});

test("search tells moves from ECO codes and suggests spellings", async () => {
  const page = await open("/openings/?q=e4");
  await page.waitForFunction(() => document.querySelectorAll("[data-list] > li:not([hidden])").length < 103); // Filtering starts with the script.
  assert.equal(await page.locator("[data-list] > li:visible").count(), 39);
  await page.fill("[data-q]", "C50");
  await page.waitForFunction(() => document.querySelectorAll("[data-list] > li:not([hidden])").length < 5);
  assert.match(await text(page, "[data-list]"), /Italian Game/);
  await page.fill("[data-q]", "sicilan");
  await page.waitForSelector("[data-suggest]:visible");
  await page.click("[data-suggest]");
  assert.match(await text(page, "[data-list] > li:visible .name"), /Sicilian/);
  await page.fill("[data-q]", "najdorf");
  await page.waitForFunction(() => document.querySelector("[data-count]").innerText.includes("33 lines"));
  assert.equal(await text(page, "[data-lines] li .who"), "Sicilian Defense: Najdorf Variation");
});

test("a right click never moves a piece, and flipping keeps the selection", async () => {
  const page = await open("/explore/");
  await sq(page, "e2").click();
  await sq(page, "e4").click({ button: "right" });
  assert.ok(await page.locator("[data-idle]").isVisible());
  await page.click("[data-flip]");
  assert.equal(await page.locator("[data-board] .target").count(), 2);
  await sq(page, "e4").click();
  await page.click("[data-flip]");
  assert.equal(await page.locator("[data-board] .to").count(), 1);
});

test("damaged saved progress doesn't break the practice page", async () => {
  const page = await open("/learn/");
  for (const bad of ["null", '"x"', '{"a":{}}', "{oops"]) {
    await page.evaluate((v) => localStorage.setItem("still-in-book:v1", v), bad);
    await page.reload({ waitUntil: "load" });
    assert.ok(await page.locator("[data-saved]").isHidden(), bad);
  }
  assert.deepEqual(page.errors, []);
});

test("resting on a line opens a board that plays it, and leaving or Escape closes it", async () => {
  const page = await open("/openings/italian-game/", { reducedMotion: "no-preference" });
  const line = page.locator("a[data-peek]", { hasText: "Hungarian Defense" }).first(), pop = page.locator(".peek");
  await line.scrollIntoViewIfNeeded();
  await line.hover();
  await pop.waitFor({ state: "visible" });
  assert.equal(await text(page, ".peek-name"), "Hungarian Defense");
  await page.waitForFunction(() => document.querySelector(".peek-moves .on")?.textContent === "Be7", null, { timeout: 8000 });
  assert.equal(await page.locator('.peek [data-sq="e7"].to').count(), 1);
  const [a, b] = [await line.boundingBox(), await pop.boundingBox()];
  const x = a.x + a.width / 2, y = a.y + a.height / 2;
  assert.ok(x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height, "the pop-up is under the pointer");
  await page.mouse.move(b.x + 50, b.y + 50, { steps: 4 });
  await page.waitForTimeout(400);
  assert.ok(await pop.isVisible(), "it stays while the pointer is on it");
  await page.mouse.move(5, 5);
  await pop.waitFor({ state: "hidden" });
  await line.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await pop.waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await pop.waitFor({ state: "hidden" });
  assert.deepEqual(page.errors, []);
});

test("pop-up boards: search results, reduced motion and a quick pass", async () => {
  const page = await open("/openings/?view=lines&q=najdorf"), pop = page.locator(".peek");
  await page.locator(".lines a").nth(1).hover();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(600);
  assert.ok(!(await pop.isVisible()), "passing over a line opens nothing");
  await page.locator(".lines a").nth(1).hover();
  await pop.waitFor({ state: "visible" });
  const last = (await page.locator(".lines a").nth(1).getAttribute("data-peek")).split("_").at(-1);
  assert.equal(await text(page, ".peek-moves .on"), last);
});

test("a pop-up board eases open, glides to the next line and eases shut", async () => {
  const page = await open("/openings/?view=lines", { reducedMotion: "no-preference" }), rows = page.locator(".lines a"), pop = page.locator(".peek");
  await rows.nth(1).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(700);
  // Notes how much of the board shows and where it is on every frame, until told to stop.
  const watch = () => page.evaluate(() => { const seen = (window.seen = []), id = (window.id = Math.random()); (function look() { if (window.id !== id) return; const p = document.querySelector(".peek"), s = getComputedStyle(p); seen.push(s.display === "none" ? null : [Math.max(...(s.clipPath.match(/[\d.]+(?=%)/g) ?? [0]).map(Number)), Math.round(p.getBoundingClientRect().y)]); requestAnimationFrame(look); })(); });
  const seen = () => page.evaluate(() => { window.id = 0; return window.seen; });
  await watch();
  await rows.nth(1).hover();
  await pop.waitFor({ state: "visible" });
  await page.waitForTimeout(600);
  const came = (await seen()).filter(Boolean);
  assert.ok(came[0][0] > 80 && came.filter(([c]) => c > 5 && c < 95).length >= 4 && came.at(-1)[0] === 0, `in: ${came.map(([c]) => c | 0)}`);
  assert.ok(came.every(([, y]) => y === came[0][1]), "it opens in place");
  await watch();
  await rows.nth(4).hover();
  await page.waitForTimeout(900);
  const went = (await seen()).map(([c, y]) => { assert.equal(c, 0, "it stays open on the way"); return y; });
  assert.ok(new Set(went).size >= 5 && went.at(-1) > went[0], `glide: ${[...new Set(went)]}`);
  await watch();
  await page.mouse.move(5, 5);
  await pop.waitFor({ state: "hidden" });
  const left = (await seen()).filter(Boolean).map(([c]) => c);
  assert.ok(left.filter((c) => c > 5 && c < 95).length >= 4, `out: ${left.map((c) => c | 0)}`);
  // Coming back while it's on its way out catches it, instead of waiting for it to go.
  await page.addStyleTag({ content: ".peek[hidden], .peek[hidden]::after { transition-duration: 900ms !important; }" }); // Long enough to come back on a busy computer.
  await rows.nth(1).hover();
  await pop.waitFor({ state: "visible" });
  await page.waitForTimeout(600);
  await page.mouse.move(5, 5);
  await page.waitForFunction(() => document.querySelector(".peek").hidden);
  await watch();
  await rows.nth(1).hover();
  await page.waitForTimeout(700);
  assert.ok((await seen()).every(Boolean), "it never blinks out");
  await page.keyboard.press("Escape");
  await pop.waitFor({ state: "hidden" });
  assert.deepEqual(page.errors, []);
});

test("a pop-up board keeps its size from line to line, and goes at once when its line loads in place", async () => {
  for (const [width, height, path] of [[768, 700, "/openings/?view=lines"], [900, 640, "/openings/italian-game/"], [1440, 800, "/openings/?view=lines"]]) {
    const page = await open(path, { viewport: { width, height } }), rows = page.locator("a[data-peek]:visible"), sizes = new Set();
    await rows.nth(2).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    for (let i = 0; i < 5; i++) {
      const r = await rows.nth(i).boundingBox();
      if (r.y < 70 || r.y + r.height > height) continue;
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 3 });
      await page.waitForTimeout(500);
      sizes.add(Math.round((await page.locator(".peek").boundingBox()).width));
    }
    assert.equal(sizes.size, 1, `${width}: ${[...sizes]}`);
  }
  const page = await open("/openings/italian-game/", { reducedMotion: "no-preference" }), line = page.locator("[data-groups] a[data-load]:visible").first();
  await line.scrollIntoViewIfNeeded();
  await line.hover();
  await page.locator(".peek").waitFor({ state: "visible" });
  await line.click();
  assert.ok(await page.locator(".peek").isHidden());
  assert.deepEqual(page.errors, []);
});

// Without an address for the money it's closed. To test it with another one: TIP_LINK=https://paypal.me/example npx astro build --outDir <folder>, then SITE_URL=<where it's served>.
test("the tip jar: closed with no way in, or open and it matches the piece you pick", async () => {
  const page = await open("/"), way = page.locator('.site-foot a[href$="/tip/"]');
  const there = (await page.request.get(`${SITE}/tip/`)).status() === 200;
  assert.equal(await way.count(), there ? 1 : 0);
  if (!there) return;
  assert.equal(await page.locator('.site-head a[href$="/tip/"]').count(), 0, "not in the menu");
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const [jar, words, link] = await Promise.all([page.locator(".site-foot .tip-jar"), page.locator(".leave-tip > span"), way].map((l) => l.boundingBox()));
    assert.ok(jar.height >= 40 && jar.height <= 48 && jar.x + jar.width < link.x && link.x + link.width <= width && Math.abs(jar.y + jar.height / 2 - words.y - words.height / 2) < 2, `${width}: the logo stands beside the link`);
    await page.locator(".site-foot .tip-jar").scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(() => { const r = document.querySelector(".site-foot .tip-jar").getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("a")?.pathname.endsWith("/tip/"); }), `${width}: and is part of it`);
  }
  for (const path of ["/openings/italian-game/", "/openings/", "/learn/", "/me/"]) {
    const line = (await open(path)).locator(".leave-tip");
    assert.deepEqual(await line.evaluate((p) => { const s = getComputedStyle(p); return [s.backgroundColor, s.paddingLeft, getComputedStyle(p, "::before").content]; }), ["rgba(0, 0, 0, 0)", "0px", "none"], path);
  }
  for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 812, height: 375 }, { width: 1440, height: 900 }]) {
    const jar = await open("/tip/", { viewport, javaScriptEnabled: false });
    const rank = await jar.locator(".rank").boundingBox();
    assert.ok(viewport.width === 812 || rank.y + rank.height <= viewport.height, `${viewport.width}: the pieces are on the first screen`);
    assert.deepEqual(await jar.locator(".rank label > :is(span, strong)").evaluateAll((all) => all.filter((el) => el.offsetWidth > el.parentElement.clientWidth).map((el) => el.textContent)), [], `${viewport.width}: every word fits its square`);
    for (const [piece, says] of [["p", "Tip $1"], ["n", "Tip $3"], ["r", "Tip $5"], ["q", "Tip $9"], ["k", "Choose an amount"]]) {
      await jar.locator(`[value=${piece}]`).check();
      const button = jar.locator(".picked a:visible");
      assert.equal(await button.count(), 1);
      const goes = await button.getAttribute("href"), exact = /paypal/.test(goes);
      assert.equal(await button.innerText(), exact ? says : "Go to Ko-fi");
      if (!exact && says.includes("$")) assert.match(await jar.locator(".picked p:visible").innerText(), new RegExp(`Choose \\${says.slice(4)} on Ko-fi`));
      assert.match(goes, exact ? /^https:\/\/(www\.)?paypal/ : /^https:\/\/ko-fi\.com\/\w+$/);
      const inside = await jar.locator(".in").evaluateAll((all) => { const g = document.querySelector(".jar .glass").getBoundingClientRect(); return all.filter((el) => { const r = el.getBoundingClientRect(); return r.top > g.top && r.bottom <= g.bottom + 6; }).map((el) => el.dataset.in); });
      assert.deepEqual(inside, [piece]);
    }
  }
});

test("a small board plays its moves on hover and settles back", async () => {
  const page = await open("/openings/", { reducedMotion: "no-preference" });
  const card = page.locator(".cards li:visible a").first(), moved = () => card.locator('.diagram [style*="translate"]').count();
  await card.hover();
  await page.waitForTimeout(500);
  assert.ok(await moved() > 0);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(100);
  assert.equal(await moved(), 0);
  assert.deepEqual(page.errors, []);
});

test("touch: a button on each line opens the moves, and can open the line", async () => {
  const page = await open("/openings/italian-game/", { hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } });
  const button = page.getByRole("button", { name: "See the moves: Hungarian Defense" }).first();
  await button.tap();
  await page.locator(".peek-sheet[open]").waitFor();
  assert.equal(await text(page, ".peek-sheet .on"), "Be7");
  await page.getByRole("button", { name: "Close" }).tap();
  assert.equal(await page.locator(".peek-sheet[open]").count(), 0);
  await button.tap();
  await Promise.all([page.waitForURL(/m=e4_e5_Nf3_Nc6_Bc4_Be7/), page.getByRole("button", { name: "Open this line" }).tap()]);
});

test("pop-up boards never block the list, run off the screen or outlive their line", async () => {
  for (const [width, height] of [[1440, 900], [1024, 700], [768, 1024]]) {
    const page = await open("/openings/?view=lines", { viewport: { width, height } }), pop = page.locator(".peek");
    const rows = page.locator(".lines a");
    await rows.nth(3).evaluate((el) => el.scrollIntoView({ block: "center" }));
    for (let i = 1; i < 5; i++) {
      const r = await rows.nth(i).boundingBox();
      await page.mouse.move(r.x + 90, r.y + r.height / 2, { steps: 5 });
      await page.waitForTimeout(450);
      assert.equal(await text(page, ".peek-name"), await rows.nth(i).locator(".who").innerText(), `${width}: row ${i} opens`);
      const b = await pop.boundingBox();
      assert.ok(b.x >= 0 && b.y >= 64 && b.x + b.width <= width && b.y + b.height <= height, `${width}: on screen`);
    }
  }
  const page = await open("/openings/italian-game/"), pop = page.locator(".peek");
  const line = page.locator("[data-groups] a:visible").first();
  await line.focus();
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  assert.ok(await pop.isHidden(), "following a line cancels its pop-up");
  await line.scrollIntoViewIfNeeded();
  await page.mouse.move(5, 300);
  await line.hover();
  await pop.waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await line.locator(".more").hover();
  await page.waitForTimeout(600);
  assert.ok(await pop.isHidden(), "Escape holds until the pointer leaves");
});

test("touch: the practice list and a phone held sideways", async () => {
  const saved = { a: { slug: "italian-game", name: "Italian Game", moves: "e4_e5_Nf3_Nc6_Bc4", side: "w", box: 0, due: 0, misses: 0, at: 1 } };
  for (const viewport of [{ width: 375, height: 667 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    const page = await open("/learn/", { hasTouch: true, isMobile: true, viewport });
    await page.evaluate((v) => localStorage.setItem("still-in-book:v1", JSON.stringify(v)), saved);
    await page.reload({ waitUntil: "networkidle" });
    const [a, b] = [await page.locator(".peek-open").boundingBox(), await page.getByRole("button", { name: "Remove Italian Game" }).boundingBox()];
    assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${viewport.width}: buttons don't overlap`);
  }
  const page = await open("/openings/italian-game/", { hasTouch: true, isMobile: true, viewport: { width: 812, height: 375 } });
  await page.locator(".peek-open:visible").first().tap();
  await page.locator(".peek-sheet[open]").waitFor();
  assert.ok((await page.locator(".peek-sheet .board").boundingBox()).width > 300);
  assert.ok((await page.getByRole("button", { name: "Close" }).boundingBox()).y < 375 - 44);
});
});

const settled = (page) => page.locator(".site-head").evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));

test("the island draws in when you scroll, stays, and opens again at the top, without moving the page", async () => {
  for (const [path, viewport] of [["/", { width: 1280, height: 860 }], ["/", { width: 375, height: 667 }], ["/openings/", { width: 375, height: 667 }], ["/openings/italian-game/", { width: 768, height: 1024 }]]) {
    const page = await open(path, { reducedMotion: "no-preference", viewport });
    const bar = page.locator(".head-bar"), wide = viewport.width >= 720;
    const start = () => page.evaluate(() => document.querySelector("main").getBoundingClientRect().top + scrollY);
    await settled(page);
    const first = await start(), full = await bar.boundingBox();
    assert.ok(full.y >= 8 && full.x >= 8 && full.x + full.width <= viewport.width - 8, "clear of the edges");
    await page.evaluate(() => scrollTo(0, 700));
    await page.locator(".site-head.drawn-in").waitFor();
    await settled(page);
    const small = await bar.boundingBox();
    assert.equal(small.y, 8);
    assert.equal(small.height, wide ? 60 : 54);
    if (wide) assert.ok(small.width < full.width - 30 && Math.abs(small.x + small.width / 2 - viewport.width / 2) < 1, "smaller, and in the middle");
    assert.equal(await page.locator(".head-row").evaluate((el) => el.scrollWidth - el.clientWidth), 0, "everything fits");
    for (const a of await page.locator(".site-head :is(nav a, .head-menu):visible").all()) assert.ok((await a.boundingBox()).height >= 44);
    assert.equal(await start(), first, "the page below stays where it was");
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(() => !document.querySelector(".site-head").classList.contains("drawn-in"));
    await settled(page);
    assert.deepEqual(await bar.boundingBox(), full);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

test("no page moves when the menu draws in", async () => {
  const page = await open("/", { reducedMotion: "no-preference" });
  for (const path of ["/", "/openings/", "/openings/italian-game/", "/explore/", "/learn/", "/community/", "/me/", "/privacy/", "/nope/"]) {
    await page.goto(SITE + path, { waitUntil: "networkidle" });
    const at = () => page.evaluate(() => { const m = document.querySelector("main"), h = document.querySelector(".site-head"); return [m.offsetTop, h.offsetHeight, getComputedStyle(h).marginTop].join(); });
    const first = await at();
    await page.evaluate(() => scrollTo(0, 200));
    await page.locator(".site-head.drawn-in").waitFor();
    assert.equal(await at(), first, path);
  }
  await page.context().close();
});

test("the menu drops in for someone arriving, and holds still between our own pages", async () => {
  const page = await open("/", { reducedMotion: "no-preference" });
  const drops = () => page.locator(".head-bar").evaluate((el) => getComputedStyle(el).animationName);
  assert.equal(await drops(), "drop-in");
  await page.click(".site-head nav a >> text=Learn");
  await page.waitForURL("**/learn/");
  assert.equal(await drops(), "none");
});

test("the menu arrives whole, in one move, and a page put back halfway down has it small from the start", async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" })).newPage();
  // Notes where the menu is, how wide, and whether any of it is cut off, on every frame.
  await page.addInitScript(() => { const seen = (window.seen = []); (function look() { const b = document.querySelector(".head-bar"); if (b) { const r = b.getBoundingClientRect(); seen.push([Math.round(r.y), Math.round(r.width), getComputedStyle(b).clipPath]); } requestAnimationFrame(look); })(); });
  await page.goto(SITE + "/openings/", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const seen = await page.evaluate(() => window.seen);
  assert.ok(seen.every(([, , cut]) => cut === "none"), "never cut");
  assert.equal(new Set(seen.map(([, w]) => w)).size, 1, "never stretched");
  assert.ok(seen.every(([y], i) => !i || y >= seen[i - 1][0]) && seen[0][0] < -40 && seen.at(-1)[0] === 12, `one way down: ${[...new Set(seen.map(([y]) => y))]}`);
  await page.evaluate(() => scrollTo({ top: 900, behavior: "instant" }));
  await page.waitForTimeout(700);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const again = await page.evaluate(() => ({ y: scrollY, widths: [...new Set(window.seen.filter(([y]) => y > -50).map(([, w]) => w))], small: document.querySelector(".head-bar").offsetWidth }));
  assert.ok(again.y > 500 && again.widths.length === 1 && again.widths[0] === again.small, JSON.stringify(again));
});

test("the marker glides to the link you point or tab to, then goes back to the current page", async () => {
  const page = await open("/learn/");
  const under = (name) => page.waitForFunction((name) => {
    const nav = document.querySelector(".site-head nav"), m = nav.querySelector(".marker"), css = getComputedStyle(m), n = nav.getBoundingClientRect();
    const a = [...nav.querySelectorAll("a")].find((x) => x.textContent.startsWith(name)).getBoundingClientRect();
    return css.visibility === "visible" && Math.abs(a.left - n.left - parseFloat(css.getPropertyValue("--l"))) < 1 && Math.abs(m.offsetWidth - parseFloat(css.getPropertyValue("--r")) - (a.right - n.left)) < 1;
  }, name);
  await under("Learn");
  await page.hover(".site-head nav a >> text=Openings");
  await under("Openings");
  await page.mouse.move(400, 600);
  await under("Learn");
  await page.locator(".brand").focus();
  await page.keyboard.press("Tab");
  await under("Openings");
  await page.keyboard.press("Tab");
  await under("Explore");
  // The mouse can borrow the square, but the link the keyboard is on always shows a ring.
  const ring = () => page.evaluate(() => { const a = document.activeElement; return getComputedStyle(a, "::after").content !== "none" ? "white" : getComputedStyle(a).outlineColor; });
  assert.equal(await ring(), "white");
  await page.hover(".site-head nav a >> text=Community");
  await under("Community");
  assert.doesNotMatch(await ring(), /white|, 0\)$|transparent/);
  await page.mouse.move(400, 600);
  await under("Explore");
  assert.equal(await ring(), "white");
  const none = await open("/privacy/");
  assert.equal(await none.locator(".marker").evaluate((el) => getComputedStyle(el).visibility), "hidden");
  // The white copy of the words sits exactly over the real ones.
  for (const width of [720, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const off = await page.evaluate(() => { const shown = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect()), a = shown(".site-head nav a:not(.btn)"), b = shown(".marker span"); return a.length === b.length ? Math.max(...a.map((r, i) => Math.abs(r.left - b[i].left) + Math.abs(r.width - b[i].width))) : 99; });
    assert.ok(off < 1, `${width}: ${off}`);
  }
});

test("signed out, the menu offers Sign up and Sign in; signed in, it shows Me", async () => {
  const shown = (page) => page.locator(".site-head nav a").evaluateAll((all) => all.filter((a) => a.offsetWidth).map((a) => a.innerText.trim()));
  for (const width of [1280, 768, 375, 320]) {
    const page = await open("/", { viewport: { width, height: 700 } }), menu = async () => { if (width < 720) { assert.deepEqual(await shown(page), [], "tucked away"); await page.click(".head-menu"); } };
    await menu();
    assert.deepEqual(await shown(page), ["Openings", "Explore", "Learn", "Community", "Sign in", "Sign up"]);
    assert.equal(await page.locator(".head-row").evaluate((el) => el.scrollWidth - el.clientWidth), 0, `${width}`);
    await page.context().addCookies([{ name: "sib-account", value: "someone", url: page.url() }]);
    await page.reload();
    await menu();
    assert.deepEqual(await shown(page), ["Openings", "Explore", "Learn", "Community", "Me"]);
    await page.context().close();
  }
});

test("pieces fall into the footer once, and the king tips over", async () => {
  const page = await open("/learn/", { reducedMotion: "no-preference", viewport: { width: 1280, height: 600 } });
  const king = page.locator(".fallen .king"), lying = () => king.evaluate((el) => { const b = el.querySelector("use").getBoundingClientRect(); return b.width > b.height; });
  assert.equal(await page.locator(".fallen.played").count(), 0);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.locator(".fallen.played").waitFor();
  const long = await page.evaluate(async () => { const all = document.querySelector(".fallen").getAnimations({ subtree: true }); const end = Math.max(...all.map((a) => a.effect.getComputedTiming().endTime)); await Promise.all(all.map((a) => a.finished)); return end; });
  assert.ok(long < 1500, `${long}ms`);
  assert.ok(await lying());
  await page.evaluate(() => scrollTo(0, 0));
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.querySelector(".fallen").getAnimations({ subtree: true }).length), 0);
});

test("the pieces wait until their strip of board is on screen and has stayed there", async () => {
  const page = await open("/learn/", { reducedMotion: "no-preference", viewport: { width: 1280, height: 600 } });
  const strip = page.locator(".fallen"), floor = () => page.evaluate(() => { const b = document.querySelector(".fallen .floor").getBoundingClientRect(); return b.top + scrollY; });
  await page.evaluate((y) => scrollTo(0, y - innerHeight - 10), await floor());
  await page.waitForTimeout(400);
  assert.match(await strip.getAttribute("class"), /waits/, "only the empty top of the strip shows");
  await page.evaluate((y) => scrollTo(0, y - innerHeight + 80), await floor());
  await page.waitForTimeout(60);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(400);
  assert.match(await strip.getAttribute("class"), /waits/, "a glimpse isn't enough");
  await page.evaluate(() => scrollTo(0, 1e6));
  await page.locator(".fallen.played").waitFor();
});

test("the menu stays clear of pop-up boards, and leaves the screen to the board on a phone held sideways", async () => {
  const page = await open("/openings/italian-game/", { reducedMotion: "no-preference" });
  const row = page.locator(".rows a[data-peek]").first();
  await row.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 85));
  await page.locator(".site-head.drawn-in").waitFor();
  await page.waitForTimeout(600);
  await row.hover();
  await page.locator(".peek").first().waitFor();
  assert.ok((await page.locator(".peek").first().boundingBox()).y >= 68);
  const phone = await open("/", { reducedMotion: "no-preference", viewport: { width: 667, height: 375 } });
  assert.ok(await phone.evaluate(() => !!document.elementFromPoint(300, 30).closest(".head-bar")), "it's there at the top");
  await phone.evaluate(() => scrollTo(0, 400));
  await phone.waitForTimeout(400);
  assert.ok((await phone.locator(".head-bar").boundingBox()).y < -60);
  await phone.setViewportSize({ width: 375, height: 667 });
  await phone.waitForFunction(() => document.querySelector(".head-bar").getBoundingClientRect().top === 8);
});

test("the picks stay square at every width that sets them side by side", async () => {
  const page = await open("/");
  for (const width of [768, 820, 1000, 1180, 1240, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const over = await page.locator(".picks li").evaluateAll((all) => all.map((li) => li.querySelector(".words").offsetHeight - li.querySelector(".diagram").getBoundingClientRect().height));
    assert.ok(over.every((n) => Math.abs(n) <= 1), `${width}: ${over}`);
  }
});

test("without motion or without JavaScript the menu stays put and the pieces have already landed", async () => {
  for (const opts of [{}, { javaScriptEnabled: false, reducedMotion: "no-preference" }]) {
    const page = await open("/learn/", { viewport: { width: 1280, height: 600 }, ...opts });
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 5000);
    await page.waitForTimeout(300);
    assert.equal((await page.locator(".site-head .head-bar").boundingBox()).y, 12);
    const floor = await page.locator(".fallen .floor").boundingBox();
    for (const p of await page.locator(".fallen .drop svg:not(.king)").all()) { const b = await p.boundingBox(); assert.ok(b.y + b.height > floor.y && b.y < floor.y, "standing on the board"); }
    await page.context().close();
  }
});

test("pointing at a menu link loads the page early, and nothing loads from the server that way", async () => {
  const page = await open("/");
  assert.equal(await page.locator('a[data-astro-prefetch][href*="/api/"]').count(), 0);
  const early = page.waitForRequest((r) => r.url().endsWith("/openings/"));
  await page.hover(".site-head nav a >> text=Openings");
  await early;
});

test("every board is eight even squares by eight, at every size and in every mode", async () => {
  await Promise.all([[375, 667], [640, 960], [768, 1024], [844, 390], [1440, 900]].map(async ([width, height]) => {
    for (const path of ["/", "/explore/", "/explore/?m=e4_c5_Nf3", "/openings/italian-game/", "/openings/italian-game/?learn=w", "/openings/caro-kann-defense/?try"]) {
      const page = await open(path, { viewport: { width, height } });
      await page.locator("[data-board] .can-move").first().waitFor({ timeout: 4000 }).catch(() => {});
      const bad = await page.evaluate(() => { const b = document.querySelector("[data-board] .squares").getBoundingClientRect(), n = b.width / 8, m = b.height / 8; return [...document.querySelectorAll("[data-board] .squares > [data-sq]")].filter((e, i) => { const r = e.getBoundingClientRect(); return Math.abs(r.left - b.left - (i % 8) * n) > 1.5 || Math.abs(r.top - b.top - Math.floor(i / 8) * m) > 1.5 || Math.abs(r.width - n) > 1.5; }).length; });
      assert.equal(bad, 0, `${path} ${width}`);
      await page.context().close();
    }
  }));
});

test("resting on a link gets the next page ready, but never the account pages or the lines with a pop-up board", async () => {
  const page = await open("/openings/italian-game/");
  const hit = await page.evaluate(() => {
    const [{ eagerness, where: { and: [all, ...nots] } }] = JSON.parse(document.querySelector('script[type="speculationrules"]').textContent).prerender;
    const under = (href, rule) => href.startsWith(rule.slice(0, -1));
    const takes = (a) => { const path = a.getAttribute("href"); return a.origin === location.origin && under(a.pathname, all.href_matches) && !nots.some(({ not }) => (not.href_matches ? under(a.pathname, not.href_matches) : a.matches(not.selector_matches))) && path; };
    const links = [...document.links].map((a) => ({ to: takes(a), path: a.getAttribute("href"), peek: !!a.dataset.peek }));
    return { eagerness, yes: links.filter((l) => l.to).map((l) => l.path), peeks: links.filter((l) => l.peek && l.to).length };
  });
  assert.equal(hit.eagerness, "moderate");
  assert.ok(["/", "/openings/", "/explore/", "/learn/", "/privacy/"].every((p) => hit.yes.includes(p)), hit.yes.join());
  assert.ok(!hit.yes.some((p) => /^\/(api|me|players|community)\//.test(p) || p.startsWith("#")) && !hit.peeks, hit.yes.join());
});

test("a page made ready early waits to be opened: no account calls, no moves on its own, and a fresh copy if things changed", async () => {
  const context = await browser.newContext({ reducedMotion: "reduce" }), page = await context.newPage(), asked = [];
  await context.addCookies([{ name: "sib-account", value: "someone", url: SITE }]);
  page.on("request", (r) => { if (r.url().includes("/api/")) asked.push(r.url()); });
  await page.route("**/api/**", (r) => r.fulfill({ status: 503, json: { error: "No" } }));
  await page.addInitScript(() => { if (sessionStorage.getItem("opened")) return; window.away = true; Object.defineProperty(document, "prerendering", { get: () => window.away }); window.arrive = () => { window.away = false; sessionStorage.setItem("opened", "1"); document.dispatchEvent(new Event("prerenderingchange")); }; });
  await page.goto(`${SITE}/openings/caro-kann-defense/?learn=b`, { waitUntil: "networkidle" });
  const moved = () => page.locator('[data-board] [data-sq="e4"] .piece, [data-board] [data-sq="e4"][aria-label*="pawn"]').count();
  await page.waitForTimeout(1200);
  assert.deepEqual([asked.length, await moved()], [0, 0]);
  await page.evaluate(() => window.arrive());
  await page.waitForFunction(() => document.querySelector('[data-board] [data-sq="e4"]')?.getAttribute("aria-label")?.includes("pawn"));
  assert.ok(asked.length > 0);
  // From memory as Black, White moves once and then it's your turn.
  await page.evaluate(() => sessionStorage.removeItem("opened"));
  await page.goto(`${SITE}/openings/queens-gambit-declined/?m=d4_d5_c4_e6&learn=b&recall`, { waitUntil: "networkidle" });
  await page.evaluate(() => window.arrive());
  await page.waitForTimeout(2600);
  assert.match(await page.innerText("[data-note]"), /White played 1\.d4/);
  await page.evaluate(() => sessionStorage.removeItem("opened"));
  await page.goto(`${SITE}/learn/`, { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.setItem("still-in-book:v1", "{}"); window.old = true; });
  await Promise.all([page.waitForEvent("load"), page.evaluate(() => window.arrive())]);
  assert.equal(await page.evaluate(() => window.old), undefined);
  await context.close();
});

test("the book's data files are named after what's in them, so browsers can keep them", async () => {
  const context = await browser.newContext(), page = await context.newPage(), files = [];
  page.on("request", (r) => { if (r.url().endsWith(".json")) files.push(new URL(r.url()).pathname); });
  for (const path of ["/explore/", "/openings/?view=lines"]) await page.goto(SITE + path, { waitUntil: "networkidle" });
  assert.ok(files.length >= 2 && files.every((f) => /^\/assets\/\w+\.[\w-]{8}\.json$/.test(f)), files.join());
  await context.close();
});

test("Explore's two pages start and end level", async () => {
  for (const [width, height] of [[700, 900], [768, 1024], [820, 1180], [900, 700], [1024, 768], [1280, 720], [1440, 900], [1920, 1080]]) {
    const page = await open("/explore/", { viewport: { width, height } });
    await page.locator(".replies.full").waitFor();
    const at = await page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return { name: r("[data-idle] h1").top, board: r("[data-board]").top, list: r("[data-replies]").bottom, note: r(".stage").bottom, right: r("[data-board]").left - r("[data-replies]").right, over: document.documentElement.scrollWidth - innerWidth }; });
    const said = `${width}x${height}: ${JSON.stringify(at)}`;
    assert.ok(Math.abs(at.list - at.note) <= 2 && at.right > 0 && at.over <= 0 && at.note <= height, said);
    if (width >= 900) assert.ok(Math.abs(at.name - at.board) <= 2, said);
    const top = await page.locator("[data-replies]").boundingBox();
    await page.click(".replies button >> nth=0");
    await page.locator("[data-family]", { hasText: "King's Pawn Game" }).waitFor();
    assert.ok(Math.abs((await page.locator("[data-board]").boundingBox()).y - at.board) <= 1, `${width}: the board stays put`);
    assert.ok(Math.abs((await page.locator("[data-replies]").boundingBox()).y - top.y) <= 2, `${width}: the list stays put`);
    await page.click(".replies .wide").catch(() => {});
    await page.context().close();
  }
});

test("tablets: an opening's moves sit beside its board, and nothing runs into anything else", async () => {
  for (const [width, height] of [[700, 900], [768, 1024], [820, 1180], [899, 1200]]) for (const mode of ["watch", "learn", "reply"]) {
    const page = await open("/openings/queens-gambit-declined/", { viewport: { width, height } });
    await page.click(`[data-mode="${mode}"]`);
    await page.waitForTimeout(150);
    const m = await page.evaluate(() => { const see = [...document.querySelectorAll(".opening .next > *")].filter((e) => e.offsetHeight).map((e) => { const r = e.getBoundingClientRect(); return [e.className || "moves", r.left, r.top, r.right, r.bottom, e.scrollWidth - e.clientWidth]; }); const b = document.querySelector(".right").getBoundingClientRect(); see.push(["board", b.left, b.top, b.right, b.bottom, 0]); return { board: document.querySelector("[data-board]").getBoundingClientRect().width, hit: see.flatMap((a, i) => see.slice(i + 1).filter((c) => a[1] < c[3] - 1 && c[1] < a[3] - 1 && a[2] < c[4] - 1 && c[2] < a[4] - 1).map((c) => `${a[0]} on ${c[0]}`)), out: see.filter((x) => x[5] > 1).map((x) => x[0]), over: document.documentElement.scrollWidth - innerWidth }; });
    assert.ok(m.board >= 320 && !m.hit.length && !m.out.length && m.over <= 0, `${width} ${mode}: ${JSON.stringify(m)}`);
    const row = await page.evaluate(() => { const c = [...document.querySelectorAll(".stage .controls")].find((e) => e.offsetHeight).getBoundingClientRect(); return { end: c.bottom, tall: innerHeight, }; });
    assert.ok(row.end <= row.tall, `${width} ${mode}: ${JSON.stringify(row)}`);
    await page.context().close();
  }
});

test("a phone held sideways fits the board and its buttons on one screen", async () => {
  for (const [width, height] of [[667, 375], [844, 390], [932, 430]]) for (const path of ["/openings/italian-game/", "/explore/", "/"]) {
    const page = await open(path, { viewport: { width, height }, hasTouch: true, isMobile: true });
    await page.evaluate(() => scrollTo(0, 60));
    await page.waitForTimeout(150);
    const m = await page.evaluate(() => { const b = document.querySelector("[data-board]").getBoundingClientRect(), row = [...document.querySelectorAll(".stage .controls")].find((e) => e.offsetHeight), c = row.getBoundingClientRect(); return { top: b.top, end: c.bottom, row: c.height, tall: innerHeight }; });
    assert.ok(m.top >= 0 && m.end <= m.tall && m.row <= 46, `${path} ${width}: ${JSON.stringify(m)}`);
    if (path.startsWith("/openings/")) {
      await page.click('[data-mode="learn"]');
      await page.evaluate(() => scrollTo(0, 200));
      const note = await page.locator("[data-note] p").first().boundingBox();
      assert.ok(note.y + note.height <= height, `${width}: what to play is on screen, ${JSON.stringify(note)}`);
      await page.click('[data-mode="reply"]');
      await page.evaluate(() => scrollTo(0, 200));
      const answer = await page.locator("[data-note] p").first().boundingBox();
      assert.ok(answer.y + 20 <= height, `${width}: so is the answer, ${JSON.stringify(answer)}`);
    }
    await page.context().close();
  }
});

const steps = (page) => page.evaluate(() => { const s = [...document.querySelectorAll(".track i")]; return { trod: s.filter((x) => x.classList.contains("trod")).length - 1, lost: s.findIndex((x) => x.classList.contains("lost")), at: +getComputedStyle(document.querySelector(".pawn")).getPropertyValue("--at"), down: document.querySelector(".pawn").classList.contains("down"), note: document.querySelector("[data-walk-note]").textContent }; });

test("the pawn walks one square per book move, falls on the first that isn't, and comes back", async () => {
  const page = await open("/");
  assert.match((await steps(page)).note, /longest line in the book is 18 moves/);
  await tap(page, "e2", "e4");
  assert.deepEqual(await steps(page), { trod: 1, lost: -1, at: 1, down: false, note: "Move 1 of 18, still in book" });
  await tap(page, "c7", "c5"); await tap(page, "g1", "f3");
  assert.equal((await steps(page)).note, "Move 2 of 18, still in book");
  await tap(page, "h7", "h5");
  assert.deepEqual(await steps(page), { trod: 3, lost: 4, at: 4, down: true, note: "You stayed in book for 1½ moves" });
  await tap(page, "a2", "a3");
  assert.equal((await steps(page)).at, 4, "it stays where it fell");
  await page.click("[data-return]");
  assert.deepEqual(await steps(page), { trod: 3, lost: -1, at: 3, down: false, note: "Move 2 of 18, still in book" });
  await page.click("[data-reset]");
  assert.equal((await steps(page)).at, 0);
  assert.deepEqual(page.errors, []);
});

test("the walk stays honest when a game leaves book and returns, repeats moves, or reaches the last square", async () => {
  const page = await open("/");
  const play = async (...moves) => { for (const m of moves) await tap(page, m.slice(0, 2), m.slice(2)); };
  await play("a2a3", "c7c5", "e2e4");
  await page.waitForFunction(() => /back in book/.test(document.querySelector("[data-walk-note]").textContent));
  assert.deepEqual(await steps(page), { trod: 2, lost: 2, at: 3, down: false, note: "Move 2 of 18, back in book" });
  await page.click("[data-reset]");
  await play("g1f3", "g8f6", "f3g1", "f6g8");
  assert.equal(await page.textContent("[data-family]"), "Starting position");
  assert.ok(await page.isHidden("[data-read]"));
  for (let i = 0; i < 9; i++) await play("g1f3", "g8f6", "f3g1", "f6g8");
  assert.equal((await steps(page)).note, "Still in book after 20 moves");
  assert.equal((await steps(page)).at, 36);
  await play("g1h3", "g8h6", "h3g1", "h6g8", "g1h3", "a7a5", "h3g5", "a5a4", "g5h7");
  assert.equal((await steps(page)).down, true);
  assert.ok(await page.evaluate(() => document.querySelector(".pawn").classList.contains("edge")), "it falls back, not off the screen");
  assert.deepEqual(page.errors, []);
});

test("turning a tablet keeps the longer list, focus and the piece in hand", async () => {
  const page = await open("/", { viewport: { width: 1000, height: 800 } });
  await page.click(".replies .wide");
  assert.equal(await page.locator(".replies li").count(), 20);
  await page.locator(".replies button").nth(14).focus();
  await page.setViewportSize({ width: 880, height: 1000 });
  await page.waitForTimeout(150);
  assert.equal(await page.locator(".replies li").count(), 20);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll(".replies button")].indexOf(document.activeElement)), 14);
  await page.click('[data-board] [data-sq="e2"]');
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.waitForTimeout(150);
  await page.click('[data-board] [data-sq="e4"]');
  assert.equal(await page.textContent("[data-family]"), "King's Pawn Game");
});

test("the first screen fits: board, buttons and the pawn's walk", async () => {
  for (const [width, height, whole] of [[1440, 900, true], [1280, 720, true], [1024, 768, true], [1920, 1080, true], [1920, 1200, true], [2560, 1300, true], [3840, 2160, true], [768, 1024, true], [375, 667, false], [360, 640, false], [932, 430, false], [667, 375, false]]) {
    const page = await open("/", { viewport: { width, height } });
    const box = await page.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); return { wide: document.documentElement.scrollWidth, walk: b(".walk").bottom, controls: b("[data-board]").bottom + 56, head: (() => { const r = document.createRange(); r.selectNodeContents(document.querySelector(".opener .big")); return r.getBoundingClientRect().right; })(), page: b(".opener .head").right }; });
    assert.equal(box.wide, width);
    assert.ok(box.head <= box.page - 8, `${width}x${height}: the headline ends at ${box.head}, its page at ${box.page}`);
    if (whole) assert.ok(box.walk <= height + 1, `${width}x${height}: the walk ends at ${box.walk}`);
    else if (width < 600) assert.ok(box.walk < 300, "phones show the walk above the board");
    if (width < 600) assert.ok(box.controls <= height + 24, `${width}x${height}: the buttons end at ${box.controls}`);
    await page.context().close();
  }
});

test("every opening's name fits the big headline", async () => {
  const names = JSON.parse(await readFile("src/data/generated/families.json", "utf8")).map((f) => f.name);
  for (const [width, height] of [[900, 1200], [1024, 768], [1440, 900], [1920, 1080], [932, 430]]) {
    const page = await open("/", { viewport: { width, height } });
    await tap(page, "e2", "e4");
    const bad = await page.evaluate((names) => {
      const el = document.querySelector("[data-family]");
      return names.filter((n) => {
        el.textContent = n;
        el.style.setProperty("--long", `${Math.max(...n.split(/\s|(?<=-)/).map((w) => w.length))}`);
        return el.scrollWidth > el.clientWidth;
      });
    }, names);
    assert.deepEqual(bad, [], `${width}`);
    await page.context().close();
  }
});

test("the set falls onto the board and is ready to play", async () => {
  const page = await open("/", { reducedMotion: "no-preference", viewport: { width: 1440, height: 900 } });
  await page.waitForFunction(() => !document.querySelector(".intro"));
  await tap(page, "e2", "e4");
  await page.locator("[data-family]", { hasText: "King's Pawn Game" }).waitFor();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("the knight always lands on the same square, stays there and never covers words", async () => {
  await Promise.all([[375, 667], [768, 1024], [900, 900], [1280, 720], [1440, 900]].map(async ([width, height]) => {
    const page = await open("/", { reducedMotion: "no-preference", viewport: { width, height } });
    const look = async () => {
      await page.waitForFunction(() => { const k = document.querySelector(".rover"); return k.style.visibility === "visible" && !k.getAnimations().length; });
      return page.evaluate(() => {
        const el = document.querySelector(".rover"), k = el.getBoundingClientRect(), b = document.querySelector("[data-board]").getBoundingClientRect(), h = document.querySelector(".opener .head").getBoundingClientRect();
        const beside = b.left >= h.right - 1, range = document.createRange(), text = document.createTreeWalker(document.querySelector(".opener"), NodeFilter.SHOW_TEXT);
        let over = 0;
        while (text.nextNode()) {
          if (!text.currentNode.nodeValue.trim() || text.currentNode.parentElement.closest(".vh, .board, .walk")) continue;
          range.selectNodeContents(text.currentNode);
          for (const r of range.getClientRects()) over = Math.max(over, Math.max(0, Math.min(k.right, r.right) - Math.max(k.left, r.left)) * Math.max(0, Math.min(k.bottom, r.bottom) - Math.max(k.top, r.top)) / k.width ** 2);
        }
        return { at: [(k.left - b.left) / k.width, (beside ? k.top - b.top : k.bottom - h.bottom) / k.width].map((n) => Math.round(n * 10) / 10).join(), over, shown: getComputedStyle(el).opacity === "1", inside: k.left >= h.left - 1 && k.right <= h.right + 1 };
      });
    };
    const first = await look();
    assert.ok(first.shown && first.inside, `${width}`);
    for (const [from, to] of [["e2", "e4"], ["c7", "c5"], ["g1", "f3"], ["d7", "d6"], ["d2", "d4"]]) {
      await tap(page, from, to);
      const now = await look();
      assert.equal(now.at, first.at, `${width} after ${to}`);
      assert.ok(!now.shown || now.over <= 0.06, `${width} after ${to}: covers ${now.over}`);
    }
    await page.reload();
    assert.equal((await look()).at, first.at, `${width} on another visit`);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }));
});

test("the footer's pieces can be thrown about, stay in their strip, come to rest and stand up again", async () => {
  for (const viewport of [{ width: 1280, height: 860 }, { width: 375, height: 667 }]) {
    const page = await open("/privacy/", { reducedMotion: "no-preference", viewport });
    await page.locator(".fallen").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.locator(".fallen.loose").waitFor();
    const spots = () => page.locator(".drop svg:visible use").evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }));
    const before = await spots(), q = await page.locator(".drop svg:has([href='#q'])").boundingBox(), stage = await page.locator(".drop").boundingBox();
    const [x, y] = [q.x + q.width / 2, q.y + q.height * 0.7];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(60);
    assert.ok((await spots()).every((s, i) => Math.abs(s[1] - before[i][1]) <= 2), "nothing jumps when you pick one up");
    await page.mouse.move(x, y - q.height, { steps: 5 });
    await page.mouse.move(x + 3 * q.width, y - 20, { steps: 4 });
    await page.mouse.up();
    let last = "", now = "x";
    for (let i = 0; i < 40 && last !== now; i++) { last = now; await page.waitForTimeout(300); now = JSON.stringify(await spots()); }
    assert.equal(last, now, "it all comes to rest");
    assert.notEqual(now, JSON.stringify(before));
    assert.ok(Math.max(...JSON.parse(now).map((p) => p[1])) < stage.y + stage.height && (await page.locator(".drop svg:has([href='#q']) use").boundingBox()).y > stage.y + stage.height - 2.2 * q.height, "the thrown one fell back down");
    // Then the drawing stops too: nothing changes for a quarter of a second, within eight.
    await page.evaluate(() => { window.drew = performance.now(); new MutationObserver(() => { window.drew = performance.now(); }).observe(document.querySelector(".drop"), { subtree: true, attributes: true }); });
    await page.waitForFunction(() => performance.now() - window.drew > 250, null, { timeout: 8000 });
    const slack = q.height * 0.35; // The boxes measured here are bigger than the turned shapes inside them.
    for (const [l, t, r, b] of JSON.parse(now)) assert.ok(l > -slack && r < viewport.width + slack && t > stage.y - slack && b < stage.y + stage.height + slack, `${[l, t, r, b]}`);
    await page.click("[data-stand]");
    await page.waitForTimeout(1700);
    assert.deepEqual(await spots(), before);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

test("picking up the first piece is quick, so a fast flick isn't lost", async () => {
  const page = await open("/privacy/", { reducedMotion: "no-preference" });
  await page.locator(".fallen").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.locator(".fallen.loose").waitFor();
  const took = await page.evaluate(() => {
    const queen = document.querySelector(".drop svg:has([href='#q'])"), r = queen.getBoundingClientRect(), start = performance.now();
    // A made-up pointer can't be captured, which is the last thing that happens and doesn't matter here.
    document.querySelector(".drop").setPointerCapture = () => {};
    queen.querySelector("use").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.7 }));
    return performance.now() - start;
  });
  assert.ok(await page.locator(".fallen.held").count());
  assert.ok(took < 100, `${took} ms`);
  await page.context().close();
});

test("a finger can carry a piece, and still scrolls the page from anywhere else in the strip", async () => {
  const page = await open("/privacy/", { reducedMotion: "no-preference", viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  await page.locator(".fallen").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.locator(".fallen.loose").waitFor();
  const cdp = await page.context().newCDPSession(page), top = () => page.evaluate(() => Math.round(scrollY));
  const swipe = async (x, y, dy) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (dy * i) / 8 }] }); await page.waitForTimeout(20); }
  };
  const lift = () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const queen = page.locator(".drop svg:has([href='#q'])"), q = await queen.boundingBox(), was = await top();
  await swipe(q.x + q.width / 2, q.y + q.height * 0.7, -60);
  await page.waitForTimeout(150);
  assert.ok((await queen.locator("use").boundingBox()).y < q.y - 30, "it came along");
  assert.equal(await top(), was, "and the page stayed");
  await lift();
  await page.waitForTimeout(1500);
  const s = await page.locator(".drop").boundingBox();
  await swipe(s.x + s.width * 0.36, s.y + 12, 80);
  await lift();
  await page.waitForTimeout(300);
  assert.ok((await top()) < was - 20, "the empty part scrolls");
  await page.context().close();
});

test("the footer's pieces only come loose once they've fallen, and resizing doesn't drop them again", async () => {
  const page = await open("/privacy/", { reducedMotion: "no-preference" });
  const strip = page.locator(".fallen");
  await strip.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(80);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(2200);
  assert.ok(!/loose|played/.test(await strip.getAttribute("class")), "a glimpse isn't enough");
  await strip.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.locator(".fallen.loose").waitFor();
  const moving = () => page.locator(".drop").evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
  assert.equal(await moving(), 0);
  const q = await page.locator(".drop svg:has([href='#q'])").boundingBox();
  await page.mouse.move(q.x + q.width / 2, q.y + q.height * 0.7);
  await page.mouse.down();
  await page.mouse.up();
  await page.setViewportSize({ width: 1200, height: 860 });
  await page.waitForTimeout(100);
  assert.equal(await moving(), 0);
  await page.context().close();
});

test("the small island always fits, whichever way the screen is turned, and shows where the keyboard is", async () => {
  const page = await open("/openings/", { reducedMotion: "no-preference", viewport: { width: 768, height: 1024 } });
  await page.evaluate(() => scrollTo(0, 500));
  await page.locator(".site-head.drawn-in").waitFor();
  for (const [width, height] of [[1024, 768], [1100, 800], [720, 900], [860, 900], [375, 667], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(650);
    const bar = await page.locator(".head-bar").boundingBox();
    assert.equal(await page.locator(".head-row").evaluate((el) => el.scrollWidth - el.clientWidth), 0, `${width}`);
    assert.ok(bar.x >= 7 && bar.x + bar.width <= width - 7, `${width}`);
  }
  await page.locator(".brand").focus();
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => { const a = document.activeElement, css = getComputedStyle(a, "::after"); return [a.getAttribute("aria-current"), css.borderTopWidth, css.borderTopColor, css.zIndex]; });
  assert.deepEqual(ring, ["page", "2px", "oklch(1 0 0)", "1"]);
  await page.context().close();
});

test("cards glide when a filter or the order changes, not while typing, and end up in order", async () => {
  const page = await open("/openings/", { reducedMotion: "no-preference", viewport: { width: 1280, height: 860 } });
  const gliding = () => page.locator("[data-list]").evaluate((el) => el.getAnimations({ subtree: true }).length);
  const names = () => page.locator("[data-list] li:not([hidden]) .name").allTextContents();
  await page.selectOption("[data-sort]", "az");
  assert.ok(await gliding() > 2);
  await page.locator("[data-form] input[name=side][value=b]").check();
  await page.locator("[data-form] input[name=first][value=e4]").check(); // before the last one has finished
  await page.waitForTimeout(900);
  assert.equal(await gliding(), 0);
  assert.equal(await page.locator(".ghost").count(), 0);
  const left = await names();
  assert.ok(left.length > 3);
  assert.deepEqual(left, [...left].sort((a, b) => a.localeCompare(b)));
  assert.equal(await page.locator("[data-list] li:not([hidden])").evaluateAll((all) => all.every((el) => el.dataset.side === "b" && getComputedStyle(el).transform === "none")), true);
  await page.fill("[data-q]", "caro");
  await page.waitForTimeout(170);
  assert.equal(await gliding(), 0);
  const calm = await open("/openings/", {});
  await calm.selectOption("[data-sort]", "az");
  assert.equal(await calm.locator("[data-list]").evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
  await calm.context().close();
  await page.context().close();
});

test("the words on the home page's red half are never covered", async () => {
  for (const [width, height] of [[600, 900], [768, 1024], [820, 1180], [900, 900], [1440, 900], [667, 375]]) {
    const page = await open("/", { viewport: { width, height } });
    const hidden = () => page.evaluate(() => [...document.querySelectorAll(".opener .head :is(h1, .sub, .name, .variation)")].filter((el) => el.offsetWidth && el.textContent.trim()).filter((el) => {
      // What's painted over the words: a background that belongs to the other half, reaching up.
      const r = el.getBoundingClientRect(), right = document.querySelector(".opener > .right"), at = right.getBoundingClientRect(), up = parseFloat(getComputedStyle(right, "::before").top);
      return at.left < r.right && at.top + up < r.bottom && at.bottom > r.top;
    }).map((el) => el.textContent));
    assert.deepEqual(await hidden(), [], `${width}`);
    await tap(page, "e2", "e4");
    assert.deepEqual(await hidden(), [], `${width} after a move`);
    await page.context().close();
  }
});

test("the 404 page runs straight into the footer", async () => {
  for (const [width, height] of [[375, 667], [768, 1024], [1440, 900]]) {
    const page = await open("/nope/", { viewport: { width, height } });
    const gap = await page.evaluate(() => document.querySelector(".site-foot").getBoundingClientRect().top - document.querySelector(".lost").getBoundingClientRect().bottom);
    assert.ok(Math.abs(gap) < 1, `${width}: ${gap}`);
    await page.context().close();
  }
});

test("a filter that leaves a short list doesn't throw cards over the footer", async () => {
  const page = await open("/openings/", { reducedMotion: "no-preference", viewport: { width: 1440, height: 900 } });
  await page.evaluate(() => scrollTo(0, 2500));
  await page.waitForTimeout(100);
  const stray = await page.evaluate(() => {
    for (const [n, v] of [["side", "b"], ["kind", "gambit"]]) { const b = document.querySelector(`input[name=${n}][value=${v}]`); b.checked = true; }
    document.querySelector("[data-form]").dispatchEvent(new Event("change", { bubbles: true }));
    const list = document.querySelector("[data-list]"), end = list.getBoundingClientRect().bottom;
    return [...list.querySelectorAll("li:not([hidden])")].filter((el) => el.getBoundingClientRect().bottom > end + 1).length && !getComputedStyle(list).overflowY.includes("clip");
  });
  assert.ok(!stray);
  await page.context().close();
});

test("the footer's links stay put when the pieces come loose and when one is picked up", async () => {
  for (const viewport of [{ width: 1280, height: 860 }, { width: 375, height: 667 }]) {
    const page = await open("/privacy/", { reducedMotion: "no-preference", viewport });
    const y = () => page.evaluate(() => Math.round(document.querySelector(".site-foot li a").getBoundingClientRect().top + scrollY));
    const first = await y();
    await page.locator(".fallen").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.locator(".fallen.loose").waitFor();
    assert.equal(await y(), first);
    const q = await page.locator(".drop svg:has([href='#q'])").boundingBox();
    await page.mouse.move(q.x + q.width / 2, q.y + q.height * 0.7);
    await page.mouse.down();
    await page.mouse.up();
    await page.getByRole("button", { name: "Stand them up again" }).waitFor();
    assert.equal(await y(), first);
    await page.context().close();
  }
});

test("it still keeps trying for the book after several minutes", async () => {
  const page = await (await browser.newContext()).newPage();
  let asked = 0;
  await page.clock.install();
  await page.route("**/graph.*.json", (r) => { asked++; return r.fulfill({ status: 503, body: "" }); });
  await page.goto(SITE + "/");
  await page.getByText("We'll keep trying").waitFor();
  for (let i = 0; i < 60; i++) { await page.clock.runFor(5000); await page.waitForTimeout(10); }
  assert.ok(asked >= 8 && asked < 14, `${asked}`);
  await page.context().close();
});

test("nothing jumps while a page loads", async () => {
  for (const viewport of [{ width: 375, height: 667 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    await Promise.all(["/", "/openings/", "/openings/italian-game/", "/community/", "/me/"].map(async (path) => {
      const page = await (await browser.newContext({ viewport })).newPage();
      // Fonts come late, as they do on a slow phone.
      await page.route("**/*.woff2", async (r) => { await new Promise((go) => setTimeout(go, 500)); await r.continue(); });
      await page.addInitScript(() => { window.moved = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.moved += e.value; }).observe({ type: "layout-shift", buffered: true }); });
      await page.goto(SITE + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      const moved = await page.evaluate(() => window.moved);
      assert.ok(moved < 0.05, `${path} at ${viewport.width}: ${moved}`);
      await page.context().close();
    }));
  }
});

test("the book is asked for again by itself after the connection drops", async () => {
  const page = await (await browser.newContext()).newPage();
  let down = true;
  await page.route("**/graph.*.json", (r) => (down ? r.abort() : r.continue()));
  await page.goto(SITE + "/");
  await page.getByText("We'll keep trying").waitFor();
  await page.click("[data-board] [data-sq=e2]");
  await page.click("[data-board] [data-sq=e4]");
  down = false;
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await page.locator("[data-family]", { hasText: "King's Pawn Game" }).waitFor({ timeout: 1500 });
  await page.context().close();
});

test("no page uses an id twice, and every box has its label", async () => {
  const page = await (await browser.newContext()).newPage();
  for (const path of ["/", "/openings/", "/openings/italian-game/", "/explore/", "/learn/", "/community/", "/me/", "/privacy/"]) {
    await page.goto(SITE + path, { waitUntil: "domcontentloaded" });
    const wrong = await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
      return [...ids.filter((id, i) => ids.indexOf(id) !== i), ...[...document.querySelectorAll("main input, main select")].filter((e) => !e.labels.length && !e.ariaLabel).map((e) => e.outerHTML)];
    });
    assert.deepEqual(wrong, [], path);
  }
  await page.close();
});

test("Try replies: you move the other side, the name follows, and the board answers", async () => {
  const page = await open("/openings/italian-game/"), title = page.locator("[data-title]"), note = page.locator("[data-note]");
  await page.click('[data-mode="reply"]');
  await page.locator("[data-try-moves] button").first().waitFor();
  assert.equal(await text(page, "[data-try-line]"), "1.e4 e5 2.Nf3 Nc6 3.Bc4");
  await tap(page, "g8", "f6");
  await page.locator("[data-try-variation]", { hasText: "Two Knights Defense" }).waitFor();
  assert.equal(await title.innerText(), "Italian Game");
  assert.match(await note.innerText(), /Black played 3\.\.\.Nf6[\s\S]*White answers 4\./);
  assert.equal(await text(page, "[data-try-turn]"), "What does Black play next?");
  assert.ok(!/\byou\b/i.test(await note.innerText()), "it names the side, never \"you\"");
  await page.click("[data-try-first]");
  await tap(page, "c7", "c5");
  await title.getByText("Sicilian Defense").waitFor();
  await page.locator("[data-try-line]", { hasText: "1.e4 c5 2.Nf3" }).waitFor();
  assert.match(await page.locator("[data-try-read]").getAttribute("href"), /sicilian-defense/);
  await tap(page, "h7", "h5");
  await note.getByText("That's out of book").waitFor();
  await page.click("[data-try-back]");
  assert.equal(await text(page, "[data-try-line]"), "1.e4 c5 2.Nf3");
  // Another answer, and a book move from the list.
  await tap(page, "d7", "d6");
  await page.locator("[data-try-other] summary").click();
  await page.locator("[data-try-others] button").first().click();
  await page.locator("[data-try-moves] button").first().click();
  await page.locator("[data-try-line]", { hasText: "3." }).waitFor();
  await page.click('[data-mode="watch"]');
  assert.equal(await title.innerText(), "Italian Game");
  assert.ok(await page.locator(".pick").first().isVisible());
  // For a defense you move White, and it can be linked to.
  await page.goto(page.url().replace(/italian-game.*/, "caro-kann-defense/?try"));
  await page.locator("[data-try-moves] button").first().waitFor();
  await page.click("[data-try-first]");
  await tap(page, "d2", "d4");
  await page.locator("[data-try-line]", { hasText: "1.d4 " }).waitFor();
  assert.doesNotMatch(await title.innerText(), /Caro/);
  assert.deepEqual(page.errors ?? [], []);
});

test("every opening tells its story", async () => {
  const families = JSON.parse(await readFile("src/data/generated/families.json", "utf8"));
  for (const f of families) for (const words of [f.history, f.intent]) assert.ok(words.length > 60 && words.length < 480 && /[.!?]$/.test(words), `${f.slug}: ${words}`);
  const page = await open("/openings/london-system/");
  assert.ok(await page.getByRole("heading", { name: "Where it comes from" }).isVisible());
  await page.getByRole("link", { name: "The story behind it" }).click();
  await page.waitForFunction(() => { const r = document.querySelector("#story h2").getBoundingClientRect(); return r.top > 40 && r.top < innerHeight; });
});

test("switching between openings and named lines glides, and leaves nothing behind", async () => {
  const page = await open("/openings/", { reducedMotion: "no-preference" });
  await page.hover('[data-view="lines"]');
  await page.waitForTimeout(500);
  const moving = await page.evaluate(() => { document.querySelector('[data-view="lines"]').click(); return { rows: [...document.querySelectorAll("[data-lines] li")].filter((li) => li.getAnimations().length).length, ghosts: document.querySelectorAll(".ghost").length }; });
  assert.ok(moving.rows > 2 && moving.ghosts > 1, JSON.stringify(moving));
  await page.waitForFunction(() => !document.querySelector(".ghost, .results.moving"));
  await page.click('[data-view="openings"]');
  await page.waitForFunction(() => !document.querySelector(".ghost, .results.moving"));
  assert.ok(await page.locator(".cards li:not([hidden])").first().isVisible());
});

test("the phone menu slides out and back, easing at both ends", async () => {
  for (const viewport of [{ width: 375, height: 667 }, { width: 667, height: 375 }]) {
    const page = await open("/openings/", { viewport, reducedMotion: "no-preference" });
    for (const way of ["out", "back"]) {
      const seen = await page.evaluate(() => new Promise((done) => {
        const list = document.querySelector("#site-menu ul"), at = [], start = performance.now();
        document.querySelector(".head-menu").click();
        (function look() { if (list.offsetHeight) at.push(Math.round(list.getBoundingClientRect().bottom)); if (performance.now() - start < 500) requestAnimationFrame(look); else done([at, list.offsetHeight]); })();
      })), [at, tall] = seen, stops = [...new Set(at)];
      assert.ok(stops.length > 6, `${viewport.width} ${way}: ${stops}`);
      const steps = at.slice(1).map((y, i) => Math.abs(y - at[i])).filter(Boolean), most = Math.max(...steps);
      assert.ok(steps[0] < most / 2, `${way} starts gently: ${steps}`);
      if (way === "out") assert.ok(steps.at(-1) < most / 2, `and stops gently: ${steps}`);
      else assert.equal(tall, 0, "gone at the end");
    }
    if (viewport.width === 375) {
      // The browser's own bar hiding, or a scroll, partway through doesn't make it jump or leave some of it behind.
      for (const [way, what] of [["out", "resize"], ["back", "scroll"]]) {
        const at = await page.evaluate((what) => new Promise((done) => {
          const list = document.querySelector("#site-menu ul"), at = [], start = performance.now(); let did = false;
          document.querySelector(".head-menu").click();
          (function look() { const now = performance.now() - start; if (list.offsetHeight) at.push(Math.round(list.getBoundingClientRect().bottom)); if (now > 100 && !did) { did = true; if (what === "resize") dispatchEvent(new Event("resize")); else scrollTo(0, 300); } if (now < 700) requestAnimationFrame(look); else done(at); })();
        }), what);
        const most = Math.max(...at.slice(1).map((y, i) => Math.abs(y - at[i])));
        assert.ok(most < 120, `${way}, ${what}: ${at}`);
        if (way === "back") assert.ok(at.at(-1) < 90, `all the way up before it goes: ${at}`);
      }
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(700);
      await page.click(".head-menu");
      await page.waitForTimeout(500);
      await page.mouse.click(180, 66);
      assert.equal(await page.evaluate(() => document.querySelector("#site-menu").matches(":popover-open")), false, "a tap between the bar and the panel is a tap outside");
    }
    await page.context().close();
  }
});
test("phones: one button opens the menu, and Escape, a tap outside, Back or a wider screen closes it", async () => {
  for (const [width, height, reducedMotion] of [[320, 568, "reduce"], [390, 844, "no-preference"], [667, 375, "no-preference"]]) {
    const page = await open("/learn/", { viewport: { width, height }, reducedMotion }), button = page.getByRole("button", { name: "Menu", exact: true }), nav = page.locator("#site-menu");
    const is = (up) => page.waitForFunction((up) => { const n = document.querySelector("#site-menu"); return n.matches(":popover-open") === up && !!n.offsetHeight === up && !n.getAnimations({ subtree: true }).length; }, up);
    await is(false);
    await button.click();
    await is(true);
    const all = await nav.locator("a:visible").evaluateAll((links) => links.map((a) => { const b = a.getBoundingClientRect(); return [b.left, b.right, b.height, b.bottom]; }));
    assert.equal(all.length, 6);
    for (const [left, right, tall, bottom] of all) assert.ok(left >= 8 && right <= width - 8 && tall >= 44 && bottom <= height, `${width}: ${all}`);
    assert.ok((await nav.locator("ul").boundingBox()).y >= (await page.locator(".head-bar").boundingBox()).y + 50, "under the bar");
    await page.keyboard.press("Escape");
    await is(false);
    assert.ok(await button.evaluate((el) => el === document.activeElement), "the keyboard is back on the button");
    await button.click();
    await is(true);
    const x = await button.locator("path").evaluateAll((lines) => [lines[0], lines[2]].map((l) => { const b = l.getBoundingClientRect(), s = l.ownerSVGElement.getBoundingClientRect(); return [b.x + b.width / 2 - s.x - s.width / 2, b.y + b.height / 2 - s.y - s.height / 2]; }));
    assert.ok(x.flat().every((off) => Math.abs(off) < 0.5), `an even X: ${x}`);
    await page.evaluate(() => { window.pressed = 0; for (const el of document.querySelectorAll("main, .site-foot")) el.addEventListener("click", (e) => { e.preventDefault(); window.pressed++; }); });
    await page.mouse.click(width / 2, height - 4);
    await is(false);
    assert.equal(await page.evaluate(() => window.pressed), 0, "the tap only closes it");
    await button.click();
    await is(true);
    await nav.getByRole("link", { name: "Sign up" }).focus();
    await page.keyboard.press("Tab"); // To the pawn, which the panel doesn't cover.
    await is(true);
    await page.keyboard.press("Tab");
    await is(false);
    if (width === 667) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(200);
      await button.click();
      await is(true);
      await page.evaluate(() => scrollTo(0, 60));
      await is(false);
    }
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(200);
    await button.click();
    await nav.getByRole("link", { name: "Community" }).click();
    await page.waitForURL("**/community/");
    await page.goBack();
    await is(false);
    await button.click();
    await is(true);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForFunction(() => !document.querySelector("#site-menu").matches(":popover-open"));
    assert.ok(await button.isHidden());
    assert.ok((await nav.boundingBox()).y < 30, "the links are back in the bar");
    assert.deepEqual(page.errors.filter((e) => !/ViewTransition opt-in disabled/.test(e)), []); // Chrome says so when it skips the swap between two pages.
    await page.context().close();
  }
  // A browser from before popovers.
  const old = await open("/privacy/", { viewport: { width: 375, height: 667 } }), up = () => old.locator("#site-menu").isVisible();
  await old.addInitScript(() => { delete HTMLElement.prototype.popover; delete HTMLElement.prototype.showPopover; new MutationObserver(() => document.querySelectorAll("[popover], [popovertarget]").forEach((el) => { el.removeAttribute("popover"); el.removeAttribute("popovertarget"); })).observe(document, { childList: true, subtree: true }); });
  await old.reload();
  assert.equal(await up(), false);
  await old.click(".head-menu");
  assert.equal(await up(), true);
  assert.equal(await old.getAttribute(".head-menu", "aria-expanded"), "true");
  await old.keyboard.press("Escape");
  assert.equal(await up(), false);
  await old.click(".head-menu");
  await old.mouse.click(180, 640);
  assert.equal(await up(), false);
  const plain = await open("/", { viewport: { width: 375, height: 667 }, javaScriptEnabled: false });
  await plain.getByRole("button", { name: "Menu", exact: true }).click();
  await plain.locator("#site-menu").getByRole("link", { name: "Explore" }).click();
  await plain.waitForURL("**/explore/");
});

test("The story behind it glides there, or goes straight there with reduced motion", async () => {
  for (const [reducedMotion, viewport] of [["no-preference", { width: 1280, height: 800 }], ["no-preference", { width: 375, height: 667 }], ["reduce", { width: 1280, height: 800 }]]) {
    const page = await open("/openings/italian-game/", { reducedMotion, viewport }), link = page.getByRole("link", { name: "The story behind it" });
    await link.scrollIntoViewIfNeeded();
    await page.evaluate(() => { window.stops = new Set(); (function look() { window.stops.add(Math.round(scrollY)); requestAnimationFrame(look); })(); });
    await link.click();
    await page.waitForFunction(() => { const top = document.querySelector("#story").getBoundingClientRect().top; return location.hash === "#story" && top > 0 && top < 120; });
    await page.waitForFunction(() => document.documentElement.style.scrollBehavior === "");
    const stops = await page.evaluate(() => window.stops.size);
    assert.ok(reducedMotion === "reduce" ? stops <= 3 : stops > 6, `${reducedMotion}: ${stops} places on the way`);
    if (reducedMotion !== "reduce") {
      await page.goBack();
      await page.waitForTimeout(300);
      const from = await page.evaluate(() => scrollY);
      await link.click();
      await page.waitForTimeout(150);
      await page.evaluate(() => history.back());
      await page.waitForTimeout(900);
      assert.ok(Math.abs((await page.evaluate(() => scrollY)) - from) < 2, "Back on the way down returns to where it began");
    }
    await page.context().close();
  }
});

test("the solid pieces' outlines still match the flat pieces they were traced from", async () => {
  const outlines = JSON.parse(readFileSync(new URL("../src/data/outlines.json", import.meta.url), "utf8")), page = await open("/privacy/");
  const off = await page.evaluate((outlines) => Object.entries(outlines).map(([kind, at]) => {
    const path = document.querySelector(`#${kind} .pb`), long = path.getTotalLength(), group = path.parentElement.transform?.baseVal.consolidate()?.matrix;
    return Math.max(...[0, 40, 90, 130, 170, 220, 259].map((i) => { const p = path.getPointAtLength((long * i) / 260), q = group ? p.matrixTransform(group) : p; return Math.hypot(q.x - 70 - at[2 * i], 127.5 - q.y - at[2 * i + 1]); }));
  }), outlines);
  assert.equal(off.length, 6);
  assert.ok(Math.max(...off) < 0.05, `run scripts/build-outlines.mjs: ${off}`);
});

test("someone signed in gets the solid pieces' script ahead of time, once a visit; nobody else does", async () => {
  const page = await open("/"), got = [];
  page.on("request", (r) => { if (/\/solid\./.test(r.url())) got.push(r.url()); });
  await page.waitForTimeout(500);
  assert.equal(got.length, 0);
  await page.context().addCookies([{ name: "sib-account", value: "someone", url: page.url() }]);
  await page.goto(`${SITE}/learn/`);
  for (let i = 0; i < 40 && !got.length; i++) await page.waitForTimeout(50);
  assert.equal(got.length, 1);
  await page.goto(`${SITE}/privacy/`, { waitUntil: "networkidle" });
  assert.equal(got.length, 1);
});

test("the menu's links keep their distance and stay inside the bar", async () => {
  await Promise.all([720, 768, 860, 900, 960, 1440].map(async (width) => {
    const page = await open("/", { viewport: { width, height: 800 } });
    const { gaps, spare } = await page.evaluate(() => {
      const links = [...document.querySelectorAll(".site-head nav ul a, .site-head nav ul button")].map((a) => a.getBoundingClientRect()).filter((r) => r.width), bar = document.querySelector(".head-bar").getBoundingClientRect();
      return { gaps: links.slice(1).map((r, i) => r.left - links[i].right), spare: bar.right - links.at(-1).right };
    });
    assert.ok(spare >= -1, `${width}: ${spare} past the bar`);
    assert.ok(Math.min(...gaps) >= 3.5, `${width}: ${gaps}`);
  }));
});

test("Try replies: a mate ends the game, and a book that doesn't load says so without breaking the page", async () => {
  const page = await open("/openings/barnes-opening/?try");
  await page.locator("[data-try-moves] button").first().waitFor();
  await tap(page, "e7", "e5");
  await page.locator("[data-try-line]", { hasText: "2.g4" }).waitFor();
  await tap(page, "d8", "h4");
  await page.getByText("That's checkmate. Black wins.").waitFor();
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, reducedMotion: "reduce" }), cut = await ctx.newPage();
  await cut.route("**/graph.*.json", (r) => r.abort());
  await cut.goto(`${SITE}/openings/blumenfeld-countergambit/?try`);
  await cut.getByText("The book didn't load. We'll keep trying.").waitFor();
  assert.ok(await cut.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await ctx.close();
});

test("the red page is a whole number of squares tall, level with the board", async () => {
  await Promise.all([[1440, 900], [1536, 864], [1366, 768], [1280, 720], [1024, 768], [1920, 1080], [900, 900], [1024, 1366]].map(async ([width, height]) => {
    const page = await open("/", { viewport: { width, height } });
    const { rows, sq, words } = await page.evaluate(() => {
      const el = document.querySelector("[data-board]"), b = el.getBoundingClientRect(), sq = (b.width - 2 * el.clientLeft) / 8, strip = document.querySelector("[data-walk]").getBoundingClientRect().top;
      return { sq, rows: (strip - b.top - el.clientTop) / sq, words: strip - document.querySelector(".opener .under").getBoundingClientRect().bottom };
    });
    assert.ok(Math.abs(rows - Math.round(rows)) * sq < 2, `${width}x${height}: ${rows} rows of ${sq}`);
    assert.ok(words >= 0, `${width}x${height}: the words under the board are cut by ${-words}`);
    await page.context().close();
  }));
});

test("the Line menu opens, moves by keyboard and picks a line", async () => {
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const page = await open("/openings/caro-kann-defense/", { reducedMotion }), menu = page.locator("[data-line]");
    const first = await page.locator(".score li").count();
    await menu.focus();
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.querySelector("[data-line]").matches(":open"));
    await page.waitForTimeout(400);
    const [a, b] = await page.evaluate(() => [...document.querySelectorAll("[data-line] optgroup option")].slice(0, 2).map((o) => getComputedStyle(o).backgroundColor));
    assert.notEqual(a, b, "rows alternate");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector("[data-line]").matches(":open"));
    assert.match(await menu.evaluate((e) => e.selectedOptions[0].text), /Advance Variation \(3\)/);
    assert.notEqual(await page.locator(".score li").count(), first);
    assert.deepEqual(page.errors ?? [], []);
  }
});

test("a long line name is cut short with dots and never runs under the arrow", async () => {
  const page = await open("/openings/sicilian-defense/", { viewport: { width: 375, height: 667 } }), menu = page.locator("[data-line]");
  await menu.selectOption({ index: await menu.evaluate((s) => [...s.options].reduce((best, o, i, all) => (o.text.length > all[best].text.length ? i : best), 0)) });
  const at = await page.evaluate(() => { const s = document.querySelector("[data-line]"), n = s.querySelector("selectedcontent"), r = n.getBoundingClientRect(); return { cut: n.scrollWidth > n.clientWidth, dots: getComputedStyle(n).textOverflow, room: s.getBoundingClientRect().right - r.right }; });
  assert.ok(at.cut && at.dots === "ellipsis" && at.room >= 24, JSON.stringify(at));
});

test("the Line menu near the bottom of a phone stays on screen and leaves the page where it was", async () => {
  const page = await open("/openings/sicilian-defense/", { viewport: { width: 375, height: 667 } }), menu = page.locator("[data-line]");
  for (const room of [60, 200, 330]) {
    await page.evaluate((r) => scrollTo({ top: scrollY + document.querySelector("[data-line]").getBoundingClientRect().bottom - innerHeight + r, behavior: "instant" }), room);
    await page.waitForTimeout(250);
    const y = await page.evaluate(() => scrollY);
    await menu.click();
    await page.waitForTimeout(300);
    const last = await page.evaluate(() => { const o = document.querySelector("[data-line] option"), r = o.getBoundingClientRect(); return { y: scrollY, top: r.top }; });
    assert.ok(Math.abs(last.y - y) < 2 && last.top >= 0 && last.top < 667, `${room}: ${y} ${JSON.stringify(last)}`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
  }
});

test("the story's parts start level, and the win rates add up and can be sorted by", async () => {
  for (const [slug, width] of [["caro-kann-defense", 1440], ["kings-gambit", 1440], ["caro-kann-defense", 375]]) {
    const page = await open(`/openings/${slug}/`, { viewport: { width, height: 900 } });
    const m = await page.evaluate(() => ({ tops: [...document.querySelectorAll(".tale > *")].slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().top)), widths: [...document.querySelectorAll(".tale > *")].slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().width)), won: [...document.querySelectorAll(".won dd")].map((e) => parseInt(e.textContent)), over: document.documentElement.scrollWidth - innerWidth }));
    if (width > 1000) assert.ok(new Set(m.tops).size === 1 && Math.max(...m.widths) - Math.min(...m.widths) < 2, JSON.stringify(m));
    assert.equal(m.won.reduce((x, y) => x + y, 0), 100);
    assert.ok(m.over <= 0);
  }
  const page = await open("/openings/bongcloud-attack/");
  assert.match(await page.locator(".won").innerText(), /Too few people play it to say/);
  await page.goto(`${SITE}/openings/`);
  await page.selectOption("[data-sort]", "wins");
  const rates = await page.locator(".cards li:not([hidden])").evaluateAll((els) => els.map((e) => +e.dataset.wins));
  assert.ok(rates[0] > 1 && rates.every((r, i) => !i || r <= rates[i - 1]));
});

test("an opening's words and board are a balanced pair in the middle, as wide as the menu", async () => {
  await Promise.all([[1200, 800], [1280, 720], [1440, 900], [1860, 1164], [2624, 1304]].map(async ([width, height]) => {
    const page = await open("/openings/london-system/", { viewport: { width, height } });
    const at = await page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), menu = r(".head-bar"), words = r(".modes"), board = r("[data-board]"); return { left: words.left - menu.left, right: menu.right - board.right, middle: words.left - (document.documentElement.clientWidth - board.right), gap: board.left - words.right, share: words.width / board.width, over: document.documentElement.scrollWidth - innerWidth }; });
    const said = `${width}x${height}: ${JSON.stringify(at)}`;
    assert.ok(Math.abs(at.left) < 2 && Math.abs(at.right) < 2 && Math.abs(at.middle) < 2, said);
    assert.ok(at.gap > 90 && at.gap < 120 && at.share > 0.65 && at.share < 1.08 && at.over <= 0, said);
    await page.context().close();
  }));
});

test("Try replies: a second click never lands on something else, and Start again goes back to the opening", async () => {
  const page = await open("/openings/italian-game/?try", { reducedMotion: "no-preference", viewport: { width: 1860, height: 1164 } }), row = page.locator("[data-try-moves] button");
  await row.first().waitFor();
  const save = () => page.evaluate(() => document.querySelector(".next .mine").getBoundingClientRect().top), before = await save();
  assert.ok(await page.locator("[data-try-back]").isDisabled(), "nothing to take back yet");
  const at = await row.nth(2).boundingBox(), x = at.x + 40, y = at.y + 10;
  await page.mouse.click(x, y);
  await page.waitForTimeout(140);
  assert.ok(await page.locator(".opening.answering").count(), "it's answering");
  await page.mouse.click(x, y);
  assert.ok(Math.abs(await save() - before) < 1, "nothing moved");
  await page.waitForFunction(() => !document.querySelector(".opening.answering"));
  assert.ok(await save() >= before - 1, "nothing jumped up");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.ok(!page.url().includes("#"));
  await page.click("[data-try-first]");
  await page.click("[data-try-again]");
  assert.equal(await text(page, "[data-try-line]"), "1.e4 e5 2.Nf3 Nc6 3.Bc4");
  assert.deepEqual(page.errors ?? [], []);
});

test("Try replies: every opening starts with something to pick, and never calls either side \"you\"", async () => {
  const slugs = JSON.parse(await readFile("src/data/generated/families.json", "utf8")).map((f) => f.slug), page = await open("/openings/italian-game/"), wrong = [];
  for (const slug of slugs) {
    await page.goto(`${SITE}/openings/${slug}/?try`);
    await page.waitForFunction(() => document.querySelector("[data-try-moves] button") || /end of this|Out of book/.test(document.querySelector("[data-try-turn]").textContent), null, { timeout: 8000 }).catch(() => {});
    const { rows, words } = await page.evaluate(() => ({ rows: document.querySelectorAll("[data-try-moves] button").length, words: document.querySelector("[data-note]").textContent }));
    if ((!rows && !/where the book ends/.test(words)) || /\byou/i.test(words)) wrong.push(`${slug}: ${rows} ${words}`);
  }
  assert.deepEqual(wrong, []);
});

test("Try replies on a phone: a move picked from the list brings the board and its answer into view", async () => {
  const page = await open("/openings/caro-kann-defense/?try", { viewport: { width: 375, height: 667 } });
  await page.locator("[data-try-moves] button").first().waitFor();
  assert.ok(await page.evaluate(() => document.querySelector(".quick button").getBoundingClientRect().bottom <= innerHeight + 2), "the moves to pick fit under the board");
  assert.match(await text(page, "[data-try-answer]"), /Pick a move for White\. Black answers\./);
  assert.ok(!(await page.locator("[data-try-others]").textContent()).includes("one move deeper"));
  await page.locator("[data-try-moves] button").first().click();
  await page.waitForFunction(() => { const b = document.querySelector("[data-board]").getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
  await page.locator("[data-note]", { hasText: "Black answers 2" }).waitFor();
  assert.ok(await page.evaluate(() => document.querySelector("[data-tries]").contains(document.activeElement) && document.activeElement.matches("button")), "the keyboard is back on the list");
  await tap(page, "h2", "h4");
  assert.match(await text(page, "[data-note]"), /Play Black's answer yourself/);
});

test("the marked link and the red button stand clear of the bar's edges", async () => {
  await Promise.all([720, 768, 1280].map(async (width) => {
    const page = await open("/explore/", { reducedMotion: "no-preference", viewport: { width, height: 800 } });
    for (const y of [0, 400]) {
      await page.evaluate((to) => scrollTo(0, to), y);
      await page.waitForTimeout(700);
      const { over, under } = await page.evaluate(() => {
        const bar = document.querySelector(".head-bar").getBoundingClientRect(), edge = document.querySelector(".head-edge").getBoundingClientRect(), m = document.querySelector(".site-head .marker"), b = m.getBoundingClientRect(), cut = parseFloat(getComputedStyle(m).clipPath.match(/inset\(([\d.]+)px/)[1]);
        const j = document.querySelector(".head-join"), k = j.getBoundingClientRect(), air = getComputedStyle(j).backgroundClip === "padding-box" ? j.clientTop : 0;
        return { over: Math.min(b.top + cut, k.top + air) - bar.top - 2, under: edge.top - Math.max(b.bottom - cut, k.bottom - air) };
      });
      assert.ok(over >= 7 && under >= 7, `${width} at ${y}: ${over} over, ${under} under`);
    }
    await page.context().close();
  }));
});

test("every opening has a picture that rises once, with a caption", async () => {
  const { pictures } = await import("../src/data/pictures.mjs");
  const page = await open("/openings/london-system/", { reducedMotion: "no-preference" });
  const y = () => page.locator(".picture .up").evaluate((el) => parseFloat((getComputedStyle(el).translate.split(" ")[1]) ?? 0));
  assert.ok(await y() > 200, "it waits below the line");
  await page.locator("#story").scrollIntoViewIfNeeded();
  await page.locator(".picture.played").waitFor();
  await page.waitForFunction(() => /^(none|0px( 0px)?)$/.test(getComputedStyle(document.querySelector(".picture .up")).translate));
  assert.equal(await page.locator(".picture figcaption").innerText(), pictures["london-system"][0]);
  const all = (await import("../src/data/generated/slugs.json", { with: { type: "json" } })).default, slugs = Object.keys(all);
  assert.deepEqual(slugs.filter((x) => !pictures[x]), []);
  for (const slug of Object.keys(pictures)) { const res = await page.request.get(new URL(`/openings/${slug}/`, page.url()).href); assert.ok(res.ok() && (await res.text()).includes("data-picture"), slug); }
  const still = await open("/openings/french-defense/");
  assert.equal(await still.locator(".picture .up").evaluate((el) => getComputedStyle(el).translate), "none");
});

test("the picture beside the title touches no words, and a line with a picture of its own brings it", async () => {
  const ids = JSON.parse(await readFile(new URL("../src/data/generated/families.json", import.meta.url), "utf8")).map((f) => f.slug), bad = [];
  await Promise.all([0, 1, 2, 3].map(async (k) => {
    const page = await open("/404", {});
    await page.route("**/*.js", (r) => r.abort());
    for (const slug of ids.filter((_, i) => i % 4 === k)) {
      await page.goto(new URL(`/openings/${slug}/`, page.url()).href);
      for (const [width, height] of [[320, 640], [375, 667], [600, 900], [768, 1024], [900, 700], [1024, 768], [1200, 800], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        const hit = await page.evaluate(() => {
          const el = [...document.querySelectorAll("[data-flair]")].find((e) => e.getBoundingClientRect().width), box = el.getBoundingClientRect(), g = el.querySelector(".up").getBoundingClientRect();
          const words = [...document.querySelectorAll("[data-title], .gist .blurb")].flatMap((e) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()]; });
          return document.documentElement.scrollWidth > innerWidth || words.some((w) => w.width && w.left < g.right && w.right > g.left && w.top + w.height * 0.18 < box.bottom && w.bottom - w.height * 0.22 > g.top);
        });
        if (hit) bad.push(`${slug} ${width}`);
      }
    }
  }));
  assert.deepEqual(bad, []);
  const page = await open("/openings/italian-game/", { viewport: { width: 1440, height: 900 } }), shows = () => page.locator("[data-flair]:visible").getAttribute("aria-label"), own = await shows();
  const top = () => page.locator("[data-board]").evaluate((e) => e.getBoundingClientRect().top), before = await top();
  const pick = (name) => page.evaluate((n) => { const s = document.querySelector("[data-line]"); [...s.options].find((o) => o.text.includes(n)).selected = true; s.dispatchEvent(new Event("change", { bubbles: true })); }, name);
  await pick("Fried Liver Attack");
  assert.match(await shows(), /liver/);
  assert.equal(await top(), before);
  await pick("Main line");
  assert.equal(await shows(), own);
  const gap = await page.evaluate(() => document.querySelector(".head .modes").getBoundingClientRect().top - document.querySelector(".head [data-flair]").getBoundingClientRect().bottom);
  assert.ok(Math.abs(gap) <= 1, `it stands on the bar: ${gap}`);
  // It's there when the page is opened on that line, too.
  const url = await page.evaluate(() => [...document.querySelectorAll("[data-line] option")].find((o) => o.text.includes("Fried Liver Attack")).value);
  await page.goto(new URL(`/openings/italian-game/?m=${url}`, page.url()).href, { waitUntil: "networkidle" });
  assert.match(await shows(), /liver/);
  // Fool's Mate is also its opening's main line, and a link to it still brings the jester.
  const fool = await open("/openings/barnes-opening/", { viewport: { width: 1440, height: 900 } });
  await fool.locator("#lines a[data-load]", { hasText: "Fool's Mate" }).first().click();
  assert.match(await fool.locator("[data-flair]:visible").getAttribute("aria-label"), /jester/);
  await fool.goBack();
  await fool.waitForFunction(() => document.querySelector("[data-line]").selectedIndex === 0);
  assert.equal(await fool.locator("[data-flair]:visible").getAttribute("aria-label"), null);
  // Pointing at it makes it hop, and it doesn't rise again afterwards.
  const moving = await open("/openings/italian-game/", { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  await moving.evaluate(() => { const s = document.querySelector("[data-line]"); [...s.options].find((o) => o.text.includes("Fried Liver Attack")).selected = true; s.dispatchEvent(new Event("change", { bubbles: true })); });
  await moving.waitForFunction(() => !document.querySelector(".head .flair.new"));
  await moving.hover(".head [data-flair]");
  await moving.waitForTimeout(600);
  await moving.mouse.move(5, 5);
  assert.equal(await moving.evaluate(() => document.querySelector(".head [data-flair]").getAnimations({ subtree: true }).length), 0);
});

test("the board stays where it is when you switch to Try replies, however long the opening's name", async () => {
  await Promise.all([[320, 640], [375, 667], [640, 900], [700, 900], [768, 1024]].map(async ([width, height]) => {
    for (const slug of ["sicilian-defense", "blumenfeld-countergambit", "queens-gambit-declined", "italian-game"]) {
      const page = await open(`/openings/${slug}/`, { viewport: { width, height } }), top = () => page.locator("[data-board]").evaluate((e) => e.getBoundingClientRect().top + scrollY), was = await top();
      for (const mode of ["reply", "watch", "reply"]) { await page.click(`[data-mode="${mode}"]`); await page.waitForTimeout(100); assert.ok(Math.abs(await top() - was) <= 1, `${slug} ${width} ${mode}: ${was} to ${await top()}`); }
      await page.context().close();
    }
  }));
});

test("the named lines start with the best known, load when pointed at, and Back returns to the same place", async () => {
  const page = await open("/openings/?view=lines");
  await page.locator("[data-lines] li").first().waitFor();
  const names = await page.locator("[data-lines] .who").allInnerTexts();
  assert.deepEqual(names.slice(0, 3), ["Sicilian Defense", "Ruy Lopez", "French Defense"]);
  await page.click("[data-more]");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("[data-lines] a")].indexOf(document.activeElement)), 12, "the keyboard moves on to the first new one");
  const row = page.locator("[data-lines] a").nth(40);
  await row.scrollIntoViewIfNeeded();
  const asked = page.waitForRequest((r) => r.url().includes("?m="));
  await row.hover();
  await asked;
  const [y, href] = [await page.evaluate(() => scrollY), await row.getAttribute("href")];
  await row.click();
  await page.waitForURL((u) => u.pathname + u.search === href);
  await page.locator("[data-play]").waitFor();
  await page.goBack();
  await page.waitForFunction((want) => Math.abs(scrollY - want) < 3 && document.querySelectorAll("[data-lines] li").length === 52, y);
  assert.equal(await page.locator(".going").count(), 0);
  assert.deepEqual(page.errors, []);
});

test("every long list of lines shows more and fewer, and the button stays where you pressed it", async () => {
  const lines = ["e4", "d4", "c4", "e4_e5", "e4_c5", "e4_e6", "e4_c6", "d4_d5", "d4_Nf6", "c4_e5"], saved = lines.map((moves, i) => ({ slug: "italian-game", moves, created: 1766000000 - i }));
  const user = { id: "u1", name: "Tester", created: 1766000000, look: null, listed: true };
  const lists = [
    ["/openings/?view=lines", "[data-lines]", "[data-more]", "[data-fewer]", 12],
    ["/openings/french-defense/", "[data-groups]", "[data-groups] + p button", "[data-groups] + p button", 8],
    ["/openings/italian-game/", ".two .rows.short", ".two .open-up button", ".two .open-up button", 7],
    ["/explore/", "[data-moves]", ".replies .wide", ".replies .wide"],
    ["/me/", "[data-saved]", "[data-more]", "[data-more]", 6],
  ];
  await Promise.all(lists.map(async ([path, list, more, fewer, few], i) => { for (const [width, reducedMotion] of [[1280, "no-preference"], [375, "no-preference"], ...(i ? [] : [[1280, "reduce"]])]) {
    const page = await open("/privacy/", { viewport: { width, height: 800 }, reducedMotion }), says = `${path} ${width} ${reducedMotion}`;
    if (path === "/me/") {
      await page.context().addCookies([{ name: "sib-account", value: "u1", url: SITE }]);
      await page.route("**/api/**", (r) => r.fulfill(/\/api\/me$/.test(r.request().url()) ? { json: { user, playing: [], saved } } : { json: {} }));
    }
    await page.goto(SITE + path);
    await page.locator(more).first().waitFor();
    await page.evaluate((list) => { window.list = document.querySelector(list); }, list);
    const count = () => page.evaluate(() => [...window.list.children].filter((li) => li.offsetHeight).length);
    const quiet = () => page.waitForFunction(() => !window.list.classList.contains("folding"));
    const at = async (button) => { await button.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - 600, behavior: "instant" })); await page.waitForTimeout(600); return (await button.boundingBox()).y; };
    const was = await count();
    if (few) assert.equal(was, few, says);
    const first = page.locator(more).first(), said = await first.innerText();
    await at(first);
    await first.click();
    await quiet();
    const all = await count();
    assert.ok(all > was, `${says}: ${was} to ${all}`);
    const less = page.locator(fewer).first(), y = await at(less);
    assert.equal((await less.innerText()).trim(), "Show fewer");
    // Partway through and at the end, it's where it was pressed.
    await less.click();
    const seen = await page.evaluate(({ button }) => new Promise((done) => { const at = [], start = performance.now(); (function look() { const b = [...document.querySelectorAll(button)].find((el) => el.offsetHeight); at.push(Math.round(b.getBoundingClientRect().top)); if (performance.now() - start < 700) requestAnimationFrame(look); else done(at); })(); }), { button: more });
    await quiet();
    assert.equal(await count(), was, says);
    assert.equal(await first.innerText(), said, says);
    if (await page.evaluate(() => scrollY) > 1) assert.ok(seen.every((top) => Math.abs(top - y) <= 3), `${says}: pressed at ${y}, seen at ${seen}`);
    assert.equal(await page.evaluate(() => window.list.getAnimations().length + window.list.querySelectorAll("[inert]").length), 0, says);
    // Twice in a row ends where it should.
    const quick = await page.evaluate(([more, fewer]) => new Promise((done) => {
      const find = (q) => [...document.querySelectorAll(q)].find((el) => el.offsetHeight), top = () => find(more).getBoundingClientRect().top;
      find(more).click();
      setTimeout(() => { const from = top(), tall = window.list.offsetHeight; find(fewer).click(); const at = [], start = performance.now(); (function look() { at.push(Math.round(top() - from)); if (performance.now() - start < 700) requestAnimationFrame(look); else done({ at, tall, now: window.list.offsetHeight, y: scrollY }); })(); }, 150);
    }), [more, fewer]);
    assert.equal(await count(), was, `${says}, quickly`);
    if (quick.y > 1) assert.ok(quick.at.every((by) => Math.abs(by) <= 3), `${says}, quickly: ${JSON.stringify(quick)}`);
    assert.deepEqual(page.errors.filter((e) => !/ViewTransition opt-in disabled/.test(e)), []);
    await page.context().close();
  } }));
});

test("an opening's long list opens a part at a time, and Back returns to the line you pressed", async () => {
  for (const width of [1280, 375]) {
    const page = await open("/openings/french-defense/", { viewport: { width, height: 800 } });
    const visible = () => page.locator("[data-groups] > :visible").count();
    const few = await visible();
    await page.locator("[data-groups] + p [data-open-up]").click();
    assert.ok(few < 9 && await visible() > few);
    const group = page.locator("[data-groups] details").nth(1);
    await group.locator("summary").click();
    const rows = () => group.locator("li:visible").count();
    assert.equal(await rows(), 9);
    await group.locator("[data-open-up]").click();
    assert.ok(await rows() > 40);
    const a = group.locator("li a").nth(20), before = page.url();
    await a.scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => scrollY), line = await page.inputValue("[data-line]");
    await a.click();
    assert.notEqual(page.url(), before);
    assert.equal(await page.inputValue("[data-line]"), await a.getAttribute("data-load"));
    await page.goBack();
    await page.waitForFunction((want) => Math.abs(scrollY - want) < 3, y);
    assert.deepEqual([page.url(), await page.inputValue("[data-line]"), await a.evaluate((el) => document.activeElement === el)], [before, line, true]);
    await page.goForward();
    await page.waitForFunction((want) => document.querySelector("[data-line]").value === want, await a.getAttribute("data-load"));
    assert.deepEqual(page.errors, []);
  }
});

test("on a wide window an opening stays in the middle, and its left side is one tidy column", async () => {
  for (const [width, height] of [[900, 700], [1000, 800], [1440, 900], [1860, 1164], [2560, 1300]]) {
    const page = await open("/openings/french-defense/", { viewport: { width, height } });
    const m = await page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const bar = r(".head-bar"); return { menu: Math.round(bar.width), left: Math.round(bar.left), edges: [".opening .head .modes", ".opening .settings", ".score", ".next .mine", ".opening .facts"].map((q) => [r(q).left, r(q).right].map(Math.round).join()), title: parseFloat(getComputedStyle(document.querySelector(".opening .big")).fontSize), over: document.documentElement.scrollWidth - innerWidth }; });
    assert.ok(m.menu <= 1640 && m.title < 90 && m.over <= 0, `${width}: ${JSON.stringify(m)}`);
    assert.equal(new Set(m.edges).size, 1, `${width}: ${m.edges}`);
    assert.equal(+m.edges[0].split(",")[0], m.left);
  }
});

test("Back from the story keeps your place in the line you're learning", async () => {
  const page = await open("/openings/french-defense/", { viewport: { width: 1280, height: 800 } });
  await page.locator("[data-groups] summary").nth(1).click();
  await page.locator("[data-groups] details[open] li a").first().click();
  await page.click('[data-mode="watch"]');
  await page.click("[data-end]");
  const line = await page.inputValue("[data-line]"), at = () => page.locator(".score [aria-current]").count();
  assert.equal(await at(), 1);
  await page.getByRole("link", { name: "The story behind it" }).click();
  await page.waitForFunction(() => location.hash === "#story");
  await page.goBack();
  await page.waitForTimeout(400);
  assert.deepEqual([await page.inputValue("[data-line]"), await at()], [line, 1], "the moves you'd played are still played");
  assert.ok(await page.evaluate(() => scrollY) < 700);
});

test("Back after a search waits for the named lines, then returns to the same place", async () => {
  const page = await open("/openings/?q=gambit", { viewport: { width: 375, height: 800 } });
  await page.locator("[data-lines] li").first().waitFor();
  await page.route("**/lines.*.json", async (r) => { await new Promise((x) => setTimeout(x, 400)); r.continue(); });
  await page.evaluate(() => document.addEventListener("click", () => { sessionStorage.y = scrollY; }, true));
  await page.locator(".cards li:visible a").nth(12).click();
  await page.waitForURL(/openings\/[a-z-]+\//);
  const y = +(await page.evaluate(() => sessionStorage.y));
  assert.ok(y > 1000);
  await page.goBack();
  await page.waitForFunction((want) => document.querySelectorAll("[data-lines] li").length && Math.abs(scrollY - want) < 3, y);
});
test("the pawn switches light and dark, on every page and in every tab, and starts with what the device is set to", async () => {
  const page = await open("/privacy/", { colorScheme: "dark" }), pawn = page.getByRole("switch", { name: "Dark mode" });
  const paper = (p) => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const night = await paper(page);
  assert.equal(await pawn.getAttribute("aria-checked"), "true");
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForFunction(() => !document.documentElement.classList.contains("dark"));
  const other = await page.context().newPage();
  await other.goto(`${SITE}/learn/`);
  await pawn.focus();
  await page.keyboard.press("Space");
  assert.equal(await pawn.getAttribute("aria-checked"), "true");
  assert.equal(await paper(page), night);
  await other.waitForFunction(() => document.documentElement.classList.contains("dark"));
  await page.goto(`${SITE}/explore/`);
  assert.equal(await paper(page), night, "it's remembered, though the device is set to light");
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), "#952014");
  await pawn.click();
  assert.equal(await pawn.getAttribute("aria-checked"), "false");
  assert.deepEqual(page.errors, []);
});

test("the pawn stays inside the menu bar at every width, and the new mode spreads from it without getting in the way", async () => {
  for (const width of [320, 375, 719, 720, 768, 860, 960, 1100, 1440]) {
    const page = await open("/privacy/", { viewport: { width, height: 800 }, reducedMotion: "no-preference" });
    const clear = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), bar = r(".head-bar"), pawn = r(".mode"), logo = r(".brand"); return pawn.right <= bar.right - 2 && pawn.left >= logo.right && pawn.width >= 44 && pawn.height >= 44; });
    assert.ok(clear, `at ${width}px`);
    if (width === 375) {
      await page.click(".mode");
      await page.click(".head-menu");
      await page.locator("#site-menu a", { hasText: "Openings" }).waitFor();
      await page.waitForFunction(() => !document.documentElement.matches(".wiping, .whole, .hops"));
      assert.deepEqual(page.errors, []);
    }
    await page.context().close();
  }
});

for (const path of ["/", "/openings/", "/openings/kings-gambit/", "/explore/", "/learn/", "/community/", "/tip/"]) test(`every word stands out from what's behind it, in light and in dark: ${path}`, async () => {
  await Promise.all(["light", "dark"].flatMap((colorScheme) => [375, 1440].map(async (width) => {
    const page = await open(path, { colorScheme, viewport: { width, height: 900 } });
    for (let screen = 0, more = true; more && screen < 12; screen++) {
      const { count, bad } = await faint(page);
      assert.ok(count, "it found some words");
      assert.deepEqual(bad, [], `${colorScheme}, ${width}px, ${screen} screens down`);
      more = await page.evaluate(() => { const was = scrollY; scrollBy(0, innerHeight * 0.8); return scrollY > was + 2; });
    }
    await page.context().close();
  })));
});

for (const colorScheme of ["light", "dark"]) test(`the keyboard's ring shows up wherever it goes: ${colorScheme}`, async () => {
  await Promise.all([["/", 45], ["/openings/", 30], ["/openings/italian-game/", 45], ["/explore/", 20], ["/tip/", 14]].map(async ([path, stops]) => {
    const page = await open(path, { colorScheme });
    if (path === "/explore/") { await tap(page, "a2", "a4"); await tap(page, "h7", "h5"); await page.locator(".off").waitFor(); }
    let found = 0;
    for (let i = 0; i < stops; i++) {
      await page.keyboard.press(path === "/tip/" && i === 9 ? "ArrowRight" : "Tab");
      const r = await ring(page);
      if (!r) continue;
      found++;
      assert.ok(r.ratio >= 3, `${path}, stop ${i + 1}: ${r.el} at ${r.ratio.toFixed(2)}:1`);
    }
    assert.ok(found > stops / 3, `${path}: ${found} rings`);
    await page.context().close();
  }));
});

test("every drawing says how wide it is, since Safari stretches the ones that don't", async () => {
  await Promise.all(["/", "/openings/", "/openings/?view=lines", "/openings/catalan-opening/", "/explore/", "/learn/", "/community/", "/me/", "/tip/", "/404.html"].map(async (path) => {
    const page = await open(path, { viewport: { width: 375, height: 800 } });
    const loose = await page.evaluate(() => [...document.querySelectorAll("svg, img, canvas")].filter((el) => !el.parentElement.closest("svg") && !el.hasAttribute("width") && el.computedStyleMap().get("width").toString() === "auto").map((el) => `${el.parentElement.className} > ${el.tagName}`));
    assert.deepEqual(loose, [], path);
    await page.context().close();
  }));
});
