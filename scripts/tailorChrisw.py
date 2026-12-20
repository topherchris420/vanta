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
from mathutils.bvhtree import BVHTree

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


# Turn down the outer edge of the stand collar onto the shoulder.
for i in range(1038, 1077):
    x, y, z = positions[i]
    edge = i < 1051
    positions[i].y -= (.038 if edge else .015) + max(z,0)*(.18 if edge else .08)
    positions[i].x *= 1.055 if edge else .985
    positions[i].z += .011 if z > 0 else 0
# Keep the undershirt tucked in at the armholes.
for i in range(655, 720):
    x, y, z = positions[i]
    if abs(x) > .1:
        positions[i].x *= .87
        positions[i].z *= .87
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
# Relax the coarse lower jaw before subdividing. Weld the split UV seams
# during relaxation, keeping the lip landmarks and ears fixed.
def soften_jaw(tris):
    linked = {}
    for tri in tris:
        corners = [tuple(positions[i]) for i in tri]
        for point in corners:
            linked.setdefault(point, set()).update(corners)
    replacements = {}
    for point, adjacent in linked.items():
        x, y, z = point
        weight = (1-smooth(1.595,1.64,y))*(1-smooth(.047,.069,z))
        if weight:
            average = sum((Vector(q) for q in sorted(adjacent)),Vector()) / len(adjacent)
            replacements[point] = Vector(point).lerp(average, .47*weight)
    for i in {v for tri in tris for v in tri}:
        positions[i] = replacements.get(tuple(positions[i]),positions[i]).copy()


for strength in (.54, .5, .5):
    face = refine(face, strength)
    soften_jaw(face)
faces[1] = hair + face + refine(hands_neck, .68)
# Follow the optician's two original 16-point contours with a periodic
# spline. The acetate has a rounded bevel and an inner seat for the glass.
# Set the bridge higher on the nose. Keep the arm ends behind the ears.
for i in range(397, 619):
    x, y, z = positions[i]
    front = smooth(.01, .08, z)
    positions[i].y += .0088*front
    positions[i].z -= (.004 + .008*smooth(.012,.063,abs(x)))*front
    if abs(x) > .063:
        positions[i].x -= copysign(.002,x)*smooth(.063,.075,abs(x))
frames = [tri for tri in faces[2] if 525 <= min(tri) < 585]
for i in sorted({v for tri in frames for v in tri}):
    x, y, z = positions[i]
    if abs(x) > .06 and z < -.006:
        positions[i].x -= copysign(.009, x) * smooth(-.006, -.02, z)
faces[2] = [tri for tri in faces[2] if min(tri) >= 585] + refine(frames, .66)
faces[3] = []


def vertex(point, normal, coords, source):
    positions.append(point)
    normals.append(normal.normalized())
    uv.append(Vector(coords))
    joints.append(joints[source])
    weights.append(weights[source])
    return len(positions) - 1


def ring_point(start, k):
    j, t = divmod(k, 4)
    t /= 4
    a, b, c, d = (positions[start+(j+i) % 16] for i in (-1, 0, 1, 2))
    return b + .5*t*((c-a) + t*((2*a-5*b+4*c-d) + t*(3*(b-c)+d-a)))


def connect_rings(tris, start, count):
    for k in range(count):
        a, b = start+k, start+(k+1) % count
        tris.extend(((a,b,b+count), (a,b+count,a+count)))


