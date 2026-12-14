"""Path-trace the studio's indirect light in Blender Cycles.

Run through scripts/bakeStudioLight.cjs, which exports the scene from the
browser first. Writes two lightmap atlases for the shell (walls, ceiling,
worktops: the surface-contact chart layout) and two for the floor (a plan
projection over the studio bounds):

  *-day   sky light, direct and bounced, plus the sun's bounce. The direct
          sun stays real-time, with its shadow map.
  *-lamp  the bounce of every practical lamp and glowing surface. Their
          direct light stays real-time.

Values are irradiance in the renderer's units, divided by the scale in
surfaceLight.json and stored with the sRGB curve so dark corners keep detail.
"""
import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from PIL import Image
from scipy import ndimage

args = sys.argv[sys.argv.index("--") + 1:]
folder, public = Path(args[0]), Path(args[1])
samples = int(args[2]) if len(args) > 2 else 256
scene_data = json.loads((folder / "scene.json").read_text())
raw = np.fromfile(folder / "mesh.bin", dtype="<f4").reshape(-1, 8)
FLOOR_SIZE = (1024, 922)


def to_blender(v):
    # three.js is Y-up; Blender is Z-up.
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], axis=1)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
cycles = scene.cycles
cycles.device = "CPU"
cycles.samples = samples
cycles.use_denoising = False
cycles.max_bounces = 6
cycles.diffuse_bounces = 4
cycles.glossy_bounces = 2
cycles.transmission_bounces = 0
cycles.transparent_max_bounces = 0
cycles.sample_clamp_indirect = 12
cycles.use_light_tree = True
scene.render.bake.margin = 0
scene.render.threads_mode = "AUTO"

# ------------------------------------------------------------- materials
materials = []
for index, spec in enumerate(scene_data["materials"]):
    material = bpy.data.materials.new(f"m{index}:{spec['name']}")
    material.use_nodes = True
    bsdf = material.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*[min(c, 0.92) for c in spec["albedo"]], 1)
    bsdf.inputs["Roughness"].default_value = max(spec["roughness"], 0.3)
    bsdf.inputs["Metallic"].default_value = spec["metalness"]
    bsdf.inputs["Emission Color"].default_value = (*spec["emission"], 1)
    bsdf.inputs["Emission Strength"].default_value = 0.0
    material["glow"] = max(spec["emission"]) > 0.001
    materials.append(material)

atlas_size = scene_data["charts"]["size"]
shell_image = bpy.data.images.new("shell", atlas_size, atlas_size, float_buffer=True, alpha=True)
floor_image = bpy.data.images.new("floor", *FLOOR_SIZE, float_buffer=True, alpha=True)
spare_image = bpy.data.images.new("spare", 8, 8, float_buffer=True)


def with_target(material, image):
    copy = material.copy()
    node = copy.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    copy.node_tree.nodes.active = node
    return copy


# ---------------------------------------------------------------- meshes
def add_object(name, points, normals, uvs, material_list, face_materials):
    count = len(points) // 3
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", points.ravel())
    mesh.loops.add(len(points))
    mesh.loops.foreach_set("vertex_index", np.arange(len(points), dtype=np.int32))
    mesh.polygons.add(count)
    mesh.polygons.foreach_set("loop_start", np.arange(0, len(points), 3, dtype=np.int32))
    mesh.polygons.foreach_set("use_smooth", np.ones(count, dtype=bool))
    for material in material_list:
        mesh.materials.append(material)
    mesh.polygons.foreach_set("material_index", face_materials.astype(np.int32))
    if uvs is not None:
        layer = mesh.uv_layers.new(name="bake")
        layer.data.foreach_set("uv", uvs.ravel())
    mesh.update(calc_edges=False)
    mesh.normals_split_custom_set(normals.tolist())
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return obj


