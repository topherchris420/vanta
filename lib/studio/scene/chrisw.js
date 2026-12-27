// The original Pine Gap rig faces +Z; a studio walker at yaw zero faces -Z.
import { Box3, BoxGeometry, CylinderGeometry, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { readingGaze } from "../avatarPresence";
import { studioReading } from "../../../data/studioReading";
import { createLabel } from "./textures";
import { addFootContact } from "./footContact";
import { disposeTree } from "./kit";

const HEIGHT = 1.8542; // 6 ft 1 in
const UP = new Vector3(0, 0, 1);
const TOE = 0.137; // ankle to the ball of the foot, along the sole

const ease = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Postural sway is never periodic. Three incommensurate sines stand in for
// the slow, wandering corrections a standing person makes.
const drift = (t, a, b) =>
  (Math.sin(t * a) + 0.6 * Math.sin(t * b + 1.7) + 0.3 * Math.sin(t * (a + b) * 0.71 + 4.1)) / 1.9;

function makeBook() {
  const book = new Group();
  book.name = `${studioReading.title} — ${studioReading.author}`;
  const jacket = createLabel({
    width: 512, height: 720,
    draw(ctx, { width, height, wrap }) {
      ctx.fillStyle = "#205549";
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = "#d9bb7b";
      ctx.lineWidth = 4;
      ctx.strokeRect(19, 19, width - 38, height - 38);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(29, 29, width - 58, height - 58);
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff0c9";
      ctx.font = "bold 62px Georgia, serif";
      wrap(studioReading.title, width - 84).forEach((line, i) =>
        ctx.fillText(line, width / 2, 138 + i * 76));
      ctx.beginPath();
      ctx.ellipse(256, 455, 73, 30, 0, 0, 2 * Math.PI);
      ctx.moveTo(276, 455);
      ctx.arc(256, 455, 20, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.font = "bold 45px Georgia, serif";
      ctx.fillText(studioReading.author, width / 2, 623);
    },
  });
  const front = new MeshStandardMaterial({ map: jacket, roughness: 0.82, emissive: 0xffffff,
    emissiveMap: jacket, emissiveIntensity: 0.27 });
  const paper = new MeshStandardMaterial({ color: 0xe8d5af, roughness: 0.95 });
  const cloth = new MeshStandardMaterial({ color: 0x22554b, roughness: 0.82 });
  const foil = new MeshStandardMaterial({ color: 0xdcb665, metalness: .77, roughness: .29 });
  const spine = new Mesh(new CylinderGeometry(.011, .011, .218, 16), cloth);
  spine.position.z = -.009;
  book.add(spine);
  for (const y of [-.088, -.079, .079, .088]) {
    const band = new Mesh(new CylinderGeometry(.0115, .0115, .002, 16), foil);
    band.position.set(0, y, -.009);
    book.add(band);
  }
  // Leave a 2 mm lip of cloth around the page block.
  const width = .1235;
  for (const side of [-1, 1]) {
    const half = new Group();
    half.rotation.y = -side * .126;
    const leaves = new Mesh(new RoundedBoxGeometry(width - .002, .214, .016, 2, .002), paper);
    leaves.position.set(side * (width - .002) / 2, 0, -0.01);
    // +Z is the outside of the jacket, facing away from the reader.
    const cover = new Mesh(new BoxGeometry(width, 0.218, 0.005),
      side === 1 ? [cloth, cloth, cloth, cloth, front, cloth] : cloth);
    cover.position.x = side * width / 2;
    const lining = new Mesh(new RoundedBoxGeometry(width, .218, .003, 2, .001), cloth);
    lining.position.set(side * width / 2, 0, -.019);
    half.add(leaves, cover, lining);
    book.add(half);
  }
  return book;
}

function makeFolio() {
  const folio = new Group();
  folio.name = "Chrisw’s pocket folio";
  const leather = new MeshStandardMaterial({ color: 0x633f29, roughness: 0.88 });
  const ink = new MeshStandardMaterial({ color: 0x754a2f, roughness: 1 });
  const paper = new MeshStandardMaterial({ color: 0xe8d3a1, roughness: 0.95 });
  folio.add(new Mesh(new BoxGeometry(0.215, 0.016, 0.159), leather));
  const page = new Mesh(new BoxGeometry(0.203, 0.008, 0.15), paper);
  page.position.y = 0.010;
  folio.add(page);
  for (let line = 0; line < 4; line += 1) {
    const stroke = new Mesh(new BoxGeometry(0.045 + (line % 3) * 0.02, 0.0006, 0.0015), ink);
    stroke.position.set(-0.018, 0.0142, -0.031 + line * 0.016);
    folio.add(stroke);
  }
  return folio;
}

export async function loadChrisw() {
  const { scene: figure } = await new GLTFLoader().loadAsync("/models/studio/chrisw.glb");
  figure.name = "Chrisw";
  const bone = (name) => figure.getObjectByName(name);
  const pelvis = bone("Pelvis"), spine = bone("Spine"), chest = bone("Spine1"), neck = bone("Neck"),
    head = bone("Head"), belly = bone("Belly");
  const hipY = pelvis.position.y, hipZ = pelvis.position.z, bellyZ = belly.position.z;
  const legs = ["L", "R"].map((s) => [bone(s + "_Thigh"), bone(s + "_Calf"), bone(s + "_Foot")]);
  const clavicles = ["L", "R"].map((s) => bone(`Bip01_${s}_Clavicle`));
  const arms = ["L", "R"].map((s, i) => {
    const rest = new Quaternion().setFromAxisAngle(UP, (i ? 1 : -1) * 1.43);
    return { upper: bone(s + "_UpperArm"), lower: bone(s + "_ForeArm"), hand: bone(s + "_Hand"),
      finger: bone(s + "_Finger"), knuckle: bone(s + "finger01"), rest, inverse: rest.clone().invert() };
  });
  const book = makeBook(), folio = makeFolio();
  const pencil = new Mesh(new CylinderGeometry(0.0027, 0.0027, 0.14, 6),
    new MeshStandardMaterial({ color: 0x352c22, roughness: 0.7 }));
  pencil.name = "Chrisw’s pencil";
  const group = new Group();
  group.name = "Chrisw studio avatar";
  group.add(figure, book, folio, pencil);
  folio.visible = pencil.visible = false;
  const bindBounds = new Box3();
  const skins = new Set();
  const eyes = new Vector3(); // atlas gaze offset (xy), upper eyelid closure (z)
  figure.traverse((part) => {
    if (!part.isSkinnedMesh) return;
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    bindBounds.union(part.geometry.boundingBox);
    // The original albedo has painted facial and jacket shadows. Keep some
    // painted detail even when the studio windows backlight the character.
    const material = part.material;
    material.map.anisotropy = 4;
    if (material.name === "chrisw_lens") {
      material.roughness = .21;
      material.depthWrite = false;
    } else if (material.name === "chrisw_acc") {
      material.metalness = .67;
      material.roughness = .28;
    } else {
      const portrait = material.name === "chrisw_head";
      if (portrait) {
        material.userData.eyes = eyes;
        // Ultra uses Obscura's depth-aware diffusion on the head and hand
        // atlas. The metal frames, lenses and clothing remain separate.
        material.userData.skin = true;
      } else {
        material.emissiveMap = material.map;
        material.emissive.set(0xffffff);
        material.emissiveIntensity = .105;
      }
      material.roughness = portrait ? .61 : .86;
      material.specularIntensity = portrait ? .125 : .10;
    }
    part.castShadow = false;
    part.receiveShadow = true;
    part.frustumCulled = false;
    skins.add(part.skeleton);
  });
  group.scale.setScalar(HEIGHT / (bindBounds.max.y - bindBounds.min.y));
  const groundFeet = addFootContact(group, legs);
  const rotation = new Quaternion(), euler = new Euler(), soleAngles = new Euler(0, 0, 0, "YXZ");
  const left = new Vector3(), right = new Vector3(), pencilTip = new Vector3();
  const upperPos = new Vector3(), elbowPos = new Vector3(), handPos = new Vector3(),
    toward = new Vector3(), bendAxis = new Vector3(), pole = new Vector3(), desiredElbow = new Vector3(),
    target = new Vector3(), from = new Vector3(), to = new Vector3();
  const worldRotation = new Quaternion(), parentRotation = new Quaternion(), turn = new Quaternion(),
    sole = new Quaternion(), groupRotation = new Quaternion();
  const Y = new Vector3(0, 1, 0);
  const across = new Vector3(), up = new Vector3(), face = new Vector3(), basis = new Matrix4();
  const bookTilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), .2065);
  const alignBone = (bone, oldVector, nextVector, amount) => {
    if (oldVector.lengthSq() < 1e-10 || nextVector.lengthSq() < 1e-10) return;
    turn.setFromUnitVectors(oldVector.normalize(), nextVector.normalize());
    bone.getWorldQuaternion(worldRotation).premultiply(turn);
    bone.parent.getWorldQuaternion(parentRotation).invert();
    bone.quaternion.slerp(worldRotation.premultiply(parentRotation), amount);
  };

  // Bend a two-joint limb so its end meets a world point, with the middle
  // joint pushed toward a pole: elbows out and down, knees forward.
  const solveLimb = (upper, lower, end, point, bendToward, amount) => {
    upper.getWorldPosition(upperPos);
    lower.getWorldPosition(elbowPos);
    end.getWorldPosition(handPos);
    toward.copy(point).sub(upperPos);
    const lengthA = upperPos.distanceTo(elbowPos), lengthB = elbowPos.distanceTo(handPos);
    const distance = Math.max(Math.abs(lengthA - lengthB) + 0.001,
      Math.min(toward.length(), lengthA + lengthB - 0.004));
    toward.normalize();
    bendAxis.copy(bendToward).addScaledVector(toward, -bendToward.dot(toward)).normalize();
    const along = (distance * distance + lengthA * lengthA - lengthB * lengthB) / (2 * distance);
    const out = Math.sqrt(Math.max(0, lengthA * lengthA - along * along));
    desiredElbow.copy(upperPos).addScaledVector(toward, along).addScaledVector(bendAxis, out);
    alignBone(upper, from.copy(elbowPos).sub(upperPos), to.copy(desiredElbow).sub(upperPos), amount);
    lower.getWorldPosition(elbowPos);
    end.getWorldPosition(handPos);
    alignBone(lower, from.copy(handPos).sub(elbowPos), to.copy(point).sub(elbowPos), amount);
  };

  // With the feet planted, adjust the elbow and wrist toward a bounded key
  // gesture. The original rig has a single finger joint per hand, not an
  // individually articulated keyboard-performance rig.
  const reach = (arm, side, point, amount) => solveLimb(arm.upper, arm.lower, arm.hand, point,
    pole.set(Math.cos(heading) * side, -0.72, -Math.sin(heading) * side), amount);

  // Standing, Chrisw carries his weight on one leg. Now and then he shifts
  // onto the other and resettles the foot he has freed. Each foot is planted
  // in his own floor plan (group space) and the leg reaches down to it, so
  // the hips can sway and drop without the shoes skating over the boards.
  group.updateMatrixWorld(true);
  const ankles = legs.map(([, , foot]) => group.worldToLocal(foot.getWorldPosition(new Vector3())));
  const spot = (i, free, r = 0.5) => {
    const side = i ? -1 : 1;
    return free
      ? { x: ankles[i].x + side * (0.012 + 0.02 * r), z: ankles[i].z + 0.03 + 0.045 * r, turn: side * (0.12 + 0.09 * r) }
      : { x: ankles[i].x + side * 0.008, z: ankles[i].z - 0.012, turn: side * 0.07 };
  };
  const feet = [0, 1].map((i) => {
    const plan = spot(i, i === 1);
    return { from: plan, to: plan, step: 1, x: plan.x, z: plan.z, turn: plan.turn };
  });
  // A fixed seed keeps the rhythm of shifts and glances repeatable.
  let seed = 0x2f6b9;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const springTo = (state, goal, stiffness, dt) => {
    state.v += (stiffness * (goal - state.x) - 2 * Math.sqrt(stiffness) * state.v) * dt;
    state.x += state.v * dt;
    return state.x;
  };
  const lean = { x: 0.8, v: 0 }, glanceYaw = { x: 0, v: 0 }, glancePitch = { x: 0, v: 0 };
  let leanTarget = 0.8, still = 0, nextShift = 5.5, stepIn = -1, stepper = 1, moving = true;
  let glanceGoal = [0, 0], nextGlance = 2.8;

  let phase = 0, heading, stride = 0;
  return {
    group,
    pose({ x, z, yaw, pitch, vx, vz, dt, time, presence, opening, reduced, portrait }) {
      const { weights: { reading, writing, music, reflection }, activityTime } = presence;
      const speed = Math.hypot(vx, vz);
      const atRest = 1 - Math.min(1, speed / 0.55);
      const direction = speed > 0.18 ? Math.atan2(vx, vz) : yaw + Math.PI;
      // Standing, the head turns toward a new view first and the body follows.
      if (heading === undefined || opening || reduced) heading = direction;
      else heading += wrapAngle(direction - heading) * (1 - Math.exp(-(12 - 8.5 * atRest) * dt));
      const lead = reduced ? 0 : clamp(wrapAngle(direction - heading), -0.75, 0.75);
      group.position.set(x, 0, z);
      group.rotation.y = heading;
      phase += Math.min(speed, 4.3) * dt * 4.8;
      stride += (Math.min(1, speed / 1.8) - stride) * (1 - Math.exp(-12 * dt));
      const effort = reduced ? 0 : stride;
      const gesture = Math.max(reading, writing, music);
      const calm = reduced ? 0 : atRest * (1 - gesture);
      const settle = Math.min(dt, 0.05);

      // Weight shifts. Walking (or reduced motion) holds the current stance.
      const wasMoving = moving;
      moving = reduced || atRest < 0.25;
      if (moving) {
        still = 0;
        stepIn = -1;
      } else {
        if (wasMoving) {
          feet.forEach((foot, i) => {
            foot.from = foot.to = spot(i, leanTarget > 0 ? i === 1 : i === 0);
            foot.step = 1;
          });
        }
        if (atRest > 0.95 && music + writing < 0.2) still += dt;
        if (still > nextShift) {
          still = 0;
          nextShift = 6 + 8 * random();
          leanTarget = (leanTarget > 0 ? -1 : 1) * (0.55 + 0.4 * random());
          stepper = leanTarget > 0 ? 1 : 0;
          stepIn = random() < 0.75 ? 0.6 : -1;
        }
        if (stepIn >= 0 && (stepIn -= dt) < 0) {
          const foot = feet[stepper];
          foot.from = foot.to;
          foot.to = spot(stepper, true, random());
          foot.step = 0;
        }
      }
      if (reduced) {
        lean.x = leanTarget;
        lean.v = 0;
      } else springTo(lean, leanTarget, 6, settle);
      for (const foot of feet) {
        foot.step = Math.min(1, foot.step + dt / 0.5);
        const p = ease(foot.step);
        foot.x = foot.from.x + (foot.to.x - foot.from.x) * p;
        foot.z = foot.from.z + (foot.to.z - foot.from.z) * p;
        foot.turn = foot.from.turn + (foot.to.turn - foot.from.turn) * p;
      }

      // Small, unhurried glances while he stands with nothing in his hands.
      if (calm > 0.5 && (nextGlance -= dt) < 0) {
        const away = random() < 0.62;
        glanceGoal = away ? [(random() - 0.5) * 0.72, (random() - 0.35) * 0.16] : [0, 0];
        nextGlance = 2.4 + 5 * random();
      }
      springTo(glanceYaw, calm > 0.5 ? glanceGoal[0] : 0, 15, settle);
      springTo(glancePitch, calm > 0.5 ? glanceGoal[1] : 0, 15, settle);
      const lookYaw = lead + glanceYaw.x * calm, lookPitch = glancePitch.x * calm;

      readingGaze(eyes, time, activityTime, reading, reflection, writing + music, lookYaw, portrait, reduced);

      // Breathing: a quicker inhale and a longer exhale, about 12 a minute.
      const cycle = time * 1.3;
      const breath = reduced ? 0 : Math.sin(cycle + 0.45 * Math.sin(cycle));
      const swayX = reduced ? 0 : 0.005 * drift(time, 0.37, 0.61) * atRest;
      const swayZ = reduced ? 0 : 0.007 * drift(time + 11, 0.29, 0.53) * atRest;
      const poise = atRest * (1 - 0.7 * music - 0.35 * writing);
      const weight = lean.x * poise; // + on the left leg, - on the right
      const hipRoll = 0.05 * weight;
      const hipYaw = Math.atan2(feet[1].z - feet[0].z, feet[0].x - feet[1].x) * 0.45 * poise;
      const hipSwing = 0.07 * effort * Math.sin(phase);
      pelvis.position.set(0.024 * weight + swayX,
        hipY + effort * (0.014 * Math.cos(2 * phase) - 0.016) - 0.028 * music -
          (0.003 + 0.0045 * Math.abs(weight)) * atRest,
        hipZ + swayZ);
      pelvis.rotation.set(0, hipSwing + hipYaw, hipRoll);
      // The torso counters the hips, so the shoulders tilt the other way.
      spine.rotation.set(0.035 + 0.065 * reading + 0.09 * writing + 0.2 * music - 0.055 * reflection,
        -hipSwing * 1.6 + 0.085 * reflection - 0.45 * hipYaw, -0.7 * hipRoll - 1.4 * swayX);
      chest.rotation.set(0.022 * atRest - 0.013 * breath * (1 - 0.5 * gesture), -0.4 * hipYaw, -0.65 * hipRoll);
      belly.position.z = bellyZ + 0.003 * breath;
      const gazeDown = -pitch * 0.56 * (1 - gesture) +
        (portrait ? .034 : .32) * reading + .37 * writing + .44 * music - (portrait ? .09 : .37) * reflection;
      neck.rotation.set(0.05 * atRest + 0.009 * breath + 0.35 * lookPitch, 0.35 * lookYaw, 0.15 * hipRoll);
      head.rotation.set(gazeDown - 0.05 * atRest + 0.65 * lookPitch,
        ((portrait ? .16 : .045) + breath * .02) * reading + 0.3 * reflection + 0.65 * lookYaw +
          (reduced ? 0 : Math.sin(activityTime * 0.87) * 0.11 * music),
        -0.03 * atRest + 0.043 * reflection + 0.15 * hipRoll - 0.06 * glanceYaw.x * calm);
      legs.forEach(([thigh, shin, foot], i) => {
        const wave = Math.sin(phase + i * Math.PI);
        const bend = effort * Math.max(0, Math.cos(phase + i * Math.PI)) * 0.78;
        thigh.rotation.set(-0.58 * wave * effort - 0.24 * music, 0, 0);
        shin.rotation.set(bend + 0.46 * music, 0, 0);
        foot.rotation.set(-bend * 0.65 + wave * effort * 0.2 - 0.22 * music, 0, 0);
        const arm = arms[i], sign = i === 0 ? 1 : -1;
        // Shoulders settle a little low and forward, and rise with each breath.
        clavicles[i].rotation.set(0, -sign * 0.045 * atRest, sign * (0.014 * breath - 0.02 * atRest));
        // Arms hang from relaxed shoulders: soft elbows, hands toward the
        // thighs, the arm on the loaded hip carried a little wider.
        const relax = atRest * (1 - gesture) * (1 - 0.6 * reflection);
        const scribble = Math.sin(activityTime * 12) * Math.sin(activityTime * 1.1) * writing;
        const swing = wave * effort * 0.43 - 0.52 * reading + 0.19 * reflection - (i ? 0.55 : 0.49) * writing +
          relax * (-0.05 + (reduced ? 0 : 0.02 * drift(time + i * 5, 0.5, 0.83)));
        const elbow = -0.18 - effort * (0.12 - wave * 0.1) - 0.85 * reading +
          0.16 * reflection - (i ? 0.65 : 0.72) * writing + (i ? 0.054 * scribble : 0) - relax * (i ? 0.2 : 0.15);
        const wrap = -sign * .145 * reading + (i ? 0.34 + 0.05 * scribble : -0.19) * writing - sign * 0.12 * relax;
        const spread = sign * relax * (0.03 + 0.025 * Math.max(0, sign * weight));
        arm.upper.quaternion.setFromEuler(euler.set(swing, wrap, spread)).multiply(arm.rest);
        rotation.setFromEuler(euler.set(elbow, 0, 0));
        arm.lower.quaternion.copy(arm.inverse).multiply(rotation).multiply(arm.rest);
        // Fingers rest half-curled rather than splinted straight.
        arm.hand.rotation.set(-.322 * reading, sign * .17 * reading,
          sign * (-.022 * reading - .08 * relax));
        // Curl further to hold the book.
        arm.finger.rotation.z = -sign * (0.38 + 0.3 * reading) * (1 - music);
        arm.knuckle.rotation.z = -sign * (0.3 + 0.5 * reading) * (1 - music);
        if (music > 0.01) {
          const phrase = activityTime * 2.4 + i * 1.27;
          const tap = Math.max(0, Math.sin(phrase * Math.PI / 2));
          target.set((i ? 0.087 : -0.105) + Math.sin(phrase * 0.51) * 0.021,
            1.027 + 0.029 * (1 - tap), 7.375);
          reach(arm, sign, target, music);
          arm.finger.rotation.z += sign * tap * 0.31 * music;
        }
      });
      // Plant the feet. The freed leg's heel lifts as weight leaves it.
      if (atRest > 0.001) {
        group.updateWorldMatrix(true, false);
        group.getWorldQuaternion(groupRotation);
        const sin = Math.sin(heading), cos = Math.cos(heading);
        legs.forEach(([thigh, shin, foot], i) => {
          const side = i ? -1 : 1, plan = feet[i];
          const arc = Math.sin(Math.PI * plan.step);
          const heel = 0.1 * Math.max(0, -side * weight) ** 1.5 + 0.14 * arc;
          target.set(plan.x, ankles[i].y + TOE * Math.sin(heel) + 0.024 * arc,
            plan.z - TOE * (1 - Math.cos(heel)));
          group.localToWorld(target);
          solveLimb(thigh, shin, foot, target,
            pole.set(sin + 0.15 * side * cos, 0, cos - 0.15 * side * sin), atRest);
          sole.setFromEuler(soleAngles.set(heel, plan.turn, 0));
          worldRotation.copy(groupRotation).multiply(sole);
          foot.parent.getWorldQuaternion(parentRotation).invert();
          foot.quaternion.slerp(parentRotation.multiply(worldRotation), atRest);
        });
      }
      groundFeet();
      book.visible = reading > 0.42;
      if (book.visible) {
        group.worldToLocal(arms[0].hand.getWorldPosition(left));
        group.worldToLocal(arms[1].hand.getWorldPosition(right));
        // The spine follows the line between the wrists. Measure the
        // tilt from both forearms so looking up cannot pull a thumb
        // through the cover. Express the basis in the avatar's space.
        across.subVectors(left, right).normalize();
        up.setFromMatrixColumn(arms[0].lower.matrixWorld, 2)
          .add(face.setFromMatrixColumn(arms[1].lower.matrixWorld, 2));
        group.getWorldQuaternion(groupRotation);
        up.applyQuaternion(groupRotation.invert());
        face.crossVectors(across, up).normalize();
        up.crossVectors(face, across);
        book.quaternion.setFromRotationMatrix(basis.makeBasis(across, up, face)).multiply(bookTilt);
        book.position.copy(left).lerp(right, .5).addScaledVector(up, .0446).addScaledVector(face, .09025);
      }
      folio.visible = pencil.visible = writing > 0.52;
      if (folio.visible) {
        group.worldToLocal(arms[0].hand.getWorldPosition(left));
        folio.position.copy(left);
        folio.position.x -= 0.079;
        folio.position.y += 0.036;
        folio.position.z += 0.037;

        // The pencil tip travels on the actual top of the page. Bring the
        // right wrist to the grip rather than stretching the prop to the hand.
        pencilTip.copy(folio.position);
        pencilTip.x -= 0.021 + 0.021 * Math.sin(activityTime * 8.2);
        pencilTip.z += 0.012 + 0.008 * Math.sin(activityTime * 0.85);
        pencilTip.y += 0.014;
        target.copy(pencilTip);
        target.x -= 0.061;
        target.y += 0.074;
        target.z -= 0.052;
        reach(arms[1], -1, group.localToWorld(target), writing);
        group.worldToLocal(arms[1].finger.getWorldPosition(right));
        toward.copy(right).sub(pencilTip).normalize();
        if (toward.lengthSq()) {
          pencil.position.copy(pencilTip).addScaledVector(toward, 0.07);
          pencil.quaternion.setFromUnitVectors(Y, toward);
        }
      }
    },
    dispose() {
      group.removeFromParent();
      skins.forEach((skin) => skin.dispose());
      const bitmaps = new Set();
      figure.traverse((part) => {
        if (part.material?.map?.image?.close) bitmaps.add(part.material.map.image);
      });
      bitmaps.forEach((bitmap) => bitmap.close());
      disposeTree(group);
    },
  };
}
