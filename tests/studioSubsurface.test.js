const assert = require("node:assert/strict");
const test = require("node:test");
const { ShaderLib, ShaderChunk, Vector3 } = require("three");

const shaderFor = (type) => ({
  vertexShader: ShaderLib[type].vertexShader,
  fragmentShader: ShaderLib[type].fragmentShader,
  uniforms: {},
  defines: {},
});

// Exercise the actual chunk replacement against the locked Three version.
// It must survive the later injection of the studio's shadowed local lights.
async function directShader(shader, foliage) {
  const { scatterSurface } = await import("../lib/studio/scene/subsurface.js");
  const { directChunk } = await import("../lib/studio/scene/localLights.js");
  scatterSurface(shader, foliage);
  const source = shader.fragmentShader.replace("#include <lights_fragment_begin>", directChunk);
  const direct = source.slice(source.indexOf("void RE_Direct_Physical"), source.indexOf("void RE_IndirectDiffuse_Physical"));
  const specular = direct.indexOf("directSpecular += irradiance");
  const scatter = direct.indexOf("irradiance = mix(irradiance, directLight.color");
  const diffuse = direct.indexOf("directDiffuse += irradiance");
  assert.ok(specular >= 0 && specular < scatter && scatter < diffuse);
  assert.ok(direct.slice(scatter, diffuse).includes("scatterWeight"));
  assert.equal(source.split("scatterWeight =").length, 2);
  assert.ok(source.indexOf("scatterWeight =") < source.indexOf("IncidentLight directLight;"));
  assert.ok(source.includes(directChunk));
  assert.ok(!ShaderChunk.lights_physical_pars_fragment.includes("scatterWeight"));
  return source;
}

test("a two-sided blade without a colour map still gets its thickness UVs and backlight", async () => {
  const shader = shaderFor("standard");
  const source = await directShader(shader, true);
  assert.equal(shader.defines.USE_UV, "");
  assert.match(source, /fwidth\(vUv.x\)/);
  assert.match(source, /-dot\(geometryNormal, directLight.direction\)/);
  assert.doesNotMatch(source, /vMapUv|uEyes/);
});

test("portrait diffusion keeps the eyes, curls and moving gaze separate", async () => {
  const { shadePortrait } = await import("../lib/studio/scene/portrait.js");
  const shader = shaderFor("physical");
  const eyes = new Vector3();
  shadePortrait(shader, "chrisw_head", eyes);
  const source = await directShader(shader, false);
  assert.equal(shader.uniforms.uEyes.value, eyes);
  assert.ok(source.slice(0, source.indexOf("scatterWeight =")).includes("float socket ="));
  assert.match(source, /scatterWeight = [^;]+\(1\. - socket\) \* \(1\. - curls\)/);
  assert.match(source, /spread \/= 1\. \+ pow2\(radius\) \/ 3\./);
  assert.doesNotMatch(source, /midrib/);
});
