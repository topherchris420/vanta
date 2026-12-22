#!/usr/bin/env python3
"""Dress the crowd's skeletons in generated bodies.

    python3 -I scripts/dressCast.py <bodies dir> <rigs dir> <portraits dir> <out dir> [role ...]

<bodies dir>/<role>.glb is a textured image-to-3D figure standing in an A-pose,
Y up, facing +Z. <rigs dir>/<role>.glb is the rig it replaces: the bones, their
rest pose and the clips come from there and are written back unchanged. Needs
numpy, scipy and Pillow.

Each body turns to face -Z like the rigs and is scaled to the rig's height. Its
armpits, shoulders, elbows, wrists and legs are measured off its own front
silhouette; every vertex is weighted to the bones in the body's own pose, and
then bent, bone by bone, into the rig's rest pose, so the clips move it as they
moved the old one. The face is painted from <portraits dir>/<role>.png, a front
portrait of the same invented person (see paint_face).
"""
import io
import json
import struct
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.cluster.vq import kmeans2
from scipy.interpolate import RBFInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

SIZE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
DTYPE = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}

# Where a long coat ends, in metres above the deck, and who wears a skirt.
COATS = {"passenger": 0.375, "traveller": 0.375, "player": 0.42, "concert": 0.40}
SKIRTS = {"lady", "lady_alt", "lady_pearl"}
CLOTH_TEXTURE = 1024
# How much shirt cuff shows past the wrist, and how much of the hand past
# that closes it, in metres.
CUFF, CAP = 0.012, 0.03
# Where one body's head is cut to go on another's neck: above its collar.
NECK = {"passenger": 1.55, "concert": 1.53}
# Round the neck and down the lapels, where the edges of the cloth are seen
# close to: heights, and how far from the neck's middle. No collar stands
# higher than COLLAR_TOP; cloth-coloured hair may.
COLLAR_LOW, COLLAR_TOP, COLLAR_REACH = 1.1, 1.545, 0.19
# How high the old neck stands inside a collar that a new one goes down, and
# how wide a strip of it lines the collar's edge above that.
THROAT, LINING = 1.475, 0.007
# Collars done up to the knot of a tie, and how high it stands.
BUTTONED = {"player": 1.462, "concert": 1.462}
# On these the deep crease where the jacket lies on the coat parts the two
# more cleanly than their paint does: smoothing it out would show that.
LIFEJACKETS = {"passenger", "passenger_alt", "lady"}
# The front of the head, which the portrait is painted on: two corners in
# metres, and pixels to the metre.
FACE_LOW, FACE_HIGH, FACE_SCALE = (-0.1, 1.48), (0.1, 1.72), 2560
# Landmarks, read off front views 2000 pixels to the metre (FACE_LOW and
# FACE_HIGH) and off the portraits: the eyes, the base of the nose, the
# corners and middle of the mouth (or the moustache's tips and the lip under
# it), the chin, and the jaw level with the mouth; then how far up the
# portrait the face runs before the hat or hair.
FACES = {
    "steward": ([(137, 182), (272, 185), (202, 275), (120, 330), (285, 330), (202, 328), (200, 438), (60, 330), (345, 330)],
                [(133, 168), (268, 168), (203, 255), (128, 312), (283, 312), (203, 308), (203, 405), (72, 310), (335, 310)], 122),
    "seaman": ([(130, 185), (272, 185), (202, 268), (155, 325), (255, 325), (204, 325), (205, 433), (62, 325), (345, 325)],
               [(135, 168), (265, 168), (200, 258), (145, 312), (252, 312), (200, 311), (200, 405), (75, 312), (335, 312)], 122),
    "passenger_alt": ([(135, 180), (272, 180), (203, 268), (150, 325), (255, 325), (203, 325), (203, 418), (70, 325), (338, 325)],
                      [(135, 155), (268, 153), (203, 240), (148, 302), (255, 302), (203, 300), (203, 400), (68, 302), (335, 302)], 108),
    "passenger": ([(122, 172), (272, 172), (196, 268), (122, 312), (280, 312), (200, 320), (200, 412), (45, 318), (350, 318)],
                  [(135, 168), (270, 165), (200, 262), (125, 325), (282, 322), (200, 317), (205, 410), (38, 320), (345, 320)], 30),
    "traveller": ([(125, 248), (278, 248), (200, 335), (152, 390), (248, 390), (200, 389), (200, 476), (55, 390), (345, 390)],
                  [(137, 192), (270, 190), (200, 280), (150, 340), (258, 338), (202, 338), (200, 425), (82, 340), (330, 340)], 130),
    "lady": ([(147, 193), (290, 193), (213, 292), (155, 350), (268, 350), (212, 348), (213, 445), (72, 350), (355, 350)],
             [(133, 180), (267, 180), (200, 268), (150, 325), (250, 325), (200, 324), (200, 425), (75, 325), (330, 325)], 118),
    "lady_alt": ([(168, 215), (302, 215), (233, 312), (185, 362), (288, 362), (237, 361), (240, 446), (110, 362), (368, 362)],
                 [(135, 195), (265, 193), (200, 288), (148, 340), (255, 340), (201, 339), (202, 425), (75, 340), (335, 340)], 85),
    "lady_pearl": ([(137, 250), (288, 250), (205, 333), (145, 403), (268, 403), (206, 398), (205, 478), (68, 403), (335, 403)],
                   [(135, 205), (267, 205), (202, 295), (145, 352), (255, 350), (201, 349), (203, 440), (55, 352), (335, 352)], 85),
    "player": ([(125, 210), (270, 208), (195, 292), (138, 350), (250, 350), (195, 350), (195, 445), (50, 350), (335, 350)],
               [(133, 168), (267, 167), (200, 265), (145, 320), (255, 318), (200, 318), (200, 420), (70, 320), (330, 320)], 40),
    "concert": ([(112, 232), (255, 232), (187, 318), (135, 380), (238, 380), (187, 379), (190, 474), (35, 380), (325, 380)],
                [(140, 175), (273, 175), (202, 265), (155, 325), (260, 323), (206, 323), (205, 420), (82, 325), (335, 325)], 118),
}
HIP, KNEE, ANKLE = 0.929, 0.51, 0.09


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.linalg.norm(v)


# ------------------------------------------------------------------- glTF

class Glb:
    def __init__(self, path):
        raw = Path(path).read_bytes()
        length = struct.unpack_from("<I", raw, 12)[0]
        self.json = json.loads(raw[20:20 + length])
        self.bin = raw[28 + length:]

    def view(self, i):
        v = self.json["bufferViews"][i]
        start = v.get("byteOffset", 0)
        return self.bin[start:start + v["byteLength"]]

    def accessor(self, i):
        a = self.json["accessors"][i]
        v = self.json["bufferViews"][a["bufferView"]]
        size = SIZE[a["type"]]
        dtype = np.dtype(DTYPE[a["componentType"]])
        start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = v.get("byteStride", dtype.itemsize * size)
        rows = np.lib.stride_tricks.as_strided(
            np.frombuffer(self.bin, "u1", offset=start, count=stride * (a["count"] - 1) + dtype.itemsize * size),
            (a["count"], dtype.itemsize * size), (stride, 1))
        return np.ascontiguousarray(rows).view(dtype).reshape(-1, size)

    def image(self, i):
        return Image.open(io.BytesIO(self.view(self.json["images"][i]["bufferView"]))).convert("RGB")


