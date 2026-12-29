export interface Env {
  DB: D1Database;
  WRITES: RateLimit;
  SIGNINS: RateLimit;
  /** Guesses at one account's password. */
  TRIES: RateLimit;
  EMAIL?: SendEmail;
  /** The address reset emails come from. Resets are off until it's set. */
  RESET_FROM?: string;
  ASSETS?: Fetcher;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Only set by the tests, which run a pretend Google. */
  GOOGLE_AUTH_URL?: string;
  GOOGLE_TOKEN_URL?: string;
}
export interface User { id: string; name: string | null; listed: number; created: number }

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
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
export const random = (bytes = 32) => b64(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (text: string) => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
