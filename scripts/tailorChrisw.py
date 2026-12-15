"""Rebuild Chrisw in Blender 4.3.2. See docs/studio.md for the source revision.
Work in glTF bind space (+Y up) to preserve the original skeleton, inverse
binds and four hand-painted atlases without re-exporting the rig.
"""
import hashlib
import json
import struct
import sys
from math import copysign, cos, sin, exp, pi
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

src, dst = map(Path, sys.argv[sys.argv.index("--") + 1:])
raw = src.read_bytes()
# Pattern pieces and guides below depend on this exact vertex order.
if hashlib.sha256(raw).hexdigest() != "54d3c2b8e3808797e772ec3b003ed7bfe8c3349097e650948ccb03fa0013ddb5":
    raise ValueError("Expected the original Pine Gap studio model (see docs/studio.md)")
length = struct.unpack_from("<I", raw, 12)[0]
model = json.loads(raw[20:20+length])
payload = raw[28+length:]
parts = [payload[v["byteOffset"]:v["byteOffset"]+v["byteLength"]] for v in model["bufferViews"]]
attributes = model["accessors"]


def read(index, width, dtype="<f4"):
    return np.frombuffer(parts[attributes[index]["bufferView"]], dtype=dtype).reshape(-1, width).tolist()


positions = list(map(Vector, read(0, 3)))
normals = list(map(Vector, read(1, 3)))
uv = list(map(Vector, read(2, 2)))
joints = read(3, 4, "u1")
weights = read(4, 4)
faces = [read(i, 3, "<u2") for i in range(6, 10)]
original = len(positions)


def refine(triangles, strength):
    # Offset each shared midpoint along the average tangent-plane normal.
    cache = {}
    refined = []

    def edge(a, b):
        key = tuple(sorted((a, b)))
        if key in cache:
            return cache[key]
        index = cache[key] = len(positions)
        normal = (normals[a] + normals[b]).normalized()
        delta = positions[b] - positions[a]
        offset = (normals[b].dot(delta) - normals[a].dot(delta)) * .125
        positions.append((positions[a]+positions[b])*.5 + normal * offset * strength)
        normals.append(normal)
        uv.append((uv[a]+uv[b])*.5)
        influence = {}
        for v in (a, b):
            for j, w in zip(joints[v], weights[v]):
                influence[j] = influence.get(j, 0) + w
        order = sorted(influence, key=influence.get, reverse=True)[:4]
        total = sum(influence[j] for j in order)
        joints.append(order + [0]*(4-len(order)))
        weights.append([influence[j]/total for j in order] + [0.]*(4-len(order)))
        return index

    for a, b, c in triangles:
        x, y, z = edge(a,b), edge(b,c), edge(c,a)
        refined.extend(((a,x,z), (x,b,y), (z,y,c), (x,y,z)))
    return refined


def weld_normals(triangles):
    # Give duplicate positions along UV cuts the same curvature.
    shared = {}
    for i in sorted({v for tri in triangles for v in tri}):
        shared.setdefault(tuple(positions[i]), []).append(i)
    for group in shared.values():
        if len(group) > 1:
            avg = sum((normals[i] for i in group), Vector()).normalized()
            for i in group:
                normals[i] = avg


weld_normals(faces[0])
faces[0] = refine(refine(faces[0], .67), .63)
weld_normals(faces[1])
face = [tri for tri in faces[1] if max(tri) < 293]
# The source hands are a six-sided box with four-sided spikes for fingers
# and a four-sided thumb stub. Leave those vertices loose; new hands are
# grown below.
source_digits = set(range(1258, 1422))
hands_neck = [tri for tri in faces[1] if 619 <= min(tri) < 1422 and not set(tri) & source_digits]
hair = [tri for tri in faces[1] if 293 <= min(tri) < 619 or min(tri) >= 1422]
assert len(face)+len(hands_neck)+len(hair) == len([t for t in faces[1] if not set(t) & source_digits])
faces[1] = hair + refine(refine(face, .54), .5) + refine(hands_neck, .68)
frames = [tri for tri in faces[2] if max(tri) < 585]
faces[2] = [tri for tri in faces[2] if min(tri) >= 585] + refine(frames, .66)