class Rig:
    """The bones' rest pose, by name, and everything the clips need."""

    def __init__(self, path):
        self.glb = Glb(path)
        skin = self.glb.json["skins"][0]
        self.names = [self.glb.json["nodes"][j]["name"] for j in skin["joints"]]
        inverse = self.glb.accessor(skin["inverseBindMatrices"]).astype(float).reshape(-1, 4, 4).transpose(0, 2, 1)
        self.bind = {name: np.linalg.inv(m) for name, m in zip(self.names, inverse)}
        self.primitive = self.glb.json["meshes"][0]["primitives"][0]
        self.positions = self.glb.accessor(self.primitive["attributes"]["POSITION"]).astype(float)

    def at(self, bone):
        return self.bind[bone][:3, 3]


# --------------------------------------------------------------- measuring

class Body:
    def __init__(self, path, height):
        glb = Glb(path)
        primitive = glb.json["meshes"][0]["primitives"][0]
        attributes = primitive["attributes"]
        turn = np.array([-1.0, 1.0, -1.0])
        p = glb.accessor(attributes["POSITION"]).astype(float) * turn
        p *= height / np.ptp(p[:, 1])
        p[:, 1] -= p[:, 1].min()
        p[:, 0] -= np.median(p[p[:, 1] > 1.55][:, 0])
        self.positions = p
        self.normals = glb.accessor(attributes["NORMAL"]).astype(float) * turn
        self.uvs = glb.accessor(attributes["TEXCOORD_0"]).astype(float)
        self.triangles = glb.accessor(primitive["indices"]).reshape(-1, 3).astype(np.int64)
        self.colour = glb.image(0)
        # Vertices split only for their texture move as one.
        _, self.weld = np.unique(p.round(5), axis=0, return_inverse=True)
        self.weld = self.weld.reshape(-1)
        self.measure()

    def silhouette(self, cell=0.004, half=0.8):
        image = Image.new("1", (int(2 * half / cell), int(1.84 / cell)))
        draw = ImageDraw.Draw(image)
        flat = np.stack([self.positions[:, 0] / cell + half / cell, self.positions[:, 1] / cell], 1)
        for t in flat[self.triangles]:
            draw.polygon([tuple(v) for v in t], fill=1, outline=1)
        return np.array(image)

    def measure(self):
        cell, half = 0.004, 0.8
        middle = int(half / cell)
        rows = self.silhouette(cell, half)
        self.sides = {}
        for side in (-1, 1):
            # The armpit: from the shoulders down, the first gap between the
            # trunk and an arm.
            for y in range(int(1.42 / cell), int(0.9 / cell), -1):
                row = rows[y][middle:] if side > 0 else rows[y][middle::-1]
                gap = int(np.argmin(row))
                if gap * cell > 0.1 and not row[gap:gap + 3].any() and row[gap + 3:gap + 60].any():
                    break
            pit = np.array([gap * cell, y * cell])
            column = rows[:, middle + side * int((pit[0] - 0.01) / cell)]
            top = np.flatnonzero(column).max() * cell
            self.sides[side] = {"pit": pit, "top": top}

    def arm_weight(self, side):
        """How much of a vertex is arm: all of it beyond the armhole."""
        pit, top = self.sides[side]["pit"], self.sides[side]["top"]
        x, y = self.positions[:, 0] * side, self.positions[:, 1]
        seam = pit[0] - 0.015 * smoothstep(pit[1], top, y)
        above = smoothstep(-0.035, 0.05, x - seam)
        # Below the armpit there is air between them: the line down the gap.
        down = unit(np.array([0.36, -1.0]))
        across = (x - pit[0]) * -down[1] + (y - pit[1]) * down[0]
        width = np.clip(0.04 - (pit[1] - y), 0.004, 0.04)
        below = smoothstep(-width, width, across)
        return np.where(y >= pit[1], above, below) * (y > 0.6)

    def arm_line(self, side, shoulder):
        """Shoulder, elbow, wrist and fingertips along the arm's middle."""
        held = self.positions[self.arm_weight(side) > 0.9]
        tip = held[np.argsort(held[:, 0] * side - held[:, 1])[-20:]].mean(0)
        axis = unit(tip - shoulder)
        along = (held - shoulder) @ axis
        reach = along.max()

        def middle(t):
            ring = held[np.abs(along - t * reach) < 0.02]
            return (ring.min(0) + ring.max(0)) / 2

        return {"elbow": middle(0.42), "wrist": middle(0.75), "tip": tip}

    def leg_line(self, side):
        x, y = self.positions[:, 0] * side, self.positions[:, 1]

        def middle(low, high):
            ring = self.positions[(y > low) & (y < high) & (x > 0.01) & (x < 0.25)]
            return (ring.min(0) + ring.max(0)) / 2

        shin, ankle = middle(0.30, 0.36), middle(0.13, 0.17)
        knee = shin + (shin - ankle) * (KNEE - shin[1]) / (shin[1] - ankle[1]) * 0.5
        return {"knee": np.array([knee[0], KNEE, knee[2]]), "ankle": np.array([ankle[0], ANKLE, ankle[2]])}


# --------------------------------------------------------------- posing

