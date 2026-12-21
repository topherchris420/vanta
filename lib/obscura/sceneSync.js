// Reads a three.js scene graph into what Obscura draws this frame: draw
// lists for the G-buffer and the sun's shadow, the objects and bones arrays,
// the lights, and the objects left to the foreign layer. The bridge decides
// what each object is; this module only follows its answers.
import { Frustum, Matrix3, Matrix4, Sphere } from "three";
import { OBJECT_BYTES } from "./shaders/common.js";

const OBJECT_FLOATS = OBJECT_BYTES / 4;
const LIGHT_FLOATS = 16;
// Lamps the engine shades at once. Each pixel loops over them (the range
// cut skips the far ones), and the traced shadows pick one in proportion to
// its light, so a ship's deck of lamps costs little more than a room's.
export const MAX_LIGHTS = 64;

const nativeMaterial = (material) =>
  Boolean(material) &&
  (material.isMeshStandardMaterial || material.isMeshBasicMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial);

// Glass, glows and anything blended: drawn after lighting, not into the G-buffer.
export const isTransparent = (material) =>
  Boolean(material.transparent) && (material.opacity < 0.99 || (material.blending !== undefined && material.blending !== 1) || material.depthWrite === false);

export const defaultBridge = {
  classify: (object) => {
    if (!object.isMesh) return object.isPoints || object.isLine || object.isSprite ? "foreign" : "group";
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    return materials.every(nativeMaterial) ? "native" : "foreign";
  },
  isStatic: () => false,
  castsWhenHidden: () => false,
  emissive: () => 1,
  light: () => null,
  // Moving occluders for traced shadows: Float32Array, 8 floats a capsule
  // (a.xyz, radius, b.xyz, 0). And the box the probe volume fills; null for
  // the bounds of the static meshes.
  capsules: () => null,
  giBox: () => null,
};

// The index (or vertex) ranges a mesh draws and the material of each, as
// three.js draws them: groups only when the mesh has an array of materials,
// every range clipped to the geometry's draw range and to `count`.
export function drawRanges(object, count) {
  const geometry = object.geometry;
  const multi = Array.isArray(object.material);
  const ranges = multi && geometry.groups.length
    ? geometry.groups.map((group, i) => ({ start: group.start, count: group.count, material: object.material[group.materialIndex ?? 0], key: `${object.id}:${i}` }))
    : [{ start: 0, count: Infinity, material: multi ? object.material[0] : object.material, key: `${object.id}` }];
  const drawStart = geometry.drawRange.start;
  const drawEnd = geometry.drawRange.count === Infinity ? Infinity : drawStart + geometry.drawRange.count;
  const result = [];
  for (const range of ranges) {
    if (!range.material) continue;
    const start = Math.max(range.start, drawStart);
    const end = Math.min(range.start + range.count, drawEnd, count);
    if (end > start) result.push({ ...range, start, count: end - start });
  }
  return result;
}

// A fifth of a millimetre: below it, nothing shows.
const differs = (a, b) => {
  for (let i = 0; i < b.length; i += 1) if (Math.abs(a[i] - b[i]) > 2e-4) return true;
  return false;
};

export class SceneSync {
  constructor(device, resources) {
    this.device = device;
    this.resources = resources;
    this.objectData = new Float32Array(256 * OBJECT_FLOATS);
    this.objectBuffer = null;
    this.boneData = new Float32Array(16 * 64);
    this.boneBuffer = null;
    this.lightData = new Float32Array(MAX_LIGHTS * LIGHT_FLOATS);
    this.lightBuffer = device.createBuffer({ size: this.lightData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "lights" });
    this.previousModels = new Map();
    this.previousBones = new Map();
    this.frustum = new Frustum();
    this.sphere = new Sphere();
    this.normalMatrix = new Matrix3();
    this.scratch = new Matrix4();
    this.bindMatrix = new Matrix4();
    this.buffersChanged = true;
  }

