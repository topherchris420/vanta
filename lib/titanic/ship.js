// The ship as a three.js scene for Obscura to draw: the set of A Name in
// October (games/folio/game/geo/olympic.glb, the original Olympic-class
// model, with its deck plan in deck.json), dressed for 11:40 p.m. on
// 14 April 1912 rather than for the end of the night: no luggage on deck,
// no boats in the water, the sea 17 m below the boat deck.
//
// Every mesh gets world-space UVs (the set has none) so the generated
// surface detail (lib/titanic/textures.js) lands at its true size, rounded
// edges (lib/obscura/bevel.js: the set is built of sharp-edged boxes), and a
// physically based material from lib/titanic/photometry.js. Lamps come from
// the deck plan.
import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import bevels from "../obscura/bevel";
import cabins from "./cabins";
import lanterns from "./lantern";
import photometry from "./photometry";
import textures from "./textures";
import walking from "./walk";

const { LAMP, SEA, glowColour, lampColour, materialFor, surfaceFor } = photometry;
const { bevelGeometry } = bevels;
const { paneUvs, tracedShare } = cabins;
const { LANTERN, bandLantern } = lanterns;
const { TILE_METRES, makeSurface } = textures;
const { buildWalkGrid } = walking;

// Set pieces that belong to the end of the night: luggage strewn on deck and
// a boat in the water.
const LATER = new Set(["PersonalEffects", "Trunks", "Tender"]);
// Pieces the run moves (lib/titanic/run.js): the steam valve's wheel and its
// gauge, the crew gate, the line in the falls, the trunk that slides when the
// ship lurches, and the band's folio stand. Each sits at the set's origin,
// its pivot, for lib/titanic/game.js to place, turn and copy. They are kept
// out of the static set and out of the walk grid.
export const PROPS = ["Wheel", "Manometer", "Gate", "Line", "LooseTrunk", "Stand"];
// The deck a person can walk: the boat deck between its rails.
export const DECK_BOUNDS = { minX: 0.05, maxX: 27.95, minZ: -151.8, maxZ: -0.2 };

// UVs in metres, projected along the axis the surface faces.
function projectUvs(geometry) {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv[i * 2] = x;
      uv[i * 2 + 1] = z;
    } else if (nx >= nz) {
      uv[i * 2] = z;
      uv[i * 2 + 1] = y;
    } else {
      uv[i * 2] = x;
      uv[i * 2 + 1] = y;
    }
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
}

function dataTexture(data, width, height, colorSpace, metres) {
  const texture = new DataTexture(data, width, height);
  texture.colorSpace = colorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.repeat.set(1 / metres[0], 1 / metres[1]);
  texture.needsUpdate = true;
  return texture;
}

// Photographic surfaces, where scripts/preparePhotoTextures.py has made them
// (public/titanic/textures/manifest.json lists the kinds). Each kind gives a
// grey detail map, a roughness map and a normal map that tile in the same
// metres as the generated ones, or, for the curtains, an emission map.
// Missing files leave the generated surfaces in place.
const PHOTO_MANIFEST = "/titanic/textures/manifest.json";

async function loadPhotoSurfaces(url = PHOTO_MANIFEST) {
  const response = await fetch(url);
  if (!response.ok) return {};
  const manifest = await response.json();
  const base = url.slice(0, url.lastIndexOf("/") + 1);
  const loader = new TextureLoader();
  const load = async (file, colorSpace, metres) => {
    const texture = await loader.loadAsync(base + file);
    // Rows run along +v as the script wrote them, as the generated maps do.
    texture.flipY = false;
    texture.colorSpace = colorSpace;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.anisotropy = 8;
    texture.repeat.set(1 / metres[0], 1 / metres[1]);
    texture.needsUpdate = true;
    return texture;
  };
  const photos = {};
  await Promise.all(Object.entries(manifest.kinds ?? {}).map(async ([kind, files]) => {
    const metres = TILE_METRES[kind];
    if (!metres) return;
    try {
      if (files.emission) {
        photos[kind] = { emissiveMap: await load(files.emission, NoColorSpace, metres) };
        return;
      }
      const [map, roughnessMap, normalMap] = await Promise.all([
        load(files.detail, SRGBColorSpace, metres),
        load(files.roughness, NoColorSpace, metres),
        load(files.normal, NoColorSpace, metres),
      ]);
      photos[kind] = { map, roughnessMap, normalMap };
    } catch {
      // A kind whose files did not load keeps its generated surface.
    }
  }));
  return photos;
}

// One set of maps per kind of surface, shared by every material of that kind:
// the photographic one where there is one, else the generated one.
function surfaceMaps(size, photos = {}) {
  const maps = { ...photos };
  return (kind) => {
    if (kind in maps) return maps[kind];
    const surface = makeSurface(kind, size);
    if (!surface) {
      maps[kind] = null;
      return null;
    }
    const metres = TILE_METRES[kind];
    if (surface.emission) {
      maps[kind] = { emissiveMap: dataTexture(surface.emission, surface.width, surface.depth, NoColorSpace, metres) };
      return maps[kind];
    }
    maps[kind] = {
      map: dataTexture(surface.detail, surface.width, surface.depth, SRGBColorSpace, metres),
      roughnessMap: dataTexture(surface.roughness, surface.width, surface.depth, NoColorSpace, metres),
      normalMap: dataTexture(surface.normal, surface.width, surface.depth, NoColorSpace, metres),
    };
    return maps[kind];
  };
}