def rotation_between(a, b):
    """The smallest turn taking direction a to direction b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def segment(start, end, to_start, to_end, stretch=True):
    """The map laying one limb segment on another: turned, and lengthened
    along itself only."""
    d = unit(end - start)
    turn = rotation_between(end - start, to_end - to_start)
    s = np.linalg.norm(to_end - to_start) / np.linalg.norm(end - start) if stretch else 1
    m = np.eye(4)
    m[:3, :3] = turn @ (np.eye(3) + (s - 1) * np.outer(d, d))
    m[:3, 3] = to_start - m[:3, :3] @ start
    return m


def maps_to(body, rig, role):
    """For each bone, the map from the body's own pose to the rig's rest."""
    y = body.positions[:, 1]
    trunk = (body.arm_weight(-1) + body.arm_weight(1) < 0.1)

    def depth(low, high):
        z = body.positions[trunk & (y > low) & (y < high) & (np.abs(body.positions[:, 0]) < 0.12)][:, 2]
        return (z.min() + z.max()) / 2

    shoulder_y = np.mean([body.sides[s]["top"] for s in (-1, 1)]) - 0.042
    lift = (rig.at("arm.L")[1] - HIP) / (shoulder_y - HIP)
    chest = np.diag([1.0, lift, 1.0, 1.0])
    chest[:3, 3] = [0, HIP - lift * HIP, -depth(1.1, 1.35)]
    head = np.eye(4)
    head[:3, 3] = chest[:3, :3] @ [0, 1.504, 0] + chest[:3, 3] - [0, 1.504, 0]
    maps = {"hips": chest.copy(), "chest": chest, "head": head, "hem_back": chest.copy(), "hem_front": chest.copy()}
    for side, s in ((-1, "L"), (1, "R")):
        at = rig.at(f"arm.{s}")
        shoulder = np.array([at[0], shoulder_y, at[2] - chest[2, 3]])
        line = body.arm_line(side, shoulder)
        body.sides[side].update(line, shoulder=shoulder)
        elbow, wrist = rig.at(f"sleeve.{s}"), rig.at(f"hand.{s}")
        maps[f"arm.{s}"] = segment(shoulder, line["elbow"], at, elbow)
        maps[f"sleeve.{s}"] = segment(line["elbow"], line["wrist"], elbow, wrist)
        half = (maps[f"arm.{s}"] + maps[f"sleeve.{s}"]) / 2
        u, _, vt = np.linalg.svd(half[:3, :3])
        half[:3, :3] = u @ vt
        half[:3, 3] = elbow - half[:3, :3] @ line["elbow"]
        maps[f"fold.{s}"] = half
        hand = rig.bind[f"hand.{s}"][:3, 1]
        maps[f"hand.{s}"] = segment(line["wrist"], line["tip"], wrist, wrist + hand, stretch=False)
        leg = body.leg_line(side)
        hip = np.array([rig.at(f"thigh.{s}")[0], HIP, -chest[2, 3]])
        knee, ankle = rig.at(f"shin.{s}"), rig.at(f"foot.{s}")
        maps[f"thigh.{s}"] = segment(hip, leg["knee"], rig.at(f"thigh.{s}"), knee)
        maps[f"shin.{s}"] = segment(leg["knee"], leg["ankle"], knee, ankle)
        foot = np.eye(4)
        foot[:3, 3] = [ankle[0] - leg["ankle"][0], 0, ankle[2] - leg["ankle"][2]]
        maps[f"foot.{s}"] = foot
    return maps


def weigh(body, rig, role, collar):
    """Weights to the rig's bones, in the body's own pose. `collar` is how
    far each vertex is collar, which stays on the chest when the head turns."""
    n = len(body.positions)
    x, y, z = body.positions.T
    w = {name: np.zeros(n) for name in rig.names}
    rest = np.ones(n)
    for side, s in ((-1, "L"), (1, "R")):
        arm = body.arm_weight(side)
        rest -= arm
        line = body.sides[side]

        def beyond(joint, a, b, width):
            d = unit(unit(joint - a) + unit(b - joint))
            return smoothstep(-width, width, (body.positions - joint) @ d)

        lower = beyond(line["elbow"], line["shoulder"], line["wrist"], 0.05)
        fold = 4 * lower * (1 - lower)
        hand = beyond(line["wrist"], line["elbow"], line["tip"], 0.012)
        fold *= 0.8
        w[f"arm.{s}"] = arm * (1 - fold) * (1 - lower)
        w[f"fold.{s}"] = arm * fold
        w[f"sleeve.{s}"] = arm * (1 - fold) * lower * (1 - hand)
        w[f"hand.{s}"] = arm * (1 - fold) * lower * hand
    rest = np.clip(rest, 0, 1)
    # The chin, in front of the throat, is all head, lower than the nape.
    neck = np.median(z[(y > 1.6) & (np.abs(x) < 0.09)])
    chin = smoothstep(-0.055, -0.085, z - neck) * (np.abs(x) < 0.07)
    head = smoothstep(1.475 - 0.02 * chin, 1.535 - 0.05 * chin, y) * (np.hypot(x, z - np.median(z[y > 1.6])) < 0.24)
    if role in ("lady", "passenger", "passenger_alt"):
        # The lifebelt's collar stands round the neck and stays on the chest.
        head *= np.where(np.abs(x) > 0.085, smoothstep(1.53, 1.56, y), 1)
    head *= 1 - collar
    chest = smoothstep(0.93, 1.05, y)
    w["head"] = rest * head
    w["chest"] = rest * (1 - head) * chest
    low = rest * (1 - head) * (1 - chest)
    if role in SKIRTS:
        skirt = np.ones(n)
        # The boots under it.
        for side, s in ((-1, "L"), (1, "R")):
            leg = body.leg_line(side)["ankle"]
            boot = (np.hypot(x - leg[0], z - leg[2]) < 0.068) & (y < 0.3)
            skirt[boot | (y < 0.15)] = 0
        cloth = low * skirt
        free = smoothstep(0.99, 0.82, y)
        back = smoothstep(-0.07, 0.07, z - np.median(z[(y > 0.6) & (y < 0.9)]))
        w["hips"] = cloth * (1 - free)
        w["hem_back"] = cloth * free * back
        w["hem_front"] = cloth * free * (1 - back)
        low = low * (1 - skirt)
        thigh_from, knee_at = 0.99, KNEE
    else:
        thigh_from = smoothstep(0.98, 0.84, y)
        w["hips"] = low * (1 - thigh_from)
        low = low * thigh_from
        # Under a long coat the trousers bend where they come out of it.
        knee_at = min(KNEE, COATS.get(role, 1) - 0.07)
    coat = COATS.get(role, 0.74)
    width = np.where(y > coat, 0.055, 0.012)
    right = smoothstep(-width, width, x)
    shin = smoothstep(knee_at + 0.05, knee_at - 0.05, y)
    foot = smoothstep(0.14, 0.09, y)
    for share, s in ((1 - right, "L"), (right, "R")):
        w[f"thigh.{s}"] = low * share * (1 - shin)
        w[f"shin.{s}"] = low * share * shin * (1 - foot)
        w[f"foot.{s}"] = low * share * foot
    weights = np.stack([w[name] for name in rig.names], 1)
    return relax(body, weights / weights.sum(1, keepdims=True), still=y < (0.3 if role in SKIRTS else COATS.get(role, 0.1) + 0.06))


def relax(body, weights, still, rounds=3):
    """Even the weights out along the surface."""
    count = body.weld.max() + 1
    corners = body.weld[body.triangles]
    edges = np.concatenate([corners[:, [0, 1]], corners[:, [1, 2]], corners[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    welded = np.zeros((count, weights.shape[1]))
    welded[body.weld] = weights
    hold = np.zeros(count, bool)
    hold[body.weld] = still
    degree = np.maximum(1, np.bincount(edges[:, 0], minlength=count))[:, None]
    for _ in range(rounds):
        around = np.stack([np.bincount(edges[:, 0], welded[edges[:, 1], k], count) for k in range(weights.shape[1])], 1) / degree
        welded = np.where(hold[:, None], welded, (welded + around) / 2)
    return welded[body.weld]


def surface_normals(positions, weld, triangles):
    corners, count = weld[triangles], weld.max() + 1
    p = positions[triangles]
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    n = np.stack([np.bincount(corners.reshape(-1), np.repeat(face[:, k], 3), count) for k in range(3)], 1)
    return (n / np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True)))[weld]


def uncreased(body, positions, normals):
    """Where bending has folded the cloth so far that a carried normal no
    longer faces out of it, the folded surface's own."""
    surface = surface_normals(positions, body.weld, body.triangles)
    off = smoothstep(0.75, 0.35, (surface * normals).sum(1))[:, None]
    n = normals + (surface - normals) * off
    return n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))


def pose(positions, normals, weights, names, maps):
    stack = np.stack([maps.get(name, np.eye(4)) for name in names])
    blended = np.einsum("vb,bij->vij", weights, stack)
    p = np.einsum("vij,vj->vi", blended[:, :3, :3], positions) + blended[:, :3, 3]
    n = np.einsum("vij,vj->vi", np.linalg.inv(blended[:, :3, :3]).transpose(0, 2, 1), normals)
    return p, n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))


# -------------------------------------------------------------- textures

def spread(uvs, triangles, side, *values):
    """Each per-vertex value drawn across the texture: (covered, maps)."""
    covered = np.zeros((side, side), bool)
    maps = [np.zeros((side, side, v.shape[1]), "f4") for v in values]
    corners = uvs[triangles] * side - 0.5
    low = np.clip(np.floor(corners.min(1)).astype(int), 0, side - 1)
    high = np.clip(np.ceil(corners.max(1)).astype(int), 0, side - 1)
    for t, (a, b, c) in enumerate(corners):
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9:
            continue
        y, x = np.mgrid[low[t, 1]:high[t, 1] + 1, low[t, 0]:high[t, 0] + 1]
        u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d
        w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d
        inside = (u >= -1e-6) & (w >= -1e-6) & (u + w <= 1 + 1e-6)
        y, x, u, w = y[inside], x[inside], u[inside][:, None], w[inside][:, None]
        covered[y, x] = True
        i, j, k = triangles[t]
        for m, v in zip(maps, values):
            m[y, x] = v[i] * (1 - u - w) + v[j] * u + v[k] * w
    return covered, maps


