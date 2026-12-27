// A small cart has crossed the grit on the north terrace. Bake a single
// repeating length in metres, once, so even the still view and the WebGPU
// renderer see the same tread. No decals or custom material shaders.
import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace,
} from "three";

const GLASS = -9.4;
const DEPTH = 3.2;
const clamp = (x) => Math.min(1, Math.max(0, x));

// A common shallow rut, then the staggered chevrons of each tyre. The
// shoulders push a small ridge of grit out of the compressed band.
function impression(u, v, middle, grain) {
  const offset = Math.abs(v - middle) - .55 + .009 * grain;
  const edge = Math.abs(offset);
  const shoulder = clamp(1 - Math.abs(edge - .118) / .024);
  const tread = clamp((.104 - edge) / .018);
  if (tread === 0) return -.22 * shoulder;
  const phase = 32 * u - edge * 6 + (offset > 0 ? .12 : 0) + (v > middle ? .43 : 0);
  const lug = clamp((.32 - Math.abs(phase - Math.round(phase))) / .12);
  const grooves = clamp((Math.abs(edge - .055) - .003) / .01) * clamp((edge - .006) / .008);
  return tread * (.38 + .62 * lug * grooves);
}

export function buildNorthTerrace(kit, base, tier, random) {
  // Six samples per tread block on Light, twelve on High.
  const size = tier.id === "low" ? 192 : Math.min(384, tier.textureSize / 2);
  const step = DEPTH / size;
  const height = new Float32Array(size * size);
  const texture = (name) => {
    const t = new DataTexture(new Uint8Array(size * size * 4), size, size);
    t.name = "North terrace " + name;
    t.wrapS = RepeatWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.anisotropy = base.map.anisotropy;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  const map = texture("grit");
  map.colorSpace = SRGBColorSpace;
  const normalMap = texture("tread");
  const packed = texture("occlusion and roughness");
  const color = map.image.data, normal = normalMap.image.data, finish = packed.image.data;
  for (let x = 0; x < size; x++) {
    const u = (x + .5) / size;
    const middle = 1.96 + .055 * Math.sin(2 * Math.PI * u);
    // A few patches of loose grit break up the run of evenly spaced blocks.
    const wear = .88 + .08 * Math.sin(6 * Math.PI * u) + .04 * Math.cos(22 * Math.PI * u);
    for (let y = 0; y < size; y++) {
      const i = y * size + x;
      const grain = random() - .5;
      const pressed = wear * impression(u, (y + .5) * step, middle, grain);
      height[i] = .0014 * grain - .008 * pressed;
      const shade = Math.round(215 + 27 * grain - 38 * pressed);
      color[4 * i] = shade;
      color[4 * i + 1] = shade - 6;
      color[4 * i + 2] = shade - 14;
      color[4 * i + 3] = 255;
      finish[4 * i] = Math.round(255 - 62 * Math.max(0, pressed));
      finish[4 * i + 1] = Math.round(220 + 20 * grain - 68 * pressed);
      finish[4 * i + 3] = 255;
    }
  }

  // Central differences cross the seam along the run. The maps share one
  // texel footprint so the sun catches the lip of each darker impression.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = height[y * size + (x + size - 1) % size] - height[y * size + (x + 1) % size];
      const dy = height[y === 0 ? i : i - size] - height[y === size - 1 ? i : i + size];
      const length = Math.sqrt(dx * dx + dy * dy + 4 * step * step);
      normal[4 * i] = Math.round(127.5 * (1 + dx / length));
      normal[4 * i + 1] = Math.round(127.5 * (1 + dy / length));
      normal[4 * i + 2] = Math.round(127.5 * (1 + 2 * step / length));
      normal[4 * i + 3] = 255;
    }
  }
  const grit = new MeshStandardMaterial({
    name: "North terrace · pressed grit", color: base.color,
    map, normalMap, roughnessMap: packed, aoMap: packed,
  });
  const slab = kit.slab(grit, [-10.4, 4.6], [-.9, -.03], [GLASS - DEPTH, GLASS]);
  const { uv, position, normal: face } = slab.attributes;
  for (let i = 0; i < uv.count; i++) {
    // BoxGeometry runs V from the glass to the rail on the upper face.
    // Sample only the clean strip on the sides of the plinth.
    if (face.getY(i) > .99) uv.setX(i, position.getX(i) / DEPTH);
    else uv.setY(i, uv.getY(i) * .3);
  }
}
