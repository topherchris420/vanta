// Four balanced spars carry five enamel forms. Each joint turns about its own
// suspension wire, so the distance between a plate and its hook never changes.
import { ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Path, Shape, Vector3 } from "three";
import hallNotes from "../hallNotes";
import { createKit } from "./kit";

export function hangHallMobile(scene, materials, voices) {
  const crown = new Group();
  crown.name = "Five-note mobile";
  crown.position.set(-0.35, 3.98, -1.62);
  scene.add(crown);
  const swivels = [];
  const plates = [];
  function spar(parent, x, drop, left, right, yaw, rate) {
    const kit = createKit();
    kit.cylinder(materials.brassDull, { radius: 0.009, height: drop, segments: 8 }, [x, -drop / 2, 0]);
    kit.flush(parent);
    const joint = new Group();
    joint.position.set(x, -drop, 0);
    parent.add(joint);
    const rod = createKit();
    rod.tube(materials.brass, [[-left, 0, 0], [-left * 0.48, 0.025, 0], [0, 0, 0], [right * 0.55, -0.025, 0], [right, 0, 0]], { radius: 0.012, segments: 20 });
    rod.sphere(materials.brass, { radius: 0.028, segments: 10 }, [0, 0, 0]);
    rod.flush(joint);
    joint.rotation.y = yaw;
    swivels.push({ joint, yaw, rate });
    return joint;
  }

  const enamel = (color) => new MeshStandardMaterial({ color, roughness: 0.22, metalness: 0.25, emissive: color, emissiveIntensity: 0.16 });
  function plate(parent, x, drop, width, height, tilt, color, form) {
    const kit = createKit();
    kit.cylinder(materials.brass, { radius: 0.008, height: drop, segments: 8 }, [x, -drop / 2, 0]);
    // A ferrule and two beads catch light where each wire meets enamel.
    kit.torus(materials.brass, { radius: .029, tube: .006, segments: 14, tubeSegments: 5 }, [x, -drop + .012, 0]);
    for (const y of [.041, .061]) {
      kit.sphere(materials.brass, { radius: .012, segments: 8 }, [x, -drop + y, 0]);
    }
    const outline = new Shape();
    outline.moveTo(0, 0);
    if (form === "crescent") {
      outline.bezierCurveTo(-0.84, -0.04, -0.87, -1.13, 0.42, -0.86);
      outline.bezierCurveTo(-0.18, -0.74, -0.28, -0.21, 0, 0);
    } else if (form === "reed") {
      outline.bezierCurveTo(0.13, -0.29, 0.43, -0.62, 0.32, -1.08);
      outline.bezierCurveTo(-0.32, -0.66, -0.26, -0.27, 0, 0);
    } else if (form === "sail") {
      outline.quadraticCurveTo(-0.16, -0.46, -0.57, -0.83);
      outline.quadraticCurveTo(-0.05, -0.96, 0.52, -0.64);
      outline.quadraticCurveTo(0.27, -0.23, 0, 0);
    } else {
      outline.bezierCurveTo(0.39, 0.01, 0.62, -0.37, 0.52, -0.68);
      outline.bezierCurveTo(0.40, -1.07, -0.35, -1.11, -0.50, -0.72);
      outline.bezierCurveTo(-0.62, -0.43, -0.37, -0.02, 0, 0);
      if (form === "eye") {
        const eye = new Path();
        eye.absellipse(0.06, -0.53, 0.23, 0.19, 0, Math.PI * 2, true, -0.25);
        outline.holes.push(eye);
      }
    }
    const body = new ExtrudeGeometry(outline, { depth: 0.013, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.019, bevelSegments: 2, curveSegments: 12 });
    kit.flush(parent);
    // The two caps are enamel. The exposed return and bevel are brass.
    const finish = enamel(color);
    const mesh = new Mesh(body, [finish, materials.brass]);
    mesh.position.set(x, -drop, 0);
    mesh.rotation.set(.12, 0, tilt);
    mesh.scale.set(width, height, 1);
    parent.add(mesh);
    body.computeBoundingSphere();
    const voice = voices[plates.length];
    mesh.name = "Mobile · " + voice.note;
    plates.push({ mesh, finish, voice, tilt, length: height * .55, velocity: 0, angle: 0 });
  }

  const top = spar(crown, 0, 0.39, 0.84, 0.72, -0.2, 0.11);
  const west = spar(top, -0.84, 0.23, 0.44, 0.36, 0.48, 0.15);
  const east = spar(top, 0.72, 0.32, 0.54, 0.48, -0.42, 0.09);
  const low = spar(east, 0.48, 0.27, 0.27, 0.32, 0.59, 0.18);
  plate(west, -0.44, 0.09, 0.38, 0.38, -0.48, 0xc65a36, "crescent");
  plate(west, 0.36, 0.16, 0.30, 0.44, 0.24, 0xe1b867, "eye");
  plate(east, -0.54, 0.16, 0.37, 0.48, 0.48, 0x2e766f, "sail");
  plate(low, -0.27, 0.08, 0.27, 0.35, -0.35, 0xf0dbba, "reed");
  plate(low, 0.32, 0.12, 0.25, 0.32, 0.4, 0x465c72, "disc");

  const centre = new Vector3();
  const projectCentre = plate => {
    centre.copy(plate.mesh.geometry.boundingSphere.center);
    return plate.mesh.localToWorld(centre);
  };
  return {
    position(id) {
      const plate = plates.find(p => p.voice.id === id);
      return plate && projectCentre(plate).toArray();
    },
    pick(ray, camera, width, height, pointer) {
      // First take the actual enamel. Then allow a fingertip to hit even
      // the open eye, the crescent or a shape turned edge-on.
      let nearest = Infinity, choice = null;
      for (const plate of plates) {
        plate.mesh.updateWorldMatrix(true, false);
        const hit = ray.intersectObject(plate.mesh, false)[0];
        if (hit && hit.distance < nearest) {
          nearest = hit.distance;
          choice = plate;
        }
      }
      if (choice) return choice.voice.id;
      nearest = 22;
      for (const plate of plates) {
        const p = projectCentre(plate).project(camera);
        if (Math.abs(p.z) > 1) continue;
        const distance = .5 * Math.hypot((p.x - pointer.x) * width, (p.y - pointer.y) * height);
        if (distance < nearest) {
          nearest = distance;
          choice = plate;
        }
      }
      return choice?.voice.id;
    },
    strike(ids) {
      for (const plate of plates) {
        if (ids.has(plate.voice.id)) plate.velocity = plate.tilt > 0 ? -3.4 : 3.4;
      }
    },
    step(time, dt, chord, reduced, night) {
      for (const { joint, yaw, rate } of swivels) joint.rotation.y = yaw + .22 * Math.sin(time * rate);
      for (const plate of plates) {
        hallNotes.advanceSwing(plate, dt, reduced);
        plate.mesh.rotation.z = plate.tilt + plate.angle;
        const lit = chord.has(plate.voice.id);
        plate.finish.emissiveIntensity = lit ? 2.8 : .38 + .19 * night;
      }
    },
  };
}