def repaint(body):
    """The generator leaves the edges of its texture's islands, and its
    smallest islands, unpainted: those take the colour of the nearest cloth
    or skin on the body that was painted, and the gutters that of the nearest
    island, so no seam shows."""
    pixels = np.array(body.colour)
    side = pixels.shape[0]
    covered, (place, facing) = spread(body.uvs, body.triangles, side, body.positions, body.normals)
    good = ndimage.distance_transform_edt(covered) > 5
    # Two sides of one cloth are near each other: their normals part them.
    key = np.concatenate([place, facing * 0.03], 2)
    tree = cKDTree(key[good][::3])
    poor = covered & ~good
    _, nearest = tree.query(key[poor], workers=1)
    pixels[poor] = pixels[good][::3][nearest]
    outside = ndimage.distance_transform_edt(~covered, return_distances=False, return_indices=True)
    return pixels[tuple(outside)]


def front_view(body, pixels, low, high, scale, facing=0.0):
    """The body seen square on from the front between two corners (x, y), in
    pixels of 1/scale metres: its colours, and how far each faces the front."""
    width, height = np.round((np.array(high) - low) * scale).astype(int)
    p = body.positions
    flat = np.stack([(p[:, 0] - low[0]) * scale, (high[1] - p[:, 1]) * scale], 1)
    corners = flat[body.triangles]
    colour = np.zeros((height, width, 3), "f4")
    towards = np.zeros((height, width), "f4")
    depth = np.full((height, width), np.inf)
    side = pixels.shape[0]
    seen = (corners.max(1) > 0).all(1) & (corners.min(1) < [width, height]).all(1)
    seen &= body.normals[body.triangles].mean(1)[:, 2] < facing
    for t in np.flatnonzero(seen):
        (a, b, c), v = corners[t], body.triangles[t]
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9:
            continue
        lo = np.maximum(0, np.floor(corners[t].min(0)).astype(int))
        hi = np.minimum([width - 1, height - 1], np.ceil(corners[t].max(0)).astype(int))
        y, x = np.mgrid[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
        u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d
        w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d
        z = p[v[0], 2] * (1 - u - w) + p[v[1], 2] * u + p[v[2], 2] * w
        inside = (u >= -1e-6) & (w >= -1e-6) & (u + w <= 1 + 1e-6) & (z < depth[y, x])
        y, x, u, w = y[inside], x[inside], u[inside], w[inside]
        depth[y, x] = z[inside]
        share = np.stack([1 - u - w, u, w], 1)
        at = np.clip((share @ body.uvs[v] * side).astype(int), 0, side - 1)
        colour[y, x] = pixels[at[:, 1], at[:, 0]]
        towards[y, x] = -(share @ body.normals[v])[:, 2]
    return colour, towards, depth


def refine(body, chosen):
    """Split each chosen triangle in four, and its neighbours to match."""
    weld, triangles = body.weld, body.triangles
    pairs = [(0, 1), (1, 2), (2, 0)]
    key = lambda a, b: (min(weld[a], weld[b]), max(weld[a], weld[b]))
    split = {key(t[i], t[j]) for t in triangles[chosen] for i, j in pairs}
    middles, extra, welds = {}, [], {}
    count, welded = len(body.positions), weld.max() + 1

    def middle(a, b):
        nonlocal count, welded
        pair = (min(a, b), max(a, b))
        if pair not in middles:
            middles[pair] = count
            count += 1
            edge = key(a, b)
            if edge not in welds:
                welds[edge] = welded
                welded += 1
            extra.append((a, b, welds[edge]))
        return middles[pair]

    out, mark = [], []
    for t, inner in zip(triangles, chosen):
        cut = [key(t[i], t[j]) in split for i, j in pairs]
        n = sum(cut)
        if n == 0:
            made = [tuple(t)]
        elif n == 3:
            ab, bc, ca = middle(t[0], t[1]), middle(t[1], t[2]), middle(t[2], t[0])
            made = [(t[0], ab, ca), (ab, t[1], bc), (ca, bc, t[2]), (ab, bc, ca)]
        elif n == 1:
            i = cut.index(True)
            a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
            m = middle(a, b)
            made = [(a, m, c), (m, b, c)]
        else:
            i = cut.index(False)
            a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
            bc, ca = middle(b, c), middle(c, a)
            made = [(a, b, bc), (a, bc, ca), (ca, bc, c)]
        out += made
        mark += [inner] * len(made)
    a, b, w = np.array(extra).T
    for name in ("positions", "normals", "uvs"):
        v = getattr(body, name)
        setattr(body, name, np.concatenate([v, (v[a] + v[b]) / 2]))
    body.weld = np.concatenate([weld, w])
    body.triangles = np.array(out, dtype=np.int64)
    return np.array(mark)


def round_off(body, share, rounds=8):
    """Smooth the surface where `share` says (Taubin: no shrinking), and
    shade it as one skin."""
    count = body.weld.max() + 1
    corners = body.weld[body.triangles]
    edges = np.concatenate([corners[:, [0, 1]], corners[:, [1, 2]], corners[:, [2, 0]]])
    edges = np.unique(np.concatenate([edges, edges[:, ::-1]]), axis=0)
    p, amount = np.zeros((count, 3)), np.zeros(count)
    p[body.weld], amount[body.weld] = body.positions, share
    degree = np.maximum(1, np.bincount(edges[:, 0], minlength=count))[:, None]
    for step in range(rounds * 2):
        around = np.stack([np.bincount(edges[:, 0], p[edges[:, 1], k], count) for k in range(3)], 1) / degree
        p += (0.55 if step % 2 == 0 else -0.57) * amount[:, None] * (around - p)
    body.positions = p[body.weld]
    smooth = surface_normals(body.positions, body.weld, body.triangles)
    mixed = body.normals + (smooth - body.normals) * share[:, None]
    body.normals = mixed / np.maximum(1e-9, np.linalg.norm(mixed, axis=1, keepdims=True))


def face_mask(portrait_points, brow, size):
    """The part of the portrait that is face: jaw to jaw, brow to chin."""
    width, height = size
    y, x = np.mgrid[0:height, 0:width]
    p = np.array(portrait_points, float)
    centre = (p[0, 0] + p[1, 0]) / 2
    left, right, chin = p[7, 0], p[8, 0], p[6, 1]
    half = (right - left) / 2 - 8
    middle = (left + right + 2 * centre) / 4
    # Full width down to the mouth, then drawing in to the chin.
    t = np.clip((y - p[5, 1]) / (chin - p[5, 1]), 0, 1)
    across = np.abs(x - middle) / (half * np.sqrt(np.clip(1 - 0.72 * t ** 2, 0.05, 1)))
    return smoothstep(1.0, 0.86, across) * smoothstep(brow, brow + 24, y) * smoothstep(chin + 4, chin - 14, y)


def paint_face(body, pixels, role, portrait):
    """The front of the head as a texture of its own: the body's own colours
    seen from the front, with the portrait warped onto its features. Returns
    (image, the skin's mean colour in the portrait, and in the body)."""
    on_head, on_portrait, brow = FACES[role]
    ratio = FACE_SCALE / 2000
    own, towards, depth = front_view(body, pixels, FACE_LOW, FACE_HIGH, FACE_SCALE)
    height, width = towards.shape
    warp = RBFInterpolator(np.array(on_head, float) * ratio, np.array(on_portrait, float), kernel="thin_plate_spline")
    y, x = np.mgrid[0:height, 0:width]
    to = warp(np.stack([x.reshape(-1), y.reshape(-1)], 1)).reshape(height, width, 2)
    photo = np.array(portrait).astype("f4")
    sample = lambda plane: ndimage.map_coordinates(plane, [to[..., 1], to[..., 0]], order=1, mode="nearest")
    painted = np.stack([sample(photo[..., k]) for k in range(3)], 2)
    mask = sample(face_mask(on_portrait, brow, portrait.size)) * smoothstep(0.02, 0.3, towards)
    # Where nothing was seen, the nearest thing that was.
    unseen = ~np.isfinite(depth)
    near = ndimage.distance_transform_edt(unseen, return_distances=False, return_indices=True)
    own = own[tuple(near)]
    cheeks = (mask > 0.95) & (np.abs(y / ratio - on_head[2][1]) < 40)
    tones = np.median(painted[cheeks], 0), np.median(own[cheeks], 0)
    return painted, mask, own, depth, tones


def skin_tone(pixels, tones, bare=1.0):
    """The body's own bare skin brought to the portrait's tone; `bare` is
    where there can be any (a camel coat is much the same colour)."""
    wanted, had = tones
    luminance = pixels.sum(-1, keepdims=True) + 1.0
    away = np.abs(pixels / luminance - had / had.sum()).sum(-1)
    bright = pixels.sum(-1) / had.sum()
    is_skin = smoothstep(0.10, 0.05, away) * smoothstep(0.45, 0.65, bright) * bare
    return pixels * (1 + is_skin[..., None] * (wanted / had - 1))


def plain_badge(body, pixels):
    """The generator letters a cap badge with letters that spell nothing:
    leave the gilt, evened out."""
    covered, (place,) = spread(body.uvs, body.triangles, pixels.shape[0], body.positions)
    cap = covered & (place[..., 1] > 1.655) & (np.abs(place[..., 0]) < 0.045) & (place[..., 2] < -0.05)
    colour = pixels.astype("f4")
    gilt = cap & (colour[..., 0] - colour[..., 2] > 35) & (colour[..., 0] > 70)
    # The badge whole, letters and the gaps between them.
    badge = ndimage.binary_closing(np.pad(gilt, 16), iterations=14)[16:-16, 16:-16] & cap
    near = lambda a: ndimage.gaussian_filter(a.astype("f4"), 14)
    gold = np.stack([near(colour[..., k] * gilt) for k in range(3)], 2) / np.maximum(1e-3, near(gilt))[..., None]
    edge = ndimage.gaussian_filter(badge.astype("f4"), 2)[..., None] * badge[..., None]
    return colour + (gold - colour) * edge


def neck_line(body):
    """How far back the middle of the neck is."""
    x, y, z = body.positions.T
    return np.median(z[(y > 1.6) & (np.abs(x) < 0.09)])


def near_collar(positions, neck):
    """1 round the neck and down the lapels, 0 clear of them."""
    x, y, z = positions.T
    return smoothstep(COLLAR_LOW, COLLAR_LOW + 0.05, y) * smoothstep(COLLAR_TOP + 0.02, COLLAR_TOP, y) \
        * smoothstep(COLLAR_REACH, COLLAR_REACH - 0.03, np.hypot(x, z - neck)) * smoothstep(0.08, 0.05, z - neck)


def collar_of(body, pixels, tones):
    """Which vertices are the clothes round the neck: what is not skin and
    runs down unbroken into the clothes on the chest (hair and beards do
    not). Read off the painting, since a collar and a throat stand at the
    same height."""
    had, side = tones[1], pixels.shape[0]
    corners = body.weld[body.triangles]
    count = body.weld.max() + 1
    # Two dozen places on each triangle.
    share = np.random.default_rng(1).dirichlet([1, 1, 1], 24)
    at = (np.einsum("sk,tkc->tsc", share, body.uvs[body.triangles]) * side).astype(int).clip(0, side - 1)
    seen = pixels[at[..., 1], at[..., 0]].astype(float)
    away = np.abs(seen / (seen.sum(-1, keepdims=True) + 1) - had / had.sum()).sum(-1)
    skin = ((away < 0.09) & (seen.sum(-1) > 0.4 * had.sum())).mean(1)
    around = np.maximum(1, np.bincount(corners.reshape(-1), minlength=count))
    cloth = np.bincount(corners.reshape(-1), np.repeat(skin, 3), count) / around < 0.5
    height = np.zeros(count)
    height[body.weld] = body.positions[:, 1]
    cloth &= height < COLLAR_TOP
    edges = np.concatenate([corners[:, [0, 1]], corners[:, [1, 2]], corners[:, [2, 0]]])
    edges = edges[cloth[edges].all(1)]
    _, piece = connected_components(coo_matrix((np.ones(len(edges)), edges.T), (count, count)), False)
    worn = np.unique(piece[cloth & (height > 1.2) & (height < 1.42)])
    return (cloth & np.isin(piece, worn))[body.weld]


def hem(body, pixels, tones, beheaded):
    """The generator folds a collar's edge every couple of centimetres:
    finer along the folds, then smoothed, so it runs as sewn. The throat
    moves with it, or the two would part in teeth; the chin does not."""
    def near():
        x, y, z = body.positions.T
        chin = smoothstep(-0.045, -0.06, z - neck_line(body)) * smoothstep(1.465, 1.48, y)
        return near_collar(body.positions, neck_line(body)) * np.where(collar_of(body, pixels, tones), 1, 1 - chin)

    corners = body.weld[body.triangles]
    p = body.positions[body.triangles]
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    face /= np.maximum(1e-12, np.linalg.norm(face, axis=1, keepdims=True))
    # A vertex is on a fold where the triangles round it face apart.
    count = body.weld.max() + 1
    mean = np.stack([np.bincount(corners.reshape(-1), np.repeat(face[:, k], 3), count) for k in range(3)], 1)
    flat = np.linalg.norm(mean, axis=1) / np.maximum(1, np.bincount(corners.reshape(-1), minlength=count))
    collar = collar_of(body, pixels, tones)
    fold = (flat < 0.77)[body.weld] & (near() > 0) & collar
    seam = collar[body.triangles].any(1) & ~collar[body.triangles].all(1) & (near()[body.triangles].min(1) > 0)
    refine(body, fold[body.triangles].any(1) | seam)
    if beheaded:
        # The skin beside the collar once more: the neck is cut there.
        x, y, _ = body.positions.T
        collar = collar_of(body, pixels, tones)
        away, _ = cKDTree(body.positions[collar]).query(body.positions)
        beside = ~collar & (away < 0.011) & (y > 1.44) & (y < COLLAR_TOP + 0.03) & (np.abs(x) < 0.1)
        refine(body, beside[body.triangles].any(1))
    round_off(body, near(), rounds=10)


def tidied(body, pixels, tones, throat, reach=0.006, dyes=7):
    """The generator's paint strays over the edges of the clothes round the
    neck, a scrap of shirt on the waistcoat and the like. There each place
    takes the cloth that most of what is within `reach` metres of it is.
    Below `throat`, a buttoned collar shows no skin."""
    side = pixels.shape[0]
    covered, (place, facing) = spread(body.uvs, body.triangles, side, body.positions, body.normals)
    around = covered & (near_collar(place.reshape(-1, 3), neck_line(body)).reshape(side, side) > 0)
    colour, place = pixels[around].astype(float), place[around]
    # The cloths: the colours most of it is painted in, near shades as one.
    shades, _ = kmeans2(colour[::7], dyes, minit="++", seed=1)
    shades = shades[~np.isnan(shades).any(1)]
    apart = np.linalg.norm(shades[:, None] - shades, axis=2)
    _, cloth_of = connected_components(coo_matrix(apart < 70), False)
    far, shade = cKDTree(shades).query(colour)
    skin = np.abs(shades / shades.sum(1, keepdims=True) - tones[1] / tones[1].sum()).sum(1) < 0.09
    skin &= shades.sum(1) > 0.4 * tones[1].sum()
    # Where two have run together, it is neither.
    plain = (far < 40) & ~(skin[shade] & (place[:, 1] < throat))
    votes = (cloth_of[shade][:, None] == np.arange(cloth_of.max() + 1)) * plain[:, None].astype(float)
    # Counted at even steps over the cloth, however the texture is packed.
    key = np.concatenate([place, facing[around] * 0.003], 1)
    _, bead, size = np.unique(np.round(key / 0.0012).astype(int), axis=0, return_inverse=True, return_counts=True)
    bead = bead.reshape(-1)
    gather = lambda values: np.stack([np.bincount(bead, v, len(size)) for v in values.T], 1) / size[:, None]
    beads, votes = gather(key), gather(votes)
    tree = cKDTree(beads)

    def near(points, count):
        away, at = tree.query(points, k=count, distance_upper_bound=reach * 1.5)
        found = np.isfinite(away)
        return np.where(found, at, 0), np.exp(-((away / (reach * 0.6)) ** 2)) * found

    # Evening out the vote, not its outcome, leaves a clean line.
    at, pull = near(beads, 96)
    for _ in range(3):
        votes = np.einsum("nk,nkc->nc", pull, votes[at])
        votes /= np.maximum(1e-9, votes.sum(1, keepdims=True))
    kind = votes.argmax(1)
    beside, weight = near(key, 12)
    share = np.einsum("nk,nkc->nc", weight, votes[beside])
    share /= np.maximum(1e-9, share.sum(1, keepdims=True))
    first, second = np.argsort(-share, 1)[:, :2].T
    row = np.arange(len(key))
    middle = np.stack([(shades[cloth_of == k]).mean(0) for k in range(cloth_of.max() + 1)])

    def painted(where, cloth):
        """The colour of `cloth` there: its own paint, or, where that is some
        other cloth's, what is beside it."""
        out = colour[where]
        wrong = ~(plain[where] & (cloth_of[shade[where]] == cloth))
        at, pull = near(key[where][wrong], 96)
        pull = pull * (kind[at] == cloth[wrong, None])
        total = (pull * amount[at]).sum(1)
        mixed = np.einsum("nk,nkc->nc", pull, paint[at]) / np.maximum(1e-6, total)[:, None]
        out[wrong] = np.where(total[:, None] > 0.02, mixed, middle[cloth[wrong]])
        return out

    own = plain & (cloth_of[shade] == kind[bead])
    paint = np.stack([np.bincount(bead, own * c, len(size)) for c in colour.T], 1)
    amount = np.bincount(bead, own.astype(float), len(size))
    done = painted(row, first)
    # Across a texel or so one runs into the other, or the edge is a stair.
    two = share[row, first] + share[row, second]
    mix = smoothstep(0.62, 0.38, share[row, first] / np.maximum(1e-9, two))
    edge = np.flatnonzero(mix > 0)
    done[edge] += mix[edge, None] * (painted(edge, second[edge]) - done[edge])
    out = pixels.copy()
    out[around] = done.clip(0, 255).astype(out.dtype)
    gutter = ndimage.distance_transform_edt(~covered, return_distances=False, return_indices=True)
    return out[tuple(gutter)]


def back_of_belt(body, pixels):
    """The generator left this lifebelt no back: it takes the front's."""
    low, high, scale = (-0.3, 1.0), (0.3, 1.6), 1000
    front, _, depth = front_view(body, pixels, low, high, scale)
    _, (place, facing) = spread(body.uvs, body.triangles, pixels.shape[0], body.positions, body.normals)
    x, y = place[..., 0], place[..., 1]
    arms = np.abs(x) > 0.205
    back = (facing[..., 2] > 0.1) & (y > 1.085) & (y < 1.5) & ~arms
    y = np.where(y > 1.40, 2.8 - y, y)
    row = np.clip(((high[1] - y) * scale).astype(int), 0, front.shape[0] - 1)
    column = np.clip(((np.where(np.abs(x) < 0.03, 0.06, x) - low[0]) * scale).astype(int), 0, front.shape[1] - 1)
    out = pixels.copy()
    out[back] = front[row, column][back]
    return out


def jpeg(image, quality=86):
    out = io.BytesIO()
    image.save(out, "JPEG", quality=quality)
    return out.getvalue()


# --------------------------------------------------------------- writing

def held_by_four(weights):
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    top = np.floor(top / top.sum(1, keepdims=True) * 255).astype(int)
    top[:, 0] += 255 - top.sum(1)
    return np.where(top > 0, order, 0).astype("u1"), top.astype("u1")


def material(name, roughness, image=None, **extras):
    colour = {"baseColorTexture": {"index": image}} if image is not None else {}
    return {"name": name, **({"extras": extras} if extras else {}),
            "pbrMetallicRoughness": {**colour, "metallicFactor": 0, "roughnessFactor": roughness}}


def write(path, rig, parts, materials, images):
    """parts: [{material, positions, normals, uvs or colours, triangles,
    weights}]; `material` counts into `materials`."""
    source = rig.glb.json
    views, chunks, accessors = [], [], []

    def add(data, target=None):
        data = bytes(data)
        offset = sum(len(c) for c in chunks)
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), **({"target": target} if target else {})})
        chunks.append(data + b"\0" * (-len(data) % 4))
        return len(views) - 1

    def accessor(array, component, kind, target=None, **more):
        accessors.append({"bufferView": add(array.tobytes(), target), "componentType": component, "count": len(array), "type": kind, **more})
        return len(accessors) - 1

    kept = {}

    def keep(i):
        if i not in kept:
            a = source["accessors"][i]
            array = rig.glb.accessor(i)
            kept[i] = accessor(array, a["componentType"], a["type"], **{k: a[k] for k in ("min", "max") if k in a})
        return kept[i]

    primitives = []
    for part in parts:
        used, triangles = np.unique(part["triangles"], return_inverse=True)
        triangles = triangles.reshape(-1).astype("<u2" if len(used) < 65536 else "<u4")
        positions = part["positions"][used].astype("<f4")
        joints, weights = held_by_four(part["weights"][used])
        attributes = {
            "POSITION": accessor(positions, 5126, "VEC3", 34962, min=positions.min(0).tolist(), max=positions.max(0).tolist()),
            "NORMAL": accessor(part["normals"][used].astype("<f4"), 5126, "VEC3", 34962),
            **({"TEXCOORD_0": accessor(part["uvs"][used].astype("<f4"), 5126, "VEC2", 34962)} if "uvs" in part else {}),
            **({"COLOR_0": accessor(part["colours"][used].astype("<f4"), 5126, "VEC3", 34962)} if "colours" in part else {}),
            "JOINTS_0": accessor(joints, 5121, "VEC4", 34962),
            "WEIGHTS_0": accessor(weights, 5121, "VEC4", 34962, normalized=True),
        }
        primitives.append({"attributes": attributes, "material": part["material"],
                           "indices": accessor(triangles, 5123 if triangles.dtype == "<u2" else 5125, "SCALAR", 34963)})
    model = {
        "asset": {"version": "2.0", "generator": "vanta scripts/dressCast.py"},
        "scene": source.get("scene", 0), "scenes": source["scenes"], "nodes": source["nodes"],
        "meshes": [{"name": source["meshes"][0].get("name", "figure"), "primitives": primitives}],
        "skins": [{**source["skins"][0], "inverseBindMatrices": keep(source["skins"][0]["inverseBindMatrices"])}],
        "animations": [{**a, "samplers": [{**s, "input": keep(s["input"]), "output": keep(s["output"])} for s in a["samplers"]]} for a in source["animations"]],
        "materials": materials,
        "samplers": [{"magFilter": 9729, "minFilter": 9987}],
        "textures": [{"sampler": 0, "source": i} for i in range(len(images))],
        "images": [{"bufferView": add(data), "mimeType": "image/jpeg"} for data in images],
        "accessors": accessors, "bufferViews": views,
    }
    payload = b"".join(chunks)
    model["buffers"] = [{"byteLength": len(payload)}]
    text = json.dumps(model, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    Path(path).write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(payload))
                           + struct.pack("<II", len(text), 0x4E4F534A) + text
                           + struct.pack("<II", len(payload), 0x004E4942) + payload)


