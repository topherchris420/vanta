// One reflection probe per room, box-projected.
//
// The Hall probe still becomes scene.environment: it is what the Light tier
// and every material outside the studio's own shaders see. On Balanced and
// High, each of the seven zones also photographs itself from its own probe
// position, a room at a time between frames, nearest room first. The
// captures are packed into one atlas, four across and two down, so a single
// extra sampler and a single program per material serve every room: the
// fragment picks its room from its world position, and near an opening it
// cross-fades with the room on the other side.
//
// Reflections are parallax-corrected: the reflected ray is traced to the
// room's box (lib/studio/reflectionProbes.js) and the probe is sampled
// toward that hit point. The diffuse part of the probe, which furniture and
// figures still take on top of the probe grid, comes from the local room
// too, so the Recording Studio is no longer lit by the Hall's windows.
import { HalfFloatType, LinearFilter, LinearSRGBColorSpace, RGBAFormat, ShaderChunk, Vector2, Vector3, Vector4, WebGLRenderTarget } from "three";
import reflectionProbes from "../reflectionProbes";
import layoutModel from "../layout";

const { HALL, PORTALS, PROBES } = reflectionProbes;
const { STUDIO } = layoutModel;

const COLUMNS = 4;
const ROWS = 2;
const PAD = 4;

const f = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
const v3 = (a) => `vec3(${a.map(f).join(",")})`;
const table = (name, rows) => `const vec3 ${name}[${rows.length}] = vec3[${rows.length}](${rows.map(v3).join(",")});`;

// Mirrors probeIndexAt and probeBlendAt.
const inZone = ({ bounds }) => `p.x >= ${f(bounds.x[0])} && p.x <= ${f(bounds.x[1])} && p.y >= ${f(bounds.z[0])} && p.y <= ${f(bounds.z[1])}`;
const zoneOrder = [...PROBES.filter((probe) => probe.kind === "channel"), ...PROBES.filter((probe) => probe.kind !== "channel")];
const portalCode = PORTALS.map(({ axis, at, span, fade, zones: [a, b] }) => {
  const across = axis === "z" ? "p.x" : "p.y";
  const along = axis === "z" ? "p.y" : "p.x";
  return `
  if ( zone == ${a} || zone == ${b} ) {
    float w = .5 * ( 1. - min( abs( ${across} - ${f(at)} ) / ${f(fade)}, 1. ) ) * ( 1. - smoothstep( 0., .35, max( max( ${f(span[0])} - ${along}, ${along} - ${f(span[1])} ), 0. ) ) );
    if ( w > weight ) { weight = w; other = zone == ${a} ? ${b} : ${a}; }
  }`;
}).join("");

