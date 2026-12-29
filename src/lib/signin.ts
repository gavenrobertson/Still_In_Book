// The one form for getting in: create an account, sign in, or get a new password.
import { api, dialog, lapsed, me, para, type Account } from "./account";
import { emailSaid, live, neatEmail } from "./live";
import { breathe } from "./breathe";
import { keyFor, tidy, weak } from "./password";
import { pressed, working, room } from "./press";
import { url } from "./text";

const GOOGLE = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

export function button(text: string, cls = "btn") { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = text; return b; }
/** A labelled box to type in. Passwords get a Show button. */
export function box(id: string, label: string, attrs: Partial<HTMLInputElement>, help = "") {
  const wrap = document.createElement("div"), l = document.createElement("label"), field = document.createElement("div"), input = document.createElement("input");
  wrap.className = "box";
  field.className = "field";
  l.htmlFor = input.id = id;
  l.textContent = label;
  Object.assign(input, { autocapitalize: "none", spellcheck: false, required: true }, attrs);
  field.append(input);
  if (attrs.type === "password") {
    const show = button("Show", "link");
    const name = () => { show.textContent = input.type === "password" ? "Show" : "Hide"; show.setAttribute("aria-label", `${show.textContent} ${label.toLowerCase()}`); };
    name();
    show.addEventListener("click", () => { input.type = input.type === "password" ? "text" : "password"; name(); });
    field.append(show);
  }
  wrap.append(l, field);
  if (help) { const p = para(help, "soft small"); p.id = `${id}-help`; input.setAttribute("aria-describedby", p.id); wrap.append(p); }
  return { wrap, input };
}
/** Where a new password stands: how many characters are still to go, then whether it will do. */
function newPassword({ wrap, input }: ReturnType<typeof box>, email: () => string) {
  const help = wrap.querySelector<HTMLElement>(".small")!, text = help.textContent!;
  const short = () => { const n = 10 - [...input.value].length; return input.value && n > 0 ? `${n} more ${n === 1 ? "character" : "characters"} to go.` : ""; };
  // Once the box has been left it says this in red instead, so it's never there twice.
  input.addEventListener("input", () => { help.textContent = (wrap.dataset.state !== "bad" && short()) || text; });
  input.addEventListener("blur", () => { help.textContent = text; });
  live(input, wrap, (v) => { const bad = short() || weak(v, email()); return bad ? { bad } : {}; });
}
const emailBox = ({ wrap, input }: ReturnType<typeof box>) => live(input, wrap, emailSaid, { tidy: neatEmail });
export { emailBox, newPassword };
/** Something typed that needs putting right, and where. */
class Wrong extends Error { quick = true; constructor(public input: HTMLInputElement, message: string) { super(message); } }
/** A form that says what went wrong beside the field it's about, and can't be sent twice. `work` gives back what to do once the button has said it's done. `blame` finds the field for a message from the server. */
export function form(fields: Node[], send: HTMLButtonElement, work: () => Promise<void | (() => unknown)>, blame: (message: string) => HTMLInputElement | null = () => null) {
  const f = document.createElement("form"), bad = para("", "bad");
  let marked: HTMLInputElement | null = null, described: string | null = null;
  f.noValidate = true;
  f.className = "enter";
  bad.setAttribute("role", "alert");
  bad.id = "enter-wrong";
  send.type = "submit";
  room(send);
  f.append(...fields, bad, send);
  const clear = () => {
    bad.textContent = "";
    marked?.removeAttribute("aria-invalid");
    if (described) marked?.setAttribute("aria-describedby", described); else marked?.removeAttribute("aria-describedby");
    marked = null;
  };
  f.addEventListener("input", (e) => { if (e.target === marked) clear(); });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (send.dataset.work) return;
    clear();
    try { await pressed(send, work, (then) => then?.()); }
    catch (err) {
      const { message } = err as Error;
      marked = err instanceof Wrong ? err.input : blame(message);
      // The pop-up it was in has been closed, so the page says it instead.
      if (f.closest("dialog:not([open])") || !f.isConnected) return void document.dispatchEvent(new CustomEvent("unsaid", { detail: message }));
      marked?.dispatchEvent(new Event("told"));
      const beside = marked?.closest(".box");
      if (beside) beside.append(bad); else send.before(bad);
      bad.textContent = message;
      if (marked) {
        described = marked.getAttribute("aria-describedby");
        marked.setAttribute("aria-invalid", "true");
        marked.setAttribute("aria-describedby", [described, bad.id].filter(Boolean).join(" "));
        marked.focus();
      }
    }
  });
  return breathe(f);
}
export function checkEmail(input: HTMLInputElement) {
  input.value = neatEmail(input.value);
  if (!input.value.trim() || input.validity.typeMismatch) throw new Wrong(input, "Check the email address. It should look like name@example.com.");
  return tidy(input.value);
}
export function checkNew(input: HTMLInputElement, email: string) {
  const wrong = weak(input.value, email);
  if (wrong) throw new Wrong(input, wrong);
  return input.value;
}
export function checkThere(input: HTMLInputElement, message: string) {
  if (!input.value) throw new Wrong(input, message);
  return input.value;
}

/** The page comes back signed in, and finishes whatever was pressed. */
function arriveAt(next: string) {
  const to = new URL(url(next), location.origin);
  to.searchParams.set("welcome", "");
  location.assign(to.href);
  // Nothing on this page should be usable while the next one loads.
  return new Promise<void>(() => {});
}