def eyewear(start, lens):
    front = Vector((.071 if start == 461 else -.071, 0, 1)).normalized()
    center = positions[lens]
    outline = [(ring_point(start,k),ring_point(start+16,k)) for k in range(64)]
    first = len(positions)
    for k, (outer, inner) in enumerate(outline):
        radial = (outer-inner).normalized()
        for j in range(10):
            angle = j*pi/5
            n = radial*cos(angle) + front*sin(angle)
            point = inner.lerp(outer, .5+.5*cos(angle)) + front*(.00125*sin(angle)-.001)
            vertex(point, n, uv[start+k//4], start)
    for k in range(64):
        for j in range(10):
            a = first + 10*k + j
            b = first + 10*k + (j+1)%10
            c = first + 10*((k+1)%64) + j
            d = first + 10*((k+1)%64) + (j+1)%10
            faces[2].extend(((a,b,c),(c,b,d)))
    # The lens sits in the rim, with a very shallow convex outer face.
    positions[lens] = center + .00165*front
    normals[lens] = front
    for j in range(1, 6):
        t = j/5
        base = len(positions)
        for outer, inner in outline:
            v = inner.lerp(outer, .12) - .001*front - center
            n = front + 3.6*t*v
            point = center + t*v + .00165*(1-t*t)*front
            vertex(point, n, (.5-14*v.x*t, .5-18*v.y*t), lens)
        if j == 1:
            for k in range(64):
                faces[3].append((lens, base+(k+1)%64, base+k))
        else:
            connect_rings(faces[3], base-64, 64)


eyewear(397,585)
eyewear(461,602)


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
    along -= .0038 * bump(a-.079, v-.334, .042, .026)
    along -= .003 * bump(a-.052, v-.35, .014, .02)
    along += .0032 * bump(a-.084, v-.344, .026, .012)
    # Cheekbones, with a soft hollow below them.
    along += .0041 * bump(a-.155, v-.4, .048, .035)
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
    if corner[:, 2].min() < .070:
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
    # A fuller neck that stays inside the shirt collar and carries the
    # larynx, the sternocleidomastoid bands and the trapezius at the nape.
    # The nape rises nearly straight and broad into the base of the skull,
    # tucked under the occiput. Leaning it back to the line of the skull
    # left a ridge below the head that swelled when he looked down to read.
    keys = [1.49, 1.52, 1.545, 1.57, 1.595, 1.62, 1.645, 1.675]
    fronts = [.036, .0365, .042, .045, .041, .031, .023, .012]
    backs = [-.056, -.056, -.063, -.067, -.069, -.071, -.074, -.077]
    widths = [.046, .049, .052, .050, .049, .048, .043, .035]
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
            relief = .005 * exp(-((a-band)/.26)**2) * sternum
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

# Close the shirt edge with a rolled binding, following the oval of the
# collar and dipping slightly at the base of the throat.
start = len(positions)
for j in range(48):
    t = 2*pi*j/48
    radial = Vector((sin(t),0,cos(t)))
    base = Vector((.059*sin(t),1.535-.006*cos(t),-.012+.065*cos(t)))
    for side in range(8):
        a = -side*pi/4
        n = radial*cos(a)+Vector((0,sin(a),0))
        vertex(base+.0055*n,n,(.17+.14*sin(t),.69+.014*cos(a)),739)
    if j:
        connect_rings(faces[0], len(positions)-16, 8)
for j in range(8):
    a, b = start+47*8+j, start+47*8+(j+1)%8
    faces[0].extend(((a,b,start+(j+1)%8),(a,start+(j+1)%8,start+j)))

# Pinch the wool at the elbow, knee and ankle. The folds move with the rig.
for i in {v for tri in faces[0] for v in tri}:
    x, y, z = positions[i]
    a = abs(x)
    if .23 < a < .64 and y > 1.3:
        k = a + .22*z + .11*(y-1.42)
        fold = .0053 * sin(k*129) * exp(-((a-.44)/.087)**2)
        fold += .0026 * sin(k*155) * exp(-((a-.58)/.03)**2)
    elif .87 < y < 1.515 and z > .04:
        # Pull lines above the waist, a shallower roll where wool drapes
        # over the pectoral. Taper the offsets towards the opening.
        t = y+.38*a+.008*sin(23*x)
        fold = .005 * sin(t*79)*exp(-((y-1.09)/.158)**2)
        fold += .003 * sin((y-.39*a)*78)*exp(-((y-1.35)/.11)**2)
        fold *= smooth(.018,.108,a)
    elif .105 < y < .8:
        t = y + .21*z - .22*a
        fold = .005 * sin(86*t) * exp(-((y-.49)/.098)**2)
        fold += .004 * sin(100*t) * exp(-((y-.19)/.048)**2)
    elif .88 < y < 1.38 and z < -.04:
        fold = .003 * sin(63*x + sin(9*y)) * exp(-((y-1.1)/.22)**2)
    else:
        continue
    positions[i] += normals[i] * fold

# The enamel mark used to be a flat square suspended in front of the
# chest. Sew a smaller patch to the actual cloth, matching its skinning.
cloth = BVHTree.FromPolygons(positions, faces[0], all_triangles=True)
faces[2] = [tri for tri in faces[2] if not 1254 <= min(tri) <= 1257]
for j in range(9):
    for k in range(9):
        x, y = .076+.0048*k, 1.381+.005*j
        point, n, index, _ = cloth.ray_cast(Vector((x,y,.3)),Vector((0,0,-1)))
        source = min(faces[0][index], key=lambda i: (point-positions[i]).length)
        if n.z < 0:
            n.negate()
        i = vertex(point+.0012*n,n,(.516+.0585*k,.984-.0585*j),source)
        if j and k:
            faces[2].extend(((i-10,i-9,i),(i-10,i,i-1)))

# Keep the 106 roots and their growth directions. Replace the rigid cones
# with curved, tapered bundles and fine coils, with rounded tips. Parallel
# transport keeps the cross sections from flipping around a tight bend.
faces[1] = [tri for tri in faces[1] if not (1845 <= min(tri) < original)]
groom_start = len(positions)


def tube(path, radii, sides, source, offset):
    side = None
    for j, (point, radius) in enumerate(zip(path, radii)):
        axis = (path[min(len(path)-1,j+1)]-path[max(0,j-1)]).normalized()
        side = axis.orthogonal() if side is None else side
        across = axis.cross(side).normalized()
        side = across.cross(axis)
        t = j/(len(path)-1)
        for k in range(sides):
            a = 2*pi*k/sides
            n = side*cos(a)+across*sin(a)
            p = point + n*radius*(1+.10*sin(2*a+7*t+offset))
            vertex(p, n, (.12+.21*k/sides+.06*sin(offset+6*t), .797+.149*t), source)
        if j:
            connect_rings(faces[1], len(positions)-2*sides, sides)


for k, start in enumerate(range(1845, original, 77)):
    root = sum(positions[start:start+7], Vector())/7
    tip = sum(positions[start+70:start+77], Vector())/7
    phase = k*2.39996
    axis = (tip-root).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    # Shorter at the temples. Let the far end curl back towards the scalp.
    reach = (tip-root).length * (.68+.126*sin(phase*3.5))
    def strand(t, strand_id):
        a = phase + t*(6.7+1.6*cos(k))
        sweep = u*cos(a)+v*sin(a)
        center = root + axis*(reach*(1-(1-t)**1.55)-.006*t**8-.004)
        center += (.005+.003*t)*sweep + Vector((0,-.005*t*t,0))
        if strand_id:
            theta = a + strand_id*1.57 + (6+2.5*sin(k+strand_id))*t
            center += (.008+.0035*sin(phase+strand_id+8*t))*(u*cos(theta)+v*sin(theta))
        return center

    for lock in range(5):
        length = 15 if lock == 0 else 17
        path, radii = [], []
        for j in range(length):
            t = j/(length-1)
            path.append(strand(t, lock))
            width = .0093 if not lock else (.0027 if lock < 3 else .00135)
            radii.append(width*(1+.13*cos(phase+13*t))*(1-.31*t-.66*t**9))
        tube(path, radii, 6 if not lock else 3, start, phase+lock)
groom_end = len(positions)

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

# Compact the old guide points, discarded fingers and eyeglass templates.
# Preserve the shared stream so neither the draw count nor the rig changes.
used = sorted(set(i for tris in faces for tri in tris for i in tri))
remap = {old: new for new,old in enumerate(used)}
positions, normals, uv, joints, weights = ([attr[i] for i in used]
    for attr in (positions, normals, uv, joints, weights))
faces = [[tuple(remap[i] for i in tri) for tri in tris] for tris in faces]

# Local visibility in bind space. Short rays catch the space below the
# chin, the roots and the turned collar without baking in a light direction.
# Skip the transparent lenses. Keep a floor on the occlusion: the pose moves.
bvh = BVHTree.FromPolygons(positions, faces[0]+faces[1]+faces[2], all_triangles=True)
samples = 32
directions = [Vector((cos(j*2.39996)*((j+.5)/samples)**.5,
                      sin(j*2.39996)*((j+.5)/samples)**.5,
                      (1-(j+.5)/samples)**.5)) for j in range(samples)]
colors = []
for i, (p, n) in enumerate(zip(positions,normals)):
    reach = .036 if groom_start <= used[i] < groom_end else .075
    u = n.orthogonal().normalized()
    v = n.cross(u)
    total = 0.
    for x, y, z in directions:
        distance = bvh.ray_cast(p + n*.00045, u*x + v*y + n*z, reach)[3]
        if distance is not None:
            total += (1-distance/reach)**2
    value = round(255*(1-.78*total/samples))
    colors.append((value,value,value,255))
for primitive in model['meshes'][0]['primitives']:
    primitive['attributes']['COLOR_0'] = len(attributes)
attributes.append(dict(bufferView=len(parts),componentType=5121,normalized=True,count=len(used),type='VEC4'))
model["bufferViews"].append(dict(buffer=0,target=34962))
parts.append(np.asarray(colors,dtype="u1").tobytes())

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
for view in model["bufferViews"][10:14]:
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
