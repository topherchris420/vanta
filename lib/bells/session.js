// The bells on the page: where the layout hangs them, what the air and the
// visitor do to them, how bright each lamp burns, and when to draw.
//
// The same pendulums swing whether or not the browser can draw the room. With
// WebGPU they pose the renderer's bells; without it they turn the five stills
// the page was served with. Nothing runs while the bells are out of sight.

import plateModes from "../plate/modes";
import pendulums from "./pendulum";
import poses from "./pose";
import profiles from "./profiles";
import view from "./view";

const { STEP, add, advance, collide, createDraught, createPendulum, crownOf, dot, length, middleOf, middleSpeed, scale, strike, unit } = pendulums;
const { poseOf } = poses;
const { createBell } = profiles;
const { between, rayThrough, standing, throughWindow } = view;

const ROW = 5;
// How bright things are, on the page and then in the room. Hung on the page the
// bells are glass in the last of the daylight, with a pilot light in each, and
// a strike is what makes one burn. Step in among them and night has fallen:
// moonlight in the windows, and the lamps are most of what there is.
const LAMP = [0.16, 1.7];
const SKY = [0.58, 0.026];
const HEARTH = [0.5, 0.11];
const MOON = [0.4, 0.75, 1.5];
const EXPOSURE = [1, 2];
// The dust the light hangs in, thicker over the page, where the air is all
// there is behind the bells.
const HAZE = [0.0019, 0.0005];
const SOUNDING = [3, 2.6];
const HUSHED = 0.04;
const FLARE = 7;
const RING_OUT = 2.6;
// Each time frames run late the picture gives up some of its pixels, and never
// asks for them back.
const QUALITY = [1, 0.8, 0.62, 0.48];
const ROOM_PIXELS = 1.5e6;
// How long a phone keeps the air moving after anything happens.
const BREATH = 14;

