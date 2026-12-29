// The footer's pieces are loose. Pick one up, throw it, knock the others over.
import type Matter from "matter-js";

const root = document.querySelector<HTMLElement>(".fallen")!, stage = root.querySelector<HTMLElement>(".drop")!;
const again = document.querySelector<HTMLButtonElement>("[data-stand]")!;
const UNIT = 140; // The pieces are drawn in a box this size.
const SLICES = 9;
const STEP = 8; // Milliseconds of physics at a time.
const FASTEST = 24; // Pixels in a 60th of a second.

/** The outline of a piece as a stack of slices, each one a shape the physics can use. */
function slices(type: string): { x: number; y: number }[][] {
  const lines = [...document.querySelectorAll<SVGPathElement>(`#${type} .pb`)].map((p) => {
    // The pawn is drawn at the logo's size, inside a group that scales it.
    const group = (p.parentElement as unknown as SVGGraphicsElement).transform?.baseVal.consolidate()?.matrix, long = p.getTotalLength();
    return Array.from({ length: 181 }, (_, i) => { const at = p.getPointAtLength((long * i) / 180); return group ? at.matrixTransform(group) : at; });
  });
  const all = lines.flat(), top = Math.min(...all.map((p) => p.y)), low = Math.max(...all.map((p) => p.y));
  const wide = (y: number) => {
    const xs: number[] = [];
    for (const l of lines) l.forEach((a, i) => { const b = l[(i + 1) % l.length]; if ((a.y <= y) !== (b.y <= y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)); });
    return [Math.min(...xs), Math.max(...xs)];
  };
  const ys = Array.from({ length: SLICES + 1 }, (_, i) => top + 0.5 + ((low - top - 1) * i) / SLICES);
  return ys.slice(1).map((y1, i) => {
    const y0 = ys[i], [a, b] = wide(y0), [c, d] = wide(y1);
    return [{ x: a, y: i ? y0 : top }, { x: b, y: i ? y0 : top }, { x: d, y: i === SLICES - 1 ? low : y1 }, { x: c, y: i === SLICES - 1 ? low : y1 }];
  });
}

interface Loose { el: SVGSVGElement; body: Matter.Body; x: number; y: number }