function physicalMaterial(source, mapsFor) {
  const name = source.name;
  const spec = materialFor(name);
  const material = new MeshPhysicalMaterial({
    name,
    color: source.color.clone(),
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0,
    clearcoat: spec.clearcoat ?? 0,
    clearcoatRoughness: spec.clearcoatRoughness ?? 0,
  });
  const maps = mapsFor(spec.kind);
  if (maps) {
    material.map = maps.map;
    material.roughnessMap = maps.roughnessMap;
    material.normalMap = maps.normalMap;
  }
  if (spec.curtain) {
    const curtains = mapsFor("curtain");
    if (curtains) material.emissiveMap = curtains.emissiveMap;
    // A room behind each pane, lit or dark (lib/titanic/cabins.js).
    material.userData.interior = true;
    material.userData.tracedShare = tracedShare();
  }
  if (spec.nits) {
    // The light's own colour: a black body at its temperature, at unit
    // luminance.
    material.emissive = new Color().setRGB(...glowColour(spec.kelvin ?? LAMP.kelvin));
    material.emissiveIntensity = 1;
    material.userData.nits = spec.nits;
  }
  if (spec.glass) {
    material.transparent = true;
    material.opacity = 0.9;
  }
  material.userData.kind = spec.kind;
  const surface = surfaceFor(name);
  material.userData.bevel = surface.bevel;
  material.userData.wear = surface.wear;
  return material;
}

// The wake's rectangle of sea in metres (the bake's X0, X1, Z0, Z1) and its
// two maps: tangent-space normals, and albedo (red, sRGB) with roughness
// (green). Rows run along +z, so the images are read without a flip.
export const WAKE_RECT = { x0: -306, x1: 334, z0: -260, z1: 1020 };
const WAKE_URLS = { normal: "/titanic/sea/wake-normal.png", surface: "/titanic/sea/wake-surface.png" };

async function loadWake(urls) {
  const loader = new TextureLoader();
  const [normal, surface] = await Promise.all([loader.loadAsync(urls.normal), loader.loadAsync(urls.surface)]);
  for (const texture of [normal, surface]) {
    texture.flipY = false;
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }
  normal.colorSpace = NoColorSpace;
  // Albedo in red, roughness in green: one image read twice.
  const albedo = surface.clone();
  albedo.colorSpace = SRGBColorSpace;
  albedo.needsUpdate = true;
  surface.colorSpace = NoColorSpace;
  return { normal, albedo, roughness: surface };
}

function wakeMaterial(maps) {
  // The map carries the albedo (water and foam), so the colour is white;
  // the roughness map's green carries roughness, so the scale is one.
  const material = new MeshStandardMaterial({ name: "wake", color: new Color(1, 1, 1), roughness: 1, metalness: 0 });
  material.map = maps.albedo;
  material.normalMap = maps.normal;
  material.roughnessMap = maps.roughness;
  return material;
}

// A horizontal rectangle with UVs over it: u along +x, v along +z.
function wakeRectangle({ x0, x1, z0, z1 }, y) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1]), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  return geometry;
}

