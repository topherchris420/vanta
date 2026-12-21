// Transparent surfaces (shaders/transparent.js), drawn forward into the lit
// picture after the opaque lighting: far to near, depth-tested against the
// G-buffer's depth without writing it. Glass blends premultiplied; glows
// (additive three.js materials) add.
import { DEPTH_FORMAT, warmVariants } from "./gbuffer.js";
import { SKIN_LAYOUT, VERTEX_LAYOUT } from "../resources.js";

const ADDITIVE_BLENDING = 2;
const PREMULTIPLIED = {
  color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
  alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
};
const ADDITIVE = {
  color: { srcFactor: "one", dstFactor: "one" },
  alpha: { srcFactor: "zero", dstFactor: "one" },
};

export class TransparentPass {
  constructor(device, module, meshLayout, materialLayout) {
    this.device = device;
    this.module = module;
    const fragment = GPUShaderStage.FRAGMENT;
    const tex = (sampleType = "float") => ({ texture: { sampleType } });
    const storage = { buffer: { type: "read-only-storage" } };
    this.sceneLayout = device.createBindGroupLayout({
      label: "transparent scene",
      entries: [
        [0, storage], [1, tex("depth")], [2, { sampler: { type: "comparison" } }], [3, tex()], [4, { sampler: {} }],
        [5, { buffer: { type: "uniform" } }], [6, storage], [7, tex()], [8, tex()],
        [9, storage], [10, storage], [11, storage], [12, storage],
        [13, storage], [14, { texture: { viewDimension: "2d-array" } }], [15, { sampler: {} }],
      ].map(([binding, entry]) => ({ binding, visibility: fragment, ...entry })),
    });
    this.layout = device.createPipelineLayout({ bindGroupLayouts: [meshLayout, materialLayout, this.sceneLayout] });
    this.pipelines = new Map();
    this.linearSampler = device.createSampler({ minFilter: "linear", magFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "clamp-to-edge" });
    this.surfaceSampler = device.createSampler({ minFilter: "linear", magFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "repeat" });
    this.sceneKey = null;
  }

  descriptor({ skinned, cull, frontFace, additive }) {
    return {
      label: `transparent ${skinned}:${cull}:${frontFace}:${additive}`,
      layout: this.layout,
      vertex: { module: this.module, entryPoint: skinned ? "vs_skinned" : "vs_static", buffers: skinned ? [VERTEX_LAYOUT, SKIN_LAYOUT] : [VERTEX_LAYOUT] },
      fragment: { module: this.module, entryPoint: "fs_transparent", targets: [{ format: "rgba16float", blend: additive ? ADDITIVE : PREMULTIPLIED }] },
      primitive: { topology: "triangle-list", cullMode: cull, frontFace },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: "greater" },
    };
  }

  pipeline({ skinned, cull, frontFace, additive }) {
    const variant = { skinned, cull, frontFace, additive };
    const key = Object.values(variant).join(":");
    let pipeline = this.pipelines.get(key);
    if (!pipeline) {
      pipeline = this.device.createRenderPipeline(this.descriptor(variant));
      this.pipelines.set(key, pipeline);
    }
    return pipeline;
  }

  // Every variant, compiled asynchronously before the first frame.
  warm() {
    const variants = [false, true].flatMap((skinned) =>
      ["back", "front", "none"].flatMap((cull) => ["ccw", "cw"].flatMap((frontFace) => [false, true].map((additive) => ({ skinned, cull, frontFace, additive })))));
    return warmVariants(this.device, this.pipelines, variants, (variant) => this.descriptor(variant));
  }

  // scene: the GI pass's sceneResources(); and the lamps, shadow map, sky.
  bindScene(scene, lightBuffer, shadow, panorama) {
    const key = [scene.nodes, scene.states, scene.irradiance, scene.layers, lightBuffer, shadow.view, panorama];
    if (this.sceneKey && key.every((value, i) => value === this.sceneKey[i])) return;
    this.sceneKey = key;
    const buffer = (b) => ({ buffer: b });
    this.sceneGroup = this.device.createBindGroup({
      layout: this.sceneLayout,
      entries: [
        [0, buffer(lightBuffer)], [1, shadow.view], [2, shadow.sampler], [3, panorama], [4, this.linearSampler],
        [5, buffer(scene.uniform)], [6, buffer(scene.states)], [7, scene.irradiance], [8, scene.distance],
        [9, buffer(scene.nodes)], [10, buffer(scene.positions)], [11, buffer(scene.records)], [12, buffer(scene.capsules)],
        [13, buffer(scene.surfaces)], [14, scene.layers], [15, this.surfaceSampler],
      ].map(([binding, resource]) => ({ binding, resource })),
    });
  }

  encode(encoder, draws, meshGroup, resources, target, depth, eye) {
    if (!draws.length) return 0;
    const distance = (draw) => {
      const e = draw.object.matrixWorld.elements;
      return Math.hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z);
    };
    const ordered = draws.map((draw) => ({ draw, d: distance(draw) })).sort((a, b) => b.d - a.d).map(({ draw }) => draw);
    const pass = encoder.beginRenderPass({
      label: "transparent",
      colorAttachments: [{ view: target, loadOp: "load", storeOp: "store" }],
      depthStencilAttachment: { view: depth, depthReadOnly: true },
    });
    pass.setBindGroup(0, meshGroup);
    pass.setBindGroup(2, this.sceneGroup);
    let drawn = 0;
    let current = null;
    for (const draw of ordered) {
      const group = resources.bindGroupFor(draw.material);
      if (!group) continue;
      const pipeline = this.pipeline({ ...draw, additive: draw.material.blending === ADDITIVE_BLENDING });
      if (pipeline !== current) {
        pass.setPipeline(pipeline);
        current = pipeline;
      }
      pass.setBindGroup(1, group);
      pass.setVertexBuffer(0, draw.geometry.vertex);
      if (draw.skinned) pass.setVertexBuffer(1, draw.geometry.skin);
      if (draw.geometry.index) {
        pass.setIndexBuffer(draw.geometry.index, draw.geometry.indexFormat);
        pass.drawIndexed(draw.count, 1, draw.start, 0, draw.objectIndex);
      } else {
        pass.draw(draw.count, 1, draw.start, draw.objectIndex);
      }
      drawn += 1;
    }
    pass.end();
    return drawn;
  }
}