async function loosen() {
  const { Bodies, Body, Composite, Constraint, Engine, Vertices } = (await import("matter-js")).default;
  // Tracing the outlines is slow, so it's done here, one kind of piece at a time while the page is idle, and never when someone grabs one.
  const shapes = new Map<string, ReturnType<typeof slices>>();
  for (const type of ["p", "n", "b", "r", "q", "k"]) {
    await new Promise<void>((go) => { if ("requestIdleCallback" in window) requestIdleCallback(() => go(), { timeout: 500 }); else setTimeout(go, 30); });
    shapes.set(type, slices(type));
  }
  let engine: Matter.Engine | null = null, set: Loose[] = [], hand: Matter.Constraint | null = null, finger = -1, running = 0, quiet = 0, last = 0, owed = 0, freed = 0;

  /** Takes over from the page: every piece becomes a solid one, exactly where it stands. */
  function build() {
    engine = Engine.create({ gravity: { x: 0, y: 1.3 }, positionIterations: 10, velocityIterations: 8 });
    const box = stage.getBoundingClientRect(), far = 400, wall = { isStatic: true, friction: 0.7 };
    Composite.add(engine.world, [
      Bodies.rectangle(box.width / 2, box.height + far / 2, box.width + 2 * far, far, wall),
      Bodies.rectangle(box.width / 2, -far / 2, box.width + 2 * far, far, wall),
      Bodies.rectangle(-far / 2, box.height / 2, far, box.height + 2 * far, wall),
      Bodies.rectangle(box.width + far / 2, box.height / 2, far, box.height + 2 * far, wall),
    ]);
    const lying = [...stage.querySelectorAll<SVGSVGElement>("svg")].filter((el) => getComputedStyle(el).display !== "none").map((el) => {
      const css = getComputedStyle(el);
      return { el, turn: new DOMMatrix(css.transform), about: css.transformOrigin.split(" ").map(parseFloat) };
    });
    for (const { el } of lying) Object.assign(el.style, { animation: "none", transform: "none" });
    set = lying.map((p) => ({ ...p, home: p.el.getBoundingClientRect() })).map(({ el, turn, about, home }) => {
      const k = home.width / UNIT;
      const parts = shapes.get(el.querySelector("use")!.getAttribute("href")!.slice(1))!.map((s) => {
        const pts = s.map((p) => ({ x: p.x * k, y: p.y * k })) as Matter.Vector[], c = Vertices.centre(pts as Matter.Vertex[]);
        return Bodies.fromVertices(c.x, c.y, [pts]);
      });
      const body = Body.create({ parts, friction: 0.6, frictionStatic: 0.9, frictionAir: 0.012, restitution: 0.1 });
      const x = body.position.x, y = body.position.y;
      Body.translate(body, { x: home.left - box.left, y: home.top - box.top });
      const angle = Math.atan2(turn.b, turn.a);
      // The point it turns about is missing from the types.
      if (angle) (Body.rotate as (b: Matter.Body, by: number, about: Matter.Vector) => void)(body, angle, { x: home.left - box.left + about[0], y: home.top - box.top + about[1] });
      el.style.transformOrigin = `${x}px ${y}px`;
      return { el, body, x: x + home.left - box.left, y: y + home.top - box.top };
    });
    Composite.add(engine.world, set.map((p) => p.body));
    draw();
  }
  const draw = () => { for (const { el, body, x, y } of set) el.style.transform = `translate(${body.position.x - x}px, ${body.position.y - y}px) rotate(${body.angle}rad)`; };

  function tick(now: number) {
    if (!engine) return;
    // Whole steps only, with the change carried over, so pieces fall at the same speed on every screen.
    for (owed += Math.min(50, now - last); owed >= STEP; owed -= STEP) {
      Engine.update(engine, STEP);
      // Nothing goes fast enough to pass through a wall or another piece in one step.
      for (const { body } of set) {
        const v = Body.getVelocity(body), speed = Math.hypot(v.x, v.y);
        if (speed > FASTEST) Body.setVelocity(body, { x: (v.x * FASTEST) / speed, y: (v.y * FASTEST) / speed });
      }
    }
    last = now;
    draw();
    // A pile can tremble by less than anyone can see, so after three seconds it takes less and less to call it still.
    const slack = 1 + Math.max(0, now - freed - 3000) / 200;
    quiet = !hand && set.every(({ body }) => body.speed < 0.08 * slack && body.angularSpeed < 0.002 * slack) ? quiet + 1 : 0;
    running = quiet > 20 ? 0 : requestAnimationFrame(tick);
  }
  const run = () => { quiet = 0; freed = performance.now(); if (!running) { last = performance.now(); owed = 0; running = requestAnimationFrame(tick); } };

  const reach = (e: PointerEvent) => {
    const box = stage.getBoundingClientRect();
    return { x: Math.max(8, Math.min(box.width - 8, e.clientX - box.left)), y: Math.max(8, Math.min(box.height - 8, e.clientY - box.top)) };
  };
  stage.addEventListener("pointerdown", (e) => {
    const el = (e.target as Element).closest?.("svg");
    // While they're still falling there's nothing to hold.
    if (!el || hand || e.button || stage.getAnimations({ subtree: true }).some((a) => a.playState === "running")) return;
    e.preventDefault();
    if (!engine) build();
    const piece = set.find((p) => p.el === el);
    if (!piece) return;
    const point = reach(e);
    hand = Constraint.create({ pointA: point, bodyB: piece.body, pointB: { x: point.x - piece.body.position.x, y: point.y - piece.body.position.y }, length: 0, stiffness: 0.12, damping: 0.12 });
    Composite.add(engine!.world, hand);
    finger = e.pointerId;
    stage.setPointerCapture(finger);
    root.classList.add("held");
    again.hidden = false;
    run();
  });
  stage.addEventListener("pointermove", (e) => { if (hand && e.pointerId === finger) hand.pointA = reach(e); });
  const drop = (e: PointerEvent) => {
    if (!hand || e.pointerId !== finger) return;
    Composite.remove(engine!.world, hand);
    hand = null;
    root.classList.remove("held");
    run();
  };
  stage.addEventListener("pointerup", drop);
  stage.addEventListener("pointercancel", drop);
  stage.addEventListener("lostpointercapture", drop);

  /** Back to how they landed. */
  function stand() {
    cancelAnimationFrame(running);
    running = 0;
    if (!engine) return;
    if (hand) { hand = null; root.classList.remove("held"); }
    Engine.clear(engine);
    engine = null;
    for (const { el } of set) Object.assign(el.style, { animation: "", transform: "", transformOrigin: "" });
    set = [];
  }
  again.addEventListener("click", () => {
    stand();
    root.classList.remove("played", "still");
    void root.offsetWidth;
    root.classList.add("played");
  });
  let wide = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === wide) return;
    wide = innerWidth;
    root.classList.add("still"); // They fall once, and again only when asked.
    stand();
    again.hidden = again !== document.activeElement;
  });
  root.classList.add("loose");
}

// scripts/reveal.ts says when the last one has landed. Without this they simply stay where they fell.
root.addEventListener("landed", () => { loosen().catch(() => {}); }, { once: true });
