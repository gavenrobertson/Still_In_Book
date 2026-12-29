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
  await page.fill("#name", "a b");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.getByText("Use 3 to 20 letters").waitFor();
  await page.fill("#name", "Rook_Lift");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.locator("[data-lead]", { hasText: "Signed in as Rook_Lift." }).waitFor();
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
  await page.locator("[data-lead]", { hasText: "Signed in as Rook_Lift." }).waitFor();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await page.locator("[data-out]:visible").waitFor();
  joined.delete("owner");
  await signIn(page, "owner");
  assert.doesNotMatch(await page.locator("[data-lead]").innerText(), /Signed in as/);
  assert.deepEqual(page.errors, []);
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
