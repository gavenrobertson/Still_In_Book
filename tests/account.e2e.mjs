// The account pages in a browser, with a fresh database and a pretend Google and Lichess. Needs a build first.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./server.mjs";

let s, browser;
before(async () => { [s, browser] = await Promise.all([startServer(8830), chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})]); });
after(async () => { await browser?.close(); s?.stop(); });

async function visitor(path, opts = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce", ...opts })).newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.calls = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("request", (r) => { if (r.url().includes("/api/")) page.calls.push(r.url()); });
  await page.goto(s.site + path, { waitUntil: "networkidle" });
  return page;
}
async function signIn(page, who, via = "Lichess") {
  s.people.next = who;
  await page.goto(`${s.site}/me/`);
  await page.getByRole("link", { name: `Continue with ${via}` }).click();
  await page.locator("[data-in]:visible").waitFor();
}
const line = { slug: "italian-game", name: "Italian Game", moves: "e4_e5_Nf3_Nc6_Bc4", side: "w", box: 1, due: 0, misses: 0, at: 5 };

test("visitors without an account never call the server, and can still learn", async () => {
  const page = await visitor("/");
  for (const p of ["/openings/", "/openings/italian-game/", "/learn/", "/explore/"]) await page.goto(s.site + p, { waitUntil: "networkidle" });
  assert.deepEqual(page.calls, []);
  assert.deepEqual(page.errors, []);
});

test("Save asks to sign in, then finishes the job on the same page", async () => {
  const page = await visitor("/openings/sicilian-defense/");
  await page.selectOption("[data-line]", { index: 5 });
  const moves = await page.inputValue("[data-line]");
  await page.getByRole("button", { name: "Save line" }).click();
  s.people.next = "saver";
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.locator("[data-mine-note]", { hasText: "Saved" }).waitFor();
  assert.match(page.url(), /sicilian-defense\/$/);
  await page.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  assert.equal(await page.locator("[data-saved] a[data-peek]").getAttribute("data-peek"), moves);
  await page.locator("[data-saved] a[data-peek]").hover();
  await page.locator(".peek:visible").waitFor();
  await page.mouse.move(5, 5);
  await page.getByRole("button", { name: /^Remove/ }).click();
  await page.getByText("Press Save on any opening").waitFor();
  assert.deepEqual(page.errors, []);
});

test("saying what you play, from an opening and from the Me page", async () => {
  const page = await visitor("/me/");
  await signIn(page, "player");
  await page.goto(`${s.site}/openings/caro-kann-defense/`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "I play this" }).click();
  await page.getByRole("button", { name: /Primary, against 1\.e4/ }).click();
  await page.locator('.slots [aria-pressed="true"]').waitFor();
  await page.getByRole("button", { name: "Done" }).click();
  assert.ok(await page.getByRole("button", { name: "You play this" }).isVisible());
  await page.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  assert.equal(await page.locator('[data-slot="e41"] .slot-name').innerText(), "Caro-Kann Defense");
  await page.getByLabel("Secondary opening As White").selectOption("london-system");
  await page.locator('[data-slot="white2"] .slot-name', { hasText: "London System" }).waitFor();
  await page.getByLabel("Primary opening Against 1.e4").selectOption("-");
  await page.locator('[data-slot="e41"] .slot-name').waitFor({ state: "detached" });
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator(".slot-name").count(), 1);
  assert.deepEqual(page.errors, []);
});

test("practice comes over from the browser and shows up on another device", async () => {
  const page = await visitor("/learn/");
  await page.evaluate((l) => localStorage.setItem("still-in-book:v1", JSON.stringify({ a: l })), line);
  await signIn(page, "learner");
  await page.getByRole("button", { name: "Add them to my account" }).click();
  await page.getByText("1 line learned.").waitFor();
  assert.ok(await page.locator("[data-offer]").isHidden());
  const phone = await visitor("/me/", { viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  await signIn(phone, "learner");
  await phone.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  assert.equal(await phone.locator("[data-list] .who").innerText(), "Italian Game");
  await phone.getByRole("button", { name: "Remove Italian Game" }).click();
  await phone.locator("[data-saved]").waitFor({ state: "hidden" });
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  assert.ok(await page.locator("[data-saved]").isHidden());
  assert.deepEqual([...page.errors, ...phone.errors], []);
});

test("a run finished offline reaches the account later", async () => {
  const page = await visitor("/me/");
  await signIn(page, "offline");
  await page.goto(`${s.site}/openings/italian-game/?m=e4_e5&learn=w&recall`, { waitUntil: "networkidle" });
  await page.route("**/api/**", (r) => r.abort());
  await page.click('[data-board] [data-sq="e2"]');
  await page.click('[data-board] [data-sq="e4"]');
  await page.getByText("Saved to your practice").waitFor();
  await page.unroute("**/api/**");
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  const kept = await page.evaluate(() => fetch("/api/me").then((r) => r.json()));
  assert.equal(kept.practice.length, 1);
});

test("username, second sign-in, sign out, and delete", async () => {
  const page = await visitor("/me/?problem=cancelled");
  assert.ok(await page.getByText("You didn't finish signing in").isVisible());
  await signIn(page, "owner");
  await page.fill("#name", "a b");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.getByText("Use 3 to 20 letters").waitFor();
  await page.fill("#name", "Rook_Lift");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.getByRole("heading", { level: 1, name: "Rook_Lift" }).waitFor();
  s.people.next = "owner-g";
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.getByText("Google and Lichess").waitFor();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download it" }).click()]);
  assert.equal(file.suggestedFilename(), "still-in-book.json");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.locator("[data-out]:visible").waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0, "nothing of theirs stays in the browser");
  await signIn(page, "owner-g", "Google");
  assert.equal(await page.locator("h1").innerText(), "Rook_Lift");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await page.locator("[data-out]:visible").waitFor();
  await signIn(page, "owner");
  assert.equal(await page.locator("h1").innerText(), "Your openings");
  assert.deepEqual(page.errors, []);
});

test("if the account server is down, the page says so and the rest works", async () => {
  const page = await visitor("/");
  await page.route("**/api/**", (r) => r.fulfill({ status: 500, body: "x" }));
  await page.goto(`${s.site}/me/`);
  await page.getByText("Accounts aren't available right now").waitFor();
  await page.goto(`${s.site}/openings/italian-game/`);
  await page.getByRole("button", { name: "Save opening" }).click();
  await page.getByRole("heading", { name: "Accounts aren't available right now" }).waitFor();
  assert.deepEqual(page.errors, []);
});