// Open sea out to `reach` metres from the rectangle's middle, around (not
// under) the rectangle, at height 0: four quads.
function seaAround(rect, reach) {
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  const X0 = cx - reach, X1 = cx + reach, Z0 = cz - reach, Z1 = cz + reach;
  const quads = [
    [X0, X1, Z0, rect.z0],
    [X0, X1, rect.z1, Z1],
    [X0, rect.x0, rect.z0, rect.z1],
    [rect.x1, X1, rect.z0, rect.z1],
  ];
  const positions = [];
  const index = [];
  quads.forEach(([a, b, c, d], q) => {
    positions.push(a, 0, c, b, 0, c, b, 0, d, a, 0, d);
    const o = q * 4;
    index.push(o, o + 2, o + 1, o, o + 3, o + 2);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(positions.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  geometry.setIndex(index);
  return geometry;
}

export async function loadShip({ shipUrl, deckUrl, wakeUrls = WAKE_URLS, textureSize = 512, onProgress } = {}) {
  const loader = new GLTFLoader();
  const [gltf, deck] = await Promise.all([
    loader.loadAsync(shipUrl, (event) => onProgress?.(event.total ? event.loaded / event.total : 0)),
    fetch(deckUrl).then((response) => {
      if (!response.ok) throw new Error(`The deck plan did not load (${response.status}).`);
      return response.json();
    }),
  ]);
  const ship = new Group();
  ship.name = "RMS Titanic";
  const photos = await loadPhotoSurfaces().catch(() => ({}));
  const mapsFor = surfaceMaps(textureSize, photos);
  const materials = new Map();
  const meshes = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((object) => {
    if (!object.isMesh) return;
    let node = object;
    let set = object.name;
    while (node.parent && node.parent !== gltf.scene) node = node.parent;
    if (node !== object) set = node.name || set;
    if (LATER.has(set) || LATER.has(object.name)) return;
    const prop = PROPS.find((name) => name === set || name === object.name);
    meshes.push({ object, prop });
  });
  let bevelling = 0;
  const props = new Map(PROPS.map((name) => [name, Object.assign(new Group(), { name })]));
  for (const { object, prop } of meshes) {
    const geometry = object.geometry.clone();
    object.updateWorldMatrix(true, false);
    geometry.applyMatrix4(object.matrixWorld);
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const source = Array.isArray(object.material) ? object.material : [object.material];
    if (source.length === 1 && materialFor(source[0].name).curtain) {
      // Windows: each pane its own coordinates and seed.
      const { uv, color } = paneUvs(geometry);
      geometry.setAttribute("uv", new BufferAttribute(uv, 2));
      geometry.setAttribute("color", new BufferAttribute(color, 4));
    } else {
      projectUvs(geometry);
    }
    const started = performance.now();
    bevelGeometry(geometry, BufferAttribute);
    bevelling += performance.now() - started;
    const replaced = source.map((material) => {
      if (!materials.has(material.name)) materials.set(material.name, physicalMaterial(material, mapsFor));
      return materials.get(material.name);
    });
    const mesh = new Mesh(geometry, Array.isArray(object.material) ? replaced : replaced[0]);
    mesh.name = object.name;
    if (prop) {
      props.get(prop).add(mesh);
      continue;
    }
    mesh.userData.titanicStatic = true;
    mesh.matrixAutoUpdate = false;
    ship.add(mesh);
  }

  console.info(`Rounded the set's edges in ${Math.round(bevelling)} ms.`);

  // The lamps on the deckhouse walls, and the one hung in front of the band.
  const colour = lampColour();
  const peak = Math.max(...colour);
  const lampAt = ([x, y, z], name, { candela = LAMP.candela, radius = LAMP.radius } = {}) => {
    const share = candela / LAMP.candela;
    const light = new PointLight(new Color(colour[0] / peak, colour[1] / peak, colour[2] / peak), candela, LAMP.range * Math.sqrt(share), 2);
    light.position.set(x, y, z);
    light.name = name;
    // Candela by channel through the camera's white balance, for Obscura
    // (the colour above is for WebGL, as is the brightness).
    light.userData.candela = colour.map((channel) => channel * share);
    light.userData.radius = radius;
    light.userData.brightness = candela;
    ship.add(light);
    return light;
  };
  const lamps = deck.lamps.map((at, index) => lampAt(at, `Deck lamp ${index + 1}`));
  lamps.push(lampAt(LANTERN.position, "The band's lantern", LANTERN));
  for (const part of bandLantern()) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(part.positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(part.normals), 3));
    geometry.setIndex(part.indices);
    projectUvs(geometry);
    if (!materials.has(part.material)) {
      const color = new Color(`#${deck.palette[part.material] ?? deck.palette.flame}`);
      materials.set(part.material, physicalMaterial({ name: part.material, color }, mapsFor));
    }
    const mesh = new Mesh(geometry, materials.get(part.material));
    mesh.name = `The band's lantern: ${part.material}`;
    mesh.userData.titanicStatic = true;
    mesh.matrixAutoUpdate = false;
    ship.add(mesh);
  }

  // The sea: a calm mirror reaching past the horizon the probes can see,
  // with the ship's own waves (scripts/bakeKelvinWake.py) in a rectangle
  // around and astern of the hull, and open water around that.
  const seaMaterial = new MeshStandardMaterial({ name: "sea", color: new Color(...SEA.albedo), roughness: SEA.roughness, metalness: 0 });
  const wake = await loadWake(wakeUrls).catch(() => null);
  const seaGeometry = wake ? seaAround(WAKE_RECT, 3000) : new PlaneGeometry(6000, 6000, 1, 1).rotateX(-Math.PI / 2).translate(14, 0, -75);
  seaGeometry.translate(0, SEA.level, 0);
  const sea = new Mesh(seaGeometry, seaMaterial);
  sea.name = "North Atlantic";
  sea.userData.titanicStatic = true;
  sea.matrixAutoUpdate = false;
  sea.userData.sea = true;
  ship.add(sea);
  if (wake) {
    const wakeMesh = new Mesh(wakeRectangle(WAKE_RECT, SEA.level), wakeMaterial(wake));
    wakeMesh.name = "The ship's wake";
    wakeMesh.userData.titanicStatic = true;
    wakeMesh.matrixAutoUpdate = false;
    wakeMesh.userData.sea = true;
    ship.add(wakeMesh);
  }

  ship.updateMatrixWorld(true);
  const walkGrid = buildWalkGrid(
    ship.children.filter((child) => child.isMesh && !child.userData.sea).map((mesh) => ({
      positions: mesh.geometry.attributes.position.array,
      indices: mesh.geometry.index ? mesh.geometry.index.array : null,
    })),
    DECK_BOUNDS
  );
  return { ship, lamps, sea, walkGrid, deck, materials, props };
}
