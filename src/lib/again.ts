/** Keeps trying something that needs the connection: after 2, 4, 8, 16 and 32 seconds, and straight away whenever the browser comes back online. `failed` runs once, the first time it doesn't work. */
export async function keepTrying<T>(get: () => Promise<T>, failed: () => void = () => {}): Promise<T> {
  for (let wait = 2000; ; wait *= 2) {
    try { return await get(); }
    catch {
      if (wait === 2000) failed();
      await new Promise<void>((go) => {
        const next = () => { clearTimeout(timer); removeEventListener("online", next); go(); };
        const timer = wait <= 32_000 ? window.setTimeout(next, wait) : 0;
        addEventListener("online", next);
      });
    }
  }
}