receivers = []
offset = 0
for index, record in enumerate(scene_data["meshes"]):
    data = raw[offset:offset + record["vertices"]]
    offset += record["vertices"]
    material = materials[record["material"]]
    points, normals, uvs = to_blender(data[:, :3]), to_blender(data[:, 3:6]), data[:, 6:8]
    charted = scene_data["materials"][record["material"]]["contact"]
    if charted:
        # Triangles fully inside a chart receive the bake; the rest only occlude.
        tri_uv = uvs.reshape(-1, 3, 2)
        inside = (tri_uv.min(axis=(1, 2)) > 2.5 / atlas_size).repeat(3)
        target = with_target(material, shell_image)
        spare = with_target(material, spare_image)
        faces = np.where(inside[::3], 0, 1)
        uv = np.where(inside[:, None], uvs, 0.5)
        receivers.append(add_object(f"r{index}", points, normals, uv, [target, spare], faces))
    else:
        add_object(f"o{index}", points, normals, None, [material], np.zeros(len(points) // 3))

# The floor and rugs share one plan projection, baked on a sheet just above
# the rugs so that neither shades the other.
bounds = scene_data["studio"]["bounds"]
(x0, x1), (z0, z1) = bounds["x"], bounds["z"]
floor_height = 0.05
floor_mesh = bpy.data.meshes.new("floor sheet")
corners = [(x0, -z0, floor_height), (x1, -z0, floor_height), (x1, -z1, floor_height), (x0, -z1, floor_height)]
floor_mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
uv = floor_mesh.uv_layers.new(name="bake")
for loop, (u, v) in zip(floor_mesh.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
    uv.data[loop.index].uv = (u, v)
floor_material = bpy.data.materials.new("floor sheet")
floor_material.use_nodes = True
floor_material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.3, 0.2, 0.12, 1)
floor_mesh.materials.append(with_target(floor_material, floor_image))
floor_sheet = bpy.data.objects.new("floor sheet", floor_mesh)
scene.collection.objects.link(floor_sheet)
for attribute in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_shadow", "visible_volume_scatter"):
    setattr(floor_sheet, attribute, False)

# ---------------------------------------------------------------- lights
daylight = scene_data["daylight"]
lamps, suns = [], []
for spec in scene_data["lights"]:
    if spec["intensity"] <= 0:
        continue
    position = to_blender(np.array([spec["position"]]))[0]
    if spec["type"] == "DirectionalLight":
        light = bpy.data.lights.new("sun", "SUN")
        light.energy = spec["intensity"]
        light.angle = math.radians(0.6)
    elif spec["type"] == "SpotLight":
        light = bpy.data.lights.new("spot", "SPOT")
        light.energy = 4 * math.pi * spec["intensity"]
        light.spot_size = min(2 * spec["angle"], math.pi)
        light.spot_blend = spec["penumbra"]
        light.shadow_soft_size = 0.06
    else:
        light = bpy.data.lights.new("point", "POINT")
        light.energy = 4 * math.pi * spec["intensity"]
        light.shadow_soft_size = 0.05
    light.color = spec["color"]
    obj = bpy.data.objects.new(light.name, light)
    obj.location = position
    if spec["target"]:
        direction = to_blender(np.array([spec["target"]]))[0] - position
        from mathutils import Vector
        obj.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    obj["energy"] = light.energy
    scene.collection.objects.link(obj)
    (suns if spec["type"] == "DirectionalLight" else lamps).append(obj)

# ------------------------------------------------------------------ sky
# The photographed lakeshore, placed as the live sky sphere places it and
# scaled to the radiance the real-time daylight bake assumes for open sky.
panorama = np.asarray(Image.open(public / "materials/studio/lakes-dusk.webp").convert("RGB"), dtype=np.float32) / 255
panorama = np.where(panorama <= 0.04045, panorama / 12.92, ((panorama + 0.055) / 1.055) ** 2.4)


def sample_sky(tx, ty, tz):
    """Radiance arriving from three.js directions, as the sky sphere maps it."""
    yaw = -daylight["panoramaYaw"]
    lx = tx * math.cos(yaw) + tz * math.sin(yaw)
    lz = -tx * math.sin(yaw) + tz * math.cos(yaw)
    theta = np.arccos(np.clip(ty, -1, 1))
    pu = (np.arctan2(lz, lx) / (2 * math.pi)) % 1.0
    pv = 1 - theta / math.pi
    ph, pw = panorama.shape[:2]
    return panorama[np.clip(((1 - pv) * ph).astype(int), 0, ph - 1), np.clip((pu * pw).astype(int), 0, pw - 1)]


height, width = 512, 1024
v, u = np.meshgrid((np.arange(height) + 0.5) / height, (np.arange(width) + 0.5) / width, indexing="ij")
# Blender's equirectangular convention, rows from the bottom.
longitude = (u - 0.5) * 2 * math.pi
latitude = (v - 0.5) * math.pi
bx = -np.cos(latitude) * np.cos(longitude)
by = np.cos(latitude) * np.sin(longitude)
bz = np.sin(latitude)
sky = sample_sky(bx, bz, -by)
upper = bz > 0
# Per channel, in the colour the real-time scene was tuned to, but at the
# strength of a clear sky with the sun 8 degrees up: about a sixth of the
# sun's irradiance, rather than the stronger fill the old ambient needed.
gain = np.array([1.9, 2.55, 3.25]) * 0.45 / sky[upper].mean(axis=0)
sky *= gain
print(f"Sky gain {gain.round(2)}; upper mean {sky[upper].mean(axis=0).round(2)}; lower mean {sky[~upper].mean(axis=0).round(2)}", flush=True)
# The same sky in Godot's panorama layout (rows from the top) for the probe bake.
polar = v * math.pi
azimuth = u * 2 * math.pi - math.pi
godot_sky = sample_sky(np.sin(azimuth) * np.sin(polar), np.cos(polar), -np.cos(azimuth) * np.sin(polar)) * gain
godot_sky.astype("<f4").tofile(folder / "sky-godot.bin")
if samples == 0:
    sys.exit(0)
sky_image = bpy.data.images.new("sky", width, height, float_buffer=True)
sky_image.pixels.foreach_set(np.concatenate([sky, np.ones((height, width, 1), np.float32)], axis=2).ravel())
world = bpy.data.worlds.new("lake")
world.use_nodes = True
environment = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
environment.image = sky_image
background = world.node_tree.nodes["Background"]
world.node_tree.links.new(environment.outputs["Color"], background.inputs["Color"])
scene.world = world


def configure(sky_on, sun_on, lamps_on):
    background.inputs["Strength"].default_value = 1.0 if sky_on else 0.0
    # Hiding a light does not keep it out of a bake; switch it off instead.
    for obj in suns + lamps:
        on = sun_on if obj in suns else lamps_on
        obj.data.energy = obj["energy"] if on else 0.0
    for material in bpy.data.materials:
        node = material.node_tree.nodes.get("Principled BSDF") if material.node_tree else None
        if node and material.get("glow"):
            node.inputs["Emission Strength"].default_value = 1.0 if lamps_on else 0.0


def bake(targets, image, passes):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in targets:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    image.pixels.foreach_set(np.zeros(image.size[0] * image.size[1] * 4, np.float32))
    start = time.time()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, margin=0, use_clear=False)
    pixels = np.array(image.pixels[:], dtype=np.float32).reshape(image.size[1], image.size[0], 4)
    print(f"  {image.name} {sorted(passes)} in {time.time() - start:.0f}s", flush=True)
    return pixels


def layer(targets, image, day):
    if day:
        configure(True, True, False)
        bounced = bake(targets, image, {"INDIRECT"})
        configure(True, False, False)
        direct = bake(targets, image, {"DIRECT"})
        light = bounced[..., :3] + direct[..., :3]
    else:
        configure(False, False, True)
        bounced = bake(targets, image, {"INDIRECT"})
        light = bounced[..., :3]
    # Cycles reports diffuse light as irradiance over pi.
    return light * math.pi, bounced[..., 3] > 0.5


def load_denoiser():
    # Blender ships Intel Open Image Denoise; call it directly.
    import ctypes
    folders = [Path(bpy.app.binary_path).parent / "lib", Path(bpy.utils.resource_path("LOCAL")).parent / "lib"]
    library = next((f / "libOpenImageDenoise.so.2" for f in folders if (f / "libOpenImageDenoise.so.2").exists()), None)
    if library is None:
        print("Open Image Denoise not found; falling back to a chart-aware blur", flush=True)
        return None
    oidn = ctypes.CDLL(str(library))
    oidn.oidnNewDevice.restype = ctypes.c_void_p
    oidn.oidnCommitDevice.argtypes = [ctypes.c_void_p]
    oidn.oidnNewFilter.restype = ctypes.c_void_p
    oidn.oidnNewFilter.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
    oidn.oidnSetSharedFilterImage.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_int,
                                              ctypes.c_size_t, ctypes.c_size_t, ctypes.c_size_t, ctypes.c_size_t, ctypes.c_size_t]
    oidn.oidnSetFilterBool.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_bool]
    oidn.oidnCommitFilter.argtypes = [ctypes.c_void_p]
    oidn.oidnExecuteFilter.argtypes = [ctypes.c_void_p]
    oidn.oidnReleaseFilter.argtypes = [ctypes.c_void_p]
    oidn.oidnGetDeviceError.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]
    device = oidn.oidnNewDevice(1)  # CPU
    oidn.oidnCommitDevice(device)

    def denoise(image):
        source = np.ascontiguousarray(image, dtype=np.float32)
        result = np.zeros_like(source)
        height, width = source.shape[:2]
        handle = oidn.oidnNewFilter(device, b"RT")
        oidn.oidnSetSharedFilterImage(handle, b"color", source.ctypes.data, 3, width, height, 0, 0, 0)
        oidn.oidnSetSharedFilterImage(handle, b"output", result.ctypes.data, 3, width, height, 0, 0, 0)
        oidn.oidnSetFilterBool(handle, b"hdr", True)
        oidn.oidnCommitFilter(handle)
        oidn.oidnExecuteFilter(handle)
        oidn.oidnReleaseFilter(handle)
        message = ctypes.c_char_p()
        if oidn.oidnGetDeviceError(device, ctypes.byref(message)):
            raise RuntimeError(f"Open Image Denoise: {message.value}")
        return result
    return denoise


