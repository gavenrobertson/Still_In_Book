// Measures the words on a drawn page against what's really behind them: the screen is photographed once with its letters hidden.
import sharp from "sharp"; // Astro brings it.

const light = (c) => { const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const ratio = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** The words on screen that are too close to what's behind them: under 4.5:1, or 3:1 when they're large. */
export async function faint(page) {
  // Nothing half-way between two colors, and whatever lies on top can be found even if presses go through it.
  const still = await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; pointer-events: auto !important; }" });
  const words = await page.evaluate(() => {
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
    const out = [];
    const add = (el, text, r, style, color) => {
      if (r.width < 4 || r.height < 6 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && !el.contains(top) && !top.contains(el)) return; // Something lies over it.
      if (el.closest(":disabled, [aria-disabled='true'], .vh, option") || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
      let see = 1; for (let e = el; e; e = e.parentElement) see *= Number(getComputedStyle(e).opacity);
      const size = parseFloat(style.fontSize), [cr, cg, cb, a] = rgba(color);
      if (a < 20 || see < 0.1) return;
      out.push({ text: text.trim().slice(0, 40), el: `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""}`.slice(0, 40), box: [r.left, r.top, r.width, r.height], color: [cr, cg, cb], see: (see * a) / 255, large: size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) });
    };
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      if (!n.data.trim()) continue;
      const el = n.parentElement, style = getComputedStyle(el), range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) add(el, n.data, r, style, el.closest("svg") ? style.fill : style.color);
    }
    for (const el of document.querySelectorAll("input:not([type=checkbox], [type=radio], [type=hidden]), select")) {
      const b = el.getBoundingClientRect(), empty = el.matches(":placeholder-shown");
      add(el, el.value || el.placeholder || "", new DOMRect(b.left + 12, b.top + b.height / 3, Math.min(90, b.width / 2), b.height / 3), getComputedStyle(el), getComputedStyle(el, empty ? "::placeholder" : undefined).color);
    }
    return out;
  });
  const hide = await page.addStyleTag({ content: "*, *::before, *::after, *::placeholder { color: transparent !important; text-decoration-color: transparent !important; caret-color: transparent !important; } svg text { fill: transparent !important; }" });
  const shot = await page.screenshot({ scale: "css" });
  await hide.evaluate((s) => s.remove());
  await still.evaluate((s) => s.remove());
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bad = [];
  for (const w of words) {
    const [x, y, wide, tall] = w.box.map(Math.round), seen = new Map();
    let all = 0;
    for (let j = y; j < y + tall && j < info.height; j += 2) for (let i = x; i < x + wide && i < info.width; i += 2) {
      const at = (j * info.width + i) * 3, key = (data[at] >> 2) << 16 | (data[at + 1] >> 2) << 8 | data[at + 2] >> 2, had = seen.get(key);
      if (had) had.n++; else seen.set(key, { n: 1, c: [data[at], data[at + 1], data[at + 2]] });
      all++;
    }
    // Every color that takes up a real part of what's behind counts, so words across two squares are measured on both.
    const worst = Math.min(...[...seen.values()].filter((s) => s.n > all * 0.12).map((s) => ratio(w.color.map((v, i) => v * w.see + s.c[i] * (1 - w.see)), s.c)));
    if (worst < (w.large ? 3 : 4.5)) bad.push(`${worst.toFixed(2)} "${w.text}" ${w.el} at ${x},${y}`);
  }
  return { count: words.length, bad };
}

/** The keyboard's ring where it is now, against what it's drawn on: null when there's no plain ring on screen. Under 3:1 is too faint. */
export async function ring(page) {
  const at = await page.evaluate(() => {
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const drawn = (e) => { const s = e && getComputedStyle(e); return !!s && s.opacity !== "0" && s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0; };
    let el = document.activeElement;
    // A clear input's ring is on the words beside it, or on what holds them both.
    if (!drawn(el) && drawn(el.nextElementSibling)) el = el.nextElementSibling;
    while (el && el !== document.body && !drawn(el)) el = el.parentElement;
    if (!el || el === document.body) return null;
    const s = getComputedStyle(el), b = el.getBoundingClientRect(), mid = parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth) / 2; // The middle of the ring's own line.
    ctx.fillStyle = s.outlineColor;
    ctx.fillRect(0, 0, 1, 1);
    const [red, green, blue, there] = ctx.getImageData(0, 0, 1, 1).data;
    return there < 20 ? null : { el: `${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 30)}"`, color: [red, green, blue], box: [b.left - mid, b.top - mid, b.width + 2 * mid, b.height + 2 * mid] };
  });
  if (!at) return null;
  const hide = await page.addStyleTag({ content: "*, *::before, *::after { outline-color: transparent !important; transition: none !important; }" });
  const shot = await page.screenshot({ scale: "css" });
  await hide.evaluate((s) => s.remove());
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true }), [x, y, w, h] = at.box, spots = [];
  for (let i = 0.1; i < 1; i += 0.1) spots.push([x + w * i, y], [x + w * i, y + h], [x, y + h * i], [x + w, y + h * i]);
  const seen = spots.map((s) => s.map(Math.floor)).filter(([i, j]) => i >= 0 && j >= 0 && i < info.width && j < info.height)
    .map(([i, j]) => { const k = (j * info.width + i) * 3; return ratio(at.color, [data[k], data[k + 1], data[k + 2]]); }).sort((a, b) => a - b);
  // A border or a letter under a few spots doesn't hide a whole ring.
  return seen.length ? { el: at.el, ratio: seen[Math.floor(seen.length * 0.25)] } : null;
}
