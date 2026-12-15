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
# The source neck is an eight-sided tube; it is replaced below as well.
source_digits = set(range(1258, 1422)) | set(range(619, 655))
hands_neck = [tri for tri in faces[1] if 619 <= min(tri) < 1422 and not set(tri) & source_digits]
hair = [tri for tri in faces[1] if 293 <= min(tri) < 619 or min(tri) >= 1422]
assert len(face)+len(hands_neck)+len(hair) == len([t for t in faces[1] if not set(t) & source_digits])


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# The source nose is a single raised vertex pair. Set it back on the
# cheek line, then sculpt the face below on a finer grid.
for i, z in ((106, .0807), (91, .083)):
    positions[i].z = z
    normals[i] = (normals[121] + normals[75]).normalized()
# The ears are flat two-sided cards; replace them with modelled auricles.
card = [tri for tri in face if min(tri) >= 245]
face = [tri for tri in face if max(tri) < 245]
assert len(card) + len(face) == len([tri for tri in faces[1] if max(tri) < 293])
# Widen the jaw at its angle and drop its lower border. The source closes
# the head with a fan whose hub rises back into the skull, which reads as a
# long sloping underside; lower the hub so the chin meets the throat.
for i in sorted({v for tri in face for v in tri}):
    x, y, z = positions[i]
    if y < 1.665 and z > -.06:
        reach = smooth(1.665, 1.615, y) * (1 - smooth(.02, .055, z))
        positions[i].x = x * (1 + .15*reach)
        positions[i].y = y - .006 * reach * smooth(.01, .035, abs(x))
for i in range(203, 217):
    positions[i] = Vector((0, 1.585, .012))
face = refine(refine(refine(face, .54), .5), .5)
faces[1] = hair + face + refine(hands_neck, .68)
frames = [tri for tri in faces[2] if max(tri) < 585]
# Tuck the temple tips in against the head so they pass behind the ears.
for i in sorted({v for tri in frames for v in tri}):
    x, y, z = positions[i]
    if abs(x) > .06 and z < -.006:
        positions[i].x -= copysign(.009, x) * smooth(-.006, -.02, z)
faces[2] = [tri for tri in faces[2] if min(tri) >= 585] + refine(frames, .66)


def bump(du, dv, su, sv):
    return exp(-(du/su)**2 - (dv/sv)**2)


def ridge(t):
    return max(0., 1-t*t)**2


def sculpt(u, v):
    # Landmarks are read off the painted atlas: one atlas unit is about
    # 0.36 m down the face. Returns (offset along +Z, offset along normal).
    du, dv = u - .498, v
    a = abs(du)
    forward = along = 0.
    # Nose: a narrow dorsum from the sellion to a rounded tip, alar wings
    # with a crease above them, and a columella tucked toward the lip.
    rise = smooth(.315, .432, v)
    fall = 1 - smooth(.437, .462, v)
    width = .016 + .019*smooth(.33, .44, v)
    forward += .0215 * rise**1.15 * fall * ridge(a/width)
    forward += .0035 * bump(du, v-.43, .016, .011)
    forward -= .0028 * bump(du, v-.458, .01, .006)
    wing = bump(a-.036, v-.447, .012, .011)
    forward += .0075 * wing
    forward -= .0022 * bump(a-.049, v-.441, .004, .012)
    # Brow ridge, glabella and the eye sockets under them.
    along += .0042 * bump(a-.083, v-.29, .05, .015)
    forward += .0012 * bump(du, v-.305, .02, .014)
    along -= .006 * bump(a-.079, v-.334, .042, .026)
    along -= .003 * bump(a-.052, v-.35, .014, .02)
    along += .0032 * bump(a-.084, v-.344, .026, .012)
    # Cheekbones, with a soft hollow below them.
    along += .0062 * bump(a-.155, v-.4, .048, .035)
    # Temples recede and the jaw turns at the angle of the mandible.
    along -= .0035 * bump(a-.21, v-.29, .04, .05)
    along += .003 * bump(a-.2, v-.6, .045, .05)
    along -= .0024 * bump(a-.14, v-.505, .035, .04)
    # Nasolabial folds from the wings toward the mouth corners.
    s = (v - .45) / .08
    if 0 < s < 1.2:
        along -= .0013 * exp(-((a - (.05 + .04*s)) / .007)**2) * sin(pi*min(s, 1)) ** .6
    # Muzzle, lips, mouth line and chin.
    forward += .0028 * bump(du, v-.515, .075, .06)
    forward += .0024 * bump(du, v-.503, .056, .011) * (1 - .35*bump(du, v-.49, .008, .012))
    forward -= .0021 * bump(du, v-.523, .08, .0045)
    along -= .0016 * bump(a-.084, v-.523, .009, .008)
    forward += .0028 * bump(du, v-.545, .048, .011)
    forward -= .0024 * bump(du, v-.577, .05, .011)
    forward += .0036 * bump(du, v-.618, .04, .024)
    return forward, along


