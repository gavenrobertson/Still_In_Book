// The account pages in a browser, with a fresh database and a pretend Google. Needs a build first.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./server.mjs";

let s, browser;
before(async () => { [s, browser] = await Promise.all([startServer(Number(process.env.TEST_PORT) || 8830), chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})]); });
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
const PASSWORD = "four quiet rooks", joined = new Set();
/** Fills in the form that's showing: a new account the first time, signing in after that. */
async function fillIn(page, who, password = PASSWORD) {
  const has = joined.has(who), swap = page.getByRole("button", { name: has ? "Sign in" : "Create an account", exact: true });
  const go = page.getByRole("button", { name: has ? "Sign in" : "Create account", exact: true });
  await page.getByLabel("Email", { exact: true }).waitFor();
  if (await page.locator(".swap", { hasText: has ? "Already have" : "New here" }).count()) await swap.click();
  joined.add(who);
  await page.getByLabel("Email", { exact: true }).fill(`${who}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await go.click();
}
async function signIn(page, who) {
  await page.goto(`${s.site}/me/`);
  await fillIn(page, who);
  await page.locator("[data-in]:visible").waitFor().catch(async (e) => { throw new Error(`${who} isn't signed in. The page says: ${(await page.locator(".sign-in").innerText()).replace(/\s+/g, " ")}`, { cause: e }); });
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
  assert.ok(page.url().includes(`sicilian-defense/?m=${moves}`), page.url());
  assert.equal(await page.inputValue("[data-line]"), moves);
  assert.equal(await page.locator("[data-keep]").innerText(), "Saved");
  assert.ok(await page.locator("[data-mine-note]").evaluate((n) => { const b = n.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }), "the result is on screen");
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
  await page.getByRole("button", { name: "Choose your secondary opening as White" }).click();
  await page.getByLabel("Opening", { exact: true }).focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator('[data-slot="white2"] .slot-name').count(), 0, "browsing the list saves nothing");
  await page.getByLabel("Opening", { exact: true }).selectOption("london-system");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator('[data-slot="white2"] .slot-name', { hasText: "London System" }).waitFor();
  await page.getByRole("button", { name: "Change your primary opening against 1.e4" }).click();
  await page.getByRole("button", { name: "Take it out" }).click();
  await page.locator('[data-slot="e41"] .slot-name').waitFor({ state: "detached" });
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator(".slot-name").count(), 1);
  assert.deepEqual(page.errors, []);
});

test("replacing an opening can be undone, and only places it can go are offered", async () => {
  const page = await visitor("/me/");
  await signIn(page, "swapper");
  for (const slug of ["caro-kann-defense", "french-defense"]) {
    await page.goto(`${s.site}/openings/${slug}/`, { waitUntil: "networkidle" });
    await page.click("[data-claim]");
    assert.equal(await page.locator(".slots button").count(), 2);
    await page.getByRole("button", { name: /^Primary/ }).click();
    await page.locator('.slots [aria-pressed="true"]').waitFor();
  }
  await page.getByRole("button", { name: "Put it back" }).click();
  await page.getByText("Replaces Caro-Kann Defense").waitFor();
  assert.equal(await page.locator('.slots [aria-pressed="true"]').count(), 0);
  await page.goto(`${s.site}/openings/modern-defense/`, { waitUntil: "networkidle" });
  await page.click("[data-claim]");
  assert.equal(await page.locator(".slots button").count(), 4);
});