# Pinch the wool at the elbow, knee and ankle. The folds move with the rig.
for i in {v for tri in faces[0] for v in tri}:
    x, y, z = positions[i]
    a = abs(x)
    if .23 < a < .64 and y > 1.3:
        k = a + .22*z + .11*(y-1.42)
        fold = .0053 * sin(k*129) * exp(-((a-.44)/.087)**2)
        fold += .0026 * sin(k*155) * exp(-((a-.58)/.03)**2)
    elif .105 < y < .8:
        t = y + .21*z - .22*a
        fold = .005 * sin(86*t) * exp(-((y-.49)/.098)**2)
        fold += .004 * sin(100*t) * exp(-((y-.19)/.048)**2)
    elif .88 < y < 1.38 and z < -.04:
        fold = .003 * sin(63*x + sin(9*y)) * exp(-((y-1.1)/.22)**2)
    else:
        continue
    positions[i] += normals[i] * fold

# Two tapered strands around each of the 106 eleven-ring hair guides.
for k, start in enumerate(range(1845, original, 77)):
    rings = [positions[i:i+7] for i in range(start, start+77, 7)]
    centers = [sum(ring, Vector()) / 7 for ring in rings]
    for j in range(1,10):
        for side in range(7):
            i = start+j*7+side
            positions[i] = positions[i]*.56 + (positions[i-7]+positions[i+7])*.22
    for strand in range(2):
        first = len(positions)
        for j, center in enumerate(centers):
            axis = (centers[min(j+1,10)]-centers[max(j-1,0)]).normalized()
            u = (rings[j][0] - center).normalized()
            v = axis.cross(u).normalized()
            theta = k*2.4 + strand*pi + j*(.91+.25*sin(k))
            radius = (rings[j][0]-center).length * 1.08 + .0017*sin(pi*j/10)
            point = center + radius*(u*cos(theta)+v*sin(theta))
            for side in range(3):
                angle = side*2*pi/3
                n = (u*cos(angle)+v*sin(angle)).normalized()
                positions.append(point+n*(.00135-.0001*j))
                normals.append(n)
                uv.append(uv[start+j*7+side])
                joints.append(joints[start])
                weights.append(weights[start])
                if j:
                    a = first+(j-1)*3+side
                    b = first+(j-1)*3+(side+1)%3
                    faces[1].extend(((a,b,b+3),(a,b+3,a+3)))