# ------------------------------------------------------------------ main

class Figure:
    """A generated body made ready: its face painted, and its maps and
    weights to the crowd's bones."""

    def __init__(self, role, bodies, rigs, portraits):
        self.role = role
        self.rig = rig = Rig(rigs / f"{role}.glb")
        self.body = body = Body(bodies / f"{role}.glb", rig.positions[:, 1].max())
        pixels = repaint(body)
        if role == "passenger_alt":
            pixels = back_of_belt(body, pixels)
        if role in ("steward", "seaman"):
            pixels = plain_badge(body, pixels)
        portrait = Image.open(portraits / f"{role}.png").convert("RGB")

        # The face: finer and rounder, then painted.
        size = np.array(FACE_HIGH) - FACE_LOW

        def on_view(p):
            return (p[..., 0] - FACE_LOW[0]) / size[0], (FACE_HIGH[1] - p[..., 1]) / size[1]

        def face_share(mask, depth, limit=0.02):
            u, v = on_view(body.positions)
            column = np.clip((u * mask.shape[1]).astype(int), 0, mask.shape[1] - 1)
            row = np.clip((v * mask.shape[0]).astype(int), 0, mask.shape[0] - 1)
            inside = (u > 0) & (u < 1) & (v > 0) & (v < 1) & (body.positions[:, 2] < depth[row, column] + limit)
            return mask[row, column] * inside

        _, mask, _, depth, tones = paint_face(body, pixels, role, portrait)
        refine(body, face_share(mask, depth)[body.triangles].max(1) > 0.02)
        round_off(body, face_share(mask, depth))
        if role not in LIFEJACKETS:
            hem(body, pixels, tones, role in BUTTONED)
            pixels = tidied(body, pixels, tones, BUTTONED.get(role, 0))
        painted, mask, own, depth, tones = paint_face(body, pixels, role, portrait)
        self.tone = tones[0]
        own = skin_tone(own, tones)
        self.skin = own + (painted - own) * mask[..., None]

        self.maps = maps_to(body, rig, role)
        self.collar = collar_of(body, pixels, tones)
        self.weights = weigh(body, rig, role, self.collar)
        # The hands, and the head and neck down to the collar.
        hands = self.weights[:, [rig.names.index(b) for b in ("hand.L", "hand.R")]].sum(1) > 0.3
        x, y, _ = body.positions.T
        bare = (hands | ((y > 1.44) & (np.abs(x) < 0.1))).astype(float)
        covered, (on,) = spread(body.uvs, body.triangles, pixels.shape[0], bare[:, None])
        # Past each piece's edge as at the edge, or it would show as a line.
        nearest = ndimage.distance_transform_edt(~covered, return_distances=False, return_indices=True)
        self.bare = on[..., 0][tuple(nearest)]
        self.cloth = skin_tone(pixels.astype("f4"), tones, self.bare)
        if role in SKIRTS:
            # The tops of the boots, inside the skirt, would show through it.
            of = lambda *bones: self.weights[:, [rig.names.index(b) for b in bones]].sum(1)[body.triangles].max(1)
            y = body.positions[body.triangles][:, :, 1]
            arms = (body.arm_weight(-1) + body.arm_weight(1))[body.triangles].max(1)
            hidden = (of("hips", "chest", "hem_back", "hem_front") < 0.5) & (y.min(1) > 0.17) & (y.max(1) < 0.6) & (arms < 0.5)
            body.triangles = body.triangles[~hidden]
        shares = face_share(mask, depth, 0.008)[body.triangles]
        self.on_view = np.stack(on_view(body.positions), 1)
        seen = self.on_view[body.triangles]
        self.face = (shares.max(1) > 0.01) & (body.normals[body.triangles][:, :, 2].max(1) < 0) & (seen.min((1, 2)) > 0) & (seen.max((1, 2)) < 1)

    def leads(self, bones):
        """The vertices held mostly by one of these bones."""
        return np.isin(self.weights.argmax(1), [self.rig.names.index(b) for b in bones])

    def weave(self):
        """Metres of cloth across the whole texture, typically."""
        p, t = self.body.positions[self.body.triangles], self.body.uvs[self.body.triangles]
        area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
        a, b = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
        flat = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0])
        return round(float(np.sqrt(area.sum() / flat.sum())), 3)

    def cuffed(self):
        """Cut straight across just past each wrist and closed there, the
        shirt cuff held by the sleeve: (positions, weights, the triangles
        left, which of them close it)."""
        names, body = self.rig.names, self.body
        positions, weights = body.positions.copy(), self.weights.copy()
        beyond, closes = np.zeros((2, len(positions)), bool)
        for side, s in ((-1, "L"), (1, "R")):
            line = body.sides[side]
            axis = unit(line["tip"] - line["wrist"])
            past = (positions - line["wrist"]) @ axis - CUFF
            arm = body.arm_weight(side) > 0.5
            over = arm & (past > 0)
            beyond |= arm & (past > CAP)
            closes |= over
            # What is past the cut is drawn in flat to the wrist's middle.
            flat = positions[over] - past[over, None] * axis
            middle = line["wrist"] + CUFF * axis
            positions[over] = middle + (flat - middle) * np.clip(1 - past[over, None] / CAP, 0, 1)
            hand, sleeve = names.index(f"hand.{s}"), names.index(f"sleeve.{s}")
            weights[:, sleeve] += weights[:, hand]
            weights[:, hand] = 0
        return positions, weights, ~beyond[body.triangles].all(1), closes[body.triangles].all(1)

    def beheadable(self, weights):
        """For a body the game gives another head: the head and neck held by
        the head bone alone, whose triangles come off with it, down to a
        strip of skin that lines the collar and stays with it. Cut at the
        collar itself, its edge would be the triangles' teeth. Returns
        (weights, the triangles wholly one or the other)."""
        names, (x, y, _) = self.rig.names, self.body.positions.T
        head, chest = names.index("head"), names.index("chest")
        weights = weights.copy()
        away, _ = cKDTree(self.body.positions[self.collar]).query(self.body.positions)
        off = ~self.collar & (y > THROAT) & (away > LINING) & (np.abs(x) < 0.2)
        weights[off] = np.eye(len(names))[head]
        weights[~off, chest] += weights[~off, head]
        weights[~off, head] = 0
        corners = off[self.body.triangles]
        return weights, corners.all(1) | ~corners.any(1)

    def seated(self, positions, weights):
        """The back of a long coat hangs from the hips when its wearer sits,
        clear of the floor; the front lies over the thighs. Returns
        (positions, weights, the triangles left)."""
        names, (x, y, z) = self.rig.names, self.body.positions.T
        positions, weights = positions.copy(), weights.copy()
        band = (y > 0.6) & (y < 0.9)
        hem = COATS[self.role]
        legs = [names.index(f"{bone}.{s}") for bone in ("thigh", "shin", "foot") for s in "LR"]
        behind = smoothstep(-0.01, 0.05, z - (z[band].min() + z[band].max()) / 2)
        back = behind * (y > hem) * (weights[:, legs].sum(1) > 0)
        weights[:, names.index("hips")] += (weights[:, legs] * back[:, None]).sum(1)
        weights[:, legs] *= 1 - back[:, None]
        positions[:, 1] += back * np.maximum(0, HIP - y) * 0.4
        corners = self.body.triangles
        torn = (behind[corners].max(1) > 0.3) & (y[corners].min(1) <= hem) & (y[corners].max(1) > hem)
        return positions, weights, ~torn

    def parts(self, rig, maps, keep, first, positions=None, held=None):
        """Posed on a rig: the cloth and the face, of the triangles in `keep`."""
        held = self.weights if held is None else held
        weights = np.zeros((len(held), len(rig.names)))
        for k, name in enumerate(self.rig.names):
            if name in rig.names:
                weights[:, rig.names.index(name)] = held[:, k]
        weights /= weights.sum(1, keepdims=True)
        positions, normals = pose(self.body.positions if positions is None else positions, self.body.normals, weights, rig.names, maps)
        common = {"positions": positions, "normals": uncreased(self.body, positions, normals), "weights": weights}
        return [{**common, "uvs": self.body.uvs, "material": first, "triangles": self.body.triangles[keep & ~self.face]},
                {**common, "uvs": self.on_view, "material": first + 1, "triangles": self.body.triangles[keep & self.face]}]

    def materials(self, first):
        return [material("Cloth", 0.86, first, weave=self.weave()), material("Skin", 0.55, first + 1, skin=True)]

    def images(self, side=CLOTH_TEXTURE, dye=None, tone=None):
        cloth = self.cloth if dye is None else dyed(self.cloth, dye)
        if tone is not None:
            cloth = skin_tone(cloth, (np.array(tone, float), self.tone), self.bare)
        return [jpeg(as_image(cloth).resize((side, side), Image.LANCZOS)), jpeg(as_image(self.skin), 90)]