test("the header fits the narrowest phones", async () => {
  for (const width of [320, 360]) {
    const page = await visitor("/", { viewport: { width, height: 640 } });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
});

test("practice comes over from the browser and shows up on another device", async () => {
  const page = await visitor("/learn/");
  await page.evaluate((l) => localStorage.setItem("still-in-book:v1", JSON.stringify({ a: l })), line);
  await signIn(page, "learner");
  await page.getByRole("button", { name: "Add it to my account" }).click();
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

const play = async (page) => { await page.click('[data-board] [data-sq="e2"]'); await page.click('[data-board] [data-sq="e4"]'); await page.getByText("Saved to your practice").waitFor(); };
const recall = "/openings/italian-game/?m=e4_e5&learn=w&recall";
const account = (page) => page.evaluate(() => fetch("/api/me").then((r) => r.json()));

test("two people sharing a browser never get each other's practice", async () => {
  const page = await visitor("/me/");
  await signIn(page, "sharer-a");
  await page.goto(s.site + recall, { waitUntil: "networkidle" });
  await page.route("**/api/**", (r) => r.abort());
  await play(page);
  await page.unroute("**/api/**");
  await page.context().clearCookies();
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  assert.ok(await page.getByText("You've been signed out.").isVisible());
  await signIn(page, "sharer-b");
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  assert.equal(await page.locator("[data-list] li").count(), 0);
  assert.equal((await account(page)).practice.length, 0);
  await signInAgain(page, "sharer-a");
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  assert.equal((await account(page)).practice.length, 1, "the first person's run was kept for them");
});
async function signInAgain(page, who) { await page.goto(`${s.site}/me/`); await page.getByRole("button", { name: "Sign out" }).click(); await page.locator("[data-out]:visible").waitFor(); await signIn(page, who); }

test("a page left open from another account can't delete this one", async () => {
  const one = await visitor("/me/");
  await signIn(one, "left-open");
  // Stops the page noticing by itself, so the server has to be the one that refuses.
  await one.evaluate(() => addEventListener("storage", (e) => e.stopImmediatePropagation(), true));
  await one.getByRole("button", { name: "Delete my account" }).click();
  assert.equal(await one.evaluate(() => document.activeElement.textContent), "Keep my account");
  s.people.next = "newcomer";
  await one.context().request.get(`${s.site}/api/auth/google?next=/me/`);
  await one.getByRole("button", { name: "Delete everything" }).click();
  await one.getByText("A different account is signed in now").waitFor();
  assert.ok((await account(one)).user);
});

test("a miss offline isn't forgotten by a clean repeat", async () => {
  const page = await visitor("/me/");
  await signIn(page, "misser");
  await page.evaluate(async () => { const { user } = await (await fetch("/api/me")).json(); await fetch("/api/practice", { method: "PUT", headers: { "Content-Type": "application/json", "X-Account": user.id }, body: JSON.stringify({ lines: [{ slug: "italian-game", side: "w", moves: "e4_e5", name: "Italian Game", box: 3, due: 5, misses: 0, at: 5 }] }) }); });
  await page.goto(s.site + recall, { waitUntil: "networkidle" });
  await page.route("**/api/**", (r) => r.abort());
  await page.click('[data-board] [data-sq="d2"]');
  await page.click('[data-board] [data-sq="d4"]');
  await play(page);
  await page.getByRole("button", { name: "Go again from memory" }).click();
  await play(page);
  await page.unroute("**/api/**");
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  assert.equal((await account(page)).practice[0].box, 0);
});

test("a run belongs to whoever began it", async () => {
  const page = await visitor("/me/");
  await signIn(page, "began");
  await page.goto(s.site + recall, { waitUntil: "networkidle" });
  const two = await page.context().newPage();
  await two.goto(`${s.site}/me/`);
  await two.getByRole("button", { name: "Sign out" }).click();
  await two.locator("[data-out]:visible").waitFor();
  await fillIn(two, "arrived");
  await two.locator("[data-in]:visible").waitFor();
  await play(page);
  await page.waitForLoadState("networkidle");
  assert.equal((await account(two)).practice.length, 0);
});

test("ended sessions: Sign out finishes the job, and Learn still knows who you are if storage is cleared", async () => {
  const page = await visitor("/me/");
  await signIn(page, "ended");
  await page.evaluate(() => localStorage.clear());
  await page.goto(s.site + recall, { waitUntil: "networkidle" });
  await play(page);
  await page.waitForFunction(() => fetch("/api/me").then((r) => r.json()).then((a) => a.practice.length === 1));
  await page.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  await page.context().clearCookies({ name: "__Host-sib" });
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.locator("[data-out]:visible").waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0);
});

test("a dialog left open closes when the account changes, and Save names the line from the start", async () => {
  const out = await visitor("/openings/italian-game/?m=e4_e5");
  assert.equal(await out.locator("[data-keep]").innerText(), "Save line");
  const page = await visitor("/me/");
  await signIn(page, "dialogs");
  await page.goto(`${s.site}/openings/italian-game/`, { waitUntil: "networkidle" });
  await page.click("[data-claim]");
  const two = await page.context().newPage();
  await two.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  await two.getByRole("button", { name: "Sign out" }).click();
  await page.locator(".ask").waitFor({ state: "detached" });
  assert.deepEqual(page.errors, []);
});

test("a line the account can't take stays in the browser, and says so", async () => {
  const page = await visitor("/learn/");
  await page.evaluate((l) => localStorage.setItem("still-in-book:v1", JSON.stringify({ a: l, b: { ...l, slug: "left-the-book", name: "Old line" } })), line);
  await signIn(page, "refused");
  await page.getByRole("button", { name: "Add them to my account" }).click();
  await page.getByText("One line couldn't be added").waitFor();
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  assert.equal(await page.locator("[data-list] li").count(), 2);
  assert.equal((await account(page)).practice.length, 1);
});

test("signing out in one tab changes the others", async () => {
  const one = await visitor("/me/");
  await signIn(one, "tabs");
  const two = await one.context().newPage();
  await two.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  await two.getByRole("button", { name: "Sign out" }).click();
  await one.locator("[data-out]:visible").waitFor();
});

test("signing out warns before losing practice, and a new device counts on from the last run", async () => {
  const page = await visitor("/me/");
  await signIn(page, "careful");
  await page.evaluate(async () => { const { user } = await (await fetch("/api/me")).json(); await fetch("/api/practice", { method: "PUT", headers: { "Content-Type": "application/json", "X-Account": user.id }, body: JSON.stringify({ lines: [{ slug: "italian-game", side: "w", moves: "e4_e5", name: "Italian Game", box: 2, due: 5, misses: 0, at: 5 }] }) }); });
  const other = await visitor("/me/");
  await signIn(other, "careful");
  await other.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes("v1:")) localStorage.removeItem(k); });
  await other.goto(s.site + recall, { waitUntil: "networkidle" });
  await play(other);
  await other.getByText("in 21 days").waitFor();
  await other.waitForFunction(() => fetch("/api/me").then((r) => r.json()).then((a) => a.practice[0].box === 3));
  await page.goto(s.site + recall, { waitUntil: "networkidle" });
  await page.route("**/api/practice", (r) => r.fulfill({ status: 500, body: "{}" }));
  await play(page);
  await page.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByText("1 line").or(page.getByText("One line hasn't")).last().waitFor();
  await page.getByRole("button", { name: "Stay signed in" }).click();
  assert.ok((await account(page)).user);
});

test("Learn offers to bring over earlier practice after signing in from an opening", async () => {
  const page = await visitor("/openings/italian-game/");
  await page.evaluate((l) => localStorage.setItem("still-in-book:v1", JSON.stringify({ a: l })), line);
  await page.getByRole("button", { name: "Save opening" }).click();
  await fillIn(page, "from-opening");
  await page.locator("[data-mine-note]", { hasText: "Saved" }).waitFor();
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Add it to my account" }).click();
  await page.locator("[data-list] li").waitFor();
  assert.equal((await account(page)).practice.length, 1);
});

