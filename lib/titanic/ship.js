// The ship as a three.js scene for Obscura to draw: the set of A Name in
// October (games/folio/game/geo/olympic.glb, the original Olympic-class
// model, with its deck plan in deck.json), dressed for 11:40 p.m. on
// 14 April 1912 rather than for the end of the night: no luggage on deck,
// no boats in the water, the sea 17 m below the boat deck.
//
// Every mesh gets world-space UVs (the set has none) so the generated
// surface detail (lib/titanic/textures.js) lands at its true size, and a
// physically based material from lib/titanic/photometry.js. Lamps come from
// the deck plan.
import {
  BufferAttribute,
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
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import astronomy from "./astronomy";
import photometry from "./photometry";
import textures from "./textures";
import walking from "./walk";

const { LAMP, SEA, lampColour, materialFor, whiteBalance } = photometry;
const { blackbody } = astronomy;
const WHITE = whiteBalance();
const { TILE_METRES, makeSurface } = textures;
const { buildWalkGrid } = walking;

// Set pieces that belong to the later scenes of the story. The crew gate
// stands open (left out), so the whole deck can be walked.
const LATER = new Set(["PersonalEffects", "Trunks", "LooseTrunk", "Stand", "Line", "Wheel", "Manometer", "Tender", "Gate"]);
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

// One set of maps per kind of surface, shared by every material of that kind.
function surfaceMaps(size) {
  const maps = {};
  return (kind) => {
    if (kind in maps) return maps[kind];
    const surface = makeSurface(kind, size);
    if (!surface) {
      maps[kind] = null;
      return null;
    }
    const metres = TILE_METRES[kind];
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
  if (spec.nits) {
    // The light's own colour (a black body at its temperature, unit
    // luminance) through the camera's white balance.
    const c = blackbody(spec.kelvin ?? LAMP.kelvin);
    material.emissive = new Color(c[0] * WHITE[0], c[1] * WHITE[1], c[2] * WHITE[2]);
    material.emissiveIntensity = 1;
    material.userData.nits = spec.nits;
  }
  if (spec.glass) {
    material.transparent = true;
    material.opacity = 0.9;
  }
  material.userData.kind = spec.kind;
  return material;
}

export async function loadShip({ shipUrl, deckUrl, textureSize = 512, onProgress } = {}) {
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
  const mapsFor = surfaceMaps(textureSize);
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
    meshes.push(object);
  });
  for (const object of meshes) {
    const geometry = object.geometry.clone();
    object.updateWorldMatrix(true, false);
    geometry.applyMatrix4(object.matrixWorld);
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    projectUvs(geometry);
    const source = Array.isArray(object.material) ? object.material : [object.material];
    const replaced = source.map((material) => {
      if (!materials.has(material.name)) materials.set(material.name, physicalMaterial(material, mapsFor));
      return materials.get(material.name);
    });
    const mesh = new Mesh(geometry, Array.isArray(object.material) ? replaced : replaced[0]);
    mesh.name = object.name;
    mesh.userData.titanicStatic = true;
    mesh.matrixAutoUpdate = false;
    ship.add(mesh);
  }

  // The lamps on the deckhouse walls.
  const colour = lampColour();
  const peak = Math.max(...colour);
  const lamps = deck.lamps.map(([x, y, z], index) => {
    const light = new PointLight(new Color(colour[0] / peak, colour[1] / peak, colour[2] / peak), LAMP.candela, LAMP.range, 2);
    light.position.set(x, y, z);
    light.name = `Deck lamp ${index + 1}`;
    // Candela by channel through the camera's white balance, for Obscura
    // (the colour above is for WebGL).
    light.userData.candela = colour.map((c, i) => c * WHITE[i]);
    light.userData.radius = LAMP.radius;
    ship.add(light);
    return light;
  });

  // The sea: a calm mirror reaching past the horizon the probes can see.
  const seaGeometry = new PlaneGeometry(6000, 6000, 1, 1);
  seaGeometry.rotateX(-Math.PI / 2);
  seaGeometry.translate(14, SEA.level, -75);
  const sea = new Mesh(seaGeometry, new MeshStandardMaterial({ name: "sea", color: new Color(...SEA.albedo), roughness: SEA.roughness, metalness: 0 }));
  sea.name = "North Atlantic";
  sea.userData.titanicStatic = true;
  sea.matrixAutoUpdate = false;
  ship.add(sea);

  ship.updateMatrixWorld(true);
  const walkGrid = buildWalkGrid(
    ship.children.filter((child) => child.isMesh && child !== sea).map((mesh) => ({
      positions: mesh.geometry.attributes.position.array,
      indices: mesh.geometry.index ? mesh.geometry.index.array : null,
    })),
    DECK_BOUNDS
  );
  return { ship, lamps, sea, walkGrid, deck, materials };
}