type Mode = "new" | "in" | "forgot";
/** `intro` is shown above the form that makes an account. In a dialog, which has its own title, the form's is one level down. */
export function signInForm(account: Account, next: string, { mode: first = lapsed ? "in" : "new", email: typed = "", intro = "", level = "h2" }: { mode?: Mode; email?: string; intro?: string; level?: "h2" | "h3" } = {}) {
  const root = document.createElement("div");
  root.className = "sign-in";
  let secret = "";
  const draw = (mode: Mode, focus = true) => {
    const email = box("enter-email", "Email", { type: "email", autocomplete: "username", inputMode: "email", maxLength: 254, value: typed });
    const pass = box("enter-password", "Password", { type: "password", autocomplete: mode === "new" ? "new-password" : "current-password", value: secret }, mode === "new" ? `10 characters or more.${account.resets ? "" : " Keep it somewhere safe: we can't reset it for you yet."}` : "");
    emailBox(email);
    if (mode === "new") newPassword(pass, () => email.input.value);
    const swap = (to: Mode, text: string) => { const b = button(text, "link"); b.addEventListener("click", () => { if (root.querySelector(".enter [data-work]")) return; typed = email.input.value; secret = pass.input.value; draw(to); }); return b; };
    const foot = document.createElement("p"), title = document.createElement(level);
    title.id = "enter-title";
    title.textContent = { new: "Create your account", in: "Sign in", forgot: "Forgot your password?" }[mode];
    foot.className = "swap";
    if (mode === "forgot") {
      const f = form([para("We'll email you a link to choose a new password."), email.wrap], button("Email me a link", "btn primary"), async () => {
        const to = checkEmail(email.input);
        await api("POST", "/auth/forgot", { email: to });
        return () => {
        const done = para(`If ${to} has an account with a password, a link is on its way. It works for an hour. Nothing after five minutes? Look in your spam folder, then ask again.`);
        done.tabIndex = -1;
        foot.replaceChildren(swap("in", "Back to sign in"));
        title.textContent = "Check your email";
        root.replaceChildren(title, done, foot);
        done.focus();
        };
      });
      foot.append(swap("in", "Back to sign in"));
      root.replaceChildren(f, foot);
    } else {
      const f = form([email.wrap, pass.wrap], button(mode === "new" ? "Create account" : "Sign in", "btn primary"), async () => {
        const who = checkEmail(email.input);
        if (mode === "new") checkNew(pass.input, who);
        else checkThere(pass.input, "Enter your password.");
        await api("POST", mode === "new" ? "/auth/join" : "/auth/enter", { email: who, key: await keyFor(who, pass.input.value) });
        return () => arriveAt(next);
      }, (m) => (m.includes("don't match") ? pass.input : /email/i.test(m) ? email.input : null));
      if (mode === "new") foot.append("Already have an account? ", swap("in", "Sign in"));
      else foot.append("New here? ", swap("new", "Create an account"), ...(account.resets ? [swap("forgot", "Forgot your password?")] : []));
      root.replaceChildren(f, foot, ...(account.google ? [googleLink(next)] : []), para(`Your email is only for signing in. Other players never see it.${account.google ? " Google gives us an account number, not your email." : ""}`, "soft small"));
    }
    root.prepend(title, ...(intro && mode === "new" ? [para(intro)] : []));
    const f = root.querySelector("form")!;
    f.setAttribute("aria-labelledby", title.id);
    if (focus) { email.input.focus({ preventScroll: true }); title.scrollIntoView({ block: "nearest" }); }
  };
  draw(first, false);
  return breathe(root);
}
export function googleLink(next: string) {
  const a = document.createElement("a");
  a.className = "btn google";
  a.href = url(`/api/auth/google?next=${encodeURIComponent(next)}`);
  a.innerHTML = GOOGLE;
  a.append("Continue with Google");
  a.addEventListener("click", (e) => { if (a.dataset.work) e.preventDefault(); else if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { const it = working(a); setTimeout(() => it.stop(), 10_000); } });
  return a;
}
export function addGoogle() {
  const b = button("");
  b.classList.add("google");
  b.innerHTML = GOOGLE;
  b.append("Add Google");
  return b;
}

/** Shown to someone who followed the link in a reset email. */
export function resetForm(code: string, email: string, again: () => void) {
  const name = box("reset-email", "Email", { type: "email", autocomplete: "username", readOnly: true, value: email });
  const pass = box("reset-password", "New password", { type: "password", autocomplete: "new-password" }, "10 characters or more. Your other devices will be signed out.");
  newPassword(pass, () => email);
  const root = document.createElement("div");
  root.className = "sign-in";
  root.append(form([name.wrap, pass.wrap], button("Save and sign in", "btn primary"), async () => {
    const key = await keyFor(email, checkNew(pass.input, email));
    const { dropped, google } = await api<{ dropped: boolean; google: boolean }>("POST", "/auth/reset", { code, email, key });
    return () => arriveAt(dropped ? "/me/?problem=dropped" : google ? "/me/?problem=google" : "/me/");
  }));
  const foot = document.createElement("p"), b = button("Email me a new one", "link");
  foot.className = "swap";
  b.addEventListener("click", again);
  foot.append("Link not working? ", b);
  root.append(foot);
  return root;
}

export async function askToSignIn(title: string, next = location.pathname + location.search, intro = "It's free, and it's kept for you on every device.") {
  try {
    const account = await me(true);
    dialog(title, signInForm(account, next, { intro, level: "h3" }));
  } catch { dialog("Accounts aren't available right now", para("Try again in a minute. Everything else still works.")).querySelector(":scope > .link")!.textContent = "Close"; }
}
