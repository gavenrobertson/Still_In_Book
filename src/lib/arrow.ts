// The move arrow, in the 800 by 800 space every board shares.
export type Point = [number, number];

export function center(sq: string, flip = false): Point {
  const x = sq.charCodeAt(0) - 97, y = 8 - +sq[1];
  return flip ? [(7 - x) * 100 + 50, (7 - y) * 100 + 50] : [x * 100 + 50, y * 100 + 50];
}

export function arrowPath([ax, ay]: Point, [bx, by]: Point) {
  const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
  const hx = bx - ux * 46, hy = by - uy * 46;
  const at = (x: number, y: number) => `${Math.round(x)} ${Math.round(y)}`;
  return `M${at(ax - uy * 9, ay + ux * 9)}L${at(hx - uy * 9, hy + ux * 9)}L${at(hx - uy * 28, hy + ux * 28)}L${at(bx - ux * 4, by - uy * 4)}L${at(hx + uy * 28, hy - ux * 28)}L${at(hx + uy * 9, hy - ux * 9)}L${at(ax + uy * 9, ay - ux * 9)}Z`;
}