  // Walk the scene. `bridge` answers what each object is.
  sync(scene, camera, bridge) {
    const draws = [];
    const casters = [];
    const transparent = [];
    const foreign = [];
    const statics = [];
    const lights = [];
    const skinned = [];
    const viewProjection = this.scratch.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(viewProjection);
    const objectData = () => this.objectData;
    let objectCount = 0;
    let boneCount = 0;
    const seen = new Set();
    // Whether anything in view moved since the last frame.
    let moved = false;

    scene.updateMatrixWorld();

    const addObject = (object, materialIndex, key, skin) => {
      const index = objectCount;
      objectCount += 1;
      if (this.objectData.length < objectCount * OBJECT_FLOATS) {
        const grown = new Float32Array(Math.ceil(objectCount * 1.5) * OBJECT_FLOATS);
        grown.set(this.objectData);
        this.objectData = grown;
      }
      const data = objectData();
      const o = index * OBJECT_FLOATS;
      const model = object.matrixWorld.elements;
      data.set(model, o);
      const previous = this.previousModels.get(key);
      data.set(previous ?? model, o + 16);
      if (previous) previous.set(model);
      else this.previousModels.set(key, Float32Array.from(model));
      seen.add(key);
      const n = this.normalMatrix.getNormalMatrix(object.matrixWorld).elements;
      data[o + 32] = n[0]; data[o + 33] = n[1]; data[o + 34] = n[2]; data[o + 35] = 0;
      data[o + 36] = n[3]; data[o + 37] = n[4]; data[o + 38] = n[5]; data[o + 39] = 0;
      data[o + 40] = n[6]; data[o + 41] = n[7]; data[o + 42] = n[8]; data[o + 43] = 0;
      const words = new Uint32Array(data.buffer, o * 4 + 44 * 4, 4);
      words[0] = materialIndex;
      words[1] = skin ? skin.current : 0;
      words[2] = 0;
      words[3] = skin ? skin.previous : 0;
      return index;
    };

    const writeBones = (mesh) => {
      const skeleton = mesh.skeleton;
      skeleton.update();
      const count = skeleton.bones.length;
      const needed = (boneCount + count * 2) * 16;
      if (this.boneData.length < needed) {
        const grown = new Float32Array(Math.ceil(needed * 1.5));
        grown.set(this.boneData);
        this.boneData = grown;
      }
      const current = boneCount;
      const final = new Matrix4();
      const bone = new Matrix4();
      for (let b = 0; b < count; b += 1) {
        bone.fromArray(skeleton.boneMatrices, b * 16);
        final.multiplyMatrices(mesh.bindMatrixInverse, bone).multiply(mesh.bindMatrix);
        this.boneData.set(final.elements, (current + b) * 16);
      }
      const finals = this.boneData.slice(current * 16, (current + count) * 16);
      const previous = this.previousBones.get(mesh.id) ?? finals;
      this.boneData.set(previous, (current + count) * 16);
      this.previousBones.set(mesh.id, finals);
      boneCount += count * 2;
      return { current, previous: current + count, moved: previous !== finals && differs(previous, finals) };
    };

    const visitMesh = (object, visible, castsHidden) => {
      const geometry = object.geometry;
      const entry = this.resources.geometry(geometry);
      if (!entry) return;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      this.sphere.copy(geometry.boundingSphere).applyMatrix4(object.matrixWorld);
      const inView = visible && (!object.frustumCulled || this.frustum.intersectsSphere(this.sphere));
      const casts = object.castShadow && (visible || castsHidden);
      const isStatic = bridge.isStatic(object);
      const skinnedMesh = object.isSkinnedMesh && entry.skin && object.skeleton;
      if (!inView && !casts && !isStatic) return;
      const skin = skinnedMesh ? writeBones(object) : null;
      if (skinnedMesh) skinned.push(object);
      const mirrored = object.matrixWorld.determinant() < 0;
      for (const range of drawRanges(object, entry.count)) {
        const { material, start } = range;
        if (!material.visible) continue;
        const materialIndex = this.resources.material(material);
        if (inView && !moved) {
          const before = this.previousModels.get(range.key);
          moved = Boolean(skin?.moved || (before && differs(before, object.matrixWorld.elements)));
        }
        const objectIndex = addObject(object, materialIndex, range.key, skin);
        const draw = {
          object,
          material,
          materialIndex,
          objectIndex,
          geometry: entry,
          start,
          count: range.count,
          skinned: Boolean(skin),
          cull: material.side === 2 ? "none" : material.side === 1 ? "front" : "back",
          frontFace: mirrored ? "cw" : "ccw",
          alpha: material.alphaTest > 0,
        };
        if (isTransparent(material)) {
          if (inView) transparent.push(draw);
          continue;
        }
        if (inView) draws.push(draw);
        if (casts) casters.push(draw);
        if (isStatic) statics.push(draw);
      }
    };

    const visit = (object, parentVisible, castsHidden) => {
      const visible = parentVisible && object.visible;
      const hiddenCaster = castsHidden || bridge.castsWhenHidden(object);
      if (!visible && !hiddenCaster) return;
      const kind = bridge.classify(object);
      if (kind === "hidden") return;
      if (kind === "native" && object.isMesh) visitMesh(object, visible, hiddenCaster);
      else if (kind === "foreign" && visible && this.inView(object)) foreign.push(object);
      else if (visible && (object.isPointLight || object.isSpotLight)) {
        const light = bridge.light(object);
        if (light) lights.push(light);
      }
      const children = object.children;
      for (let i = 0; i < children.length; i += 1) visit(children[i], visible, hiddenCaster);
    };
    visit(scene, true, false);

    // Forget the history of objects that left the scene.
    for (const key of this.previousModels.keys()) if (!seen.has(key)) this.previousModels.delete(key);

    this.upload(objectCount, boneCount, lights);
    return { draws, casters, transparent, foreign, statics, lights, skinned, objectCount, moved };
  }

