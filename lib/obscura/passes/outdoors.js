// The world outside, redrawn into one panorama whenever the sun moves
// (shaders/outdoors.js), and the sunlight that reaches the scene from it.
// One atmosphere answers for both, so the sun that lights the floor is the
// sun that lights the mountains.
import { DataUtils } from "three";
import atmosphereLib from "../atmosphere.js";
import program from "../shaders/outdoors.js";
import units from "../units.js";

const { SUN_RADIUS, createAtmosphere } = atmosphereLib;
const { GLOW_SCALE, LAKE, PANORAMA, UNIFORM_FLOATS } = program;
const FORMAT = "rgba16float";
const DEGREE = Math.PI / 180;
// A move of the sun too small to see.
const STILL = 0.004 * DEGREE;
// While the sun moves the sky's table is taken this much coarser; once it
// has rested this many frames, in full.
const COARSE = 2;
const REST = 4;
// The lowest the shadow map looks from: below this no sunlight arrives.
const LOWEST = 1.2 * DEGREE;
// The disc's luminance is its light over its solid angle, kept to what a
// half float holds once exposed.
const DISC_NITS = 2.5e6;
const MOON_NITS = 1500;
const STAR_NITS = 7;

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class OutdoorsPass {
  constructor(device, module, resources) {
    this.device = device;
    this.resources = resources;
    const visibility = GPUShaderStage.FRAGMENT;
    const texture = { sampleType: "float" };
    this.layout = device.createBindGroupLayout({
      label: "outdoors",
      entries: [
        { binding: 0, visibility, buffer: { type: "uniform" } },
        { binding: 1, visibility, texture }, { binding: 2, visibility, texture }, { binding: 3, visibility, texture },
        { binding: 4, visibility, sampler: {} },
      ],
    });
    this.compiled = device.createRenderPipelineAsync({
      label: "outdoors",
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.layout] }),
      vertex: { module, entryPoint: "vs_fullscreen" },
      fragment: { module, entryPoint: "fs_outdoors", targets: [{ format: FORMAT }] },
      primitive: { topology: "triangle-list" },
    }).then((pipeline) => { this.pipeline = pipeline; });
    this.uniform = device.createBuffer({ size: UNIFORM_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "outdoors" });
    this.data = new Float32Array(UNIFORM_FLOATS);
    // Across, the panorama is a full turn, and its edges meet.
    this.sampler = device.createSampler({ minFilter: "linear", magFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    const { width, height } = PANORAMA;
    this.texture = device.createTexture({
      size: [width, height], format: FORMAT, mipLevelCount: Math.floor(Math.log2(Math.max(width, height))) + 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT, label: "outdoors",
    });
    this.view = this.texture.createView();
    this.target = this.texture.createView({ baseMipLevel: 0, mipLevelCount: 1 });
    this.height = null;
    this.rested = 0;
    this.fine = false;
  }

  table(height, coarse) {
    const { width, height: rows, data } = this.atmosphere.skyTable(height, LAKE, coarse);
    if (this.tableTexture?.width !== width) {
      this.tableTexture?.destroy();
      this.tableTexture = this.device.createTexture({ size: [width, rows], format: FORMAT, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, label: "sky table" });
    }
    const half = new Uint16Array(data.length);
    const glow = data.length / 2;
    for (let i = 0; i < data.length; i += 1) half[i] = DataUtils.toHalfFloat(Math.min(65000, data[i] * (i < glow ? 1 : GLOW_SCALE)));
    this.device.queue.writeTexture({ texture: this.tableTexture }, half, { bytesPerRow: width * 8 }, [width, rows]);
  }

  /**
   * world: { sun: { bearing: [x, z] toward the sun, height in radians },
   * haze, cover, ground, relief, range (alpineRange.json), lamps in nits,
   * eye: metres above the lake }.
   * Returns { sun, sky: [disc, stars, moon, eye], levels }, or null while
   * the land's textures are on their way.
   */
  update(world) {
    const ground = this.resources.texture(world.ground);
    const relief = this.resources.texture(world.relief);
    if (!ground || !relief || !this.pipeline) return null;
    if (this.haze !== world.haze) {
      this.haze = world.haze;
      this.atmosphere = createAtmosphere({ haze: world.haze });
      this.height = null;
    }
    const { bearing, height } = world.sun;
    const moved = this.height === null || Math.abs(height - this.height) > STILL;
    this.rested = moved ? 0 : this.rested + 1;
    // The first picture is a finished one.
    const first = this.height === null;
    if (moved || (!this.fine && this.rested >= REST)) {
      this.fine = first || !moved;
      this.height = height;
      this.light(world, bearing, height);
      this.draw(ground, relief);
    }
    return this.state;
  }

  // What the scene receives, and the uniforms the panorama is drawn with.
  light(world, bearing, height) {
    const { range } = world;
    const flat = Math.hypot(...bearing);
    const toward = (h) => [(bearing[0] / flat) * Math.cos(h), Math.sin(h), (bearing[1] / flat) * Math.cos(h)];
    this.table(height, this.fine ? 1 : COARSE);
    const skylight = this.atmosphere.skylight(height);
    const d = this.data;
    d.set([...toward(height), height], 0);
    d.set([...skylight, world.haze], 4);
    d.set([range.span, range.near, Math.log(range.far / range.near), range.clearance], 8);
    d.set([world.lamps * smoothstep(1.5 * DEGREE, -4 * DEGREE, height), world.cover, 0, 0], 12);
    d.set(this.atmosphere.column(height), 16);
    this.device.queue.writeBuffer(this.uniform, 0, d);

    // The ridge across the lake takes the disc from its lower edge up.
    const ridge = range.sunSkyline * DEGREE;
    const clear = smoothstep(ridge - SUN_RADIUS, ridge + SUN_RADIUS, height);
    const beam = this.atmosphere.sunlight(height, LAKE).map((lux) => lux * clear);
    const lux = units.luminance(beam);
    const color = lux > 0 ? beam.map((c) => c / lux) : [1, 1, 1];
    const whole = units.luminance(this.atmosphere.sunlight(height, LAKE));
    // The disc is drawn even when only part of it clears the ridge: the
    // land in front of it hides the rest.
    const disc = lux > 0 ? Math.min(whole / (Math.PI * SUN_RADIUS ** 2), DISC_NITS) / lux : 0;
    this.state = {
      sun: { direction: toward(Math.max(height, LOWEST)), color, illuminance: lux, angularRadius: SUN_RADIUS },
      sky: [disc, STAR_NITS, MOON_NITS, world.eye],
      // What the bounced light watches for a change of light.
      levels: skylight,
    };
  }

  draw(ground, relief) {
    const { device } = this;
    const group = device.createBindGroup({
      layout: this.layout,
      entries: [{ buffer: this.uniform }, this.tableTexture.createView(), ground, relief, this.sampler].map((resource, binding) => ({ binding, resource })),
    });
    const encoder = device.createCommandEncoder({ label: "outdoors" });
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: this.target, loadOp: "clear", storeOp: "store" }] });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, group);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    this.resources.generateMips(this.texture);
  }

  // Whether the panorama is the finished one for where the sun stands.
  get settled() {
    return this.fine;
  }

  dispose() {
    this.uniform.destroy();
    this.texture.destroy();
    this.tableTexture?.destroy();
  }
}
