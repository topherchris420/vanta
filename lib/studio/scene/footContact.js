// The two shadow maps are cached for the building. A moving person would
// leave a permanent silhouette in them. This one transparent patch follows
// the ankle joints over the boards and rugs instead.
import { Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";

export function addFootContact(group, legs) {
  const feet = legs.map(() => new Vector3());
  const sole = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { feet: { value: feet } },
    vertexShader: `
      varying vec2 ground;
      void main() {
        ground = position.xy * vec2(1., -1.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 feet[2];
      varying vec2 ground;
      float contact(vec3 foot) {
        vec2 delta = (ground-foot.xz-vec2(0.,.055))/vec2(.088,.175);
        return exp(-dot(delta,delta))*(1.-smoothstep(.07,.27,foot.y));
      }
      void main() {
        float body = .34*exp(-dot(ground,ground)*8.);
        float heel = .68*max(contact(feet[0]),contact(feet[1]));
        gl_FragColor = vec4(.004,.002,.001, body+(1.-body)*heel);
      }`,
  });
  const patch = new Mesh(new PlaneGeometry(1.65, 2.2), sole);
  patch.name = "Chrisw foot contact";
  patch.rotation.x = -Math.PI / 2;
  patch.position.y = .017 / group.scale.y;
  patch.userData.noOcclusion = true;
  group.add(patch);
  return () => {
    for (let i = 0; i < feet.length; i++) {
      group.worldToLocal(legs[i][2].getWorldPosition(feet[i]));
    }
  };
}