const helpers = `
uniform sampler2D uRoomProbes;
uniform float uRoomProbesOn;
uniform vec4 uRoomProbeAtlas;
uniform float uRoomDiffuse;
${table("RP_POSITION", PROBES.map((probe) => probe.position))}
${table("RP_MIN", PROBES.map((probe) => probe.box.min))}
${table("RP_MAX", PROBES.map((probe) => probe.box.max))}
int rpZoneAt( vec2 p ) {
  p = clamp( p, vec2(${f(STUDIO.bounds.x[0])},${f(STUDIO.bounds.z[0])}), vec2(${f(STUDIO.bounds.x[1])},${f(STUDIO.bounds.z[1])}) );
  ${zoneOrder.map((probe) => `if ( ${inZone(probe)} ) return ${probe.index};`).join("\n  ")}
  return ${HALL};
}
float rpBlend( vec2 p, int zone, out int other ) {
  float weight = 0.;
  other = zone;${portalCode}
  return weight;
}
vec3 rpParallax( vec3 dir, vec3 position, int zone ) {
  vec3 lo = RP_MIN[ zone ], hi = RP_MAX[ zone ];
  vec3 p = clamp( position, lo + .02, hi - .02 );
  vec3 inv = vec3( dir.x >= 0. ? 1. : -1., dir.y >= 0. ? 1. : -1., dir.z >= 0. ? 1. : -1. ) / max( abs( dir ), vec3( 1e-5 ) );
  vec3 far = max( ( hi - p ) * inv, ( lo - p ) * inv );
  return p + dir * min( min( far.x, far.y ), far.z ) - RP_POSITION[ zone ];
}
vec3 rpBilinear( vec3 direction, float mipInt, float slice ) {
  float face = getFace( direction );
  float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
  mipInt = max( mipInt, cubeUV_minMipLevel );
  float faceSize = exp2( mipInt );
  highp vec2 uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;
  if ( face > 2.0 ) { uv.y += faceSize; face -= 3.0; }
  uv.x += face * faceSize;
  uv.x += filterInt * 3.0 * cubeUV_minTileSize;
  uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );
  vec2 cell = vec2( mod( slice, ${f(COLUMNS)} ), floor( slice / ${f(COLUMNS)} ) );
  uv = uv * vec2( CUBEUV_TEXEL_WIDTH, CUBEUV_TEXEL_HEIGHT ) * uRoomProbeAtlas.xy + cell * uRoomProbeAtlas.zw;
  return textureLod( uRoomProbes, uv, 0.0 ).rgb;
}
// Each sample is written once and reached through short loops (two mips,
// two rooms), so a material carries two copies of the atlas lookup instead
// of eight. Shader compilers inline every call, and the inlined size is what
// a visitor waits on while the studio's programs link.
vec3 rpSample( vec3 direction, float roughness, int zone ) {
  float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP );
  float mipF = fract( mip );
  float mipInt = floor( mip );
  vec3 color = vec3( 0. );
  for ( int i = 0; i < 2; i ++ ) {
    float weight = i == 0 ? 1. - mipF : mipF;
    if ( weight > 0. ) color += weight * rpBilinear( direction, mipInt + float( i ), float( zone ) );
  }
  return color;
}
vec3 rpWorldPosition() {
  return cameraPosition - vViewPosition * mat3( viewMatrix );
}
vec3 rpRooms( vec3 direction, float roughness, bool parallax ) {
  vec3 p = rpWorldPosition();
  int other;
  int zone = rpZoneAt( p.xz );
  float w = rpBlend( p.xz, zone, other );
  vec3 color = vec3( 0. );
  for ( int i = 0; i < 2; i ++ ) {
    int room = i == 0 ? zone : other;
    float weight = i == 0 ? 1. - w : w;
    if ( weight > 0. ) {
      vec3 ray = parallax ? rpParallax( direction, p, room ) : direction;
      color += weight * rpSample( envMapRotation * ray, roughness, room );
    }
  }
  return color;
}
vec4 roomIrradiance( vec3 worldNormal ) {
  if ( uRoomProbesOn < .5 ) return uRoomDiffuse * textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
  return vec4( uRoomDiffuse * rpRooms( worldNormal, 1.0, false ), 1. );
}
vec4 roomRadiance( vec3 reflectVec, float roughness ) {
  if ( uRoomProbesOn < .5 ) return textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
  return vec4( rpRooms( reflectVec, roughness, true ), 1. );
}
`;

const IRRADIANCE = "vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );";
const RADIANCE = "vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );";
const physical = ShaderChunk.envmap_physical_pars_fragment;
if (!physical.includes(IRRADIANCE) || !physical.includes(RADIANCE)) {
  console.warn("Room probes: three's environment chunk changed; using the single Hall probe.");
}

// Replaces #include <envmap_physical_pars_fragment> in a patched material.
export const roomProbeChunk =
  "#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )\n" + helpers + "#endif\n" +
  physical
    .replace(IRRADIANCE, "vec4 envMapColor = roomIrradiance( worldNormal );")
    .replace(RADIANCE, "vec4 envMapColor = roomRadiance( reflectVec, roughness );");