denoiser = load_denoiser()


def grow(image, mask):
    # Extend each chart into its gutter so filtering never sees black edges.
    _, nearest = ndimage.distance_transform_edt(~mask, return_indices=True)
    return np.where(mask[..., None], image, image[nearest[0], nearest[1]])


def finish(light, mask, smooth):
    light = grow(light, mask)
    if denoiser:
        return grow(denoiser(light), mask)
    weight = ndimage.gaussian_filter(mask.astype(np.float32), smooth)
    filtered = np.stack([ndimage.gaussian_filter(light[..., c] * mask, smooth) for c in range(3)], axis=2)
    return grow(np.where(mask[..., None], filtered / np.maximum(weight, 1e-6)[..., None], 0), mask)


def encode(light, scale, name, rng):
    value = np.clip(light / scale, 0, 1)
    value = np.where(value <= 0.0031308, value * 12.92, 1.055 * value ** (1 / 2.4) - 0.055)
    value = np.clip(np.floor(value * 255 + rng.random(value.shape)), 0, 255).astype(np.uint8)
    # Blender keeps rows from the bottom; image files and three's flipY start at the top.
    Image.fromarray(value[::-1], "RGB").save(public / f"materials/studio/{name}.webp", lossless=True, quality=100, method=6)


if len(args) > 3:
    # A camera view of the bake scene, for checking it against the browser.
    from mathutils import Vector
    eye, look = (to_blender(np.array([json.loads(a)]))[0] for a in args[3:5])
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.lens = 18
    camera.location = eye
    camera.rotation_euler = Vector(look - eye).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 640, 380
    scene.view_settings.view_transform = "AgX"
    configure(True, True, True)
    scene.render.filepath = str(folder / "preview.png")
    bpy.ops.render.render(write_still=True)
    sys.exit(0)

