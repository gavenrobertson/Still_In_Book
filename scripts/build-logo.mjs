// Draws the book versions of the logo into public/brand/ and public/favicon.svg.
// The lettering is read from the original logo files, which are never changed.
// Run: node scripts/build-logo.mjs
import { readFileSync, writeFileSync } from "node:fs";

const RED = "#bf2f1f", RED_DEEP = "#8c1d12", INK = "#231512", WHITE = "#ffffff";
const PAGE = "#fdf3e1", PAGE_FOLD = "#f0dcbc", EDGE_LIGHT = "#fffaf0", EDGE_DARK = "#d9bf98", PRINT = "#d3b48a";
const dir = new URL("../public/brand/", import.meta.url);

/* The original pawn, with its head closed so it can be filled. */
const PAWN = "M106.82 36.42C101.21 39.55 96.76 44.65 94.52 50.99C90.7 61.78 94.1 73.8 103 81H95C91.69 81 89 83.69 89 87C89 90.31 91.69 93 95 93H104C103 114 97 127 82 137C80.2 138.04 79.07 139.93 79 142V148C79 150.21 80.79 152 83 152H157C159.21 152 161 150.21 161 148V142C160.93 139.93 159.8 138.04 158 137C143 127 137 114 136 93H145C148.31 93 151 90.31 151 87C151 83.69 148.31 81 145 81H137C145.9 73.8 149.3 61.78 145.48 50.99C143.24 44.65 138.79 39.55 133.18 36.42A27 27 0 0 0 106.82 36.42Z";

const n = (v) => +v.toFixed(2);
/* Height of the page's curve at x: flat at the outer edge, dipping into the fold at 120. */
const dip = (x) => { const t = Math.max(0, 1 - (120 - x) / 106); return 25 * t ** 2.6 - 5 * Math.sin(Math.PI * t); };
/* A left-hand strip between two curves. The right-hand page is the same shape, mirrored. */
function strip(x0, x1, top, bottom) {
  const xs = Array.from({ length: 13 }, (_, i) => x0 + ((x1 - x0) * i) / 12);
  const line = (list, y) => list.map((x) => `${n(x)} ${n(y + dip(x))}`).join("L");
  return `M${line(xs, top)}L${line([...xs].reverse(), bottom)}Z`;
}
const both = (d, fill, extra = "") => `<path d="${d}" fill="${fill}"${extra}/><path transform="matrix(-1 0 0 1 240 0)" d="${d}" fill="${fill}"${extra}/>`;

/** The open book. `detail` 0 is for small sizes, 1 adds the printed lines and more page edges. The cover is left off on red. */
function book(detail, cover = true) {
  const out = [];
  const round = (c, w) => ` stroke="${c}" stroke-width="${w}" stroke-linejoin="round"`;
  // cover, with a darker spine where it folds
  if (cover) out.push(both(strip(11, 120, 29, 155), RED, round(RED, 6)));
  if (cover) out.push(`<path d="M106 172L120 181L134 172V182.5Q120 187 106 182.5Z" fill="${RED_DEEP}"/>`);
  // the block of pages, one edge at a time
  const sheets = detail ? [[17.5, 151, EDGE_DARK], [18.5, 149, EDGE_LIGHT], [19.5, 147, EDGE_DARK], [20.5, 145, EDGE_LIGHT], [21.5, 143, EDGE_DARK]] : [[21, 148, EDGE_DARK]];
  for (const [x, y, c] of sheets) out.push(both(strip(x, 120, 25, y), c));
  // the open page, and its shadow at the fold
  out.push(both(strip(detail ? 23 : 25, 120, 24, 141), PAGE));
  out.push(both(strip(103, 120, 24, 141), PAGE_FOLD));
  if (detail) {
    // printed lines, cut short around the pawn
    const ends = [92, 84, 88, 82, 88, 74, 68];
    ends.forEach((end, i) => out.push(both(strip(33, i === 3 ? 60 : end - 4, 40 + i * 13, 43.5 + i * 13), PRINT)));
  }
  out.push(`<path transform="translate(120 101) scale(.86) translate(-120 -92)" d="${PAWN}" fill="${INK}"/>`);
  return out.join("\n");
}

const svg = (box, body, label = "Still in Book") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" role="img" aria-label="${label}">\n${body}\n</svg>\n`;
const save = (name, text) => writeFileSync(new URL(name, dir), text);
/* The lettering is the longest path in each original file. */
const words = (file) => [...readFileSync(new URL(file, dir), "utf8").matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).sort((a, b) => b.length - a.length)[0];
const mark = (detail) => `<g transform="translate(-8 -21.5)">\n${book(detail)}\n</g>`;

save("book-mark.svg", svg("0 0 224 163.2", mark(1)));
save("book-mark-small.svg", svg("0 0 224 163.2", mark(0)));
for (const [name, from, box, detail, color] of [
  ["book-logo.svg", "still-in-book-logo-color.svg", "0 0 524.9 163.2", 1, INK],
  ["book-logo-on-dark.svg", "still-in-book-logo-white.svg", "0 0 524.9 163.2", 1, WHITE],
  ["book-logo-one-line-small.svg", "still-in-book-logo-one-line-color.svg", "0 0 1042 163.2", 0, INK],
  ["book-logo-one-line-small-on-dark.svg", "still-in-book-logo-one-line-color.svg", "0 0 1042 163.2", 0, WHITE],
]) save(name, svg(box, `${mark(detail)}\n<path d="${words(from)}" fill="${color}"/>`));

const icon = (radius, size, detail) => svg("0 0 512 512", `<rect width="512" height="512" rx="${radius}" fill="${RED}"/>\n<g transform="translate(256 256) scale(${size}) translate(-120 -98)">\n${book(detail, false)}\n</g>`, "Still in Book icon");
save("book-app-icon.svg", icon(112, 1.95, 1));

/* The browser tab icon is seen at 16px, so it is only paper, a page edge and a large pawn. */
const tab = "M10 10C52 6 92 14 120 32C148 14 188 6 230 10V170C188 166 150 174 120 192C90 174 52 166 10 170Z";
writeFileSync(new URL("../favicon.svg", dir), svg("0 0 512 512", `<rect width="512" height="512" rx="84" fill="${RED}"/>
<g transform="translate(4 40) scale(2.1)">
<path d="${tab}" transform="translate(0 12)" fill="${EDGE_DARK}"/>
<path d="${tab}" fill="${EDGE_LIGHT}"/>
<path transform="translate(120 101) scale(1.16) translate(-120 -92)" d="${PAWN}" fill="${INK}"/>
</g>`, "Still in Book icon"));