face_vertices = sorted({v for tri in face for v in tri})
front = [i for i in face_vertices if .26 < uv[i].x < .74 and .22 < uv[i].y < .7]
moved = {}
for i in front:
    forward, along = sculpt(*uv[i])
    moved[i] = Vector((0, 0, forward)) + normals[i]*along
# Duplicate positions (the mouth line, UV cuts) move as one.
shared = {}
for i in front:
    shared.setdefault(tuple(positions[i]), []).append(i)
for group in shared.values():
    offset = sum((moved[i] for i in group), Vector()) / len(group)
    for i in group:
        positions[i] = positions[i] + offset
# Keep skin 2.5 mm behind the frames and lenses so they rest on the nose.
glass = np.array(positions, dtype=float)
skin = np.array([positions[i] for i in front], dtype=float)
limit = np.full(len(front), np.inf)
for tri in faces[2] + faces[3]:
    corner = glass[list(tri)]
    if corner[:, 2].min() < .075:
        continue
    (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = corner
    area = (x1-x0)*(y2-y0) - (x2-x0)*(y1-y0)
    if abs(area) < 1e-12:
        continue
    pad = .0015
    near = np.where((skin[:, 0] > corner[:, 0].min()-pad) & (skin[:, 0] < corner[:, 0].max()+pad)
                    & (skin[:, 1] > corner[:, 1].min()-pad) & (skin[:, 1] < corner[:, 1].max()+pad))[0]
    for k in near:
        x, y = skin[k, :2]
        b1 = ((x-x0)*(y2-y0) - (x2-x0)*(y-y0)) / area
        b2 = ((x1-x0)*(y-y0) - (x-x0)*(y1-y0)) / area
        if min(b1, b2, 1-b1-b2) > -.15:
            limit[k] = min(limit[k], z0 + b1*(z1-z0) + b2*(z2-z0) - .0025)
for k, i in enumerate(front):
    if positions[i].z > limit[k]:
        positions[i].z = limit[k]
sculpted = set(front) | {91, 106} | {i for i in face_vertices if positions[i].y < 1.67}


def ear(side):
    # Grow one auricle from a ring of stations: across the front from the
    # concha out to the helix, over the rolled rim, then back into the head.
    back = Vector((side*.4, 0, -.92)).normalized()
    out = Vector((side*.92, 0, .4)).normalized()
    root = Vector((side*.0615, 1.68, -.009))
    hub = Vector((.011, -.004))
    stations = [(.06 + .94*k/13, None) for k in range(14)]
    stations += [(1.025, "crest"), (1.04, .0005), (1.025, -.003), (.99, -.0045)]
    stations += [(r, -.005 - (1-r)*.035) for r in (.93, .8, .65, .5)]
    segments = 40
    first = len(positions)
    for t in (2*pi*k/segments for k in range(segments)):
        span = .0165 * (1 - .35*max(0., -sin(t))**2)
        edge = Vector((.0165 + span*cos(t), .002 + .031*sin(t)))
        helix = smooth(-.7, .2, cos(t - pi/4))
        lobe = smooth(-.55, -.9, sin(t))
        for r, lift in stations:
            b, y = hub + (edge - hub)*r
            h = .006*smooth(0, .012, b) - .003
            if lift is None:
                h += -.0045 * (1 - smooth(.22, .55, r))
                h += .003 * exp(-((r-.62)/.1)**2) * helix
                h -= .0016 * exp(-((r-.8)/.05)**2) * helix
                h += .0042 * smooth(.86, .99, r) * helix + .0022 * lobe * smooth(.4, .9, r)
                h += .005 * exp(-((b-.002)**2 + (y+.006)**2) / .004**2)
            elif lift == "crest":
                h += .0045*helix + .001 + .001*lobe
            else:
                h += lift
            positions.append(root + back*b + Vector((0, y, 0)) + out*h)
            normals.append(out.copy())
            uv.append(Vector((.629 + min(max(b, 0), .034)*3.45, .816 + min(max(.033 - y, 0), .062)*2.9)))
            joints.append([5, 0, 0, 0])
            weights.append([1., 0., 0., 0.])
    rings = len(stations)
    hub_vertex = len(positions)
    b, y = hub
    positions.append(root + back*b + Vector((0, y, 0)) + out*(.006*smooth(0, .012, b) - .0075))
    normals.append(out.copy())
    uv.append(Vector((.629 + b*3.45, .816 + (.033 - y)*2.9)))
    joints.append([5, 0, 0, 0])
    weights.append([1., 0., 0., 0.])
    tris = []
    for k in range(segments):
        a, c = first + k*rings, first + (k+1) % segments * rings
        tris.append((hub_vertex, a, c))
        for j in range(rings - 1):
            tris.extend(((a+j, a+j+1, c+j+1), (a+j, c+j+1, c+j)))
    p0, p1, p2 = (positions[v] for v in tris[0])
    if (p1-p0).cross(p2-p0).dot(out) < 0:
        tris = [(a, c, b) for a, b, c in tris]
    faces[1].extend(tris)
    sculpted.update(range(first, len(positions)))


ear(1)
ear(-1)


def spline(keys, values, y):
    # Catmull-Rom through the profile keys.
    k = min(max(int(np.searchsorted(keys, y)) - 1, 0), len(keys) - 2)
    t = (y - keys[k]) / (keys[k+1] - keys[k])
    p0, p1 = values[max(k-1, 0)], values[k]
    p2, p3 = values[k+1], values[min(k+2, len(values)-1)]
    return .5*(2*p1 + (p2-p0)*t + (2*p0-5*p1+4*p2-p3)*t*t + (3*p1-p0-3*p2+p3)*t**3)


def neck():
    # A fuller neck that stays inside the shirt collar, leans back to meet
    # the skull behind the ears, and carries the larynx, the
    # sternocleidomastoid bands and the trapezius at the nape.
    keys = [1.49, 1.52, 1.545, 1.57, 1.595, 1.62, 1.645, 1.675]
    fronts = [.036, .0365, .042, .045, .041, .031, .023, .012]
    backs = [-.056, -.056, -.066, -.074, -.08, -.086, -.09, -.083]
    widths = [.047, .048, .0515, .0525, .052, .049, .045, .034]
    binds = [(1.4922, {3: .5, 4: .5}), (1.553, {4: 1.}), (1.5894, {4: .5, 5: .5}),
             (1.6112, {4: .12, 5: .88}), (1.64, {5: 1.})]
    rings, segments = 26, 40
    first = len(positions)
    for r in range(rings):
        y = keys[0] + (keys[-1] - keys[0]) * r / (rings - 1)
        front, back, width = (spline(keys, v, y) for v in (fronts, backs, widths))
        centre, depth = (front + back) / 2, (front - back) / 2
        k = min(max(int(np.searchsorted([b[0] for b in binds], y)) - 1, 0), len(binds) - 2)
        (y0, w0), (y1, w1) = binds[k], binds[k+1]
        t = min(max((y - y0) / (y1 - y0), 0), 1)
        blend = {j: w0.get(j, 0)*(1-t) + w1.get(j, 0)*t for j in set(w0) | set(w1)}
        order = sorted((j for j in blend if blend[j] > 0), key=lambda j: (-blend[j], j))
        sternum = smooth(1.53, 1.555, y) * (1 - smooth(1.6, 1.635, y))
        nape = smooth(1.545, 1.57, y) * (1 - smooth(1.595, 1.63, y))
        # Square-shouldered low down, elliptical where it meets the skull.
        n = 2.5 - .5*smooth(1.57, 1.62, y)
        for step in range(segments + 1):
            theta = -pi/2 + 2*pi*step/segments
            s, c = sin(theta), cos(theta)
            x = width * copysign(abs(s)**(2/n), s)
            z = centre + depth * copysign(abs(c)**(2/n), c)
            radial = Vector((x/width, 0, (z-centre)/depth)).normalized()
            a = abs((theta + pi) % (2*pi) - pi)
            band = .4 + 1.45*smooth(1.505, 1.65, y)
            relief = .0035 * exp(-((a-band)/.26)**2) * sternum
            relief += .0045 * exp(-(a/.28)**2 - ((y-1.565)/.009)**2)
            relief += (.002*exp(-((a-pi+.42)/.2)**2) - .0015*exp(-((pi-a)/.15)**2)) * nape
            positions.append(Vector((x, y, z)) + radial*relief)
            normals.append(radial)
            # The atlas paints a shadow along the top of the neck strip; keep
            # it under the chin only.
            shade = .70 + .045*smooth(.9, 1.6, a)
            uv.append(Vector((.629 + .367*step/segments, max(.809 - .75*(y - 1.4922), shade))))
            joints.append(order + [0]*(4-len(order)))
            weights.append([blend[j] for j in order] + [0.]*(4-len(order)))
    tris = []
    for r in range(rings - 1):
        for step in range(segments):
            a = first + r*(segments+1) + step
            b = a + segments + 1
            tris.extend(((a, a+1, b+1), (a, b+1, b)))
    p0, p1, p2 = (positions[v] for v in tris[0])
    if (p1-p0).cross(p2-p0).dot(normals[tris[0][0]]) < 0:
        tris = [(a, c, b) for a, b, c in tris]
    faces[1].extend(tris)
    sculpted.update(range(first, len(positions)))
    return tris


throat = neck()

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
        if i in sculpted and vert.normal.length > .5:
            normals[i] = vert.normal.copy()
        elif i >= original and vert.normal.length > .5:
            normals[i] = normals[i].lerp(vert.normal, .74 if not material else .25).normalized()
    bpy.data.meshes.remove(mesh)
weld_normals(face)
weld_normals(throat)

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