def as_image(pixels):
    return Image.fromarray(np.clip(pixels, 0, 255).astype("u1"))


def dyed(pixels, dye):
    """The player's navy coat in another colour: the dark blue cloth only."""
    r, g, b = pixels[..., 0], pixels[..., 1], pixels[..., 2]
    blue = smoothstep(-2, 5, b - np.maximum(r, g)) * smoothstep(90, 60, b)
    # Where white has bled into it, it is no lighter than a fold in the light.
    light = np.minimum(1.6, pixels.mean(-1) / np.median(pixels.mean(-1)[blue > 0.9]))
    return pixels + blue[..., None] * (light[..., None] * np.array(dye, float) - pixels)


def dress(figure, out):
    parts = figure.parts(figure.rig, figure.maps, np.ones(len(figure.body.triangles), bool), 0)
    write(out / f"{figure.role}.glb", figure.rig, parts, figure.materials(0), figure.images())


# ------------------------------------------------------------- the band

# Each musician: the tailoring they wear, the coat's dye (the player's own
# is navy), and whose head, where it is not that body's. John, the leader
# and the bassist have faces of their own hung on in the game (HEADS in
# lib/titanic/heads.js): FACED is those faces' own skin, for the hands and
# the back of the neck.
FACED = {"violin_scarf": (178, 137, 124), "violin_lead": (182, 146, 134), "bass": (166, 130, 116)}
BAND = {
    "violin_scarf": ("concert", None, None),
    "violin": ("player", (58, 44, 36), None),
    "violin_lead": ("player", None, None),
    "cello": ("player", (26, 31, 44), "passenger"),
    "cello_young": ("player", (46, 46, 49), "concert"),
    "bass": ("player", (52, 45, 40), None),
}