  // Whether an object drawn by the foreign layer can reach the picture.
  inView(object) {
    if (!object.frustumCulled) return true;
    if (object.isSprite) return this.frustum.intersectsSprite(object);
    const geometry = object.geometry;
    if (!geometry) return true;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return this.frustum.intersectsSphere(this.sphere.copy(geometry.boundingSphere).applyMatrix4(object.matrixWorld));
  }

  upload(objectCount, boneCount, lights) {
    const device = this.device;
    const objectBytes = Math.max(1, objectCount) * OBJECT_BYTES;
    if (!this.objectBuffer || this.objectBuffer.size < objectBytes) {
      this.objectBuffer?.destroy();
      this.objectBuffer = device.createBuffer({ size: Math.ceil(objectBytes * 1.5), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "objects" });
      this.buffersChanged = true;
    }
    device.queue.writeBuffer(this.objectBuffer, 0, this.objectData.buffer, 0, objectBytes);
    const boneBytes = Math.max(1, boneCount) * 64;
    if (!this.boneBuffer || this.boneBuffer.size < boneBytes) {
      this.boneBuffer?.destroy();
      this.boneBuffer = device.createBuffer({ size: Math.ceil(boneBytes * 1.5), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "bones" });
      this.buffersChanged = true;
    }
    if (boneCount) device.queue.writeBuffer(this.boneBuffer, 0, this.boneData.buffer, 0, boneCount * 64);

    const count = Math.min(lights.length, this.lightData.length / LIGHT_FLOATS);
    this.lightData.fill(0);
    for (let i = 0; i < count; i += 1) {
      const l = lights[i];
      const o = i * LIGHT_FLOATS;
      this.lightData.set([...l.position, l.range, ...l.color, l.radius, ...l.direction, l.cosOuter, l.cosInner, l.decay, l.kind, 0], o);
    }
    this.lightCount = count;
    device.queue.writeBuffer(this.lightBuffer, 0, this.lightData);
  }

  dispose() {
    this.objectBuffer?.destroy();
    this.boneBuffer?.destroy();
    this.lightBuffer.destroy();
  }
}