// Standing in the room, in metres from the rail. You come in facing the middle
// of the row, far enough back to see all of it.
const EYE = -0.45;
const FLOOR = -1.95;
const TALL = (56 * Math.PI) / 180;
const SINK = 0.27;
const BOUNDS = { x: 3.1, back: -0.1, front: 3.7 };
const WALL = -0.6;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export function createSession({ canvas, stage, ids, harmonics, enamels, mobile = false, quiet = false, pixelRatio = 1, allowSoftware = false, present = true, warmth = 6, onLive, onRoom }) {
  const bells = ids.map((id, i) => createBell(id, harmonics[i]));
  const draught = createDraught();
  let hung = null;
  let swing = [];
  let layout = null;
  let renderer = null;
  let live = false;
  let ended = false;
  let visible = true;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let owed = 0;
  let quality = 0;
  let late = 0;
  let counted = 0;
  let awakeUntil = BREATH;
  let settled = 0;
  let breath = 1;

  const lamps = ids.map(() => LAMP[0]);
  const flares = ids.map(() => ({ at: -100, size: 0 }));
  const sand = ids.map(() => 0);
  let sky = SKY[0];
  let hearth = HEARTH[0];
  let sounding = ids;
  let hovered = null;

  const lean = [0, 0];
  const wanted = [0, 0];
  let hand = null;
  let held = null;

  // Standing in the room: 0 at the window, 1 inside.
  let inside = 0;
  let entering = false;
  const you = { x: 0, z: 1.7, yaw: 0, pitch: 0 };
  const keys = new Set();
  let walkTo = null;

  // The layout ------------------------------------------------------------

  // Everything is measured from boxes the swinging never moves.
  const measure = () => {
    const box = stage.getBoundingClientRect();
    const nodes = Array.from(stage.querySelectorAll("[data-bell]"));
    if (nodes.length !== ROW || !box.width) return;
    const parts = nodes.map((node) => {
      const own = node.getBoundingClientRect();
      const [cord, still] = [node.querySelector("[data-cord]"), node.querySelector("[data-still]")];
      return { middle: own.left + own.width / 2 - box.left - box.width / 2, cord: cord.offsetHeight, wide: still.offsetWidth };
    });
    if (!parts[0].wide) return;
    // Millimetres of drawing to pixels of page.
    const metres = parts.reduce((sum, { wide }, i) => sum + (bells[i].size[0] * 0.001) / wide, 0) / ROW;
    layout = { metres, pivots: parts.map(({ middle }) => [middle * metres, 0, 0]), cords: parts.map(({ cord }) => cord * metres) };
    const key = layout.cords.map((cord) => cord.toFixed(4)).join();
    if (key !== hung) {
      hung = key;
      swing = bells.map((bell, i) => createPendulum(bell, layout.cords[i]));
    }
  };

  const windowView = () => {
    const box = stage.getBoundingClientRect();
    const drawn = canvas.getBoundingClientRect();
    return throughWindow({
      width: window.innerWidth,
      height: window.innerHeight,
      metres: layout.metres,
      middle: box.left + box.width / 2,
      above: -box.top,
      canvas: { x: drawn.left, y: drawn.top, width: drawn.width, height: drawn.height },
      lean,
    });
  };
  // A phone held upright takes in more of the height, to see enough across.
  const lens = () => {
    const aspect = window.innerWidth / window.innerHeight;
    return { aspect, tall: aspect < 0.8 ? TALL * 1.22 : TALL };
  };
  const viewNow = () => {
    const from = windowView();
    if (inside <= 0) return from;
    return between(from, standing({ eye: [you.x, EYE, you.z], yaw: you.yaw, pitch: you.pitch, sink: SINK, ...lens() }), ease(inside));
  };

  const resize = () => {
    if (!renderer || !live) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const dense = entering || inside > 0 ? Math.min(pixelRatio, Math.sqrt(ROOM_PIXELS / (box.width * box.height))) : pixelRatio;
    renderer.resize(box.width * dense * QUALITY[quality], box.height * dense * QUALITY[quality]);
  };

  // The world -------------------------------------------------------------

  const heightOf = (i) => bells[i].floor / 2;

  // Where a ray meets a bell, if it does: which, how far, and where on it.
  const pick = (eye, ray, near = 1) => {
    let best = null;
    swing.forEach((bell, i) => {
      const crown = crownOf(bell, layout.pivots[i]);
      const middle = add(crown, bell.q[1], -heightOf(i));
      const along = dot(add(middle, eye, -1), ray);
      if (along <= 0) return;
      const at = add(eye, ray, along);
      const off = add(at, middle, -1);
      const down = dot(off, bell.q[1]);
      const out = length(add(off, bell.q[1], -down));
      if (Math.abs(down) > -heightOf(i) * 1.12 || out > bells[i].widest * near || (best && best.along < along)) return;
      best = { index: i, along: along - Math.sqrt(Math.max(0, (bells[i].widest * 0.9) ** 2 - out * out)), at, below: clamp(down - heightOf(i), 0.05, -bells[i].floor) };
    });
    return best;
  };
  const rayAt = (x, y) => {
    const from = viewNow();
    const box = canvas.getBoundingClientRect();
    return { eye: from.eye, ray: rayThrough(from, (x - box.left) / box.width, (y - box.top) / box.height) };
  };

  // Pushing a bell sends it the way you pushed: away from you, and to one side
  // if that is where you caught it.
  const ring = (i, { x, y, delay = 0, hard = 1 } = {}) => {
    const bell = swing[i];
    flares[i] = { at: clock + delay, size: FLARE * hard };
    if (!bell || quiet || !layout) return;
    let push = [i % 2 ? 0.45 : -0.45, 0, -1];
    let below = bell.middle;
    let off = 0;
    if (Number.isFinite(x)) {
      const { eye, ray } = rayAt(x, y);
      const hit = pick(eye, ray, 1.6);
      if (hit?.index === i) {
        const side = add(middleOf(bell, layout.pivots[i]), hit.at, -1);
        off = -side[0];
        push = add([ray[0] * 0.6, 0, ray[2]], [side[0] / bells[i].widest, 0, 0], 0.75);
        below = hit.below;
      }
    }
    // A heavier bell takes a heavier hand, but not all of it.
    const momentum = scale(unit(push), 0.62 * hard * bell.mass ** 0.8);
    const blow = () => strike(bell, momentum, clamp(below, 0.08, bell.hinge), off * 0.35);
    if (delay) pending.push({ at: clock + delay, blow }); else blow();
  };
  let pending = [];

  const forceOn = (bell, i) => {
    let push = [0, 0, 0];
    const middle = middleOf(bell, layout.pivots[i]);
    if (held?.index === i) {
      const speed = middleSpeed(bell, bell.v);
      const pull = add(scale(add(held.to, middle, -1), 70 * bell.mass), speed, -9 * bell.mass);
      push = scale(pull, Math.min(1, (26 * bell.mass) / (length(pull) || 1)));
      push[1] = 0;
    } else if (hand) {
      const gap = add(middle, hand.at, -1);
      gap[2] = 0;
      push = scale(hand.speed, 0.5 * bell.mass * Math.exp(-dot(gap, gap) / 0.03));
    }
    if (inside > 0.9) {
      // Walk into a bell and it gives way.
      const gap = add(middle, [you.x, 0, you.z], -1);
      gap[1] = 0;
      const apart = length(gap) || 1e-3;
      const reach = bells[i].widest + 0.17;
      if (apart < reach && EYE < crownOf(bell, [0, 0, 0])[1] + 0.12) push = add(push, scale(gap, 1 / apart), (reach - apart) * 190 * bell.mass);
    }
    // There is a wall behind them, and plaster does not bounce much.
    const sunk = WALL + bells[i].widest - middle[2];
    if (sunk > 0) push = add(push, [0, 0, 1], sunk * 1500 * bell.mass * (middleSpeed(bell, bell.v)[2] < 0 ? 1 : 0.25));
    return push;
  };

  const step = () => {
    draught.advance(STEP);
    pending = pending.filter(({ at, blow }) => { if (at > clock) return true; blow(); return false; });
    swing.forEach((bell, i) => {
      const air = scale(draught.at(layout.pivots[i][0]), breath);
      advance(bell, { push: forceOn(bell, i), wind: air, torque: air[2] * bell.along * 0.22 });
    });
    for (let i = 0; i < ROW; i += 1) {
      for (let j = i + 1; j < ROW; j += 1) {
        if (Math.abs(layout.pivots[i][0] - layout.pivots[j][0]) < 0.75) {
          collide(swing[i], layout.pivots[i], swing[j], layout.pivots[j], (bells[i].widest + bells[j].widest) * 0.98);
        }
      }
    }
  };

  const walk = (dt) => {
    const pace = 1.5 * dt;
    let [side, ahead] = [0, 0];
    if (keys.has("ArrowUp") || keys.has("w")) ahead += 1;
    if (keys.has("ArrowDown") || keys.has("s")) ahead -= 1;
    if (keys.has("a")) side -= 1;
    if (keys.has("d")) side += 1;
    if (keys.has("ArrowLeft")) you.yaw += 1.5 * dt;
    if (keys.has("ArrowRight")) you.yaw -= 1.5 * dt;
    let move = [side * Math.cos(you.yaw) - ahead * Math.sin(you.yaw), -side * Math.sin(you.yaw) - ahead * Math.cos(you.yaw)];
    if (side || ahead) walkTo = null;
    else if (walkTo) {
      move = [walkTo.x - you.x, walkTo.z - you.z];
      if (Math.hypot(...move) < 0.04) walkTo = null;
    }
    const far = Math.hypot(...move);
    if (!far) return false;
    const speed = walkTo ? Math.min(pace, far * 3.2 * dt) : pace;
    you.x = clamp(you.x + (move[0] / far) * speed, -BOUNDS.x, BOUNDS.x);
    you.z = clamp(you.z + (move[1] / far) * speed, BOUNDS.back, BOUNDS.front);
    return true;
  };

  const here = ([page, room]) => page + (room - page) * ease(inside);
  const setLight = (dt) => {
    const amount = quiet ? 1 : 1 - Math.exp(-dt * 7);
    const alone = sounding.length < ROW;
    ids.forEach((id, i) => {
      const level = !alone ? here(LAMP) : sounding.includes(id) ? here(SOUNDING) : HUSHED;
      lamps[i] += (level + (hovered === id ? 0.5 : 0) - lamps[i]) * amount;
    });
    // With one lamp lit the rest of the evening draws in a little too.
    sky += (here(SKY) * (alone ? 0.5 : 1) - sky) * amount;
    hearth += (here(HEARTH) * (alone ? 0.5 : 1) - hearth) * amount;
    const levels = plateModes.levelsFor(ids, sounding);
    levels.forEach((level, i) => { sand[i] += (level - sand[i]) * (quiet ? 1 : 1 - Math.exp(-dt * 2.4)); });
  };
  const flareOf = (i) => {
    const since = clock - flares[i].at;
    return since < 0 || quiet ? 0 : flares[i].size * Math.min(1, since / 0.02) * Math.exp(-since / 0.42);
  };
  const ringingOf = (i) => {
    const since = clock - flares[i].at;
    return since < 0 || quiet ? 0 : Math.exp(-since / (RING_OUT * 0.5)) * Math.min(1, since / 0.02);
  };

  const sceneNow = () => ({
    view: viewNow(),
    poses: swing.map((bell, i) => poseOf(bell, layout.pivots[i], ringingOf(i))),
    lamps: lamps.map((level, i) => level + flareOf(i)),
    sky,
    dusk: MOON.map((share) => here([1, share])),
    hearth,
    sand,
    turn: quiet ? 0 : clock * 0.03,
    room: ease(clamp(inside * 1.25, 0, 1)),
    exposure: here(EXPOSURE),
    haze: here(HAZE),
    time: clock,
  });

  // Without WebGPU: the stills, turned by the same pendulums.
  const turnStills = () => {
    stage.querySelectorAll("[data-bell]").forEach((node, i) => {
      const [cord, body] = swing[i].q.map((link) => Math.atan2(link[0], -link[1]));
      node.querySelector("[data-pendant]").style.transform = `rotate(${(-cord).toFixed(5)}rad)`;
      node.querySelector("[data-still]").style.transform = `rotate(${(cord - body).toFixed(5)}rad)`;
    });
  };

  // Reduced motion: the picture is worked out where nobody can see it and
  // shown when it is finished, so nothing on the page flickers or crawls.
  const DEVELOP = 10;
  const develop = () => {
    const scene = sceneNow();
    if (settled === 1) renderer.cut();
    for (let i = 0; i < 4; i += 1) renderer.paint(scene, { moving: false, light: { rays: 8, stride: 2 }, show: present && settled >= DEVELOP && i === 3 });
  };

  // The clock -------------------------------------------------------------

  const giveUp = (reason) => {
    if (ended) return;
    if (reason) console.warn("The bells are shown as stills.", reason);
    leave(true);
    live = false;
    const old = renderer;
    renderer = null;
    old?.dispose();
    onLive?.(false);
    wake();
  };

  const govern = (elapsed) => {
    late += elapsed;
    counted += 1;
    if (counted < 60) return;
    const mean = late / counted;
    late = 0;
    counted = 0;
    if (mean < 0.024) return;
    if (quality < QUALITY.length - 1) { quality += 1; resize(); } else if (mean > 0.055) giveUp(new Error(`Frames take ${Math.round(mean * 1000)} ms.`));
  };

  const loop = (now) => {
    frame = 0;
    if (ended || document.hidden || !(visible || inside > 0) || !layout) { last = 0; return; }
    // A fast screen does not need more than sixty of these a second.
    if (last && now - last < 1000 / 72) { frame = window.requestAnimationFrame(loop); return; }
    const elapsed = last ? (now - last) / 1000 : 1 / 60;
    const dt = Math.min(elapsed, 0.05);
    if (live && last && elapsed < 0.25) govern(elapsed);
    last = now;
    if (ended) return;
    clock += dt;

    const travelling = entering ? inside < 1 : inside > 0;
    if (travelling) {
      inside = quiet ? Number(entering) : clamp(inside + (entering ? dt : -dt) / 1.9, 0, 1);
      if (inside === 0) onRoom?.(false);
    }
    const walked = inside > 0.98 && walk(dt);
    const awake = !mobile || clock < awakeUntil || inside > 0;
    breath += ((awake ? 1 : 0) - breath) * (1 - Math.exp(-dt * 0.8));
    if (!quiet) {
      owed = Math.min(owed + dt, STEP * 14);
      while (owed >= STEP) { step(); owed -= STEP; }
    }
    if (hand) {
      hand.speed = scale(hand.speed, Math.exp(-dt * 12));
      if (length(hand.speed) < 0.01) hand = null;
    }
    for (let axis = 0; axis < 2; axis += 1) lean[axis] += (wanted[axis] - lean[axis]) * (1 - Math.exp(-dt * 4));
    setLight(dt);

    const restless = !quiet && (awake || held || swing.some((bell) => length(middleSpeed(bell, bell.v)) > 0.0025));
    const lit = ids.some((_, i) => flareOf(i) > 0.004);
    const moving = restless || travelling || walked || lit || Math.abs(wanted[0] - lean[0]) > 1e-4 || clock < changedUntil;
    settled = moving ? 0 : settled + 1;
    if (live && renderer) {
      // Once everything is still, the same frames are averaged into one.
      if (quiet) develop();
      else if (present) renderer.paint(sceneNow(), { moving, light: moving ? undefined : { rays: 8, stride: 2 } });
    } else if (!quiet) turnStills();
    if (moving || (live && settled < (quiet ? DEVELOP : 64))) frame = window.requestAnimationFrame(loop);
    else last = 0;
  };
  let changedUntil = 0;
  const wake = (seconds = 0.6) => {
    settled = 0;
    changedUntil = Math.max(changedUntil, clock + (quiet ? 0 : seconds));
    if (!frame && !ended && !document.hidden) frame = window.requestAnimationFrame(loop);
  };
  const onScroll = () => wake();
  const stir = () => { awakeUntil = clock + BREATH; wake(); };

  // The visitor -----------------------------------------------------------

  const planeAt = (x, y, depth) => {
    const { eye, ray } = rayAt(x, y);
    return Math.abs(ray[2]) < 1e-4 ? null : add(eye, ray, (depth - eye[2]) / ray[2]);
  };
  const onPointerMove = (event) => {
    if (!layout || quiet) return;
    if (held && event.pointerId === held.pointer) {
      const to = planeAt(event.clientX, event.clientY, held.depth);
      if (to) { held.to = add(to, held.grip, -1); held.to[2] = Math.max(held.to[2], WALL + 0.16); }
      stir();
      return;
    }
    if (event.pointerType === "touch" || inside > 0) return;
    wanted[0] = (event.clientX - window.innerWidth / 2) * layout.metres * 0.2;
    wanted[1] = -(event.clientY - window.innerHeight / 2) * layout.metres * 0.12;
    const at = visible && planeAt(event.clientX, event.clientY, 0);
    if (!at) return;
    const now = performance.now();
    if (hand && now > hand.when) {
      const gone = Math.min(0.1, (now - hand.when) / 1000);
      const speed = scale(add(at, hand.at, -1), 1 / Math.max(gone, 0.004));
      hand = { at, when: now, speed: scale(speed, Math.min(1, 2.4 / (length(speed) || 1))) };
    } else if (!hand) hand = { at, when: now, speed: [0.02, 0, 0] };
    wake();
  };
  // Tipping a phone moves your eye the other way.
  const onTilt = ({ gamma, beta }) => {
    if (!layout || !Number.isFinite(gamma) || inside > 0) return;
    const wide = window.innerHeight * layout.metres * 0.09;
    const [x, y] = [-clamp(gamma / 30, -1, 1) * wide, clamp((beta - 45) / 40, -1, 1) * wide * 0.5];
    if (Math.hypot(x - wanted[0], y - wanted[1]) < wide * 0.02) return;
    [wanted[0], wanted[1]] = [x, y];
    wake();
  };

  const take = (index, event) => {
    if (!layout || quiet) return false;
    const middle = middleOf(swing[index], layout.pivots[index]);
    const at = planeAt(event.clientX, event.clientY, middle[2]);
    if (!at) return false;
    held = { index, pointer: event.pointerId, depth: middle[2], grip: add(at, middle, -1), to: middle };
    stir();
    return true;
  };
  const letGo = () => { held = null; stir(); };

  const enter = () => {
    if (!live) return false;
    entering = true;
    const { tall, aspect } = lens();
    const wide = layout.pivots[ROW - 1][0] + 0.42;
    Object.assign(you, { x: 0, z: clamp(wide / (Math.tan(tall / 2) * aspect), 1.3, 2.6), yaw: 0, pitch: 0 });
    walkTo = null;
    onRoom?.(true);
    wake();
    return true;
  };
  function leave(atOnce = false) {
    entering = false;
    keys.clear();
    walkTo = null;
    held = null;
    if (atOnce && inside > 0) { inside = 0; onRoom?.(false); }
    wake();
  }
  const look = (dx, dy) => {
    const turn = TALL / window.innerHeight;
    you.yaw += dx * turn * 1.15;
    you.pitch = clamp(you.pitch + dy * turn, -1.25, 1.25);
    wake();
  };
  // Tap a bell to strike it, or the floor to walk there.
  const touch = (x, y) => {
    const { eye, ray } = rayAt(x, y);
    const hit = pick(eye, ray);
    if (hit) return ids[hit.index];
    if (ray[1] < -0.02) {
      const far = Math.min(4.5, (FLOOR - eye[1]) / ray[1]);
      walkTo = { x: clamp(eye[0] + ray[0] * far, -BOUNDS.x, BOUNDS.x), z: clamp(eye[2] + ray[2] * far, BOUNDS.back, BOUNDS.front) };
      wake();
    }
    return null;
  };
  const bellAt = (x, y) => { const { eye, ray } = rayAt(x, y); return pick(eye, ray)?.index ?? null; };

  const refit = () => { measure(); resize(); wake(); };
  const onVisible = () => { last = 0; if (!document.hidden) wake(); };
  const watcher = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    if (visible) stir();
  }, { rootMargin: "40px" });
  const sizer = new ResizeObserver(refit);

  measure();
  watcher.observe(canvas);
  sizer.observe(stage);
  sizer.observe(canvas);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", onVisible);
  if (mobile && !quiet && typeof window.DeviceOrientationEvent?.requestPermission !== "function") {
    window.addEventListener("deviceorientation", onTilt);
  }
  wake();

  const open = async () => {
    const { createBellRenderer } = await import("./renderer");
    if (ended) return;
    const made = await createBellRenderer({
      canvas: present ? canvas : null, bells, enamels, harmonics, fine: !mobile, allowSoftware,
      bright: window.matchMedia("(dynamic-range: high)").matches,
    });
    if (ended) { made.dispose(); return; }
    made.onLost((info) => giveUp(new Error(info.message || "The graphics device was lost.")));
    // Let the light find its way round before anyone sees it, a little at a
    // time so the page stays quick.
    measure();
    if (!layout) { made.dispose(); return; }
    setLight(10);
    for (let i = 0; i < warmth && !ended; i += 1) await made.warm(sceneNow(), { rounds: i ? 5 : 8, rays: 6 });
    if (ended || made.error) { made.dispose(); if (made.error) throw made.error; return; }
    renderer = made;
    live = true;
    resize();
    onLive?.(true, made.bright);
    wake();
  };

  return {
    open: () => open().catch((error) => giveUp(error)),
    ring: (id, options) => { ring(ids.indexOf(id), options); stir(); },
    sound: (list) => { sounding = list; stir(); },
    hover: (id) => { hovered = id; wake(); },
    take: (id, event) => take(ids.indexOf(id), event),
    letGo, enter, leave, look, touch, bellAt, refit,
    key: (name, down) => { if (down) keys.add(name); else keys.delete(name); wake(); },
    get live() { return live; },
    get inside() { return inside; },
    // For the browser checks, most of which cannot present a WebGPU canvas.
    inspect: () => ({ renderer, scene: layout && sceneNow(), layout, swing, bells, you, quality, clock, settled }),
    dispose: () => {
      ended = true;
      window.cancelAnimationFrame(frame);
      watcher.disconnect();
      sizer.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("deviceorientation", onTilt);
      document.removeEventListener("visibilitychange", onVisible);
      renderer?.dispose();
      renderer = null;
    },
  };
}
