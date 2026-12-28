// A short code for a position, shared by the build script and the browser.
/** @param {string} fen */
export function positionCode(fen) {
  let h = 0x811c9dc5;
  for (const c of fen.split(" ", 4).join(" ")) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  // Extra mixing, because neighbouring positions differ by only a character or two.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0).toString(36);
}