def to_linear(srgb):
    c = np.asarray(srgb, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def held(rig, bones, tone=None):
    """What the old musician holds, or holds it with: those bones' triangles
    in their painted colours, or (hands) in a skin's tone, and rounder."""
    a = rig.primitive["attributes"]
    count = len(rig.positions)
    joints = rig.glb.accessor(a["JOINTS_0"]).astype(int)
    held_by = rig.glb.accessor(a["WEIGHTS_0"]).astype(float)
    weights = np.zeros((count, len(rig.names)))
    np.add.at(weights, (np.arange(count)[:, None], joints), held_by)
    weights /= weights.sum(1, keepdims=True)
    colours = rig.glb.accessor(a["COLOR_0"])
    colours = colours[:, :3].astype(float) / (np.iinfo(colours.dtype).max if colours.dtype.kind == "u" else 1)
    triangles = rig.glb.accessor(rig.primitive["indices"]).reshape(-1, 3).astype(np.int64)
    ours = np.isin(weights.argmax(1), [rig.names.index(b) for b in bones if b in rig.names])
    used, triangles = np.unique(triangles[ours[triangles].all(1)], return_inverse=True)
    part = SimpleNamespace(positions=rig.positions[used], normals=rig.glb.accessor(a["NORMAL"]).astype(float)[used],
                           uvs=np.hstack([colours[used], weights[used]]), triangles=triangles.reshape(-1, 3))
    if tone is not None:
        light = part.uvs[:, :3].mean(1)
        light = np.clip(light / np.percentile(light, 65), 0.45, 1.15)
        part.uvs[:, :3] = light[:, None] * to_linear(tone)
        part.weld = np.unique(part.positions.round(5), axis=0, return_inverse=True)[1].reshape(-1)
        for _ in range(2):
            refine(part, np.ones(len(part.triangles), bool))
        round_off(part, np.ones(len(part.positions)), rounds=3)
    return {"positions": part.positions, "normals": part.normals, "colours": part.uvs[:, :3], "weights": part.uvs[:, 3:], "triangles": part.triangles}


def seat(name, figures, rigs, out):
    wears, dye, face = BAND[name]
    band = Rig(rigs / f"{name}.glb")

    def maps(figure):
        """The crowd's maps, carried on to where the bones are in the
        playing pose."""
        return {bone: band.bind[bone] @ np.linalg.inv(figure.rig.bind[bone]) @ m for bone, m in figure.maps.items() if bone in band.bind}

    def head(figure):
        """The head's triangles, down to the collar behind and the chin."""
        corners = figure.body.triangles
        above = figure.body.positions[corners][:, :, 1].min(1) > NECK.get(figure.role, 1.53)
        return figure.face | (above & figure.leads(["head"])[corners].all(1))

    figure, donor = figures[wears], figures[face or wears]
    positions, weights, keep, closes = figure.cuffed()
    if "seat" in band.names:
        positions, weights, untorn = figure.seated(positions, weights)
        keep &= untorn
    if face:
        keep &= ~head(figure)
    if name in FACED:
        weights, whole = figure.beheadable(weights)
        keep &= whole
    tone = FACED.get(name, donor.tone)
    materials, images = figure.materials(0), figure.images(dye=dye, tone=tone)
    parts = figure.parts(band, maps(figure), keep & ~closes, 0, positions, weights)
    # Inside a sleeve it is dark: the darkest cloth they wear.
    inside = figure.parts(band, maps(figure), keep & closes, 0, positions, weights)[0]
    at = (figure.body.uvs * figure.cloth.shape[0]).astype(int).clip(0, figure.cloth.shape[0] - 1)
    light = ndimage.uniform_filter(figure.cloth.mean(-1), 25)[at[:, 1], at[:, 0]]
    parts.append({**inside, "uvs": np.broadcast_to(figure.body.uvs[light.argmin()], figure.body.uvs.shape)})
    if face:
        parts += donor.parts(band, maps(donor), head(donor), 2)
        materials += donor.materials(2)
        images += donor.images(side=CLOTH_TEXTURE // 2)
    parts = [part for part in parts if len(part["triangles"])]
    parts += [{**held(band, ("hand.L", "hand.R"), tone), "material": len(materials)},
              {**held(band, ("body", "bow", "seat")), "material": len(materials) + 1}]
    materials += [material("Hands", 0.55, skin=True), material("Instrument", 0.42)]
    write(out / f"{name}.glb", band, parts, materials, images)


def main():
    bodies, rigs, portraits, out = map(Path, sys.argv[1:5])
    names = sys.argv[5:] or [*sorted(FACES), *BAND]
    out.mkdir(parents=True, exist_ok=True)
    needed = {n for n in names if n in FACES} | {r for n in names if n in BAND for r in (BAND[n][0], BAND[n][2]) if r}
    figures = {role: Figure(role, bodies, rigs, portraits) for role in sorted(needed)}
    for name in names:
        seat(name, figures, rigs, out) if name in BAND else dress(figures[name], out)
        print(name, (out / f"{name}.glb").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
