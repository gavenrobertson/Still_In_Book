/** Browsers can get a page ready before it's opened (the rules are in Base.astro). While that's going on this is a promise that settles when the page is opened; otherwise it's null. */
const early = document as Document & { prerendering?: boolean };
export let unseen: Promise<void> | null = early.prerendering ? new Promise((go) => document.addEventListener("prerenderingchange", () => { unseen = null; go(); }, { once: true })) : null;
