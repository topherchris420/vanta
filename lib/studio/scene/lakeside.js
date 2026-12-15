// A continuous horizon across the five windows. Use the actual panorama for
// the clouds and distant hills. The lights, moon and moving water are drawn
// on the same sky sphere, so their bearings hold when the camera turns.
import { Mesh, ShaderMaterial, SphereGeometry } from "three";
import daylight from "../daylight";

// How much brighter than paper the outdoors is drawn. Straight to the screen
// (the Light tier) the panorama is display white at most. In the
// high-dynamic-range pipeline the daylit sky and lake are several stops above
// the lit interior, as they are to a camera, so the windows glow and the
// meter has a real window to expose against. At night only the moon and the
// shore lamps keep a little of that headroom.
const RADIANCE = { day: 3.5, night: 0.6, lamps: 2.6 };
const radiance = { gain: 1, camera: null };

// The probe and any other camera see the outdoors at its display level, so
// the room's ambient light does not depend on the tier.
export const setSkyRadiance = (hdr, camera = null) => {
  radiance.gain = hdr ? 1 : 0;
  radiance.camera = camera;
};

export function lakeSky(surfaces, shared) {
  const material = new ShaderMaterial({
    uniforms: {
      panorama: { value: surfaces.color("lakes-dusk", "#b7c9cc", false) },
      uTime: shared.uTime, uNight: shared.uNight,
      uRadiance: { value: 0 },
      uDayGain: { value: RADIANCE.day }, uNightGain: { value: RADIANCE.night },
      uLampGain: { value: RADIANCE.lamps },
    },
    depthWrite: false,
    vertexShader: `
      varying vec3 bearing;
      varying vec2 chart;
      void main() {
        chart = uv;
        bearing = mat3(modelMatrix) * position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D panorama;
      uniform float uNight;
      uniform float uTime;
      uniform float uRadiance;
      uniform float uDayGain;
      uniform float uNightGain;
      uniform float uLampGain;
      varying vec3 bearing;
      varying vec2 chart;

      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 f = fract(p);
        vec2 i = floor(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x),
                   mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.)), f.x), f.y);
      }

      void main() {
        vec3 ray = normalize(bearing);
        vec3 photo = texture2D(panorama, chart).rgb;
        // Equirectangular coordinates wrap at the panorama's join.
        float arc = chart.x * 6.2831853;
        float height = ray.y;
        float haze = exp(-abs(height)*6.);
        float value = dot(photo, vec3(.2126,.7152,.0722));
        float cloud = smoothstep(.06,.24,height);
        vec3 day = photo * mix(vec3(1.65,.99,.62),vec3(.68,.96,1.32),cloud);
        // The north glass is just off the sun. A low amber band separates
        // the hills from the cooler upper sky without washing out the lake.
        day += vec3(.38,.115,.024) * exp(-abs(height-.072)*12.);
        vec3 sky = mix(vec3(.006,.014,.058),vec3(.147,.219,.49),haze);
        sky *= .42 + .7 * value;
        // Stars have a constant direction and are softened over one pixel.
        vec2 cell = vec2(arc,height)*vec2(115.,115.);
        vec2 index = floor(cell);
        float size = max(.055, fwidth(cell.y)*.46);
        float star = length(fract(cell)-.5);
        sky += smoothstep(.91,1.,hash(index)) * (1.-smoothstep(.0,size,star))
             * smoothstep(.06,.23,height) * min(1.,.15/size);
        vec3 moon = normalize(vec3(-.234,.118,-1.));
        float separation = length(ray-moon);
        float halo = exp(-separation*21.);
        sky += vec3(.38,.56,.85) * halo;
        float disc = 1.-smoothstep(.017,.0195,separation);
        sky += disc * vec3(3.2,3.55,3.9) * mix(1.,uLampGain,uRadiance);

        // Layered silhouettes and small lamps across the water. Evaluate the
        // same row of lights in reflection, displaced by short wind waves.
        float ripple = 0.;
        if (height < .0) {
          ripple = noise(vec2(arc*125.,height*455.+uTime*.8))-.5;
          ripple += .44*(noise(vec2(arc*243.+uTime*.34,height*709.))-.5);
        }
        float shore = arc + ripple*.024;
        float ridge = .025 + .045*noise(vec2(arc*8., 7.))
                    + .022*noise(vec2(arc*26., 19.)) + .007*noise(vec2(arc*100.,3.));
        float land = 1.-smoothstep(ridge-.003,ridge+.002,height);
        sky = mix(sky,vec3(.009,.018,.053)+vec3(.013,.027,.045)*value,land);
        float bank = .013+.021*noise(vec2(arc*13.,1.))+.005*noise(vec2(arc*236.,6.));
        sky = mix(sky,vec3(.005,.009,.023),1.-smoothstep(bank-.002,bank+.002,height));

        float house = floor(shore*175.);
        float bulb = hash(vec2(house,51.));
        float dx = (fract(shore*175.)-.5)/175.;
        float dy = abs(height)-.007-bulb*.004;
        float lamps = smoothstep(.62,.98,bulb)*exp(-abs(dx)*1070.-abs(dy)*(height < 0. ? 68. : 780.));
        if (height < 0.) {
          float lightPath = abs(ray.x-moon.x+ripple*.13);
          float silver = exp(-lightPath*38.) * smoothstep(-.03,.64,ripple);
          sky = vec3(.018,.043,.096) * (.75+ripple*.7+haze*.5)
              + vec3(.23,.38,.62) * silver;
          day = mix(vec3(.036,.126,.168), vec3(.56,.37,.22), haze)
              * (.79+ripple*.44);
        }
        sky += lamps * vec3(2.3,1.12,.41) * mix(1.,uLampGain,uRadiance);
        vec3 radiance = mix(day*mix(1.,uDayGain,uRadiance), sky*mix(1.,uNightGain,uRadiance), uNight);
        gl_FragColor = vec4(radiance,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new Mesh(new SphereGeometry(100, 64, 32).scale(-1, 1, 1), material);
  sky.name = "Lake at the north windows";
  sky.rotation.y = daylight.panoramaYaw;
  sky.frustumCulled = false;
  sky.userData.noOcclusion = true;
  sky.onBeforeRender = (_renderer, _scene, camera) => {
    material.uniforms.uRadiance.value = camera === radiance.camera ? radiance.gain : 0;
    sky.position.setFromMatrixPosition(camera.matrixWorld);
    sky.updateMatrixWorld();
  };
  return sky;
}
