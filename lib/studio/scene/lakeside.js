// A continuous horizon across the five windows. The offline range carries
// cloud and terrain radiance. The lights, moon and moving water are drawn
// on the same sky sphere, so their bearings hold when the camera turns.
import { DataTexture, HalfFloatType, LinearFilter, Mesh, RepeatWrapping, ShaderMaterial, SphereGeometry } from "three";
import daylight from "../daylight";

// How much brighter than paper the outdoors is drawn. Straight to the screen
// (the Light tier) the panorama is display white at most. In the
// high-dynamic-range pipeline the daylit sky and lake are several stops above
// the lit interior, as they are to a camera, so the windows glow and the
// meter has a real window to expose against. At night only the moon and the
// shore lamps keep a little of that headroom.
const RADIANCE = { day: 2.35, night: 0.6, lamps: 2.6 };
const radiance = { gain: 1, camera: null };

// The probe and any other camera see the outdoors at its display level, so
// the room's ambient light does not depend on the tier.
export const setSkyRadiance = (hdr, camera = null) => {
  radiance.gain = hdr ? 1 : 0;
  radiance.camera = camera;
};

export function lakeSky(surfaces, shared) {
  // The 4K strip carries fine cloud edges. The HDR image carries atmospheric
  // radiance, including the portion above the strip. Until it arrives, keep
  // the original panorama. Both images use the same azimuth and lake rays.
  const { width, height, file } = daylight.SKY_MAP;
  const skyMap = new DataTexture(new Uint16Array(width * height * 4), width, height);
  skyMap.type = HalfFloatType;
  skyMap.name = file;
  skyMap.wrapS = RepeatWrapping;
  skyMap.minFilter = skyMap.magFilter = LinearFilter;
  const loaded = { value: 0 };
  surfaces.binary(file, (data) => {
    if (data.byteLength !== skyMap.image.data.byteLength) return;
    const pixels = new Uint16Array(data);
    if (pixels.some(bits => bits >= 0x7c00)) return; // negative or non-finite
    skyMap.image.data.set(pixels);
    skyMap.needsUpdate = true;
    loaded.value = 1;
  });
  const material = new ShaderMaterial({
    uniforms: {
      skyMap: { value: skyMap }, uSkyReady: loaded,
      panorama: { value: surfaces.color("alpine-lake", "#b7c9cc", false) },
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
      uniform sampler2D panorama, skyMap;
      uniform float uSkyReady;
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

      // Derivative of smooth value noise, giving two correlated slopes
      // from four wave heights. Filter out waves smaller than a pixel.
      vec2 slope(vec2 p, float footprint) {
        vec2 i = floor(p), f = fract(p);
        vec2 t = f*f*(3.-2.*f);
        float a = hash(i), b = hash(i+vec2(1.,0.));
        float c = hash(i+vec2(0.,1.)), d = hash(i+vec2(1.));
        return 6.*f*(1.-f) * vec2(mix(b-a,d-c,t.y),mix(c-a,d-b,t.x))
             * (1.-smoothstep(.35,1.,footprint));
      }
      vec3 waterNormal(vec2 p, float footprint) {
        vec2 wind = vec2(.17,.07) * uTime;
        vec2 swell = slope(p*1.8-wind, footprint*1.8);
        vec2 chop = slope(p*5.6+wind.yx, footprint*5.6);
        vec2 ripple = slope(p*16.-wind*2., footprint*16.);
        vec2 tilt = .027*swell + .022*chop + .012*ripple;
        return normalize(vec3(-tilt.x, 1., -tilt.y));
      }

      // Angular diameter 0.53 degrees. Area attenuation keeps the disc
      // from turning into a bright square in low-resolution probe captures.
      float solarDisc(float angle, float pixel) {
        const float radius = .00463;
        float width = max(pixel*.5,.0001);
        float area = min(1., radius/width);
        return (1.-smoothstep(radius-width,radius+width,angle))*area*area;
      }

      vec3 daylight(vec3 dir, vec3 photo, float pixel) {
        const vec3 sun = vec3(${daylight.sunDirection.join(",")});
        float angle = length(dir-sun);
        vec3 day = photo + vec3(1.,.58,.22) * (.31*exp(-angle*7.) + 1.6*exp(-angle*45.));
        day += vec3(1.,.78,.45) * mix(1.,12.,uRadiance) * solarDisc(angle,pixel);
        return day * mix(1.,uDayGain,uRadiance);
      }

      vec3 moonlight(vec3 dir, float arc, float value, float land, float pixel, bool water) {
        float height = dir.y;
        vec3 sky = mix(vec3(.006,.014,.058),vec3(.147,.219,.49),exp(-height*6.));
        sky *= .42 + .7 * value;
        if (!water) {
          vec2 cell = vec2(arc,height)*115.;
          float size = max(.055,pixel*53.);
          float star = length(fract(cell)-.5);
          sky += smoothstep(.91,1.,hash(floor(cell))) * (1.-smoothstep(.0,size,star))
               * smoothstep(.06,.23,height) * min(1.,.15/size);
        }
        vec3 moon = normalize(vec3(-.234,.118,-1.));
        float angle = length(dir-moon);
        sky += vec3(.38,.56,.85) * exp(-angle*21.);
        float disc = 1.-smoothstep(.017-pixel*.5,.0195+pixel*.5,angle);
        sky += disc * vec3(3.2,3.55,3.9) * mix(1.,uLampGain,uRadiance);

        // The hills and their lights are drawn along the reflected ray too.
        sky = mix(sky,vec3(.004,.009,.025)+vec3(.085,.145,.29)*value,land);
        float house = floor(arc*175.);
        float bulb = hash(vec2(house,51.));
        float dx = (fract(arc*175.)-.5)/175.;
        float dy = height-.005-hash(vec2(house,38.))*.007;
        float lamps = smoothstep(.76,1.,bulb)*exp(-abs(dx)*1070.-abs(dy)*(water ? 74. : 780.));
        if (water) lamps *= .5;
        sky += lamps * vec3(2.3,1.12,.41) * mix(1.,uLampGain,uRadiance);
        return sky * mix(1.,uNightGain,uRadiance);
      }

      void main() {
        vec3 ray = normalize(bearing);
        float pixel = max(length(dFdx(ray)),length(dFdy(ray)));
        vec3 dir = ray;
        vec2 uv = chart;
        float fresnel = 1.;
        bool water = ray.y < 0.;
        if (water) {
          // Intersect the lake just above the foot of the terrace. Sampling
          // waves here in metres gives the water parallax as the eye moves.
          float distance = (cameraPosition.y+.85)/max(.001,-ray.y);
          vec2 point = cameraPosition.xz + ray.xz*distance;
          float footprint = pixel*distance/max(.001,-ray.y);
          vec3 n = waterNormal(point,footprint);
          dir = reflect(ray,n);
          // Near the horizon each pixel spans many metres. Keep the fine,
          // broken reflection there with low-amplitude angular noise rather
          // than resolving every wave or snapping to a perfect mirror.
          float farWater = smoothstep(.14,.65,footprint);
          vec2 band = vec2(chart.x*630.,ray.y*215.+uTime*.19);
          float rough = (noise(band)-.5) + .48*(noise(band*1.61-uTime*.12)-.5);
          float drift = farWater * rough * smoothstep(0.,.036,-ray.y);
          dir.y = abs(dir.y + .046*drift);
          dir = normalize(dir);
          // Rotate back into panorama space and sample the reflected shore.
          float arc = atan(dir.z,dir.x) + (${daylight.panoramaYaw}) + .007*drift;
          uv = vec2(fract(arc/6.2831853),.5 + asin(min(1.,dir.y))/3.14159265);
          // Schlick Fresnel for air/water (n = 1.333).
          fresnel = .0204 + .9796*pow(1.-clamp(dot(-ray,n),0.,1.),5.);
        }
        // Reflected UV derivatives can span the entire sky at a ripple
        // edge. Base the reflection blur on angular pixel size instead.
        float texels = float(textureSize(panorama,0).x)/6.2831853;
        float lod = log2(max(water ? 2. : 1., pixel*texels));
        // The strip covers the first 67.5 degrees above the lake. Alpha
        // separates land (128) from sky (255), even in the reflection.
        uv.y = clamp((uv.y-.5)*(8./3.),0.,1.);
        vec4 horizon = textureLod(panorama,uv,lod);
        vec3 photo = horizon.rgb;
        float land = clamp((1.-horizon.a)*2.,0.,1.);
        float value = dot(photo,vec3(.2126,.7152,.0722));
        if (uSkyReady > .5 && uNight < 1. && land < 1.) {
          float height = asin(clamp(dir.y, 0., 1.)) / 1.57079633;
          vec3 air = texture2D(skyMap, vec2(uv.x, height)).rgb;
          float blend = mix(.43, 1., smoothstep(.64, .78, height));
          photo = mix(photo, air, (1.-land) * blend);
        }
        vec3 radiance = uNight < 1. ? daylight(dir,photo,pixel) : vec3(0.);
        if (uNight > 0.) {
          radiance = mix(radiance,moonlight(dir,uv.x*6.2831853,value,land,pixel,water),uNight);
        }
        vec3 deep = mix(vec3(.023,.067,.083)*mix(1.,uDayGain,uRadiance),vec3(.008,.022,.048),uNight);
        radiance = mix(deep,radiance,fresnel);
        gl_FragColor = vec4(radiance,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  material.addEventListener("dispose", () => skyMap.dispose());
  const sky = new Mesh(new SphereGeometry(100, 64, 32).scale(-1, 1, 1), material);
  sky.name = "Lake at the north windows";
  sky.rotation.y = daylight.panoramaYaw;
  sky.frustumCulled = false;
  sky.userData.noOcclusion = true;
  sky.onBeforeRender = (_renderer, _scene, camera) => {
    material.uniforms.uRadiance.value = camera === radiance.camera || camera.userData.studioReflection ? radiance.gain : 0;
    sky.position.setFromMatrixPosition(camera.matrixWorld);
    sky.updateMatrixWorld();
  };
  return sky;
}
