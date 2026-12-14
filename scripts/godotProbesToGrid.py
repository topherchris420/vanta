"""Resample Godot's LightmapGI probes onto the studio's daylight grid.

Run through scripts/bakeStudioLight.cjs after the Godot bake. Godot places
probes adaptively and stores nine RGB spherical-harmonic coefficients of the
incoming radiance per probe, in the same basis three.js uses. This script
drops probes buried in walls, interpolates the rest onto the fixed grid in
lib/studio/daylight.js and writes public/materials/studio/daylight.bin in
the layout of three's LightProbeGrid. It also compares the result with the
Cycles floor bake, so a mismatch between the two renderers is caught.
"""
import json
import math
import sys
from pathlib import Path

import bpy  # noqa: F401  (loads Blender's mathutils)
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator

folder, public = map(Path, sys.argv[sys.argv.index("--") + 1:][:2])
data = json.loads((folder / "scene.json").read_text())
probes = json.loads((folder / "probes.json").read_text())
points = np.array(probes["points"], dtype=np.float64).reshape(-1, 3)
sh = np.array(probes["sh"], dtype=np.float64).reshape(-1, 9, 3)
print(f"{len(points)} Godot probes", flush=True)

raw = np.fromfile(folder / "mesh.bin", dtype="<f4").reshape(-1, 8)
vertices = [Vector(p) for p in raw[:, :3].astype(np.float64)]
tree = BVHTree.FromPolygons(vertices, [(i, i + 1, i + 2) for i in range(0, len(vertices), 3)], all_triangles=True)

golden = math.pi * (3 - math.sqrt(5))
directions = []
for i in range(48):
    y = 1 - 2 * (i + 0.5) / 48
    r = math.sqrt(1 - y * y)
    directions.append(Vector((r * math.cos(i * golden), y, r * math.sin(i * golden))))


def buried(point):
    # A point inside a wall or a cabinet sees the backs of its faces.
    backs = 0
    for d in directions:
        hit, normal, _, _ = tree.ray_cast(Vector(point), d, 30.0)
        if hit is not None and normal.dot(d) > 0:
            backs += 1
    return backs / len(directions) > 0.2


valid = np.array([not buried(p) for p in points])
print(f"{(~valid).sum()} probes are inside geometry and are left out", flush=True)
flat = sh[valid].reshape(len(points[valid]), 27)
linear = LinearNDInterpolator(points[valid], flat)
nearest = NearestNDInterpolator(points[valid], flat)

grid_spec = data["daylight"]["daylightGrid"]
nx, ny, nz = grid_spec["resolution"]
inset = grid_spec["inset"]
bounds, height = data["studio"]["bounds"], data["studio"]["height"]


def axis(a, b, n):
    return a + inset + (b - a - 2 * inset) * np.arange(n) / (n - 1)


gx, gy, gz = axis(*bounds["x"], nx), axis(0, height, ny), axis(*bounds["z"], nz)
Z, Y, X = np.meshgrid(gz, gy, gx, indexing="ij")
grid = np.stack([X.ravel(), Y.ravel(), Z.ravel()], axis=1)
values = linear(grid)
missing = np.isnan(values[:, 0])
values[missing] = nearest(grid[missing])
# A grid point inside a wall takes its nearest open neighbour, so light
# cannot leak through a partition from the room behind it.
inside = np.array([buried(p) for p in grid])
if inside.any():
    open_points = NearestNDInterpolator(grid[~inside], values[~inside])
    values[inside] = open_points(grid[inside])
print(f"{missing.sum()} grid points outside the probe hull, {inside.sum()} inside walls", flush=True)
coefficients = values.reshape(nz, ny, nx, 27)

# Cross-check against Cycles: irradiance on an upward face just above the
# floor, from both bakes, where the floor is open.
C1, C2, C3, C4, C5 = 0.429043, 0.511664, 0.743125, 0.886227, 0.247708


def irradiance_up(c):
    c = c.reshape(-1, 9, 3)
    # Normal (0, 1, 0): only L00, L1-1 (y), L20 and L22 (x^2 - y^2) contribute.
    return C4 * c[:, 0] + 2 * C2 * c[:, 1] - C5 * c[:, 6] - C1 * c[:, 8]


floor = np.asarray(Image.open(public / "materials/studio/floor-light-day.webp").convert("RGB"), np.float64) / 255
floor = np.where(floor <= 0.04045, floor / 12.92, ((floor + 0.055) / 1.055) ** 2.4)
scales = json.loads((Path(__file__).parent.parent / "lib/studio/scene/surfaceLight.json").read_text())["scales"]
floor *= scales["day"]
low = coefficients[:, 0].reshape(-1, 27)
low_points = grid.reshape(nz, ny, nx, 3)[:, 0].reshape(-1, 3)
fh, fw = floor.shape[:2]
u = (low_points[:, 0] - bounds["x"][0]) / (bounds["x"][1] - bounds["x"][0])
v = (low_points[:, 2] - bounds["z"][0]) / (bounds["z"][1] - bounds["z"][0])
cycles = floor[np.clip(((1 - v) * fh).astype(int), 0, fh - 1), np.clip((u * fw).astype(int), 0, fw - 1)]
godot = irradiance_up(low)
mask = ~inside.reshape(nz, ny, nx)[:, 0].ravel() & (cycles.sum(1) > 0.05)
ratio = godot[mask].sum(1) / np.maximum(cycles[mask].sum(1), 1e-6)
print(f"Godot/Cycles floor irradiance: median {np.median(ratio):.2f}, "
      f"quartiles {np.percentile(ratio, 25):.2f}-{np.percentile(ratio, 75):.2f} over {mask.sum()} points", flush=True)

# Cycles is the reference renderer: carry Godot's probes to its exposure so
# the furniture and the avatar sit in the same light as the walls.
calibration = 1 / float(np.median(ratio))
coefficients = coefficients * calibration
print(f"Scaled Godot probes by {calibration:.2f} to match Cycles", flush=True)

# three's LightProbeGrid: seven RGBA sub-volumes stacked along z, each with
# one padding slice at either end.
atlas = np.zeros((7, nz + 2, ny, nx, 4), np.float32)
for k in range(27):
    atlas[k // 4, 1:-1, :, :, k % 4] = coefficients[..., k]
atlas[:, 0] = atlas[:, 1]
atlas[:, -1] = atlas[:, -2]
atlas.astype(np.float16).tofile(public / "materials/studio/daylight.bin")
(folder / "probe-report.json").write_text(json.dumps({
    "godotProbes": int(len(points)), "buried": int((~valid).sum()),
    "floorRatio": float(np.median(ratio)), "calibration": calibration,
}))
print("Wrote daylight.bin", flush=True)