test("with site data blocked, the board and Learn still work", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce" });
  await context.addInitScript(() => { for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { get() { throw new DOMException("blocked", "SecurityError"); } }); });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${s.site}/openings/italian-game/`, { waitUntil: "networkidle" });
  assert.equal(await page.locator("[data-board] [data-sq]").count(), 64);
  await page.goto(`${s.site}/learn/`, { waitUntil: "networkidle" });
  await page.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  assert.ok(await page.getByRole("button", { name: "Create account" }).isVisible());
  assert.deepEqual(errors, []);
});

test("dialogs: a double press or a press on the edge doesn't close them", async () => {
  const page = await visitor("/me/");
  await signIn(page, "presser");
  await page.goto(`${s.site}/openings/italian-game/`, { waitUntil: "networkidle" });
  await page.click("[data-claim]");
  await page.locator(".slots button").first().dblclick();
  await page.locator('.slots button:focus').waitFor();
  const b = await page.locator(".ask").boundingBox();
  await page.mouse.click(b.x + 5, b.y + 5);
  assert.ok(await page.locator(".ask[open]").isVisible());
  await page.mouse.click(5, 5);
  await page.locator(".ask").waitFor({ state: "detached" });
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
  await page.fill("#name", "a!");
  await page.getByRole("button", { name: "Save name" }).click({ force: true });
  await page.getByText("Take out the “!”.").waitFor();
  await page.fill("#name", "Rook_Lift");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.locator("[data-lead]", { hasText: "Start with one opening" }).waitFor();
  s.people.next = "owner-g";
  await page.getByRole("button", { name: "Add Google" }).click();
  await page.getByLabel("Current password", { exact: true }).fill("not this one");
  await page.getByRole("button", { name: "Go to Google" }).click();
  await page.getByText("That isn't your current password.").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), "prove-now");
  await page.getByLabel("Current password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Go to Google" }).click();
  await page.getByRole("button", { name: "Remove Google as a way to sign in" }).waitFor();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download it" }).click()]);
  assert.equal(file.suggestedFilename(), "still-in-book.json");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.locator("[data-out]:visible").waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0, "nothing of theirs stays in the browser");
  s.people.next = "owner-g";
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.locator("[data-lead]", { hasText: "Start with one opening" }).waitFor();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await page.locator("[data-out]:visible").waitFor();
  joined.delete("owner");
  await signIn(page, "owner");
  assert.doesNotMatch(await page.locator("[data-lead]").innerText(), /Signed in as/);
  assert.deepEqual(page.errors, []);
});

test("the menu's Sign up and Sign in open their own forms, and the button gives way to Me", async () => {
  const page = await visitor("/");
  await page.getByRole("link", { name: "Sign up" }).click();
  await page.getByRole("heading", { name: "Create your account" }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), "enter-email");
  assert.ok(page.url().endsWith("/me/"));
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByRole("heading", { name: "Sign in" }).waitFor();
  await signIn(page, "joiner");
  await page.goto(`${s.site}/`, { waitUntil: "networkidle" });
  assert.ok(await page.getByRole("link", { name: "Me", exact: true }).isVisible());
  assert.ok(await page.getByRole("link", { name: "Sign up" }).isHidden());
  await page.goto(`${s.site}/me/`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("link", { name: "Sign up" }).waitFor();
  assert.deepEqual(page.errors, []);
});

test("Save and Remove answer at once, and go back if the account can't be told", async () => {
  const page = await visitor("/");
  await signIn(page, "quick");
  await page.goto(`${s.site}/openings/italian-game/`, { waitUntil: "networkidle" });
  const keep = page.locator("[data-keep]"), note = page.locator("[data-mine-note]");
  let sent = [], fail = false;
  await page.route("**/api/saved", async (r) => { sent.push(r.request().postDataJSON().on); await new Promise((go) => setTimeout(go, 500)); if (fail) await r.abort(); else await r.continue(); });
  await keep.click();
  assert.equal(await keep.innerText(), "Saved");
  assert.ok(!(await note.innerText()).includes("Saved."), "it doesn't say so until it's true");
  await note.filter({ hasText: "Saved. It's on your Me page." }).waitFor();
  // Off, on and off again while the first is still going: only the way it ended up is sent after it.
  sent = [];
  for (let i = 0; i < 3; i++) await keep.click();
  await note.filter({ hasText: "Removed" }).waitFor();
  assert.deepEqual(sent, [false]);
  fail = true;
  await keep.click();
  assert.equal(await keep.innerText(), "Saved");
  await note.filter({ hasText: "couldn't reach" }).waitFor();
  assert.equal(await keep.innerText(), "Save opening");
  fail = false;
  for (const slug of ["italian-game", "sicilian-defense"]) {
    await page.goto(`${s.site}/openings/${slug}/`, { waitUntil: "networkidle" });
    await keep.click();
    await note.filter({ hasText: "Saved." }).waitFor();
  }
  await page.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  const rows = page.locator("[data-saved] li");
  fail = true;
  sent = [];
  await rows.first().getByRole("button", { name: /^Remove/ }).dblclick();
  await page.waitForFunction(() => document.querySelectorAll("[data-saved] li").length === 1);
  await page.locator("[data-problem]", { hasText: "couldn't reach" }).waitFor();
  assert.equal(await rows.count(), 2, "it comes back");
  assert.deepEqual(sent, [false], "a double press removes one");
  assert.match(await page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? ""), /^Remove/);
  // Leaving straight after pressing still saves.
  await page.unroute("**/api/saved");
  await rows.first().getByRole("button", { name: /^Remove/ }).click();
  await page.goto(`${s.site}/learn/`);
  await page.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  assert.equal(await rows.count(), 1);
});

test("a Save still on its way never touches the next account to sign in", async () => {
  const page = await visitor("/");
  await signIn(page, "first");
  await page.goto(`${s.site}/openings/italian-game/`, { waitUntil: "networkidle" });
  const keep = page.locator("[data-keep]"), sent = [];
  let release;
  const held = new Promise((go) => { release = go; });
  await page.route("**/api/saved", async (r) => { sent.push(r.request().postDataJSON().on); if (sent.length === 1) await held; await r.continue(); });
  await keep.click();
  await keep.click(); // Changed their mind, but the first is still going.
  const other = await page.context().newPage();
  await other.goto(`${s.site}/me/`);
  await other.getByRole("button", { name: "Sign out" }).click();
  await fillIn(other, "second");
  await other.locator("[data-in]:visible").waitFor();
  await page.waitForFunction((was) => document.cookie.includes("sib-account=") && !document.cookie.includes(was), "never");
  await page.waitForLoadState("networkidle").catch(() => {});
  await keep.click();
  await page.locator("[data-mine-note]", { hasText: "Saved." }).waitFor();
  release();
  await page.waitForTimeout(600);
  assert.deepEqual(sent, [true, true]);
  assert.equal(await keep.innerText(), "Saved");
  await other.goto(`${s.site}/me/`, { waitUntil: "networkidle" });
  assert.equal(await other.locator("[data-saved] li:not(.none)").count(), 1);
});

test("the form explains mistakes, and works from the keyboard", async () => {
  const page = await visitor("/me/");
  const email = page.getByLabel("Email", { exact: true }), pass = page.getByLabel("Password", { exact: true }), bad = page.locator(".enter [role=alert]");
  const send = () => page.getByRole("button", { name: "Create account" }).click();
  await send();
  await bad.getByText("Check the email address").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), "enter-email");
  assert.equal(await email.getAttribute("aria-invalid"), "true");
  assert.ok((await email.getAttribute("aria-describedby")).includes("enter-wrong"));
  await email.fill("typist@example.com");
  for (const [text, says] of [["short", "10 characters or more"], ["password123", "easy to guess"], ["1234567890", "easy to guess"], ["Typist@example.com", "easy to guess"]]) { await pass.fill(text); await send(); await bad.getByText(says).waitFor(); }
  await page.getByRole("button", { name: "Show password" }).click();
  assert.equal(await pass.getAttribute("type"), "text");
  assert.equal(page.calls.filter((c) => c.includes("/auth/")).length, 0, "nothing was sent");
  await pass.fill(PASSWORD);
  let sent = "";
  page.on("request", (r) => { if (r.url().endsWith("/auth/join")) sent = r.postData(); });
  await pass.press("Enter");
  await page.locator("[data-in]:visible").waitFor();
  assert.ok(sent.includes("typist@example.com") && !sent.includes(PASSWORD), "the password itself never leaves the page");
  const again = await visitor("/me/");
  await again.getByLabel("Email", { exact: true }).fill("typist@example.com");
  await again.getByLabel("Password", { exact: true }).fill("something else entirely");
  await again.getByRole("button", { name: "Create account" }).click();
  await again.getByText("That email already has an account").waitFor();
  await again.getByRole("button", { name: "Sign in", exact: true }).click();
  assert.equal(await again.getByLabel("Email", { exact: true }).inputValue(), "typist@example.com", "what you typed is kept");
  assert.equal(await again.getByRole("heading", { name: "Sign in" }).count(), 1);
  await again.getByRole("button", { name: "Sign in", exact: true }).click();
  await again.getByText("don't match an account here").waitFor();
  assert.deepEqual([...page.errors, ...again.errors], []);
});

test("a forgotten password is replaced from the email, and changed again from the Me page", async () => {
  const page = await visitor("/me/");
  await signIn(page, "forgetter");
  const phone = await visitor("/me/", { viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  await phone.getByRole("button", { name: "Sign in", exact: true }).click();
  await phone.getByRole("button", { name: "Forgot your password?" }).click();
  await phone.getByLabel("Email", { exact: true }).fill("forgetter@example.com");
  await phone.getByRole("button", { name: "Email me a link" }).click();
  await phone.getByText("a link is on its way").waitFor();
  await phone.waitForTimeout(500);
  const link = s.mail("forgetter@example.com")[0].match(/http\S+/)[0];
  const fresh = await visitor("/");
  await fresh.goto(link);
  await fresh.getByRole("heading", { name: "Choose a new password" }).waitFor();
  assert.ok(!fresh.url().includes("reset"), "the code leaves the address bar");
  await fresh.getByLabel("New password", { exact: true }).fill("a better set of words");
  await fresh.getByRole("button", { name: "Save and sign in" }).click();
  await fresh.locator("[data-in]:visible").waitFor();
  await fresh.getByRole("button", { name: "Change your email or password" }).click();
  await fresh.getByLabel("Email", { exact: true }).fill("renamed@example.com");
  await fresh.getByRole("button", { name: "Save", exact: true }).click();
  await fresh.getByText("Enter your current password.").waitFor();
  await fresh.getByLabel("Current password", { exact: true }).fill("a better set of words");
  await fresh.getByRole("button", { name: "Save", exact: true }).click();
  await fresh.locator("[data-ways-note]", { hasText: "Saved." }).waitFor();
  assert.ok(await fresh.getByText("renamed@example.com").isVisible());
  joined.add("renamed");
  const last = await visitor("/me/");
  await fillIn(last, "renamed", "a better set of words");
  await last.locator("[data-in]:visible").waitFor();
  await last.goto(link);
  await last.getByLabel("New password", { exact: true }).fill("used the link again");
  await last.getByRole("button", { name: "Save and sign in" }).click();
  await last.getByText("That link has expired or been used").waitFor();
  await last.getByRole("button", { name: "Email me a new one" }).click();
  await last.getByRole("heading", { name: "Forgot your password?" }).waitFor();
  assert.equal(await last.getByLabel("Email", { exact: true }).inputValue(), "forgetter@example.com");
  assert.deepEqual([...page.errors, ...phone.errors, ...fresh.errors, ...last.errors], []);
});

test("a problem with Google is on screen on a phone, and pop-ups fit the narrowest ones", async () => {
  const page = await visitor("/me/?problem=failed", { viewport: { width: 320, height: 568 } });
  const seen = await page.locator("[data-problem]").evaluate((n) => { const b = n.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
  assert.ok(seen);
  await page.goto(`${s.site}/openings/italian-game/`, { waitUntil: "networkidle" });
  await page.click("[data-keep]");
  await page.getByRole("heading", { name: "Create your account" }).waitFor();
  assert.equal(await page.locator(".ask").evaluate((d) => d.scrollWidth - d.clientWidth), 0);
  await signIn(page, "narrow");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
});

test("a Google account can add an email and password", async () => {
  const page = await visitor("/me/");
  s.people.next = "google-first";
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.getByRole("button", { name: "Add email and password" }).click();
  await page.getByLabel("Email", { exact: true }).fill("google-first@example.com");
  await page.getByLabel("New password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("You can now sign in with your email too").waitFor();
  await page.getByRole("button", { name: "Remove Google as a way to sign in" }).click();
  await page.getByRole("button", { name: "Add Google" }).waitFor();
  joined.add("google-first");
  const other = await visitor("/me/");
  await signIn(other, "google-first");
  assert.equal((await account(other)).user.id, (await account(page)).user.id);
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

const GAME = (moves, white, black, result, extra = {}) => ({ rules: "chess", end_time: 1000 + moves.length, pgn: `[Event "Live"]\n[Result "*"]\n\n${moves.split(" ").map((m, i) => `${Math.floor(i / 2) + 1}${i % 2 ? "..." : "."} ${m} {[%clk 0:09:5${i % 10}]}`).join(" ")} 1-0\n`, white: { username: white, result: result[0] }, black: { username: black, result: result[1] }, ...extra });
test("joining the community, being found, and leaving it", async () => {
  const page = await visitor("/me/"), other = await visitor("/community/");
  await signIn(page, "joiner");
  const tick = page.getByLabel("Show me in the community");
  assert.ok(await tick.isDisabled());
  await page.getByText("Choose a username first.").waitFor();
  await page.getByLabel("Username", { exact: true }).fill("joiner_1");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.getByRole("button", { name: /^Choose your primary opening as White/ }).click();
  await page.getByLabel("Opening", { exact: true }).selectOption({ label: "Vienna Game" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".slot-name", { hasText: "Vienna Game" }).waitFor();
  await tick.check();
  await page.getByText("You're in the community now.").waitFor();
  await other.getByLabel("Search by username or opening").fill("vienna");
  await other.locator(".person", { hasText: "joiner_1" }).waitFor();
  assert.ok(other.url().endsWith("?q=vienna"), other.url());
  await other.locator(".person", { hasText: "joiner_1" }).click();
  await other.getByRole("heading", { name: "joiner_1" }).waitFor();
  assert.ok(new URL(other.url()).pathname === "/players/joiner_1/");
  await other.locator(".slot-name", { hasText: "Vienna Game" }).waitFor();
  assert.equal(await other.getByRole("button", { name: /Change|Choose/ }).count(), 0);
  await page.getByRole("link", { name: "See your page" }).click();
  await page.getByText("This is your page, as others see it.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Report this username" }).count(), 0);
  await page.goto(`${s.site}/openings/vienna-game/`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: /^\d+ players? in the community plays? this/ }).click();
  await page.locator(".person", { hasText: "This is you" }).waitFor();
  await page.getByRole("button", { name: /Remove this filter/ }).click();
  await page.waitForFunction(() => !location.search);
  await page.goto(`${s.site}/me/`);
  await tick.uncheck();
  await page.getByText("You're private again.").waitFor();
  await other.reload();
  await other.getByRole("heading", { name: "No one by that name" }).waitFor();
  assert.deepEqual([...page.errors, ...other.errors], []);
});

test("searching: nothing found, clearing, and the address going back and forth", async () => {
  const page = await visitor("/community/?q=zzzz&rating=1600-");
  await page.getByRole("heading", { name: "Nobody here fits that." }).waitFor();
  assert.equal(await page.locator("[data-rating]").inputValue(), "1600-");
  await page.getByRole("button", { name: "Clear the search" }).click();
  await page.waitForFunction(() => !location.search);
  assert.equal(await page.locator("[data-q]").inputValue(), "");
  assert.deepEqual(page.errors, []);
});

test("reporting a username", async () => {
  const them = await visitor("/me/"), page = await visitor("/players/rude_name/");
  await signIn(them, "rudeone");
  await them.getByLabel("Username", { exact: true }).fill("rude_name");
  await them.getByRole("button", { name: "Save name" }).click();
  await them.getByLabel("Show me in the community").check();
  await them.getByText("You're in the community now.").waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Report this username" }).click();
  await page.getByRole("heading", { name: "Report a username" }).waitFor();
  await fillIn(page, "reporter");
  await page.waitForURL(/players\/rude_name\/$/);
  await page.getByRole("button", { name: "Report this username" }).click();
  await page.getByRole("button", { name: "Send the report" }).click();
  await page.getByText("Choose what's wrong first.").waitFor();
  await page.getByLabel("It's rude or hateful").check();
  await page.getByRole("button", { name: "Send the report" }).click();
  await page.getByText("Thanks, your report is in.").waitFor();
  assert.deepEqual(page.errors, []);
});

test("linking Chess.com shows what recent games opened with", async () => {
  const page = await visitor("/me/", { permissions: ["clipboard-read", "clipboard-write"] });
  s.chess.knightly = { name: "Knightly", id: 9001, location: "", stats: { chess_rapid: { last: { rating: 912 } } }, months: { "2026/11": [], "2026/12": [
    GAME("e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6", "Knightly", "x", ["win", "resigned"]),
    GAME("e4 e5 Nf3 Nc6 Bc4 Nf6 h4 h5", "Knightly", "x", ["agreed", "agreed"]),
    GAME("e4 c5 Nf3 d6 d4 cxd4", "Knightly", "x", ["checkmated", "win"]),
    GAME("e4 c6 d4 d5", "x", "knightly", ["timeout", "win"]),
    GAME("e4 d6 Nf3 h6", "x", "knightly", ["win", "resigned"]),
    GAME("d4 Nf6 c4 g6 Nc3 Bg7", "x", "knightly", ["win", "resigned"]),
    GAME("e4 e5", "Knightly", "x", ["win", "resigned"], { rules: "chess960" }),
  ] } };
  await signIn(page, "linkme");
  await page.getByLabel("Chess.com username").fill("no-such");
  await page.getByRole("button", { name: "Link it" }).click();
  await page.getByText("Chess.com has no player with that username.").waitFor();
  await page.getByLabel("Chess.com username").fill("knightly");
  await page.getByRole("button", { name: "Link it" }).click();
  const code = await page.locator(".code").innerText();
  await page.getByRole("button", { name: "Copy the code" }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.getByText("It isn't there yet.").waitFor();
  assert.ok(!page.calls.some((u) => u.includes("/chess/games")), "no games are fetched before linking");
  s.chess.knightly.location = code;
  await page.reload();
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.getByText("Your last 6 games as Knightly").waitFor();
  const cols = await page.locator("[data-games-list] .job").evaluateAll((all) => all.map((c) => [...c.querySelectorAll(".tallies li")].map((l) => [l.querySelector("a").textContent, l.querySelector("span").textContent])));
  assert.deepEqual(cols[0], [["Italian Game", "2 games: won 1, drew 1, lost 0"], ["Sicilian Defense", "1 game: won 0, drew 0, lost 1"]]);
  assert.deepEqual(cols[1], [["Caro-Kann Defense", "1 game: won 1, drew 0, lost 0"], ["Pirc Defense", "1 game: won 0, drew 0, lost 1"]]);
  assert.deepEqual(cols[2], [["King's Indian Defense", "1 game: won 0, drew 0, lost 1"]]);
  await page.getByRole("button", { name: "Make the Italian Game your primary opening as White" }).click();
  await page.getByText("You chose the Italian Game. It came up in 2 of your 3 games.").waitFor();
  await page.locator('[data-slot="white1"] .slot-name', { hasText: "Italian Game" }).waitFor();
  s.chess.down = true;
  await page.reload();
  await page.getByText("Chess.com isn't answering right now.").waitFor();
  s.chess.down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText("Your last 6 games as Knightly").waitFor();
  await page.getByRole("button", { name: "Unlink Knightly" }).click();
  await page.getByLabel("Chess.com username").waitFor();
  assert.ok(await page.locator("[data-games]").isHidden());
  assert.deepEqual(page.errors, []);
});

test("the header and the community fit the narrowest phones", async () => {
  for (const [width, height] of [[320, 568], [360, 640], [375, 667]]) {
    const page = await visitor("/community/", { viewport: { width, height } });
    await page.locator(".people > li, .none:visible").first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    const links = await page.locator(".site-head nav a").evaluateAll((all) => all.filter((a) => a.offsetWidth).map((a) => { const b = a.getBoundingClientRect(); return [b.left, b.right, b.height]; }));
    assert.equal(links.length, 6);
    for (const [left, right, tall] of links) assert.ok(left >= 0 && right <= width && tall >= 44, `${width}: ${links}`);
    await page.context().close();
  }
});

test("a profile: move a piece, change the look, and others see it", async () => {
  const page = await visitor("/me/");
  await signIn(page, "arranger");
  await page.fill("#name", "@Board Setter");
  await page.locator("#name").blur();
  await page.getByText("Board-Setter is free").waitFor();
  assert.equal(await page.inputValue("#name"), "Board-Setter");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.getByRole("heading", { level: 1, name: "Board-Setter" }).waitFor();
  await page.locator(".display.ready").waitFor();
  const look = async () => (await page.evaluate(async () => (await fetch("/api/me")).json())).user.look, saved = page.getByText("Saved.", { exact: true }).first();
  const king = page.locator('[data-kind="k"]');
  assert.equal(await king.getAttribute("aria-label"), "King on c2");
  await king.focus();
  await page.keyboard.press("ArrowUp");
  assert.equal(await king.getAttribute("aria-label"), "King on c3");
  assert.equal(await page.locator("[data-moved]").innerText(), "King to c3.");
  await page.keyboard.press("ArrowUp");
  assert.match(await page.locator("[data-moved]").innerText(), /edge of the board/);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator('[data-kind="q"]').getAttribute("aria-label"), "Queen on c3", "they swap");
  // By hand: drag the pawn onto the knight's square.
  const mid = async (kind) => { const b = await page.locator(`[data-kind="${kind}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height * 0.7]; };
  await page.locator(".plinth").scrollIntoViewIfNeeded();
  const from = await mid("p"), to = await mid("n");
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 6 });
  await page.mouse.up();
  assert.equal(await page.locator('[data-kind="p"]').getAttribute("aria-label"), "Pawn on a1");
  await page.getByText("Make it yours").click();
  await page.getByLabel("Bishop").check();
  await page.getByRole("radio", { name: "Mixed" }).check();
  await page.locator("[name=page][value=ink]").check();
  await page.waitForFunction(() => document.querySelector("[data-look-note]").textContent === "Saved.");
  assert.deepEqual(await look(), { set: { k: 3, q: 2, r: 1, n: 14, p: 10, b: 7 }, paint: "mixed", page: "ink", still: false });
  assert.equal(await page.locator(".hold").count(), 6);
  await page.getByLabel("Show me in the community").check();
  await page.getByText("You're in the community now.").waitFor();
  const other = await visitor("/players/Board-Setter/");
  await other.locator(".display.ready").waitFor();
  assert.equal(await other.locator("[data-profile]").getAttribute("data-page"), "ink");
  assert.equal(await other.locator('[data-kind="k"]').getAttribute("aria-label"), "King on d3");
  await other.locator('[data-kind="k"]').press("ArrowDown");
  assert.deepEqual((await look()).set.k, 3, "a visitor's moves are their own");
  await page.reload();
  await page.locator(".display.ready").waitFor();
  assert.equal(await page.locator("[data-profile]").getAttribute("data-page"), "ink");
  await page.route("**/api/me/look", (r) => r.fulfill({ status: 500, json: { error: "Something went wrong on our side. Try again in a minute." } }));
  await page.getByText("Make it yours").click();
  await page.locator("[name=page][value=paper]").check();
  await page.locator("[data-look-note]", { hasText: "went wrong" }).waitFor();
  assert.equal(await page.locator("[data-profile]").getAttribute("data-page"), "ink", "it goes back to what's saved");
  await page.unroute("**/api/me/look");
  await page.getByRole("button", { name: "Start over" }).click();
  await page.waitForFunction(() => document.querySelector("[data-look-note]").textContent === "Saved.");
  assert.equal(await look(), null);
  assert.deepEqual([...page.errors, ...other.errors], []);
});