# Grow new hands. The palm is a rounded box from the wrist (inside the
# sleeve) to a domed knuckle line, with a thenar pad and knuckle bumps. Each
# finger is a tapered elliptical tube with a knuckle swelling, a fuller pad,
# a nail and a domed tip. It curves gently toward the palm and is skinned
# across both finger joints, so it bends at the knuckle and again mid-finger.
# Build the left hand (palm toward -Y, thumb toward +Z), then mirror it.
FOREARM, HAND, FINGER, KNUCKLE = 11, 12, 13, 14
FINGERS = [(.744, .0195, 1.4125, .08, .0089, .04),  # base x, z, y, length, half-width, fan
           (.746, .001, 1.4135, .088, .0093, 0),
           (.744, -.0175, 1.4125, .083, .0088, -.035),
           (.739, -.036, 1.4105, .066, .0076, -.08)]


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def digit(base, axis, dorsal, length, width, joints, skin):
    """joints: [(fraction of length, bend toward the palm)]; skin(a) -> {joint: weight}."""
    sides = 10
    axis = axis.normalized()
    dorsal = (dorsal - axis * dorsal.dot(axis)).normalized()
    tip_radius = width * .8
    shaft = length - tip_radius
    stations = [shaft * r / 22 for r in range(23)]
    stations += [shaft + tip_radius * sin(pi / 2 * r / 6) for r in range(1, 6)]
    rings = len(stations) - 1
    # Walk the centreline, turning toward the palm at each joint.
    centre, frames = base.copy(), []
    for r, a in enumerate(stations):
        frames.append((centre.copy(), axis.copy(), dorsal.copy(), a))
        if r == rings:
            break
        step = stations[r + 1] - a
        for at, bend in joints:
            if a < at * length <= a + step:
                side = axis.cross(dorsal).normalized()
                axis = (axis * cos(bend) - dorsal * sin(bend)).normalized()
                dorsal = side.cross(axis).normalized()
        centre = centre + axis * step
    first = len(positions)
    for r, (c, t, u, a) in enumerate(frames):
        f = a / length
        v = t.cross(u).normalized()
        swell = 1 + sum(.05 * exp(-((f - at) / .045) ** 2) for at, _ in joints) + .1 * exp(-(f / .07) ** 2)
        w = width * (1 - .2 * f) * swell
        # Close the last tip_radius into a dome.
        dome = max(0, a - shaft) / tip_radius
        scale = (1 - min(dome, 1) ** 2) ** .5
        for k in range(sides):
            theta = 2 * pi * k / sides
            up = sin(theta)
            h = w * (.8 if up > 0 else .92 + .08 * exp(-((f - .86) / .07) ** 2))
            offset = v * cos(theta) * w * scale + u * up * h * scale
            # A true dome: the normal turns from the side to the axis along a quarter circle.
            normal = (v * cos(theta) / w + u * up / h).normalized() * scale + t * min(dome, 1)
            nail = up > .7 and f > .8 and dome < .35
            add_vertex(c + offset, normal,
                       Vector((.841, .86)) if nail else Vector((.868 - .068 * (1 + up) / 2, .84 + .06 * f)),
                       skin(a))
            if r:
                p, q = first + (r - 1) * sides + k, first + (r - 1) * sides + (k + 1) % sides
                new_tris.extend(((p, q, q + sides), (p, q + sides, p + sides)))
    tip = len(positions)
    c, t, u, a = frames[-1]
    add_vertex(c + t * tip_radius * .02, t, Vector((.834, .9)), skin(length))
    last = first + rings * sides
    for k in range(sides):
        new_tris.append((last + k, last + (k + 1) % sides, tip))


def add_vertex(p, n, t, weight):
    positions.append(p)
    normals.append(n.normalized())
    uv.append(t)
    order = sorted(weight, key=weight.get, reverse=True)
    joint_list.append(order + [0] * (4 - len(order)))
    weight_list.append([weight[j] for j in order] + [0.] * (4 - len(order)))


