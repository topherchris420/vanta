// The original Pine Gap rig faces +Z; a studio walker at yaw zero faces -Z.
import { Box3, BoxGeometry, Euler, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { studioReading } from "../../../data/studioReading";
import { createLabel } from "./textures";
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
  for (const side of [-1, 1]) {
    const half = new Group();
    half.rotation.y = -side * 0.25;
    const leaves = new Mesh(new BoxGeometry(0.15, 0.21, 0.016), paper);
    leaves.position.set(side * 0.075, 0, -0.01);
    // +Z is the outside of the jacket, facing away from the reader.
    const cover = new Mesh(new BoxGeometry(0.155, 0.218, 0.005),
      side === 1 ? [cloth, cloth, cloth, cloth, front, cloth] : cloth);
    cover.position.x = side * 0.0775;
    half.add(leaves, cover);
    book.add(half);
  }
  return book;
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
      rest, inverse: rest.clone().invert() };
  });
  const book = makeBook();
  const group = new Group();
  group.name = "Chrisw studio avatar";
  group.add(figure, book);
  const bindBounds = new Box3();
  const skins = new Set();
  figure.traverse((part) => {
    if (!part.isSkinnedMesh) return;
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    bindBounds.union(part.geometry.boundingBox);
    // The original albedo has painted facial and jacket shadows. Keep some
    // painted detail even when the studio windows backlight the character.
    if (!part.material.transparent) {
      part.material.emissiveMap = part.material.map;
      part.material.emissive.set(0xffffff);
      part.material.emissiveIntensity = part.material.name === "chrisw_head" ? 0.65 : 0.38;
    }
    part.castShadow = part.receiveShadow = true;
    part.frustumCulled = false;
    skins.add(part.skeleton);
  });
  group.scale.setScalar(HEIGHT / (bindBounds.max.y - bindBounds.min.y));
  const rotation = new Quaternion(), euler = new Euler();
  const left = new Vector3(), right = new Vector3();
  let phase = 0, heading, stride = 0;
  return {
    group,
    pose({ x, z, yaw, pitch, vx, vz, dt, time, reading, reduced }) {
      const speed = Math.hypot(vx, vz);
      const direction = speed > 0.18 ? Math.atan2(vx, vz) : yaw + Math.PI;
      if (heading === undefined || reading || reduced) heading = direction;
      else heading += Math.atan2(Math.sin(direction - heading), Math.cos(direction - heading)) * (1 - Math.exp(-12 * dt));
      group.position.set(x, 0, z);
      group.rotation.y = heading;
      phase += Math.min(speed, 4.3) * dt * 4.8;
      stride += (Math.min(1, speed / 1.8) - stride) * (1 - Math.exp(-12 * dt));
      const effort = reduced ? 0 : stride;
      const atRest = 1 - Math.min(1, speed / 0.55);
      const breath = reduced ? 0 : Math.sin(time * 1.6);
      pelvis.position.y = hipY + effort * (0.014 * Math.cos(2 * phase) - 0.016);
      pelvis.rotation.y = 0.07 * effort * Math.sin(phase);
      spine.rotation.set((reading ? 0.1 : 0.035) + breath * 0.008, -pelvis.rotation.y * 1.6, -0.023 * atRest);
      head.rotation.set(reading ? 0.32 + breath * 0.012 : -pitch * 0.56, reading ? 0.045 + breath * 0.025 : 0, -0.045 * atRest);
      legs.forEach(([thigh, shin, foot], i) => {
        const wave = Math.sin(phase + i * Math.PI);
        const bend = effort * Math.max(0, Math.cos(phase + i * Math.PI)) * 0.78;
        thigh.rotation.x = -0.58 * wave * effort;
        // A small turnout and a softer knee on the resting side.
        thigh.rotation.z = (i ? 0.055 : -0.035) * atRest;
        foot.rotation.y = (i ? -0.11 : 0.06) * atRest;
        shin.rotation.x = bend + (i ? 0.052 : 0) * atRest;
        foot.rotation.x = -bend * 0.65 + wave * effort * 0.2;
        const arm = arms[i], sign = i === 0 ? 1 : -1;
        const swing = reading ? -0.52 : wave * effort * 0.43;
        const elbow = reading ? -1.03 : -0.18 - effort * (0.12 - wave * 0.1);
        arm.upper.quaternion.setFromEuler(euler.set(swing, reading ? -sign * 0.28 : 0, 0)).multiply(arm.rest);
        rotation.setFromEuler(euler.set(elbow, 0, 0));
        arm.lower.quaternion.copy(arm.inverse).multiply(rotation).multiply(arm.rest);
      });
      book.visible = reading;
      if (reading) {
        group.worldToLocal(arms[0].hand.getWorldPosition(left));
        group.worldToLocal(arms[1].hand.getWorldPosition(right));
        book.position.copy(left).lerp(right, 0.5);
        book.position.y += 0.057;
        book.position.z += 0.045;
        book.rotation.x = 0.55;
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
