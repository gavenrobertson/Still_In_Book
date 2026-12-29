// Drives the built site in a browser. Start it first: npm run build && npm run preview
import { after, before, describe, it as test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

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
  assert.equal(await page.locator("[data-lines] li").count(), 100);
  await page.click("[data-more]");
  assert.equal(await page.locator("[data-lines] li").count(), 200);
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
  const ready = (n) => page.waitForFunction((k) => document.querySelector("[data-tally]").innerText.startsWith(`${k} of 5`) && [...document.querySelectorAll("[data-board] .mine")].length > 0, n);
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
  await page.waitForFunction(() => document.querySelectorAll("[data-board] .mine").length > 0);
  assert.match(await text(page, "[data-note]"), /1\.\.\.c6/);
  const slugs = await page.evaluate(async () => (await (await fetch("/data/graph.json")).json()).slugs);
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

test("the menu leaves with the page, drops back in slimmer, and returns to its place without moving anything", async () => {
  for (const [path, viewport] of [["/", { width: 1280, height: 860 }], ["/", { width: 375, height: 667 }], ["/openings/", { width: 375, height: 667 }], ["/openings/italian-game/", { width: 768, height: 1024 }]]) {
    const page = await open(path, { reducedMotion: "no-preference", viewport });
    const head = page.locator("[data-head]"), bar = head.locator(".head-bar");
    const start = () => page.evaluate(() => document.querySelector("main").getBoundingClientRect().top + scrollY);
    const first = await start();
    const top = async () => (await bar.boundingBox()).y;
    await page.evaluate(() => scrollTo(0, 70));
    await page.waitForTimeout(100);
    assert.ok(await top() <= -66, "it scrolls away first");
    await page.evaluate(() => scrollTo(0, 1500));
    await page.locator("[data-head].pinned").waitFor();
    await bar.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    assert.equal(await top(), 0);
    assert.equal((await bar.boundingBox()).height, 58);
    assert.ok(await head.locator(".head-edge").isVisible());
    for (const a of await head.locator("nav a").all()) assert.ok((await a.boundingBox()).height >= 44);
    await page.evaluate(() => scrollTo(0, 900));
    await page.waitForTimeout(100);
    assert.equal(await top(), 0, "it stays on the way up");
    assert.equal(await start(), first, "the page below stays where it was");
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(() => !document.querySelector("[data-head]").classList.contains("pinned"));
    assert.equal((await bar.boundingBox()).height, 66);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

test("the red line follows the pointer and the keyboard, then goes back to the current page", async () => {
  const page = await open("/learn/");
  const under = (name) => page.waitForFunction((name) => {
    const a = [...document.querySelectorAll(".site-head nav a")].find((x) => x.textContent.startsWith(name)).getBoundingClientRect(), l = document.querySelector(".site-head .head-line").getBoundingClientRect();
    return Math.abs(a.left - l.left) < 1 && Math.abs(a.width - l.width) < 1;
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
  await row.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 75));
  await page.locator("[data-head].pinned").waitFor();
  await page.waitForTimeout(400);
  await row.hover();
  await page.locator(".peek").first().waitFor();
  assert.ok((await page.locator(".peek").first().boundingBox()).y >= 58);
  const phone = await open("/", { reducedMotion: "no-preference", viewport: { width: 667, height: 375 } });
  await phone.evaluate(() => scrollTo(0, 400));
  await phone.waitForTimeout(400);
  assert.ok((await phone.locator(".site-head .head-bar").boundingBox()).y < -66);
  await phone.setViewportSize({ width: 375, height: 667 });
  await phone.waitForFunction(() => document.querySelector(".head-bar").getBoundingClientRect().top === 0);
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
    assert.equal((await page.locator(".site-head .head-bar").boundingBox()).y, 0);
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