def palm():
    keys = [.664, .69, .707, .73, .748]
    profile = {"z": [-.008, -.0085, -.0085, -.008, -.0075], "w": [.029, .036, .042, .042, .039],
               "y": [1.4155, 1.4155, 1.415, 1.4138, 1.4128], "h": [.019, .017, .0155, .0128, .0098]}

    def at(name, x):
        values = profile[name]
        for k in range(len(keys) - 1):
            if x <= keys[k + 1]:
                t = smooth(keys[k], keys[k + 1], x)
                return values[k] + (values[k + 1] - values[k]) * t
        return values[-1]

    sides, n, reach = 24, 2.6, .013
    stations = [.664 + (.748 - .664) * r / 20 for r in range(21)]
    stations += [.748 + reach * sin(pi / 2 * r / 6) for r in range(1, 6)]
    first = len(positions)
    for r, x in enumerate(stations):
        dome = max(0, x - .748) / reach
        scale = (1 - min(dome, 1) ** 2) ** .5
        a, b = at("w", x) * scale, at("h", x) * scale
        hand = .22 + .78 * smooth(.664, .69, x)
        finger = .5 * smooth(.736, .757, x)
        weight = {FOREARM: 1 - hand, HAND: hand} if hand < 1 else {HAND: 1 - finger, FINGER: finger}
        if not finger and hand >= 1:
            weight = {HAND: 1.}
        for k in range(sides):
            theta = 2 * pi * k / sides
            c, s_ = cos(theta), sin(theta)
            pz = copysign(abs(c) ** (2 / n), c)
            py = copysign(abs(s_) ** (2 / n), s_)
            z, y = at("z", x) + a * pz, at("y", x) + b * py
            if py < 0:  # palm side: thenar pad under the thumb, a softer pad opposite
                y -= .005 * exp(-((x - .693) / .018) ** 2) * exp(-((pz - .55) / .4) ** 2) * (-py)
                y -= .0025 * exp(-((x - .705) / .022) ** 2) * exp(-((pz + .6) / .35) ** 2) * (-py)
            else:  # back of the hand: a knuckle over each finger
                y += sum(.0019 * exp(-((x - .743) / .006) ** 2) * exp(-((z - fz) / .0055) ** 2)
                         for _, fz, *_ in FINGERS) * py
            gz = copysign(abs(pz) ** (n - 1), pz) / max(a, 1e-4)
            gy = copysign(abs(py) ** (n - 1), py) / max(b, 1e-4)
            normal = Vector((0, gy, gz)).normalized() * scale + Vector((min(dome, 1), 0, 0))
            add_vertex(Vector((x, y, z)), normal,
                       Vector((.868 - .068 * (1 + s_) / 2, .84 + .05 * (x - .664) / .094)), weight)
            if r:
                p, q = first + (r - 1) * sides + k, first + (r - 1) * sides + (k + 1) % sides
                new_tris.extend(((p, q, q + sides), (p, q + sides, p + sides)))
    last = first + (len(stations) - 1) * sides
    add_vertex(Vector((.748 + reach, at("y", .748), at("z", .748))), Vector((1, 0, 0)),
               Vector((.834, .89)), {HAND: .5, FINGER: .5})
    for k in range(sides):
        new_tris.append((last + k, last + (k + 1) % sides, len(positions) - 1))


def finger_skin(length, pip):
    def skin(a):
        if a < pip * length - .009:
            f = .45 + .55 * smooth(.002, .016, a)
            return {HAND: 1 - f, FINGER: f} if f < 1 else {FINGER: 1.}
        k = smooth(pip * length - .009, pip * length + .009, a)
        return {FINGER: 1 - k, KNUCKLE: k} if 0 < k < 1 else {(KNUCKLE if k else FINGER): 1.}
    return skin


joint_list, weight_list, new_tris = [], [], []
start = len(positions)
up = Vector((0, 1, 0))
# base x, z, y, length, half-width, fan (radians toward +Z)
palm()
for x, z, y, length, width, fan in FINGERS:
    digit(Vector((x, y, z)), Vector((cos(fan), -.03, sin(fan))), up, length, width,
          [(.5, .1), (.78, .08)], finger_skin(length, .5))
digit(Vector((.702, 1.406, .024)), Vector((.75, -.4, .52)), Vector((0, .3, 1)),
      .072, .0108, [(.45, .14), (.74, .16)], lambda a: {HAND: 1.})
# Mirror onto the right hand: joints 18-20 are the right hand and finger.
count = len(positions) - start
mirror = {FOREARM: 17, HAND: 18, FINGER: 19, KNUCKLE: 20}
for i in range(start, start + count):
    p, n = positions[i], normals[i]
    positions.append(Vector((-p.x, p.y, p.z)))
    normals.append(Vector((-n.x, n.y, n.z)))
    uv.append(uv[i].copy())
joint_list += [[mirror.get(j, j) for j in js] for js in joint_list]
weight_list += [list(w) for w in weight_list]
new_tris += [(a + count, c + count, b + count) for a, b, c in new_tris]
joints.extend(joint_list)
weights.extend(weight_list)
# Wind every new triangle outward.
for i, (a, b, c) in enumerate(new_tris):
    n = (positions[b] - positions[a]).cross(positions[c] - positions[a])
    if n.dot(normals[a] + normals[b] + normals[c]) < 0:
        new_tris[i] = (a, c, b)
faces[1].extend(new_tris)

