import { DATA } from "../lib/data";
import { api, dialog, file, me, onSwitch, para, signedIn, type SavedOpening } from "../lib/account";
import { fold } from "../lib/list";
import { pressed } from "../lib/press";
import { display, printPage, warm } from "../lib/display";
import { fresh, type Look } from "../lib/look";
import { button, el, fit, jobColumns, ratingRow, ratingText, savedLink, type Opening, type Player } from "../lib/players";
import { askToSignIn } from "../lib/signin";

const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-${name}]`)!;
const asked = location.pathname.match(/\/players\/([\w-]+)\/?$/)?.[1] ?? "";
const FIRST = 8;

async function start() {
  let p: Player & { since: string; saved: SavedOpening[]; look: Look | null };
  if (asked) warm().catch(() => {});
  const early = asked ? file<Opening[]>(DATA.openings).catch(() => []) : [];
  try { p = await api("GET", `/players/${asked}`); }
  catch (e) {
    const gone = /No player/.test((e as Error).message) || !asked;
    $("name").textContent = gone ? "No one by that name" : "That didn't load";
    $("lead").textContent = gone ? "They may have changed their username, or chosen to stay private." : (e as Error).message;
    $("missing").hidden = false;
    $("profile").classList.add("bare");
    return;
  }
  const [openings, rows] = await Promise.all([early, p.saved.some((s) => s.moves) ? file<[string, string, string][]>(DATA.lines).catch(() => []) : []]);
  const find = (slug: string) => openings.find((o) => o.slug === slug), names = new Map(rows.map((r) => [r[2].replaceAll(" ", "_"), r[1]]));
  document.title = `${p.name} | Still in Book`;
  $("name").textContent = p.name;
  fit($("name"), p.name);
  $("name").classList.add("fits");
  // Anyone can play with the pieces here. Only their owner's changes are kept.
  const look = p.look ?? fresh();
  printPage($("profile"), look.page);
  display($("display"), look, { owner: p.name });
  const lead = $("lead");
  lead.textContent = `Here since ${new Date(`${p.since}-15T12:00:00Z`).toLocaleDateString("en", { month: "long", year: "numeric" })}.`;
  if (p.chess) {
    const a = el("a", "", p.chess.name);
    a.href = `https://www.chess.com/member/${p.chess.name}`;
    a.rel = "noopener noreferrer nofollow";
    lead.append(" On Chess.com as ", a, ".");
    if (ratingText(p.chess)) { $("ratings").replaceChildren(...ratingRow(p.chess)); $("ratings").hidden = false; }
  }
  $("jobs").replaceChildren(...jobColumns(p.playing, find));
  let all = false;
  const draw = () => {
    $("saved").replaceChildren(...p.saved.slice(0, all ? undefined : FIRST).map((s) => { const li = el("li"); li.append(savedLink(s, find(s.slug), names).a); return li; }));
    $("more").hidden = p.saved.length <= FIRST;
    $("more").textContent = all ? "Show fewer" : `Show all ${p.saved.length}`;
    $("more").classList.toggle("up", all);
    document.dispatchEvent(new Event("rows"));
  };
  $("saved-part").hidden = !p.saved.length;
  draw();
  $("more").addEventListener("click", () => { all = !all; fold($("saved"), draw); if (all) $("saved").querySelectorAll<HTMLElement>("a[data-peek]")[FIRST]?.focus({ preventScroll: true }); });
  $("found").hidden = false;
  if (signedIn()) me().then((a) => { const own = a.user?.name === p.name; $("own").hidden = !own; $("flag").hidden = own; }, () => {});

  $("report").addEventListener("click", () => {
    if (!signedIn()) return askToSignIn("Report a username", location.pathname, "We ask for an account so one person can't report a name over and over.");
    const why = el("fieldset", "why"), bad = para("", "bad"), send = button("Send the report", "btn primary", async () => {
      const reason = why.querySelector<HTMLInputElement>(":checked")?.value;
      if (!reason) { bad.textContent = "Choose what's wrong first."; return why.querySelector("input")!.focus(); }
      bad.textContent = "";
      try { await pressed(send, () => api("POST", "/reports", { name: p.name, reason }), () => {
        d.close();
        $("flag").hidden = true;
        $("reported").textContent = "Thanks, your report is in. We don't tell them who sent it.";
        $("reported").tabIndex = -1;
        $("reported").focus();
      }); } catch (e) {
        const say = (e as Error).message;
        if (d.open) bad.textContent = say; else $("reported").textContent = say;
      }
    });
    why.append(el("legend", "vh", "What's wrong with it?"), ...[["rude", "It's rude or hateful"], ["pretend", "It pretends to be someone else"], ["personal", "It gives away someone's private details"]].map(([value, text]) => {
      const l = el("label", "tick"), i = el("input");
      i.type = "radio"; i.name = "why"; i.value = value;
      l.append(i, el("span", "", text));
      return l;
    }));
    bad.setAttribute("role", "alert");
    const d = dialog(`What's wrong with “${p.name}”?`, why, bad, send), title = d.querySelector("h2")!;
    fit(title, `“${p.name}”?`);
    title.classList.add("fits");
  });
}
start();
onSwitch(() => location.reload());
