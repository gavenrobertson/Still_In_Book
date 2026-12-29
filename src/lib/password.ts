/** What we send instead of a password. It takes 600,000 rounds to make, so guessing from a stolen copy is slow, and the server never sees the password. Changing any of this locks everyone out. */
export async function keyFor(email: string, password: string) {
  const bytes = (t: string) => new TextEncoder().encode(t);
  const from = await crypto.subtle.importKey("raw", bytes(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(`still-in-book:${tidy(email)}`), iterations: 600_000 }, from, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
/** The server tidies addresses the same way. */
export const tidy = (email: string) => email.trim().toLowerCase();

const COMMON = /^(.)\1*$|^(password|passw0rd|qwerty|letmein|welcome|iloveyou|chess|checkmate|stillinbook|admin)[\d!.]*$|^(qwertyuiop|1q2w3e4r5t|1qaz2wsx3edc)|^(0?1234567890?)+[\d!.]*$|^(chess|password|qwerty)+$/i;
/** What's wrong with a new password, or nothing. */
export function weak(password: string, email: string) {
  if ([...password].length < 10) return "Use 10 characters or more. A few words in a row works well.";
  if (COMMON.test(password) || tidy(password) === tidy(email)) return "That one is easy to guess. Try a few unrelated words.";
  return "";
}
