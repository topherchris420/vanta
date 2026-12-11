// A temporary impression on the oak. The beam uses the Chord Press's own
// curves, so the design a visitor sees on the floor can also be put on paper.
import { AdditiveBlending, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { composePrint, drawInk, PAPER } from "../chordPrint";
import { createScreen } from "./screens";

export function createLightPrint(scene, voices) {
  const { context, texture } = createScreen(512, 512);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  const material = new MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, blending: AdditiveBlending,
  });
  const beam = new Mesh(new PlaneGeometry(3.2, 3.2), material);
  beam.name = "Hall light print";
  beam.position.set(0, .003, 2.81);
  beam.rotation.x = -Math.PI / 2;
  beam.userData.noProbe = true;
  beam.visible = false;
  scene.add(beam);

  const pigments = ["#ff8b54", "#ffca68", "#68f5cb", "#fff0bf", "#9fceff"];
  let level = 0;
  let target = 0;
  return {
    expose(ids) {
      const study = composePrint(voices, ids);
      target = study.strokes.length ? 1 : 0;
      if (!target) return;
      context.clearRect(0, 0, 512, 512);
      context.save();
      context.translate(256, 256);
      context.scale(.65, .65);
      context.translate(-PAPER.width / 2, -487);
      for (const [i, stroke] of study.strokes.entries()) {
        stroke.ink = pigments[voices.indexOf(study.voices[i])];
        context.shadowBlur = 6;
        context.shadowColor = stroke.ink;
        drawInk(context, { strokes: [stroke] }, 0, 1);
      }
      context.restore();
      texture.needsUpdate = true;
      level = 0;
    },
    step(dt, reduced) {
      level = reduced ? target : level + (target - level) * (1 - Math.exp(-dt * (target ? 14 : 4)));
      material.opacity = level * .54;
      beam.visible = level > .004;
    },
  };
}
