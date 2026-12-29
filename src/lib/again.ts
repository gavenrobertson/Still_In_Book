/** Keeps trying something that needs the connection: after 2, 4, 8 seconds and so on up to once a minute, and straight away whenever the browser comes back online. `failed` runs once, the first time it doesn't work. */
export async function keepTrying<T>(get: () => Promise<T>, failed: () => void = () => {}): Promise<T> {
  let told = false;
  for (let wait = 2000; ; wait = Math.min(wait * 2, 60_000)) {
    try { return await get(); }
    catch {
      if (!told) failed();
      told = true;
      await new Promise<void>((go) => {
        const next = () => { clearTimeout(timer); removeEventListener("online", next); go(); };
        const timer = window.setTimeout(next, wait);
        addEventListener("online", next);
      });
    }
  }
}