export function createRoomProbes({ renderer, scene, pmrem, lighting, standIn, canCapture = () => true, onUpdate, onActive }) {
  const uniforms = {
    uRoomProbes: { value: null },
    uRoomProbesOn: { value: 0 },
    uRoomProbeAtlas: { value: new Vector4() },
    uRoomDiffuse: { value: 1 },
  };
  // Whether materials carry the room code at all. Until the first atlas
  // exists, and on the Light tier, they compile without it: software and
  // low-end renderers pay for every texture tap on every pixel, even on a
  // branch that is switched off. Not enumerable, so it is not copied into a
  // shader's uniforms.
  let active = false;
  Object.defineProperty(uniforms, "active", { get: () => active, enumerable: false });
  const setActive = (value) => {
    if (active === value) return;
    active = value;
    onActive?.(value);
  };
  // probes: rooms photographed for the current light; captures: every
  // capture so far; ms: main-thread time per capture (the GPU work lands
  // in the frames after); passMs: wall time from the Hall to the last room.
  const stats = { probes: 0, captures: 0, lastMs: 0, totalMs: 0, passMs: 0, atlas: "" };
  let expecting = false;
  let passStart = 0;
  let atlas = null;
  let atlasSize = 0;
  let hall = null;
  let queue = [];
  let timer = 0;
  const at = new Vector3();

  // Photograph the studio from one point, daylit, with the stand-in
  // environment so that no probe sees another probe.
  const shoot = (position, size) => {
    const hidden = [];
    scene.traverse((object) => {
      if (object.visible && (object.isSprite || object.isPoints || object.userData.noProbe)) {
        object.visible = false;
        hidden.push(object);
      }
    });
    const environment = scene.environment;
    const intensity = scene.environmentIntensity;
    const on = uniforms.uRoomProbesOn.value;
    scene.environment = standIn;
    scene.environmentIntensity = 0.2;
    uniforms.uRoomProbesOn.value = 0;
    const start = performance.now();
    try {
      return lighting.withDaylight(() => pmrem.fromScene(scene, 0.03, 0.1, 140, { position: at.fromArray(position), size }));
    } finally {
      const ms = performance.now() - start;
      stats.captures += 1;
      stats.lastMs = Math.round(ms);
      stats.totalMs += Math.round(ms);
      scene.environment = environment;
      scene.environmentIntensity = intensity;
      uniforms.uRoomProbesOn.value = on;
      hidden.forEach((object) => {
        object.visible = true;
      });
    }
  };

  const cell = new Vector2();
  const store = (target, index) => {
    const { width, height } = target.texture.image;
    cell.set((index % COLUMNS) * (width + PAD), Math.floor(index / COLUMNS) * (height + PAD));
    renderer.copyTextureToTexture(target.texture, atlas.texture, null, cell);
  };

  const ensureAtlas = (target) => {
    const { width, height } = target.texture.image;
    if (atlas && atlasSize === width) return false;
    atlas?.dispose();
    const w = COLUMNS * (width + PAD);
    const h = ROWS * (height + PAD);
    atlas = new WebGLRenderTarget(w, h, {
      type: HalfFloatType,
      format: RGBAFormat,
      colorSpace: LinearSRGBColorSpace,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
    });
    atlasSize = width;
    renderer.initRenderTarget(atlas);
    uniforms.uRoomProbes.value = atlas.texture;
    uniforms.uRoomProbeAtlas.value.set(width / w, height / h, (width + PAD) / w, (height + PAD) / h);
    stats.atlas = `${w}x${h}`;
    return true;
  };

  const dropAtlas = () => {
    atlas?.dispose();
    atlas = null;
    atlasSize = 0;
    uniforms.uRoomProbes.value = null;
    uniforms.uRoomProbesOn.value = 0;
    stats.atlas = "";
    setActive(false);
  };

  const step = (size) => {
    timer = 0;
    if (!queue.length || !atlas) return;
    if (!canCapture()) {
      queue = [];
      return;
    }
    const probe = queue.shift();
    try {
      const target = shoot(probe.position, size);
      store(target, probe.index);
      target.dispose();
      stats.probes += 1;
    } catch (error) {
      console.warn(`Room probe ${probe.id} failed; it keeps the Hall's reflections.`, error);
    }
    onUpdate?.();
    if (queue.length) timer = window.setTimeout(() => step(size), 90);
    else stats.passMs = Math.round(performance.now() - passStart);
  };

  return {
    uniforms,
    stats,
    // Every probe photographed for the current light.
    get settled() {
      return !expecting && queue.length === 0;
    },
    // A capture has been scheduled; not settled until it has run.
    expect() {
      expecting = true;
    },
    // Retake the Hall probe now and return it, then the other rooms one by
    // one, nearest to `from` first. `local` false keeps the single probe.
    capture({ size, local, from }) {
      window.clearTimeout(timer);
      timer = 0;
      queue = [];
      expecting = false;
      passStart = performance.now();
      const target = shoot(PROBES[HALL].position, size);
      hall?.dispose();
      hall = target;
      if (!local) {
        dropAtlas();
        return target;
      }
      stats.probes = 1;
      try {
        // A fresh atlas starts as the Hall everywhere until each room has
        // been photographed; a recapture keeps the last pictures meanwhile.
        const fresh = ensureAtlas(target);
        PROBES.forEach((probe) => {
          if (fresh || probe.index === HALL) store(target, probe.index);
        });
        uniforms.uRoomProbesOn.value = 1;
        setActive(true);
      } catch (error) {
        console.warn("Room probes unavailable; using the Hall probe everywhere.", error);
        dropAtlas();
        return target;
      }
      const distance = (probe) => (from ? Math.hypot(probe.position[0] - from.x, probe.position[2] - from.z) : 0);
      queue = PROBES.filter((probe) => probe.index !== HALL).sort((a, b) => distance(a) - distance(b));
      timer = window.setTimeout(() => step(size), 90);
      return target;
    },
    dispose() {
      window.clearTimeout(timer);
      queue = [];
      hall?.dispose();
      hall = null;
      dropAtlas();
    },
  };
}
