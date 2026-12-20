// The mobile, the clockwork behind the Archive and the two side panels
// read the same five voices, even with the audio context switched off.
import { Color, Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { coverGlass } from "./kit";

// A brass dial fitted to the walnut between the two north windows. Keep the
// centre open: the Archive itself and its gimbals are in front of this dial.
function fitDial(kit, m) {
  const dial = kit.at([0, 1.83, -8.84]);
  for (const radius of [0.94, 1.11, 1.16]) {
    dial.torus(m.brass, { radius, tube: 0.012, segments: 128, tubeSegments: 6 }, [0, 0, 0]);
  }
  for (let i = 0; i < 72; i++) {
    const angle = i * Math.PI / 36;
    const major = i % 6 === 0;
    const radius = major ? 1.02 : 1.066;
    const position = [radius * Math.sin(angle), radius * Math.cos(angle), .008];
    dial.box(major ? m.brass : m.brassDull, [.013, major ? .14 : .065, .015], position, [0, 0, -angle], { bevel: 0 });
    if (major) dial.sphere(m.bulb, { radius: .016, segments: 8 }, [position[0], position[1], .025]);
  }
}

// A pair of light boxes. The five standing waves are drawn in one pass per
// visible panel. Their spacing comes from the pitches, their colours from
// the enamel. Use screen derivatives to keep the lines legible at a slant.
const fragmentShader = `
  varying vec2 st;
  uniform float uTime, uNight, handedness;
  uniform vec3 pigment[5];
  uniform float pitch[5], gain[5];

  void main() {
    vec2 p = (st - .5) * 2.;
    // The east panel winds the same traces around a centre. Integral
    // harmonics keep the petal tips continuous across the polar seam.
    vec2 polar = vec2(1.65 * p.x, p.y);
    float radius = length(polar);
    float angle = atan(polar.y, polar.x + .00001);

    float falloff = 1. - smoothstep(.84, 1., abs(p.x));
    vec3 light = vec3(0.);
    for (int i = 0; i < 5; ++i) {
      float phase = float(i) * 1.21 + .18 * sin(.38 * uTime + float(i));
      float wave = sin(pitch[i] * p.x * 4.2 + phase);
      float envelope = .37 + .25 * cos(p.x * 3.14);
      float y = wave * envelope * (1. + .22 * gain[i]);
      float d = abs(p.y - y);
      if (handedness > 0.) {
        float lobes = floor(pitch[i] * 3. + .5);
        float bloom = .475 + .052 * float(i) + .14 * sin(lobes * angle + phase);
        bloom += (.055 + .115 * gain[i]) * cos(2. * lobes * angle - phase);
        d = abs(radius - bloom);
      }
      float pixel = max(fwidth(d), .002);
      float wire = 1. - smoothstep(.009, .009 + pixel, d);
      float glow = .18 * exp(-13. * d) + .031 * exp(-4. * d);
      light += pigment[i] * (wire * min(1., .047 / pixel) + glow) *
               (.29 + .10 * uNight + 2.35 * gain[i]);
    }
    vec3 ground = mix(vec3(.021,.031,.029), vec3(.004,.009,.016), uNight);
    ground *= .45 + .55 * (1. - dot(p, p) * .45);
    gl_FragColor = vec4(ground + light * falloff, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function fitResonancePanels({ kit, m, scene }, shared, voices) {
  fitDial(kit, m);
  const gain = new Float32Array(voices.length);
  const pitch = voices.map(voice => voice.frequency / voices[0].frequency);
  const pigment = [0xef935c, 0xfac26a, 0x74efcb, 0xffebbb, 0x96c6ff].map(hex => new Color(hex));
  for (const side of [-1, 1]) {
    const yaw = -side * Math.PI / 2;
    const frame = kit.at([3.38 * side, 1.95, -6.24], yaw);
    frame.box(m.darkWood, [3.64, 1.97, .065], [0, 0, .046]);
    frame.box(m.brass, [3.56, 1.89, .012], [0, 0, .084]);
    frame.box(m.steel, [3.52, 1.85, .018], [0, 0, .099]);
    for (const edge of [-1, 1]) {
      frame.box(m.brassDull, [3.64, .024, .12], [0, edge * .97, .06]);
      frame.box(m.brassDull, [.024, 1.92, .12], [edge * 1.81, 0, .06]);
      frame.box(m.led, [3.44, .006, .01], [0, edge * .88, .113]);
    }
    const screen = new Mesh(new PlaneGeometry(3.44, 1.74), new ShaderMaterial({
      uniforms: {
        uTime: shared.uTime, uNight: shared.uNight, handedness: { value: side },
        pitch: { value: pitch }, gain: { value: gain }, pigment: { value: pigment },
      },
      vertexShader: `
        varying vec2 st;
        void main() {
          st = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader,
    }));
    screen.name = side < 0 ? "Five voices · west" : "Five voices · east";
    screen.position.set(...frame.place([0, 0, .11]));
    screen.rotation.y = yaw;
    coverGlass(screen, m.screenGlass);
    scene.add(screen);
  }
  return (dt, sounding, reduced) => {
    const blend = reduced ? 1 : 1 - Math.exp(-dt * 7);
    voices.forEach(({ id }, i) => {
      gain[i] += (Number(sounding.has(id)) - gain[i]) * blend;
    });
  };
}