rng = np.random.default_rng(1987)
scales = {"day": 24.0, "lamp": 6.0}
report = {}
for layer_name in ("day", "lamp"):
    print(f"Baking the {layer_name} layer", flush=True)
    shell, shell_mask = layer(receivers, shell_image, layer_name == "day")
    floor, floor_mask = layer([floor_sheet], floor_image, layer_name == "day")
    # Atlas texels outside every chart stay neutral for concealed edges.
    shell = finish(shell, shell_mask, 0.9)
    floor = finish(floor, floor_mask, 1.1)
    corner = np.median(shell[shell_mask], axis=0)
    shell[: 3 * scene_data["charts"]["padding"], : 3 * scene_data["charts"]["padding"]] = corner
    encode(shell, scales[layer_name], f"surface-light-{layer_name}", rng)
    encode(floor, scales[layer_name], f"floor-light-{layer_name}", rng)
    report[layer_name] = {
        "shell": np.percentile(shell[shell_mask], [5, 50, 95, 99.9], axis=0).round(3).tolist(),
        "floor": np.percentile(floor[floor_mask], [5, 50, 95, 99.9], axis=0).round(3).tolist(),
    }
print(json.dumps(report), flush=True)
(folder / "bake-report.json").write_text(json.dumps({"scales": scales, "percentiles": report, "samples": samples}, indent=1))
