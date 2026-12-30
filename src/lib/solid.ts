// The piece set as real solids, for the profile's little board. Shapes come from the same outlines as the flat pieces
// (components/Sprite.astro), turned on a lathe. They're shaded like print: two flat inks and a line, no soft light.
import {
  BackSide, BoxGeometry, BufferGeometry, CircleGeometry, Color, ConeGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial,
  PerspectiveCamera, Plane, PlaneGeometry, Raycaster, Scene, ShaderMaterial, Shape, SphereGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { COLS, inkOf, KINDS, ROWS, type Kind, type Look, type Page } from "./look";
import outlines from "../data/outlines.json";

/** One square of the board, in the units the flat pieces are drawn in. */
const SQUARE = 100, SLAB = 25;

// ---- shapes
/** The outline of a flat piece, with its foot at zero and its middle on the axis. Traced ahead of time by scripts/build-outlines.mjs. */
const outline = (kind: Kind) => Array.from({ length: 260 }, (_, i) => new Vector2(outlines[kind][2 * i], outlines[kind][2 * i + 1]));
/** Keeps the run of points that passes, in order, wherever the outline happens to start. */
function run(points: Vector2[], ok: (p: Vector2) => boolean) {
  const from = points.findIndex((p, i) => ok(p) && !ok(points.at(i - 1)!)), turned = [...points.slice(from), ...points.slice(0, from)];
  return turned.slice(0, turned.findIndex((p) => !ok(p)));
}
/** The right-hand edge from the foot up, which is what a lathe needs. `top` closes it off. */
function edge(kind: Kind, below = Infinity, top: [number, number][] = []) {
  const side = run(outline(kind), (p) => p.x >= 0 && p.y <= below);
  if (side[0].y > side.at(-1)!.y) side.reverse();
  return [new Vector2(0, 0), ...side, ...(top.length ? top.map(([x, y]) => new Vector2(x, y)) : [new Vector2(0, side.at(-1)!.y)])];
}
const turned = (points: Vector2[]) => new LatheGeometry(points, 48);
function solid(kind: Kind): BufferGeometry {
  const parts: BufferGeometry[] = [];
  if (kind === "p" || kind === "b") parts.push(turned(edge(kind)));
  if (kind === "r") {
    parts.push(turned(edge("r", 80, [[34, 81], [34, 93], [23, 93], [23, 88], [0, 88]])));
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3, wide = 0.34, s = new Shape();
      s.absarc(0, 0, 34, a - wide, a + wide, false);
      s.absarc(0, 0, 23, a + wide, a - wide, true);
      parts.push(new ExtrudeGeometry(s, { depth: 14, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, 92, 0));
    }
  }
  if (kind === "q") {
    parts.push(turned(edge("q", 39, [[31, 40], [38, 66], [32, 66], [22, 58], [11, 66], [5, 100], [0, 101]])), new SphereGeometry(9, 24, 16).translate(0, 108, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      parts.push(new ConeGeometry(8, 34, 12).translate(0, 17, 0).rotateZ(-0.2).translate(33, 60, 0).rotateY(a), new SphereGeometry(6.5, 16, 12).translate(40, 94, 0).rotateY(a));
    }
  }
  if (kind === "k") parts.push(turned(edge("k", 39, [[29, 40], [40, 70], [41, 75], [38, 79], [28, 83], [12, 88], [9, 93], [0, 93]])), new BoxGeometry(10, 42, 10).translate(0, 112, 0), new BoxGeometry(36, 10, 10).translate(0, 116, 0), new BoxGeometry(10, 10, 36).translate(0, 116, 0));
  if (kind === "n") {
    parts.push(turned(edge("n", 22, [[36, 23], [0, 24]])));
    const head = new Shape(run(outline("n"), (p) => p.y >= 20));
    parts.push(new ExtrudeGeometry(head, { depth: 26, bevelThickness: 8, bevelSize: 6, bevelOffset: -6, bevelSegments: 3 }).translate(0, 0, -13));
  }
  return mergeGeometries(parts.map((g) => { const flat = g.index ? g.toNonIndexed() : g; for (const extra of ["uv", "uv1"]) flat.deleteAttribute(extra); return flat; }));
}
/** The same shape with one direction per corner, so it can be grown evenly to make the line around it. */
function husk(g: BufferGeometry) {
  const bare = new BufferGeometry();
  bare.setAttribute("position", g.getAttribute("position"));
  const one = mergeVertices(bare, 0.4);
  one.computeVertexNormals();
  return one;
}

/** Each piece's shape and the husk round it, made once. */
const cast = new Map<Kind, [BufferGeometry, BufferGeometry]>();
function shapeOf(kind: Kind) {
  if (!cast.has(kind)) { const shape = solid(kind); shape.computeBoundingBox(); cast.set(kind, [shape, husk(shape)]); }
  return cast.get(kind)!;
}
/** Makes the shapes before anyone asks for them, while the page is still waiting to hear whose board it is. */
export const castAll = () => KINDS.forEach(shapeOf);

// ---- inks. Read from the page's own tokens, so there isn't a second set of colors to keep in step.
const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
/** Read off the board itself, which keeps its printed inks when the page goes dark. */
function ink(name: string, on: Element) {
  ctx.fillStyle = getComputedStyle(on).getPropertyValue(`--${name}`).trim();
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return new Color().set(r / 255, g / 255, b / 255);
}
/** Rings printed round each piece, by height, like the lines on the flat ones. */
const RINGS: Record<Kind, [number, number, number]> = { k: [39.5, 19.5, -99], q: [39.5, 19.5, -99], r: [67.5, 20.5, -99], b: [46.5, 34.5, 20.5], n: [20.5, -99, -99], p: [-99, -99, -99] };
const FLAT = "varying vec3 vNormalW; varying vec3 vAt;";
const flat = (kind: Kind) => new ShaderMaterial({
  uniforms: { lit: { value: new Color() }, dark: { value: new Color() }, mark: { value: new Color() }, cut: { value: 0 }, rings: { value: new Vector3(...RINGS[kind]) }, slit: { value: kind === "b" ? 1 : 0 }, eye: { value: kind === "n" ? 1 : 0 } },
  vertexShader: `${FLAT} void main() { vAt = position; vNormalW = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `${FLAT} uniform vec3 lit, dark, mark, rings; uniform float cut, slit, eye;
    float line(float d, float w) { float e = fwidth(d) + 0.001; return 1.0 - smoothstep(w - e, w + e, abs(d)); }
    void main() {
      float l = dot(normalize(vNormalW), normalize(vec3(-0.45, 0.75, 0.6))), e = fwidth(l) + 0.001;
      vec3 c = mix(dark, lit, smoothstep(cut - e, cut + e, l));
      float m = max(line(vAt.y - rings.x, 1.3), max(line(vAt.y - rings.y, 1.3), line(vAt.y - rings.z, 1.3)));
      if (slit > 0.5 && vAt.x > 0.0 && vAt.y > 66.0 && vAt.y < 96.0) m = max(m, line((vAt.y - 78.0) * 0.6 - (vAt.x - 14.0) * 0.8, 1.8));
      if (eye > 0.5 && abs(vAt.z) > 12.0) m = max(m, 1.0 - smoothstep(4.2, 5.0, length(vAt.xy - vec2(-13.0, 81.5))));
      gl_FragColor = vec4(mix(c, mark, m), 1.0);
    }`,
});
const lineAround = () => new ShaderMaterial({
  side: BackSide,
  uniforms: { tint: { value: new Color() }, wide: { value: 0 }, view: { value: new Vector2(1, 1) } },
  vertexShader: `uniform float wide; uniform vec2 view; void main() { vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vec2 n = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy; p.xy += normalize(n + 0.0001) * wide * 2.0 / view * p.w; p.z += 0.0004 * p.w; gl_Position = p; }`,
  fragmentShader: "uniform vec3 tint; void main() { gl_FragColor = vec4(tint, 1.0); }",
});

export interface Spot { left: number; top: number; width: number; height: number; depth: number }
interface Piece { kind: Kind; body: Group; skin: ShaderMaterial; rim: ShaderMaterial; shade: Mesh; tall: number; x: number; z: number; toX: number; toZ: number; turn: number; spin: number; lift: number; toLift: number; grow: number }
const LIFT = 9, HELD = 46;

export class Solid {
  private gl: WebGLRenderer;
  private scene = new Scene();
  private eye = new PerspectiveCamera(26, 1, 10, 6000);
  private table = new Group();
  private pieces = new Map<Kind, Piece>();
  private made = new Map<Kind, Piece>();
  private slab: ShaderMaterial; private slabRim = lineAround(); private aim: Mesh; private shadeInk = new MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false });
  private raf = 0; private last = 0; private clock = 0; private seen = true;
  private yaw = -0.42; private toYaw = -0.42;
  still = false;
  /** Runs whenever something that can be pressed has moved. */
  onPlace = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.slab = new ShaderMaterial({
      uniforms: { a: { value: ink("red-square", canvas) }, b: { value: ink("paper", canvas) }, c: { value: ink("ink", canvas) } },
      vertexShader: `${FLAT} void main() { vAt = position; vNormalW = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${FLAT} uniform vec3 a, b, c;
      // Averages the squares under each pixel, so the far edge doesn't shimmer.
      float odd(vec2 p) { vec2 w = fwidth(p) + 0.001, i = 2.0 * (abs(fract((p - 0.5 * w) * 0.5) - 0.5) - abs(fract((p + 0.5 * w) * 0.5) - 0.5)) / w; return 0.5 - 0.5 * i.x * i.y; }
      void main() {
        vec2 q = vAt.xz + vec2(${(COLS * SQUARE) / 2}.0, ${(ROWS * SQUARE) / 2}.0);
        if (vNormalW.y > 0.5) { gl_FragColor = vec4(mix(b, a, odd(q / ${SQUARE}.0)), 1.0); return; }
        float along = abs(vNormalW.x) > 0.5 ? q.y : q.x; gl_FragColor = vec4(mix(c, b, odd(vec2(along, vAt.y + ${SLAB / 2}) / ${SLAB / 2})), 1.0);
      }`,
    });
    const block = new BoxGeometry(COLS * SQUARE, SLAB, ROWS * SQUARE), top = new Mesh(block, this.slab), rim = new Mesh(husk(block), this.slabRim);
    top.position.y = rim.position.y = -SLAB / 2;
    this.aim = new Mesh(new PlaneGeometry(SQUARE, SQUARE).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: ink("red", canvas) }));
    this.aim.position.y = 0.6;
    this.aim.visible = false;
    this.table.add(top, rim, this.aim);
    this.scene.add(this.table);
    // The basic inks are already what the screen should show.
    for (const m of [this.aim.material as MeshBasicMaterial, this.shadeInk]) m.color.convertSRGBToLinear();
    new ResizeObserver(() => this.fit()).observe(canvas.parentElement!);
    new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; this.wake(); }).observe(canvas);
    document.addEventListener("visibilitychange", () => this.wake());
    canvas.addEventListener("webglcontextrestored", () => this.wake());
  }

  private make(kind: Kind): Piece {
    const [shape, around] = shapeOf(kind), skin = flat(kind), rim = lineAround(), body = new Group();
    const shade = new Mesh(new CircleGeometry(37, 40).rotateX(-Math.PI / 2), this.shadeInk);
    shade.position.y = 1.2;
    body.add(new Mesh(shape, skin), new Mesh(around, rim));
    return { kind, body, skin, rim, shade, tall: shape.boundingBox!.max.y, x: 0, z: 0, toX: 0, toZ: 0, turn: kind === "n" ? 0 : 0.3, spin: 0, lift: LIFT, toLift: LIFT, grow: 1 };
  }
  private static spot = (at: number) => [((at % COLS) - (COLS - 1) / 2) * SQUARE, (Math.floor(at / COLS) - (ROWS - 1) / 2) * SQUARE] as const;

  /** Puts out the pieces a look asks for. Pieces already there glide to their squares; new ones drop in. */
  dress(look: Look, page: Page, at_once = false) {
    const from = (name: string) => ink(name, this.canvas), inks = { paper: from("paper"), ink: from("ink"), soft: from("ink-soft"), red: from("red"), deep: from("red-deep"), pale: from("red-square") };
    [this.slab.uniforms.a.value, this.slab.uniforms.b.value, this.slab.uniforms.c.value] = [inks.pale, inks.paper, inks.ink];
    const lines = page === "ink" ? inks.paper : inks.ink;
    this.slabRim.uniforms.tint.value = lines;
    for (const kind of KINDS) {
      const at = look.set[kind], had = this.pieces.get(kind);
      if (at === undefined) { if (had) { this.table.remove(had.body, had.shade); this.pieces.delete(kind); } continue; }
      const p = had ?? this.made.get(kind) ?? this.make(kind), [x, z] = Solid.spot(at), paint = inkOf(kind, look.paint), u = p.skin.uniforms;
      this.made.set(kind, p);
      [u.lit.value, u.dark.value, u.mark.value, u.cut.value] = paint === "white" ? [inks.paper, inks.pale, inks.ink, 0.12] : paint === "red" ? [inks.red, inks.deep, inks.paper, 0.12] : [inks.soft, inks.ink, inks.paper, 0.78];
      p.rim.uniforms.tint.value = paint === "white" ? inks.ink : lines;
      p.toX = x;
      p.toZ = z;
      if (!had) { this.pieces.set(kind, p); this.table.add(p.body, p.shade); p.x = x; p.z = z; p.lift = at_once ? LIFT : 240; p.toLift = LIFT; }
      if (at_once) { p.x = x; p.z = z; p.lift = p.toLift; }
    }
    this.still = look.still;
    this.wake();
    this.onPlace();
  }

  private fit() {
    const box = this.canvas.parentElement!.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const dpr = Math.min(devicePixelRatio, 2);
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(box.width, box.height, false);
    this.eye.aspect = box.width / box.height;
    const half = Math.tan((this.eye.fov * Math.PI) / 360), far = Math.max(196 / half, 286 / (half * this.eye.aspect)) + 60, tip = 0.56;
    this.eye.position.set(0, Math.sin(tip) * far, Math.cos(tip) * far);
    // A tight range keeps the depth exact enough for the lines to sit just behind what they outline.
    this.eye.near = far * 0.4;
    this.eye.far = far * 1.8;
    this.eye.lookAt(0, 30, 0);
    this.eye.updateProjectionMatrix();
    this.eye.updateMatrixWorld();
    for (const m of [this.slabRim, ...[...this.made.values()].map((p) => p.rim)]) this.rimSize(m, box);
    this.draw();
    this.onPlace();
  }
  private rimSize(m: ShaderMaterial, box = this.canvas.parentElement!.getBoundingClientRect()) { m.uniforms.view.value.set(box.width, box.height); m.uniforms.wide.value = 2; }

  private wake() { if (!this.raf && this.seen && !document.hidden) { this.last = 0; this.raf = requestAnimationFrame(this.frame); } }
  private frame = (now: number) => {
    this.raf = 0;
    const dt = this.last ? Math.min(50, now - this.last) / 1000 : 0.016;
    this.last = now;
    let busy = !this.still, placed = false;
    const near = (a: number, b: number, speed: number) => { const n = a + (b - a) * (1 - Math.exp(-dt * speed)); return Math.abs(b - n) < 0.05 ? b : n; };
    if (!this.still) this.clock += dt;
    const yaw = near(this.yaw * 100, this.toYaw * 100, 12) / 100;
    if (yaw !== this.yaw) { this.yaw = yaw; busy = placed = true; }
    for (const p of this.pieces.values()) {
      const x = near(p.x, p.toX, 14), z = near(p.z, p.toZ, 14), lift = near(p.lift, p.toLift, 9), spin = near(p.spin, 0, 2.6);
      if (x !== p.x || z !== p.z) busy = placed = true;
      if (lift !== p.lift || spin !== p.spin) busy = true;
      if (!this.still) p.turn += dt * (p.kind === "n" ? 0.6 : 0.32);
      Object.assign(p, { x, z, lift, spin });
    }
    this.draw();
    if (placed) this.onPlace();
    if (busy && this.seen && !document.hidden) this.raf = requestAnimationFrame(this.frame);
  };
  private draw() {
    this.table.rotation.y = this.yaw;
    let i = 0;
    for (const p of this.pieces.values()) {
      if (!p.rim.uniforms.wide.value) this.rimSize(p.rim);
      // Each piece floats a little out of step with the others.
      const float = p.lift + Math.sin(this.clock * 1.3 + KINDS.indexOf(p.kind) * 1.7) * 5, size = Math.max(0.55, 1 - float / 320);
      p.body.position.set(p.x, float, p.z);
      // The knight is thin end-on, so he looks from side to side instead of going all the way round.
      p.body.rotation.y = (p.kind === "n" ? 0.4 + Math.sin(p.turn) * 0.6 : p.turn) + p.spin;
      p.shade.position.set(p.x, 1.2 + i++ * 0.02, p.z);
      p.shade.scale.setScalar(size);
    }
    this.gl.render(this.scene, this.eye);
  }

  // ---- what the page needs to know, and can ask for
  /** Where a piece is on the page, inside the stage, in pixels. */
  where(kind: Kind): Spot {
    const p = this.pieces.get(kind)!, box = this.canvas.getBoundingClientRect();
    this.table.rotation.y = this.yaw;
    this.table.updateMatrixWorld();
    const to = (y: number) => this.table.localToWorld(new Vector3(p.x, y, p.z)).project(this.eye), foot = to(0), head = to(p.tall + LIFT);
    const px = (v: Vector3) => [((v.x + 1) / 2) * box.width, ((1 - v.y) / 2) * box.height];
    const [fx, fy] = px(foot), [, hy] = px(head), width = Math.max(44, (fy - hy) * 0.72);
    return { left: fx - width / 2, top: hy, width, height: Math.max(44, fy - hy + width * 0.2), depth: foot.z };
  }
  /** The point on the board, or level with the middle of a piece, under a place on the page. */
  private under(clientX: number, clientY: number, height = 0) {
    const box = this.canvas.getBoundingClientRect(), ray = new Raycaster();
    ray.setFromCamera(new Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), this.eye);
    const hit = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3());
    return hit && this.table.worldToLocal(hit);
  }
  /** The square under a place on the page. `near` settles for the closest one. */
  square(clientX: number, clientY: number, near = false) {
    const at = this.under(clientX, clientY);
    if (!at) return null;
    return this.cell(at.x, at.z, near);
  }
  private cell(x: number, z: number, near: boolean) {
    const c = Math.floor(x / SQUARE + COLS / 2), r = Math.floor(z / SQUARE + ROWS / 2), inside = c >= 0 && c < COLS && r >= 0 && r < ROWS;
    return inside || near ? Math.max(0, Math.min(ROWS - 1, r)) * COLS + Math.max(0, Math.min(COLS - 1, c)) : null;
  }
  /** Picks a piece up. Call `to` as the pointer moves: it answers with the square it would land on. */
  lift(kind: Kind, clientX: number, clientY: number) {
    const p = this.pieces.get(kind)!, from = this.under(clientX, clientY, 40), dx = from ? p.x - from.x : 0, dz = from ? p.z - from.z : 0;
    p.toLift = HELD;
    const to = (x: number, y: number) => {
      const at = this.under(x, y, 40);
      if (at) { p.toX = Math.max(-290, Math.min(290, at.x + dx)); p.toZ = Math.max(-190, Math.min(190, at.z + dz)); }
      const cell = this.cell(p.toX, p.toZ, true)!, [cx, cz] = Solid.spot(cell);
      this.aim.position.set(cx, 0.6, cz);
      this.aim.visible = true;
      this.wake();
      return cell;
    };
    return { to, drop: () => { p.toLift = LIFT; this.aim.visible = false; this.wake(); } };
  }
  twirl(kind: Kind) { const p = this.pieces.get(kind); if (!p) return; p.spin = (p.spin % (Math.PI * 2)) + Math.PI * 4; p.lift = Math.max(p.lift, LIFT + 26); this.wake(); }
  turnBy(by: number, at_once = false) { this.toYaw += by; if (at_once) { this.yaw = this.toYaw; this.onPlace(); } this.wake(); }
  /** A step on the page as a step on the board, whichever way it's turned. */
  step(right: number, down: number): [number, number] {
    const quarter = Math.round(this.toYaw / (Math.PI / 2)), a = (quarter * Math.PI) / 2;
    return [Math.round(right * Math.cos(a) - down * Math.sin(a)), Math.round(right * Math.sin(a) + down * Math.cos(a))];
  }
}
