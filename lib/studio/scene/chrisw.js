// The original Pine Gap rig faces +Z; a studio walker at yaw zero faces -Z.
import { Box3, BoxGeometry, CylinderGeometry, Euler, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { studioReading } from "../../../data/studioReading";
import { createLabel } from "./textures";
import { addFootContact } from "./footContact";
import { disposeTree } from "./kit";

const HEIGHT = 1.8542; // 6 ft 1 in
const UP = new Vector3(0, 0, 1);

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
  for (const side of [-1, 1]) {
    const half = new Group();
    half.rotation.y = -side * 0.25;
    const leaves = new Mesh(new RoundedBoxGeometry(.15, .21, .016, 2, .002), paper);
    leaves.position.set(side * 0.075, 0, -0.01);
    // +Z is the outside of the jacket, facing away from the reader.
    const cover = new Mesh(new BoxGeometry(0.155, 0.218, 0.005),
      side === 1 ? [cloth, cloth, cloth, cloth, front, cloth] : cloth);
    cover.position.x = side * 0.0775;
    const lining = new Mesh(new RoundedBoxGeometry(.155, .218, .003, 2, .001), cloth);
    lining.position.set(side * .0775, 0, -.019);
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
  const pelvis = bone("Pelvis"), spine = bone("Spine"), head = bone("Head");
  const hipY = pelvis.position.y;
  const legs = ["L", "R"].map((s) => [bone(s + "_Thigh"), bone(s + "_Calf"), bone(s + "_Foot")]);
  const arms = ["L", "R"].map((s, i) => {
    const rest = new Quaternion().setFromAxisAngle(UP, (i ? 1 : -1) * 1.43);
    return { upper: bone(s + "_UpperArm"), lower: bone(s + "_ForeArm"), hand: bone(s + "_Hand"),
      finger: bone(s + "_Finger"), rest, inverse: rest.clone().invert() };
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
  figure.traverse((part) => {
    if (!part.isSkinnedMesh) return;
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    bindBounds.union(part.geometry.boundingBox);
    // The original albedo has painted facial and jacket shadows. Keep some
    // painted detail even when the studio windows backlight the character.
    const material = part.material;
    material.map.anisotropy = 4;
    if (material.name === "chrisw_lens") {
      material.roughness = .13;
      material.depthWrite = false;
    } else if (material.name === "chrisw_acc") {
      material.metalness = .67;
      material.roughness = .28;
    } else {
      const portrait = material.name === "chrisw_head";
      material.emissiveMap = material.map;
      material.emissive.set(0xffffff);
      material.emissiveIntensity = portrait ? .48 : .19;
      material.roughness = portrait ? .59 : .83;
      material.specularIntensity = portrait ? .27 : .12;
    }
    part.castShadow = false;
    part.receiveShadow = true;
    part.frustumCulled = false;
    skins.add(part.skeleton);
  });
  group.scale.setScalar(HEIGHT / (bindBounds.max.y - bindBounds.min.y));
  const groundFeet = addFootContact(group, legs);
  const rotation = new Quaternion(), euler = new Euler();
  const left = new Vector3(), right = new Vector3(), pencilTip = new Vector3();
  const upperPos = new Vector3(), elbowPos = new Vector3(), handPos = new Vector3(),
    toward = new Vector3(), bendAxis = new Vector3(), desiredElbow = new Vector3(),
    target = new Vector3(), from = new Vector3(), to = new Vector3();
  const worldRotation = new Quaternion(), parentRotation = new Quaternion(), turn = new Quaternion();
  const Y = new Vector3(0, 1, 0);
  const alignBone = (bone, oldVector, nextVector, amount) => {
    if (oldVector.lengthSq() < 1e-10 || nextVector.lengthSq() < 1e-10) return;
    turn.setFromUnitVectors(oldVector.normalize(), nextVector.normalize());
    bone.getWorldQuaternion(worldRotation).premultiply(turn);
    bone.parent.getWorldQuaternion(parentRotation).invert();
    bone.quaternion.slerp(worldRotation.premultiply(parentRotation), amount);
  };

  // With the feet planted, adjust the elbow and wrist toward a bounded key
  // gesture. The original rig has a single finger joint per hand, not an
  // individually articulated keyboard-performance rig.
  const reach = (arm, side, point, amount) => {
    arm.upper.getWorldPosition(upperPos);
    arm.lower.getWorldPosition(elbowPos);
    arm.hand.getWorldPosition(handPos);
    toward.copy(point).sub(upperPos);
    const lengthA = upperPos.distanceTo(elbowPos), lengthB = elbowPos.distanceTo(handPos);
    const distance = Math.max(Math.abs(lengthA - lengthB) + 0.001,
      Math.min(toward.length(), lengthA + lengthB - 0.004));
    toward.normalize();
    bendAxis.set(Math.cos(heading) * side, -0.72, -Math.sin(heading) * side);
    bendAxis.addScaledVector(toward, -bendAxis.dot(toward)).normalize();
    const along = (distance * distance + lengthA * lengthA - lengthB * lengthB) / (2 * distance);
    const out = Math.sqrt(Math.max(0, lengthA * lengthA - along * along));
    desiredElbow.copy(upperPos).addScaledVector(toward, along).addScaledVector(bendAxis, out);
    alignBone(arm.upper, from.copy(elbowPos).sub(upperPos), to.copy(desiredElbow).sub(upperPos), amount);
    arm.lower.getWorldPosition(elbowPos);
    arm.hand.getWorldPosition(handPos);
    alignBone(arm.lower, from.copy(handPos).sub(elbowPos), to.copy(point).sub(elbowPos), amount);
  };

  let phase = 0, heading, stride = 0;
  return {
    group,
    pose({ x, z, yaw, pitch, vx, vz, dt, time, presence, opening, reduced }) {
      const { weights: { reading, writing, music, reflection }, activityTime } = presence;
      const speed = Math.hypot(vx, vz);
      const direction = speed > 0.18 ? Math.atan2(vx, vz) : yaw + Math.PI;
      if (heading === undefined || opening || reduced) heading = direction;
      else heading += Math.atan2(Math.sin(direction - heading), Math.cos(direction - heading)) * (1 - Math.exp(-12 * dt));
      group.position.set(x, 0, z);
      group.rotation.y = heading;
      phase += Math.min(speed, 4.3) * dt * 4.8;
      stride += (Math.min(1, speed / 1.8) - stride) * (1 - Math.exp(-12 * dt));
      const effort = reduced ? 0 : stride;
      const atRest = 1 - Math.min(1, speed / 0.55);
      const breath = reduced ? 0 : Math.sin(time * 1.6);
      pelvis.position.y = hipY + effort * (0.014 * Math.cos(2 * phase) - 0.016) - 0.028 * music;
      pelvis.rotation.y = 0.07 * effort * Math.sin(phase);
      spine.rotation.set(0.035 + 0.065 * reading + breath * 0.008 + 0.09 * writing + 0.2 * music - 0.055 * reflection,
        -pelvis.rotation.y * 1.6 + 0.085 * reflection, -0.023 * atRest);
      const gazeDown = -pitch * 0.56 * (1 - Math.max(reading, writing, music)) +
        (0.32 + breath * 0.012) * reading + 0.37 * writing + 0.44 * music - 0.37 * reflection;
      head.rotation.set(gazeDown,
        (0.045 + breath * 0.025) * reading + 0.3 * reflection +
          (reduced ? 0 : Math.sin(activityTime * 0.87) * 0.11 * music),
        -0.045 * atRest + 0.043 * reflection);
      legs.forEach(([thigh, shin, foot], i) => {
        const wave = Math.sin(phase + i * Math.PI);
        const bend = effort * Math.max(0, Math.cos(phase + i * Math.PI)) * 0.78;
        thigh.rotation.x = -0.58 * wave * effort - 0.24 * music;
        // A small turnout and a softer knee on the resting side.
        thigh.rotation.z = (i ? 0.055 : -0.035) * atRest;
        foot.rotation.y = (i ? -0.11 : 0.06) * atRest;
        shin.rotation.x = bend + (i ? 0.052 : 0) * atRest + 0.46 * music;
        foot.rotation.x = -bend * 0.65 + wave * effort * 0.2 - 0.22 * music;
        const arm = arms[i], sign = i === 0 ? 1 : -1;
        const scribble = Math.sin(activityTime * 12) * Math.sin(activityTime * 1.1) * writing;
        const swing = wave * effort * 0.43 - 0.52 * reading + 0.19 * reflection - (i ? 0.55 : 0.49) * writing;
        const elbow = -0.18 - effort * (0.12 - wave * 0.1) - 0.85 * reading +
          0.16 * reflection - (i ? 0.65 : 0.72) * writing + (i ? 0.054 * scribble : 0);
        const wrap = -sign * 0.28 * reading + (i ? 0.34 + 0.05 * scribble : -0.19) * writing;
        arm.upper.quaternion.setFromEuler(euler.set(swing, wrap, 0)).multiply(arm.rest);
        rotation.setFromEuler(euler.set(elbow, 0, 0));
        arm.lower.quaternion.copy(arm.inverse).multiply(rotation).multiply(arm.rest);
        arm.finger.rotation.z = 0;
        if (music > 0.01) {
          const phrase = activityTime * 2.4 + i * 1.27;
          const tap = Math.max(0, Math.sin(phrase * Math.PI / 2));
          target.set((i ? 0.087 : -0.105) + Math.sin(phrase * 0.51) * 0.021,
            1.027 + 0.029 * (1 - tap), 7.375);
          reach(arm, sign, target, music);
          arm.finger.rotation.z = sign * tap * 0.31 * music;
        }
      });
      groundFeet();
      book.visible = reading > 0.42;
      if (book.visible) {
        group.worldToLocal(arms[0].hand.getWorldPosition(left));
        group.worldToLocal(arms[1].hand.getWorldPosition(right));
        book.position.copy(left).lerp(right, 0.5);
        book.position.y += 0.057;
        book.position.z += 0.045;
        book.rotation.x = 0.55 + 0.16 * reflection;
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