test("Make it yours: opens smoothly, the last piece stays, and a new page color spreads from its choice", async () => {
  const page = await visitor("/me/", { reducedMotion: "no-preference" });
  await signIn(page, "decorates");
  await page.locator(".display.ready").waitFor();
  const panel = page.locator("[data-yours]"), tall = () => panel.evaluate((el) => el.getBoundingClientRect().height);
  const shut = await tall();
  await page.getByText("Make it yours").click();
  const part = await page.evaluate(() => new Promise((go) => setTimeout(() => go(document.querySelector("[data-yours]").getBoundingClientRect().height), 60)));
  await page.waitForTimeout(700);
  assert.ok(part > shut && part < await tall(), `${shut} ${part}`);
  await page.locator("[name=paint][value=mixed]").check();
  assert.match(await page.locator('.tile:has([value="q"]) .man').getAttribute("class"), /in-black/);
  await page.evaluate(() => document.querySelector("[name=page][value=ink]").click());
  await page.waitForFunction(() => document.getAnimations().some((a) => a.animationName === "wipe"));
  // Another one before the first has finished: the last choice is what stays.
  await page.evaluate(() => document.querySelector("[name=page][value=paper]").click());
  await page.waitForFunction(() => !document.documentElement.classList.contains("wiping"));
  assert.equal(await page.locator("[data-profile]").getAttribute("data-page"), "paper");
  const boxes = page.locator("[name=piece]:checked"), from = () => page.evaluate(() => document.querySelector(".tiles").getBoundingClientRect().top - document.querySelector("[data-yours]").getBoundingClientRect().top), before = await from();
  while (await boxes.count() > 1) await boxes.first().uncheck();
  await page.locator("[data-last]").waitFor();
  assert.equal(await from(), before, "the note doesn't push the squares down");
  await boxes.first().focus();
  await page.keyboard.press("Space");
  assert.equal(await boxes.count(), 1);
  await page.waitForFunction(() => /at least one|Saved/.test(document.querySelector("[data-look-note]").textContent));
  assert.deepEqual(page.errors, []);
});

