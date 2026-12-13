"""Rebuild Chrisw in Blender 4.3.2. See docs/studio.md for the source revision.
Work in glTF bind space (+Y up) to preserve the original skeleton, inverse
binds and four hand-painted atlases without re-exporting the rig.
"""
import hashlib
import json
import struct
import sys
from math import cos, sin, exp, pi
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
hands_neck = [tri for tri in faces[1] if 619 <= min(tri) < 1422]
hair = [tri for tri in faces[1] if 293 <= min(tri) < 619 or min(tri) >= 1422]
assert len(face)+len(hands_neck)+len(hair) == len(faces[1])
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
