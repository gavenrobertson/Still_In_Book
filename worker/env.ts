export interface Env {
  DB: D1Database;
  WRITES: RateLimit;
  SIGNINS: RateLimit;
  /** Guesses at a password, and asking for emails. */
  TRIES: RateLimit;
  /** Searches of the community, which don't need an account. */
  LOOKS: RateLimit;
  EMAIL?: SendEmail;
  /** The address reset emails come from. Resets are off until it's set. */
  RESET_FROM?: string;
  /** A secret mixed into our notes of networks and addresses, so a leaked table can't be worked back to them. */
  NOTE_KEY?: string;
  ASSETS?: Fetcher;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Only set by the tests, which run a pretend Google. */
  GOOGLE_AUTH_URL?: string;
  GOOGLE_TOKEN_URL?: string;
  /** Likewise, a pretend Chess.com. */
  CHESS_API?: string;
}
export interface User { id: string; name: string | null; listed: number; created: number; look: string | null; /** Seconds since signing in on this device. */ age: number }

export class Problem extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const PRIVATE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(data, { status, headers: { ...PRIVATE, ...headers } });

export function cookie(req: Request, name: string) {
  for (const part of (req.headers.get("Cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
/** Who's asking, for rate limits. A home or phone has a whole block of IPv6 addresses, so the block counts as one. */
export function visitorKey(req: Request) {
  const ip = req.headers.get("CF-Connecting-IP") ?? "local";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::").map((part) => part.split(":").filter(Boolean));
  return [...head, ...Array<string>(Math.max(0, 8 - head.length - (tail?.length ?? 0))).fill("0"), ...(tail ?? [])].slice(0, 4).join(":");
}
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
export const random = (bytes = 32) => b64(crypto.getRandomValues(new Uint8Array(bytes)));
/** A note that lets us recognise a network or an address again without keeping it. */
export const note = (env: Env, text: string) => sha256(`${env.NOTE_KEY ?? ""} ${text}`);
export const sha256 = async (text: string) => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
