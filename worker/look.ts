// How a player's page looks. The browser sends it whole, and only what we know how to draw is kept.
import { COLS, KINDS, ROWS, type Look } from "../src/lib/look";
import { json, Problem, type Env, type User } from "./env";

const PAINTS = ["white", "black", "red", "mixed"], PAGES = ["red", "ink", "paper"];

export const lookOf = (text: string | null | undefined): Look | null => { try { return text ? JSON.parse(text) : null; } catch { return null; } };

export async function setLook(env: Env, user: User, look: unknown) {
  if (look === null) { await env.DB.prepare("UPDATE users SET look = NULL WHERE id = ?").bind(user.id).run(); return json({ look: null }); }
  const l = look as Partial<Look>, set = l && typeof l === "object" && l.set && typeof l.set === "object" && !Array.isArray(l.set) ? l.set : null;
  const kept = set && KINDS.flatMap((k) => (set[k] === undefined ? [] : [[k, set[k]] as const])), squares = kept?.map(([, at]) => at) ?? [];
  if (!kept?.length || kept.length !== Object.keys(set!).length || new Set(squares).size !== squares.length || !squares.every((at) => Number.isInteger(at) && at >= 0 && at < COLS * ROWS)
    || !PAINTS.includes(l.paint!) || !PAGES.includes(l.page!) || typeof l.still !== "boolean") throw new Problem(400, "We can't read that look.");
  const clean = { set: Object.fromEntries(kept), paint: l.paint!, page: l.page!, still: l.still } as Look;
  await env.DB.prepare("UPDATE users SET look = ? WHERE id = ?").bind(JSON.stringify(clean), user.id).run();
  return json({ look: clean });
}
