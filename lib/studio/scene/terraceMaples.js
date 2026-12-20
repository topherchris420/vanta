// Open branch fans leave glimpses of the far shore between the near leaves.
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { lathe } from "./furniture";
import { createKit } from "./kit";
import { createRandom } from "./textures";

export function plantTerraceMaples(scene, materials, mobile = false) {
  const kit = createKit();
  const bark = new MeshStandardMaterial({ color: 0x634237, roughness: 0.93 });
  const glaze = new MeshStandardMaterial({ color: 0x52625c, roughness: 0.38 });
  const positions = [], colors = [], indices = [], uv = [];
  const palette = [0x80512d, 0xb26d32, 0xdb8e3b, 0x85904c, 0x58643a, 0xd7ab58].map(c => new Color(c));

  function tree(x, z, scale, seed, windswept = false) {
    const random = createRandom(seed);
    const world = (point) => [x + scale * point.x, scale * point.y, z + scale * point.z];
    if (!windswept) kit.add(glaze, lathe([[0.01, 0], [0.28, 0], [0.39, 0.13], [0.47, 0.46], [0.48, 0.52], [0.445, 0.52], [0.43, 0.475]]),
      [x, -0.025, z], null, [scale, scale, scale]);
    if (!windswept) kit.cylinder(bark, { radius: 0.44 * scale, height: 0.02, segments: 32 }, [x, 0.45 * scale, z]);

    // A pointed central blade, two pairs of shorter ones and a pair
    // turning back towards the petiole. The fold follows each rib.
    const rim = [];
    for (let j = -3; j <= 3; j++) {
      const theta = j * .64, reach = 1.08 - .067*j*j;
      for (const [angle, radius] of [[-.32,.23],[-.16,.64],[0,1],[.155,.62]]) {
        rim.push([Math.sin(theta+angle)*radius*reach, Math.cos(theta+angle)*radius*reach, angle]);
      }
    }
    function leaf(point, angle) {
      const base = positions.length / 3;
      const size = (.043 + random() * .049);
      const lean = 0.25 + random() * 1.1;
      const tint = palette[Math.floor(random() * (windswept ? 3 : palette.length))];
      positions.push(...world(point));
      uv.push(.5, 0);
      colors.push(tint.r, tint.g, tint.b);
      for (const [u,v,fold] of rim) {
        const across = size * u, along = size * v;
        const dx = across * Math.cos(angle) - along * Math.cos(lean) * Math.sin(angle);
        const dz = across * Math.sin(angle) + along * Math.cos(lean) * Math.cos(angle);
        positions.push(...world(new Vector3(point.x + dx, point.y - along * Math.sin(lean) - Math.abs(across)*.24 + Math.abs(fold)*size*.27 + size*.19*v*v, point.z + dz)));
        uv.push(.5 + u*.5, Math.max(0,v));
        const light = .51 + Math.hypot(u,v)*.73 + .08*Math.cos(18*fold);
        colors.push(tint.r * light, tint.g * light, tint.b * light);
      }
      for (let i = 0; i < rim.length; i++) indices.push(base, base + 1 + i, base + 1 + (i + 1) % rim.length);
    }

    function branch(start, yaw, length, rise, radius, depth) {
      const end = start.clone().add(new Vector3(Math.cos(yaw) * length, rise, Math.sin(yaw) * length));
      const mid = start.clone().lerp(end, 0.5);
      mid.y += 0.13 * length;
      mid.x += .18 * length * Math.sin(yaw * 2.4);
      mid.z -= .17 * length * Math.cos(yaw * 3.2);
      kit.tube(bark, [world(start), world(mid), world(end)], { radius: radius * scale, segments: 4, radial: 5 });
      if (depth > 0) {
        branch(end, yaw - 0.45 - random() * 0.65, length * 0.72, rise * (0.20 + random() * 0.75), radius * 0.57, depth - 1);
        branch(end, yaw + 0.47 + random() * 0.65, length * 0.64, rise * (0.3 + random() * 0.78), radius * 0.54, depth - 1);
      }
      if (depth <= 2) {
        const count = mobile ? 5 : 8;
        for (let k = 0; k < count; k++) {
          const t = (k + 1) / count;
          const point = t < .5 ? start.clone().lerp(mid,t*2) : mid.clone().lerp(end,t*2-1);
          const angle = yaw + (k % 2 ? 1 : -1) * (0.65 + random() * 0.9);
          leaf(point, angle);
        }
      }
    }

    if (windswept) {
      // This tree grows out of the long planter. Leave the sightline
      // between the lowest spray and the reflected sun open.
      const fork = new Vector3(.13, 1.88, -.06);
      const tip = new Vector3(.46, 2.71, -.15);
      kit.tube(bark, [[0,.30,0], [-.03,.94,-.08], [.14,1.5,-.09], fork.toArray()].map(p =>
        world(new Vector3(...p))), { radius: .046, segments: 9, radial: 8 });
      kit.tube(bark, [world(fork), world(new Vector3(.29,2.37,-.17)), world(tip)],
        { radius: .025, segments: 7, radial: 6 });
      branch(fork,-.45,.49,.14,.019,3);
      branch(fork,2.53,.56,.12,.02,3);
      branch(tip,.24,.61,-.11,.021,3);
      branch(tip,-1.5,.52,.03,.018,3);
      return;
    }
    const foot = new Vector3(0, 0.46, 0);
    const crook = new Vector3(-0.13, 1.12, 0.08);
    const leader = new Vector3(0.07, 2.28, -0.04);
    kit.tube(bark, [world(foot), world(new Vector3(-0.04, 0.86, 0.08)), world(crook),
      world(new Vector3(-.12, 1.17, .078))], { radius: 0.052 * scale, segments: 8, radial: 9 });
    // Two lower sprays soften the gap beneath the main canopy.
    branch(new Vector3(-.095, 1.29, .058), -2.67, .49, .27, .019, 3);
    branch(new Vector3(-.052, 1.55, .032), 2.39, .54, .22, .016, 3);
    kit.tube(bark, [world(crook), world(crook.clone().lerp(leader, 0.5)), world(leader)], { radius: 0.035 * scale, segments: 5 });
    for (let i = 0; i < 7; i++) {
      const fraction = i / 6;
      const origin = crook.clone().lerp(leader, fraction);
      const reach = 0.68 - 0.34 * fraction + 0.18 * random();
      branch(origin, i * 2.4, reach, 0.42 + random() * 0.46, 0.026 - 0.012 * fraction, 4);
    }
  }

  // Fountain grass at the ends of the rail. Keep all the blades in the
  // existing two-sided canopy draw. The roots share each tuft's lean, but
  // the longer, outer blades turn over under their own weight.
  function grasses(x, z, seed) {
    const random = createRandom(seed);
    const straw = new Color(0xdab36b);
    const sage = new Color(0x52643b);
    kit.box(materials.stoneware, [1.28, .37, .44], [x, .155, z], null, { bevel: .024 });
    kit.box(bark, [1.18, .018, .34], [x, .334, z]);
    for (let tuft = 0; tuft < 7; tuft++) {
      const root = x + (tuft - 3) * .17;
      const height = .46 + .22 * random();
      for (let j = 0; j < (mobile ? 39 : 64); j++) {
        const plume = j % 11 === 0;
        const angle = j * 2.4 + random() * .2;
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const bend = plume ? random() * .3 : Math.sqrt(random());
        const length = height * (plume ? 1.18 : .62 + .49 * random());
        const tint = sage.clone().lerp(straw, plume ? .9 : .48 * random());
        const base = positions.length / 3;
        for (let k = 0; k <= 5; k++) {
          const t = k / 5;
          const reach = .09 * bend + length * bend * t * t * .85;
          const y = .34 + length * t * (1 - .77 * bend * bend * t);
          const half = plume ? (k === 4 ? .014 : .002) : .01 * (1 - .96*t);
          const light = .23 + (plume ? 1.1 : .85) * t;
          for (const sign of [-1, 1]) {
            positions.push(root + dx*reach + dz*half*sign + .07*t*t, y, z + dz*reach - dx*half*sign);
            colors.push(tint.r * light, tint.g * light, tint.b * light);
            uv.push((1+sign)*.5, t);
          }
          const i = base + 2*k;
          if (k) indices.push(i-2, i-1, i, i, i-1, i+1);
        }
      }
    }
  }

  grasses(-1.58, -11.71, 543);
  grasses(2.13, -12.05, 41);
  tree(-1.41, -11.74, 1, 548, true);
  tree(-11.74, -5.83, 1.06, 191);
  tree(3.26, -11.55, 1.08, 427);
  kit.flush(scene);
  const canopy = new BufferGeometry();
  canopy.setAttribute("position", new Float32BufferAttribute(positions, 3));
  canopy.setAttribute("color", new Float32BufferAttribute(colors, 3));
  canopy.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  canopy.setIndex(indices);
  canopy.computeVertexNormals();
  const leaves = new Mesh(canopy, new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.86 }));
  leaves.material.userData.foliage = true;
  leaves.name = "Terrace maple leaves";
  leaves.castShadow = leaves.receiveShadow = true;
  scene.add(leaves);
}