test("a press while the page color is still spreading isn't lost", async () => {
  const page = await visitor("/me/", { reducedMotion: "no-preference" });
  await signIn(page, "quickhands");
  await page.locator(".display.ready").waitFor();
  await page.getByText("Make it yours").click();
  await page.waitForTimeout(700);
  await page.locator("[data-undress]").scrollIntoViewIfNeeded();
  const press = async (what) => { const b = await page.locator(what).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
  await press("[name=page][value=ink]");
  await page.waitForFunction(() => document.getAnimations().some((a) => a.animationName === "wipe"));
  await press("[name=page][value=paper]");
  await page.waitForTimeout(150);
  await press("[name=paint][value=red]");
  await page.waitForFunction(() => !document.documentElement.classList.contains("wiping"));
  assert.equal(await page.locator("[data-profile]").getAttribute("data-page"), "paper");
  assert.ok(await page.locator("[name=page][value=paper]").isChecked());
  assert.ok(await page.locator("[name=paint][value=red]").isChecked());
  assert.deepEqual(page.errors, []);
});

test("on phones and tablets, opening Make it yours moves nothing in one leap and nothing ends up behind the board", async () => {
  for (const [name, viewport] of [["smallone", { width: 375, height: 667 }], ["middleone", { width: 768, height: 1024 }]]) {
    const page = await visitor("/me/", { reducedMotion: "no-preference", viewport });
    await signIn(page, name);
    await page.locator(".display.ready").waitFor();
    await page.evaluate(() => scrollTo(0, 0));
    const leap = await page.evaluate(() => new Promise((go) => {
      const s = document.querySelector("[data-yours] summary"), top = () => s.getBoundingClientRect().top, first = performance.now();
      let last = top(), lastAt = first, fastest = 0;
      s.click();
      requestAnimationFrame(function look(now) { const y = top(); fastest = Math.max(fastest, Math.abs(y - last) / Math.max(1, (now - lastAt) / 16.7)); last = y; lastAt = now; if (now - first < 380) requestAnimationFrame(look); else go(fastest); });
    }));
    assert.ok(leap < 90, `${viewport.width}: ${leap}px in a frame`);
    await page.waitForTimeout(900);
    const board = () => page.evaluate(() => document.querySelector(".display").getBoundingClientRect().bottom);
    const clear = async (what) => { const y = await page.evaluate((s) => (s ? document.querySelector(s) : document.activeElement).getBoundingClientRect().top, what); assert.ok(y >= await board() - 1, `${viewport.width}: ${what ?? "focus"} at ${y}`); };
    await clear("[data-yours] summary");
    await page.locator("[data-undress]").focus();
    for (let i = 0; i < 7; i++) { await page.keyboard.press("Shift+Tab"); await clear(); }
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

test("a button shows it's working, sends once, ends on a tick, and goes back if it fails", async () => {
  const page = await visitor("/me/", { reducedMotion: "no-preference" });
  await signIn(page, "patient");
  let sent = 0, broken = false;
  await page.route("**/api/{me/name,playing}", async (r) => { if (r.request().method() !== "PUT") return r.continue(); sent++; await new Promise((x) => setTimeout(x, 300)); return broken ? r.abort() : r.continue(); });
  const work = (where) => page.locator(`${where} [data-work]`);
  await page.fill("#name", "patient_one");
  const save = page.locator("[data-name-form] button[type=submit]");
  await save.click();
  assert.equal(await work("[data-name-form]").innerText(), "Saving");
  await save.click({ force: true });
  await page.locator('[data-name-form] [data-work="done"]', { hasText: "Saved" }).waitFor();
  await page.waitForFunction(() => !document.querySelector("[data-name-form] [data-work]"));
  assert.deepEqual([sent, await save.innerText(), await page.locator("[data-name-help]").innerText(), await page.locator("h1").innerText()], [1, "Save name", "Saved.", "patient_one"]);
  // A pop-up waits for the tick, then slides shut.
  await page.getByRole("button", { name: "Choose your primary opening as White" }).click();
  await page.locator(".ask select").selectOption("london-system");
  await page.locator(".ask .primary").click();
  await page.locator('.ask [data-work="done"]').waitFor();
  await page.locator(".ask").waitFor({ state: "detached" });
  await page.locator('[data-slot="white1"]', { hasText: "London System" }).waitFor();
  broken = true;
  await page.fill("#name", "patient_two");
  await save.click();
  await page.locator("[data-name-help].bad").waitFor();
  assert.deepEqual([await save.innerText(), await save.getAttribute("aria-disabled"), await page.locator("h1").innerText()], ["Save name", null, "patient_one"]);
});

test("closing a pop-up early never hides a failure, never leaves for Google, and keeps the keyboard's place", async () => {
  const page = await visitor("/me/", { reducedMotion: "no-preference" });
  await signIn(page, "hasty");
  let broken = true;
  const slowly = (method) => async (r) => { if (r.request().method() !== method) return r.continue(); await new Promise((x) => setTimeout(x, 700)); return broken ? r.abort() : r.continue(); };
  await page.route("**/api/playing", slowly("PUT"));
  await page.route("**/api/auth/link", slowly("POST"));
  const slot = page.getByRole("button", { name: "Choose your primary opening as White" });
  await slot.click();
  await page.locator(".ask .primary").click();
  assert.deepEqual([await page.locator(".ask .bad").innerText(), await page.locator(".ask select").getAttribute("aria-invalid")], ["Choose an opening first.", "true"]);
  await page.locator(".ask select").selectOption("london-system");
  assert.equal(await page.locator(".ask select").getAttribute("aria-invalid"), null);
  await page.locator(".ask .primary").click();
  await page.keyboard.press("Escape");
  await page.locator("[data-problem]:visible", { hasText: /\w/ }).waitFor();
  broken = false;
  await slot.click();
  await page.locator(".ask select").selectOption("london-system");
  await page.locator(".ask .primary").click();
  await page.keyboard.press("Escape");
  await page.locator('[data-slot="white1"]', { hasText: "London System" }).waitFor();
  assert.ok(await page.evaluate(() => !!document.activeElement.closest("[data-jobs]")), "the keyboard is still in the list");
  await page.getByRole("button", { name: "Add Google" }).click();
  if (await page.locator(".ask input").count()) await page.locator(".ask input").fill(PASSWORD);
  await page.getByRole("button", { name: "Go to Google" }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2200);
  assert.equal(new URL(page.url()).pathname, "/me/");
  assert.equal(await page.locator("[data-in]:visible").count(), 1);
});

test("a long username stays on one line, here and in the community", async () => {
  for (const [width, name] of [[1440, "GavenRobertson"], [375, "WWWWWWWWWWWWWWWWWWW1"], [1000, "a_really_long_name20"]]) {
    const page = await visitor("/", { viewport: { width, height: 800 } }), player = { name, since: "2026-12", look: null, chess: null, playing: [], saved: [] };
    await page.route("**/api/players/**", (r) => r.fulfill({ json: player }));
    await page.route("**/api/community?**", (r) => r.fulfill({ json: { total: 1, more: false, players: [player] } }));
    const lines = (at) => page.locator(at).evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; });
    await page.goto(`${s.site}/players/${name}/`);
    await page.locator("[data-found]:visible").waitFor();
    assert.equal(await lines("h1"), 1, `${name} at ${width}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(`${s.site}/community/`);
    await page.locator(".person .name").waitFor();
    assert.equal(await lines(".person .name"), 1, `${name} in the list at ${width}`);
  }
});

test("the username form says what to do next, offers a fix, and only saves something new", async () => {
  const first = await visitor("/me/");
  await signIn(first, "taker");
  await first.fill("#name", "gambiteer");
  await first.getByRole("button", { name: "Save name" }).click();
  await first.locator("h1", { hasText: "gambiteer" }).waitFor();
  const page = await visitor("/me/", { viewport: { width: 375, height: 667 } });
  await signIn(page, "chooser");
  const save = page.getByRole("button", { name: "Save name" }), help = page.locator("[data-name-help]"), now = page.locator("[data-name-form] .now"), bars = () => page.locator("[data-name-meter] .met").count();
  assert.deepEqual([await save.getAttribute("aria-disabled"), await bars()], ["true", 0]);
  await save.click({ force: true });
  assert.deepEqual([await help.innerText(), await page.evaluate(() => document.activeElement.id)], ["Type a username first.", "name"]);
  await page.fill("#name", "ab");
  assert.equal(await bars(), 2);
  await save.click({ force: true });
  assert.equal(await help.innerText(), "Add 1 more letter or number.");
  await page.fill("#name", "king pawn");
  assert.equal(await help.innerText(), "We'll save it as king-pawn.");
  await page.fill("#name", "king!pawn");
  await page.locator("#name").blur();
  await now.filter({ hasText: "Take out the “!”." }).waitFor();
  await now.getByRole("button", { name: "kingpawn" }).click();
  await page.locator('[data-name-form][data-state="ok"]').waitFor();
  assert.equal(await bars(), 4);
  await page.fill("#name", "gambiteer");
  await page.locator("#name").blur();
  await now.getByRole("button", { name: "gambiteer64" }).click();
  await page.locator('[data-name-form][data-state="ok"]').waitFor();
  await save.click();
  await page.locator("h1", { hasText: "gambiteer64" }).waitFor();
  assert.deepEqual([await help.innerText(), await save.getAttribute("aria-disabled"), await bars()], ["Saved.", "true", 4]);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(page.errors, []);
});

test("Check says what it found where you pressed it, and nothing around it moves", async () => {
  s.chess.steady = { name: "Steady", id: 9100, location: "", stats: { chess_rapid: { last: { rating: 319 } }, chess_blitz: { last: { rating: 402 } }, chess_bullet: { last: { rating: 288 } } }, months: {} };
  for (const width of [375, 1280]) {
    const page = await visitor("/me/", { reducedMotion: "no-preference", viewport: { width, height: 800 } });
    await signIn(page, `steady${width}`);
    await page.route("**/api/chess", async (r) => { await new Promise((x) => setTimeout(x, 500)); r.continue(); });
    await page.fill("#chess-name", "steady");
    await page.getByRole("button", { name: "Link it" }).click();
    const check = page.locator("[data-chess] .actions .btn");
    await check.filter({ hasText: /^Check$/ }).waitFor();
    await page.waitForTimeout(700);
    const where = () => page.evaluate(() => JSON.stringify([".actions .btn", ".actions .link", ".todo", ".heard"].map((q) => { const b = document.querySelector(`[data-chess] ${q}`).getBoundingClientRect(); return [b.x, b.y + scrollY, b.width, b.height].map(Math.round); }).concat(document.documentElement.scrollHeight)));
    await check.scrollIntoViewIfNeeded();
    const still = await where();
    await check.click();
    await page.locator('[data-chess] [data-work="busy"]', { hasText: "Looking" }).waitFor();
    assert.equal(await where(), still, "while it looks");
    await page.locator('[data-chess] [data-work="no"]', { hasText: "Not there yet" }).waitFor();
    assert.equal(await where(), still, "when it isn't there");
    await page.locator(".heard", { hasText: "Last checked at" }).waitFor();
    await check.filter({ hasText: /^Check$/ }).waitFor();
    assert.equal(await where(), still, "afterwards");
    s.chess.steady.location = await page.locator("[data-chess] .code").innerText();
    await check.click();
    await page.locator('[data-chess] [data-work="done"]', { hasText: "Linked" }).waitFor();
    await page.locator(".sure", { hasText: "Steady is linked" }).waitFor();
    assert.deepEqual(await page.locator("[data-chess] .ratings dd").allInnerTexts(), ["288", "402", "319"]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(page.errors, []);
    s.chess.steady.location = "";
  }
});

test("the community tick box never takes the keyboard back", async () => {
  const page = await visitor("/me/", { reducedMotion: "no-preference" });
  await signIn(page, "ticker");
  await page.fill("#name", "ticker");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.locator("h1", { hasText: "ticker" }).waitFor();
  await page.route("**/api/me/listed", async (r) => { await new Promise((x) => setTimeout(x, 400)); r.continue(); });
  const box = page.locator("[data-listed]"), note = page.locator("[data-listed-note]");
  await box.scrollIntoViewIfNeeded();
  await box.click();
  assert.equal(await box.evaluate((b) => document.activeElement === b), true);
  await box.click({ force: true });
  assert.equal(await box.isChecked(), true);
  await page.locator("#name").focus();
  await note.filter({ hasNotText: "Saving" }).filter({ hasText: /\w/ }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), "name");
});

test("a slow account shows the shape of the page, and a quick one never does", async () => {
  const page = await visitor("/me/", { reducedMotion: "no-preference" });
  await signIn(page, "waiting");
  await page.route("**/api/me", async (r) => { await new Promise((x) => setTimeout(x, 900)); r.continue().catch(() => {}); }); // One may still be waiting when the page has moved on.
  await page.goto(`${s.site}/me/`);
  await page.locator(".wait h2:visible").waitFor();
  await page.locator("[data-in].handed").waitFor();
  assert.equal(await page.locator(".wait").count(), 0);
  await page.unroute("**/api/me");
  await page.goto(`${s.site}/me/`);
  await page.locator("[data-in]:visible").waitFor();
  assert.equal(await page.locator(".wait").count(), 0);
});

test("a browser that can't draw solids gets the flat pieces", async () => {
  const page = await visitor("/me/");
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, { apply: (f, el, a) => (/webgl/.test(a[0]) ? null : Reflect.apply(f, el, a)) }); });
  await signIn(page, "flatty");
  await page.locator(".flat .hold svg").first().waitFor();
  await page.locator('[data-kind="k"]').press("ArrowLeft");
  assert.equal(await page.locator('[data-kind="k"]').getAttribute("aria-label"), "King on b2");
  assert.deepEqual(page.errors, []);
});

test("boxes are checked as you leave them, and typing mistakes are offered a fix", async () => {
  const page = await visitor("/me/");
  const email = page.getByLabel("Email", { exact: true }), pass = page.getByLabel("Password", { exact: true });
  await email.fill("rook");
  assert.equal(await page.getByText("needs an @").count(), 0, "nothing while typing");
  await email.blur();
  await page.getByText("An email address needs an @").waitFor();
  assert.equal(await email.getAttribute("aria-invalid"), "true");
  await email.fill(" someone@gmial.com, ");
  await email.blur();
  assert.equal(await email.inputValue(), "someone@gmial.com");
  await page.getByRole("button", { name: "someone@gmail.com" }).click();
  assert.equal(await email.inputValue(), "someone@gmail.com");
  assert.equal(await email.getAttribute("aria-invalid"), null);
  await pass.fill("abcdefg");
  await page.getByText("3 more characters to go.").waitFor();
  await pass.fill("password123");
  await pass.blur();
  await page.getByText("easy to guess").waitFor();
  assert.deepEqual(page.errors, []);
});

test("a piece taken off the board stays off, and the last choice is the one that's kept", async () => {
  const page = await visitor("/me/");
  await signIn(page, "quickhands");
  await page.locator(".display.ready").waitFor();
  const look = async () => (await page.evaluate(async () => (await fetch("/api/me")).json())).user.look, note = page.locator("[data-look-note]");
  await page.locator('[data-kind="n"]').click();
  await page.getByText("Make it yours").click();
  await page.locator("[name=piece][value=n]").uncheck();
  const b = await page.locator("[data-plinth] canvas").boundingBox();
  for (const [x, y] of [[0.5, 0.75], [0.35, 0.6], [0.6, 0.5]]) await page.mouse.click(b.x + b.width * x, b.y + b.height * y);
  await note.getByText("Saved.").waitFor();
  assert.equal((await look()).set.n, undefined);
  assert.equal(await page.locator("[name=piece][value=n]").isChecked(), false);
  assert.equal(await page.locator(".hold").count(), Object.keys((await look()).set).length);
  // The first save is slow and fails; the one after it is what counts.
  let first = true;
  await page.route("**/api/me/look", async (r) => { if (!first) return r.continue(); first = false; await new Promise((go) => setTimeout(go, 1500)); await r.fulfill({ status: 500, json: { error: "Slow and wrong." } }); });
  await page.locator("[name=page][value=ink]").check();
  await page.waitForTimeout(900);
  await page.locator("[name=page][value=paper]").check();
  await note.getByText("Saved.").waitFor();
  assert.equal((await look()).page, "paper");
  assert.equal(await page.locator("[data-profile]").getAttribute("data-page"), "paper");
  assert.deepEqual(page.errors, []);
});
