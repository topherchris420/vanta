// Seven box-projected local reflection probes at two times of day.
// scripts/bakeStudioReflections.cjs photographs the lit WebGL scene and
// prefilters the roughness levels once. Walkers need no cubemap renders.
// One logarithmic texture holds the day atlas above the night atlas.
import { ShaderChunk, LinearFilter } from "three";
import reflectionProbes from "../reflectionProbes";
import layoutModel from "../layout";

const { HALL, PORTALS, PROBES } = reflectionProbes;
const { STUDIO } = layoutModel;

const COLUMNS = 4;
const ROWS = 2;
const SIZE = 128;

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
  uv.y += 4.0 * ( ${f(SIZE)} - faceSize );
  vec2 cell = vec2( mod( slice, ${f(COLUMNS)} ), floor( slice / ${f(COLUMNS)} ) );
  uv = (uv / vec2(${f(3*SIZE)}, ${f(4*SIZE)}) + cell) / vec2(${f(COLUMNS)}, ${f(2*ROWS)});
  // Decode before interpolating between lighting states. The common
  // case (fully day or fully night) only needs one sample.
  vec3 result = vec3(0.);
  if (uNight < 1.) result += (1. - uNight) * (exp2(12. * textureLod(uRoomProbes, uv, 0.).rgb) - 1.);
  if (uNight > 0.) result += uNight * (exp2(12. * textureLod(uRoomProbes, uv + vec2(0.,.5), 0.).rgb) - 1.);
  return result / 64.;
}
// Keep the two roughness levels and the doorway blend in short loops
// so shader compilers have fewer lookup functions to inline.
vec3 rpSample( vec3 direction, float roughness, int zone ) {
  float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, ${f(Math.log2(SIZE))} );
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
vec3 rpRooms( vec3 direction, float roughness ) {
  vec3 p = rpWorldPosition();
  int other;
  int zone = rpZoneAt( p.xz );
  float w = rpBlend( p.xz, zone, other );
  vec3 color = vec3( 0. );
  for ( int i = 0; i < 2; i ++ ) {
    int room = i == 0 ? zone : other;
    float weight = i == 0 ? 1. - w : w;
    if ( weight > 0. ) {
      vec3 ray = rpParallax( direction, p, room );
      color += weight * rpSample( envMapRotation * ray, roughness, room );
    }
  }
  return color;
}
vec4 roomRadiance( vec3 reflectVec, float roughness ) {
  if ( uRoomProbesOn < .5 ) return textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
  return vec4( rpRooms( reflectVec, roughness ), 1. );
}
`;

const RADIANCE = "vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );";
const physical = ShaderChunk.envmap_physical_pars_fragment;
if (!physical.includes(RADIANCE)) {
  console.warn("Room probes: three's environment chunk changed; using the neutral environment.");
}

// Replaces #include <envmap_physical_pars_fragment> in a patched material.
export const roomProbeChunk =
  "#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )\n" + helpers + "#endif\n" +
  physical.replace(RADIANCE, "vec4 envMapColor = roomRadiance( reflectVec, roughness );");

export function createRoomProbes(surfaces) {
  const texture = surfaces.linear("room-reflections");
  texture.flipY = false; // captured bottom row first, including the PMREM tiles
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  const uniforms = {
    uRoomProbes: { value: texture },
    uRoomProbesOn: { value: 0 },
  };
  return {
    uniforms,
    update() {
      const valid = texture.image.width === COLUMNS * 3 * SIZE && texture.image.height === ROWS * 8 * SIZE;
      uniforms.uRoomProbesOn.value = valid ? 1 : 0;
    },
    get count() { return uniforms.uRoomProbesOn.value ? PROBES.length : 0; },
  };
}