# Compute angle-weighted shading with Blender. All four primitives share a
# vertex stream, so ignore loose vertices outside the current primitive.
for material in (0,1):
    mesh = bpy.data.meshes.new(("Tailoring", "Portrait")[material])
    mesh.from_pydata(positions, [], faces[material])
    mesh.update()
    assert not mesh.validate()
    for i in sorted({v for tri in faces[material] for v in tri}):
        vert = mesh.vertices[i]
        if i >= original and vert.normal.length > .5:
            normals[i] = normals[i].lerp(vert.normal, .74 if not material else .25).normalized()
    bpy.data.meshes.remove(mesh)

# Anchor spun brass buttons to the coat's outer edge.
outer = [i for i in {v for tri in faces[0] for v in tri}
         if uv[i].x > .9 and uv[i].y < .4 and positions[i].z > .07]
for height in (.97, 1.077, 1.18, 1.28):
    v = min(outer, key=lambda i: abs(positions[i].y-height)+abs(uv[i].x-.971))
    center = positions[v]
    n = normals[v]
    right = Vector((0,1,0)).cross(n).normalized()
    up = n.cross(right)
    first = len(positions)
    for ring, (radius, lift) in enumerate([(.008,-.003),(.011,.002),(.009,.005),(.002,.0055)]):
        for k in range(12):
            radial = right*cos(k*pi/6)+up*sin(k*pi/6)
            positions.append(center + n*lift + radial*radius)
            normals.append((n*(.14 if ring<2 else 1)+radial*(1 if ring<2 else .13)).normalized())
            uv.append(Vector((.39,.15)))
            joints.append(joints[v])
            weights.append(weights[v])
            if ring:
                a, b = first+(ring-1)*12+k, first+(ring-1)*12+(k+1)%12
                faces[2].extend(((a,b,b+12),(a,b+12,a+12)))

assert len(positions) < 65536
for i,n in enumerate(normals):
    if n.length < .5:
        normals[i] = Vector((0,1,0))
xyz = np.array(positions, dtype="<f4")
attributes[0].update(min=xyz.min(axis=0).tolist(), max=xyz.max(axis=0).tolist())
for i, values, dtype in [(0,xyz,"<f4"),(1,normals,"<f4"),(3,joints,"u1")]:
    parts[i] = np.array(values, dtype=dtype).tobytes()
    attributes[i]["count"] = len(values)
# Normalized integer streams require no extra browser decoder.
assert np.min(uv) >= 0 and np.max(uv) <= 1
for i, stream in [(2,uv), (4,weights)]:
    quantized = np.rint(np.asarray(stream)*65535).astype(np.int32)
    if i == 4:
        quantized[np.arange(len(weights)),quantized.argmax(axis=1)] += 65535 - quantized.sum(axis=1)
    assert quantized.min() >= 0 and quantized.max() <= 65535
    parts[i] = quantized.astype("<u2").tobytes()
    attributes[i].update(componentType=5123, normalized=True, count=len(stream))
for i, triangles in enumerate(faces):
    parts[10+i] = np.array(triangles, dtype="<u2").tobytes()
    attributes[6+i]["count"] = 3*len(triangles)
for view in model["bufferViews"][:5]:
    view["target"] = 34962
for view in model["bufferViews"][10:]:
    view["target"] = 34963

binary = bytearray()
for view, data in zip(model["bufferViews"],parts):
    view.update(byteOffset=len(binary),byteLength=len(data))
    binary.extend(data)
    binary.extend(bytes(-len(binary)%4))
model["buffers"][0]["byteLength"] = len(binary)
model["asset"]["generator"] = "Vanta / Blender " + bpy.app.version_string
header = json.dumps(model,separators=(",",":")).encode()
header += b" " * (-len(header)%4)
dst.write_bytes(struct.pack("<4sIII4s",b"glTF",2,28+len(header)+len(binary),len(header),b"JSON")
                + header + struct.pack("<I4s",len(binary),b"BIN\0") + binary)
print(len(positions), "vertices,", sum(map(len,faces)), "triangles")
