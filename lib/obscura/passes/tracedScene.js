// The bind group every screen pass that traces rays shares (declared in
// shaders/tracedScene.js): the BVH and its surfaces' pictures, the probes,
// the lamps, the sun's shadow map and the sky.
export class TracedScene {
  constructor(device) {
    this.device = device;
    const compute = GPUShaderStage.COMPUTE;
    const tex = (sampleType = "float") => ({ texture: { sampleType } });
    const storage = { buffer: { type: "read-only-storage" } };
    this.layout = device.createBindGroupLayout({
      label: "traced scene",
      entries: [
        [0, { buffer: { type: "uniform" } }],
        [1, storage], [2, storage], [3, storage], [4, storage], [5, storage], [6, storage],
        [7, tex()], [8, tex()], [9, { sampler: {} }], [10, tex("depth")], [11, { sampler: { type: "comparison" } }], [12, tex()],
        [13, storage], [14, { texture: { viewDimension: "2d-array" } }], [15, { sampler: {} }],
      ].map(([binding, entry]) => ({ binding, visibility: compute, ...entry })),
    });
    const linear = { minFilter: "linear", magFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat" };
    this.linearSampler = device.createSampler({ ...linear, addressModeV: "clamp-to-edge" });
    this.surfaceSampler = device.createSampler({ ...linear, addressModeV: "repeat" });
    this.key = null;
  }

  // scene: the GI pass's sceneResources(); and the lamps, shadow map, sky.
  bind(scene, lightBuffer, shadow, panorama) {
    const key = [scene.nodes, scene.states, scene.irradiance, scene.layers, lightBuffer, shadow.view, panorama];
    if (this.key && key.every((value, i) => value === this.key[i])) return;
    this.key = key;
    const buffer = (b) => ({ buffer: b });
    this.group = this.device.createBindGroup({
      label: "traced scene",
      layout: this.layout,
      entries: [
        buffer(scene.uniform), buffer(scene.nodes), buffer(scene.positions), buffer(scene.records), buffer(scene.capsules),
        buffer(lightBuffer), buffer(scene.states), scene.irradiance, scene.distance, this.linearSampler,
        shadow.view, shadow.sampler, panorama, buffer(scene.surfaces), scene.layers, this.surfaceSampler,
      ].map((resource, binding) => ({ binding, resource })),
    });
  }
}
