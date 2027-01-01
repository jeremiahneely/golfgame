"""The Strip around the Wynn, modelled in Blender: run with the bpy module (pip install bpy), which is Blender itself.

    python3 tools/wynn/skyline.py [--blend out.blend] [--renders folder]

Footprints and heights are from Overture Maps (ODbL), taken on 2027-01-01 into skyline.json. The shapes of the landmarks
(the Sphere, the High Roller, the Strat, the guitar tower, crowns and colours) are drawn here by eye from photographs.
No signs, logos or names are put on anything. x is metres east of the course's middle, y metres north, z up from its ground.
`python3 tools/wynn/pack.py` packs it, with course.py's models, into the file the game loads: see `export` at the end for the
layout. x is metres east and y metres north of the course's zero, on the course's own grid (UTM 11N), z up from its base.
"""
import json, math, random, struct, subprocess, sys
from pathlib import Path

import bpy
import rasterio, rasterio.windows
from pyproj import Transformer
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sphere_art import ROWS
OUT = HERE / 'out'; OUT.mkdir(exist_ok=True)
data = json.loads((HERE / 'skyline.json').read_text())
LON, LAT = data['origin']
ZERO, BASE = (665598, 3999481), 627.4     # the frame of tools/courses/wynn.py: UTM 11N, and the height of its zero
_UTM = Transformer.from_crs(4326, 26911, always_xy=True)
def local(lon, lat): e, n = _UTM.transform(lon, lat); return (e - ZERO[0], n - ZERO[1])
def metres(x, y): return local(LON + x / (111320 * math.cos(math.radians(LAT))), LAT + y / 110950)
DEM = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/NV_ClarkCounty_B22/TIFF/USGS_1M_11_x66y400_NV_ClarkCounty_B22.tif'
def ground(points):
    """Heights of the ground in the frame, from the same elevation model as the course. 0 where the tile has nothing."""
    if not points: return []
    with rasterio.open(DEM) as d:
        xs, ys = [p[0] + ZERO[0] for p in points], [p[1] + ZERO[1] for p in points]
        window = rasterio.windows.from_bounds(min(xs) - 5, min(ys) - 5, max(xs) + 5, max(ys) + 5, d.transform).round_offsets().round_lengths()
        a = d.read(1, window=window, boundless=True, fill_value=-9999); t = d.window_transform(window)
    out = []
    for x, y in zip(xs, ys):
        c, r = ~t * (x, y); v = a[min(a.shape[0] - 1, max(0, int(r))), min(a.shape[1] - 1, max(0, int(c)))]
        out.append(float(v) - BASE if v > 0 else 0.0)
    return out

parts = {}                                     # name -> ([verts], [faces], [colours per face], [uvs per face or None])
def part(name): return parts.setdefault(name, ([], [], [], []))
def face(name, pts, colour, uv=None):
    v, f, c, u = part(name); n = len(v); v.extend(pts); f.append(list(range(n, n + len(pts)))); c.append(colour); u.append(uv)
rgb = lambda h: tuple(((h >> s) & 255) / 255 for s in (16, 8, 0))
shade = lambda c, k: tuple(min(1, x * k) for x in c)

def ccw(ring):
    a = sum(ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1] for i in range(len(ring)))
    return ring if a > 0 else ring[::-1]

def roof(name, ring, z, colour):
    for t in tessellate_polygon([[Vector((x, y, 0)) for x, y in ring]]):
        a, b, c = [ring[i] for i in t]
        if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0: b, c = c, b
        face(name, [(a[0], a[1], z), (b[0], b[1], z), (c[0], c[1], z)], colour)

def walls(name, ring, z0, z1, colour):
    for i, a in enumerate(ring):
        b = ring[(i + 1) % len(ring)]
        face(name, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], colour)

STYLES = []                                    # [glass, slab line, floor height, share of a floor that is line]: a column of the picture each
def style(glass, line, floor=3.5, share=.22):
    k = (tuple(glass), tuple(line), floor, share)
    if k not in STYLES: STYLES.append(k)
    return STYLES.index(k)

def tower(ring, z0, z1, glass, line, floor=3.5, share=.22, lid=0x6a6660, name='glass', crown=None, deep=4):
    """Glass walls with a lighter line at each slab, then a plain crown and roof. The game paints the floors: `uv` is the
    column of its picture and the number of floors up, over 64."""
    ring = ccw(ring); i = style(glass, line, floor, share); u = (i + .5) / 16; top = z1 - deep
    average = tuple(g + (l - g) * share for g, l in zip(glass, line))
    for k, a in enumerate(ring):
        b = ring[(k + 1) % len(ring)]
        face(name, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], top), (a[0], a[1], top)], average,
             [(u, 0), (u, 0), (u, (top - z0) / floor / 64), (u, (top - z0) / floor / 64)])
    walls('solid', ring, top, z1, rgb(crown) if crown else shade(glass, .8)); roof('solid', ring, z1, rgb(lid))

def block(ring, z0, z1, colour, lid):
    ring = ccw(ring); walls('solid', ring, z0, z1, colour); roof('solid', ring, z1, lid)

def tube(a, b, r0, r1, colour, name='solid', sides=8, ends=False):
    a, b = Vector(a), Vector(b); axis = (b - a).normalized()
    side = axis.cross(Vector((0, 0, 1)) if abs(axis.z) < .9 else Vector((1, 0, 0))).normalized(); other = axis.cross(side)
    ring = lambda p, r, k: p + (side * math.cos(k / sides * math.tau) + other * math.sin(k / sides * math.tau)) * r
    for k in range(sides):
        face(name, [tuple(ring(a, r0, k)), tuple(ring(a, r0, k + 1)), tuple(ring(b, r1, k + 1)), tuple(ring(b, r1, k))], colour)
    if ends:
        face(name, [tuple(ring(b, r1, k)) for k in range(sides)], colour)
        face(name, [tuple(ring(a, r0, k)) for k in range(sides)][::-1], colour)

def disc_ring(cx, cy, r, n=24): return [(cx + r * math.cos(k / n * math.tau), cy + r * math.sin(k / n * math.tau)) for k in range(n)]
def middle(ring): return (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))

# The towers that a golfer would name, by where they stand: glass, slab line, how far apart the lines, how wide.
NAMED = [((-520, 71), 0x6b3f2b, 0xe8d2b0, 7, .1),       # Wynn: bronze glass, pale lines
         ((-441, 393), 0x6b3f2b, 0xe8d2b0, 7, .1),       # Encore: darker bronze
         ((28, 1342), 0x2c63a8, 0x8db4dd, 3.8, .12),     # the tall blue one to the north
         ((-579, 985), 0x9a2f2a, 0xc9766a, 3.8, .16),    # the red towers north-west
         ((-1154, 411), 0xc79a45, 0xf0d58c, 3.4, .18),   # the gold tower west
         ((-724, -216), 0xb99a72, 0xe9ddc6, 3.5, .4),    # Palazzo: sandstone
         ((-820, -485), 0xb99a72, 0xe9ddc6, 3.5, .4), ((-880, -567), 0xc2a47c, 0xe9ddc6, 3.5, .4),
         ((-1083, -134), 0xa8714f, 0xe3d2bd, 3.4, .35)]

def simplify(ring, by):
    """Drops corners that stand less than `by` metres off the line between their neighbours."""
    ring = list(ring)
    while len(ring) > 4:
        def off(i):
            a, p, b = ring[i - 1], ring[i], ring[(i + 1) % len(ring)]
            d = math.dist(a, b) or 1e-6
            return abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / d
        i = min(range(len(ring)), key=off)
        if off(i) > by: break
        ring.pop(i)
    return ring

OWN = [((-156, -135), 32), ((282, 102), 14)]    # the event pavilion and the Tee House: the course draws those
def buildings():
    rng = random.Random(1); had = []
    found = sorted(data['buildings'], key=lambda b: -b['h'])
    rings = [[metres(*p) for p in b['ring']] for b in found]
    heights = ground([middle(r) for r in rings])
    for b, ring, up in zip(found, rings, heights):
        h, base = b['h'] + up, b['base'] + up
        if len(ring) < 3 or any(math.dist(middle(ring), o) < r for o, r in OWN): continue
        if b['base'] < 1: base -= 5           # walls that stand on the ground reach into it
        c = middle(ring); name = b['name'] or ''
        if h >= 60:                              # the same tower mapped twice over only flickers
            if any(math.dist(c, o) < 9 for o in had): continue
            had.append(c)
        ring = simplify(ring, 2.5)
        if name in ('Sphere', 'Eiffel Tower', 'Stratosphere Tower') or math.dist(c, metres(386, 2386)) < 70: continue
        hit = next((n for n in NAMED if math.dist(c, metres(*n[0])) < 45 and b['h'] > 90), None)
        if hit: tower(ring, base, h, rgb(hit[1]), rgb(hit[2]), hit[3], hit[4], **(dict(crown=0x2e201b, deep=9) if hit[3] == 7 else {}))
        elif b['h'] >= 60:
            glass = rgb(rng.choice([0xcfc6b4, 0xb7c3cc, 0x7f99ae, 0xd8d3c8, 0xb59f83, 0x5f7f9c]))
            tower(ring, base, h, glass, shade(glass, 1.22), 11, .25)
        elif math.hypot(*c) < 750 and h - base > 11:   # what stands close enough to see into has its windows
            tower(ring, base, max(h, base + 7) + rng.uniform(0, .5), rgb(0x6b5a48), rgb(0xe6d3a8), 3.6, .65, 0x9d8a70, crown=0xe6d3a8, deep=2)
        else:
            wall = rgb(rng.choice([0xd9ccb4, 0xcbb89a, 0xe3dccd, 0xb8a58c, 0xcdc6ba, 0xc49c7c]))
            block(ring, base, max(h, base + 3) + rng.uniform(0, .5), wall,   # overlapping roofs at one height render black
                   shade(rgb(rng.choice([0x8d877d, 0xb9b4aa, 0x6f6b66, 0xa5927c])), 1))

def sphere():
    """157 m across and 112 m high. The picture is wrapped round the side toward the course, by angle, so that it foreshortens
    toward the edges as a picture on a ball does."""
    cx, cy = local(-115.16207, 36.12124); R, H = 78.5, 112; zc = H - R
    front = Vector((-cx, -cy, 0)).normalized()
    right = Vector((-front.y, front.x, 0))     # to the right of someone looking at it from the course
    lo = math.asin(max(-1, (8 - zc) / R))
    def at(i, j):
        a, e = i / 64 * math.tau, lo + (math.pi / 2 - lo) * j / 24
        return Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
    for i in range(64):
        for j in range(24):
            q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
            if j == 23: q = q[:3]
            pts = [(cx + R * n.x, cy + R * n.y, zc + R * n.z) for n in q]
            behind = sum(n.dot(front) for n in q) < -.05 * len(q)
            # the middle of the picture sits where the middle of what shows above the base is
            wrap = lambda n: (.5 + math.atan2(n.dot(right), n.dot(front)) / math.radians(125), .5 + (math.asin(max(-1, min(1, n.z))) - math.radians(23)) / math.radians(115))
            uv = [(.02, .98) if behind else tuple(min(1, max(0, t)) for t in wrap(n)) for n in q]
            face('screen', pts, (1, 1, 1), uv)
    block(disc_ring(cx, cy, 74, 40), 0, 9, rgb(0x2a2c30), rgb(0x3a3c40))

def wheel():
    """The High Roller: 158.5 m across, its top 167.6 m up, 28 cabins. It turns side-on to the course from north to south."""
    cx, cy = local(-115.1682, 36.1176); R, zc = 79, 88; white = rgb(0xe8ebee)
    p = lambda k, r=R, dx=0: (cx + dx, cy + r * math.cos(k / 56 * math.tau), zc + r * math.sin(k / 56 * math.tau))
    for k in range(56): tube(p(k), p(k + 1), 2.2, 2.2, white, sides=6)
    for k in range(0, 56, 2):
        tube((cx, cy, zc), p(k), .35, .35, shade(white, .8), sides=4)
        at = Vector(p(k, R + 3.5)); tube(at + Vector((-4, 0, 0)), at + Vector((4, 0, 0)), 3.4, 3.4, rgb(0x8fa6c4), sides=8, ends=True)
    tube((cx - 12, cy, zc), (cx + 12, cy, zc), 5, 5, white, ends=True)
    for dx, dy in ((30, 34), (30, -34), (-34, 0)): tube((cx + dx, cy + dy, 0), (cx + dx * .25, cy, zc), 3.2, 2.4, white)

def strat():
    cx, cy = local(-115.15553, 36.14743); concrete = rgb(0xd7d2c6); H = 350
    for k in range(3):
        a = k / 3 * math.tau + .4
        tube((cx + 34 * math.cos(a), cy + 34 * math.sin(a), 0), (cx + 9 * math.cos(a), cy + 9 * math.sin(a), 235), 7, 5, concrete)
    tube((cx, cy, 0), (cx, cy, 262), 8, 7, concrete)
    for z0, z1, r0, r1, c in ((255, 268, 10, 24, concrete), (268, 280, 24, 26, rgb(0x49657c)), (280, 288, 26, 20, concrete),
                              (288, 296, 14, 14, rgb(0x49657c)), (296, 302, 16, 8, concrete)):
        tube((cx, cy, z0), (cx, cy, z1), r0, r1, c, sides=20, ends=True)
    tube((cx, cy, 302), (cx, cy, H), 2.4, .5, rgb(0xb8452f))

def guitar():
    """The guitar-shaped hotel tower on the Mirage's old ground, topped out in June 2026 and drawn about 200 m high."""
    cx, cy = local(-115.1740, 36.1212)
    front = Vector((-cx, -cy, 0)).normalized()
    right = Vector((-front.y, front.x, 0))
    half = [(20, 0), (34, 10), (37, 30), (30, 50), (22, 68), (27, 86), (29, 102), (20, 116), (9, 122), (8, 176), (13, 182), (12, 196), (6, 200)]
    at = lambda s, z, d: tuple(Vector((cx, cy, z)) + right * s + front * d)
    for (w0, z0), (w1, z1) in zip(half, half[1:]):
        c = rgb(0x1f6fb4 if z0 < 120 else 0x14497c)
        face('solid', [at(-w0, z0, 11), at(w0, z0, 11), at(w1, z1, 11), at(-w1, z1, 11)], c)
        face('solid', [at(w0, z0, -11), at(-w0, z0, -11), at(-w1, z1, -11), at(w1, z1, -11)], c)
        for s in (-1, 1):
            q = [at(s * w0, z0, 11), at(s * w0, z0, -11), at(s * w1, z1, -11), at(s * w1, z1, 11)]
            face('solid', q if s > 0 else q[::-1], shade(c, .75))
        for s in (-4.5, -1.5, 1.5, 4.5):
            tube(at(s, z0, 11.5), at(s, z1, 11.5), .35, .35, rgb(0xe6eef5), sides=3)
    face('solid', [at(-6, 200, 11), at(6, 200, 11), at(6, 200, -11), at(-6, 200, -11)], rgb(0x14497c))

def eiffel():
    cx, cy = local(-115.1721, 36.1125); iron = rgb(0x8a7355)
    for sx in (-1, 1):
        for sy in (-1, 1):
            pts = [(cx + sx * r, cy + sy * r, z) for r, z in ((31, 0), (17, 40), (9, 90), (4, 140))]
            for a, b in zip(pts, pts[1:]): tube(a, b, 2.4, 1.8, iron, sides=5)
    for r, z in ((19, 38), (11, 85), (5, 140)): block(disc_ring(cx, cy, r, 4), z, z + 5, iron, iron)
    tube((cx, cy, 145), (cx, cy, 165), 2, .4, iron)

def monorail():
    beam, pier = rgb(0xbdb7ab), rgb(0x9d968a)
    for found in data['monorail']:
        line = [metres(*p) for p in found]; rise = ground(line); run = 30
        for (a, b), up in zip(zip(line, line[1:]), rise):
            if math.hypot(*a) > 900: continue
            d = math.dist(a, b)
            if d < .5: continue
            tube((a[0], a[1], up + 8), (b[0], b[1], up + 8), 1.0, 1.0, beam, sides=4)
            while run < d:
                p = (a[0] + (b[0] - a[0]) * run / d, a[1] + (b[1] - a[1]) * run / d)
                tube((p[0], p[1], up - 1), (p[0], p[1], up + 7.2), .9, .9, pier, sides=6); run += 30
            run -= d

COLOURS = 'colour'
def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tex = OUT / 'sphere.webp'
    if not tex.exists(): subprocess.run([sys.executable, str(HERE / 'sphere_art.py')], check=True)
    for name, (v, f, c, u) in parts.items():
        me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update()
        col = me.color_attributes.new(COLOURS, 'FLOAT_COLOR', 'CORNER')
        uvs = me.uv_layers.new(name='uv') if name == 'screen' else None
        for p, colour, uv in zip(me.polygons, c, u):
            for i, li in enumerate(p.loop_indices):
                col.data[li].color = (*[x ** 2.2 for x in colour], 1)
                if uvs: uvs.data[li].uv = uv[i]
        mat = bpy.data.materials.new(name); mat.use_nodes = True; nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
        bsdf = nodes['Principled BSDF']
        attr = nodes.new('ShaderNodeVertexColor'); attr.layer_name = COLOURS; link(attr.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = {'glass': .22, 'solid': .85, 'screen': .6}[name]
        bsdf.inputs['Metallic'].default_value = .35 if name == 'glass' else 0
        if name == 'screen':
            img = nodes.new('ShaderNodeTexImage'); img.image = bpy.data.images.load(str(tex)); img.extension = 'EXTEND'
            coord = nodes.new('ShaderNodeUVMap'); scale = nodes.new('ShaderNodeMapping')
            scale.inputs['Scale'].default_value = (.25, 1 / ROWS, 1); scale.inputs['Location'].default_value = (0, (ROWS - 1) / ROWS, 0)
            link(coord.outputs['UV'], scale.inputs['Vector']); link(scale.outputs['Vector'], img.inputs['Vector'])
            link(img.outputs['Color'], bsdf.inputs['Base Color']); link(img.outputs['Color'], bsdf.inputs['Emission Color'])
            bsdf.inputs['Emission Strength'].default_value = .7
            mat['frame'] = 0
        me.materials.append(mat)
        bpy.context.collection.objects.link(bpy.data.objects.new(name, me))

def frame(i):
    """Puts picture `i` of sphere_art.FRAMES on the Sphere."""
    n = bpy.data.materials['screen'].node_tree.nodes['Mapping']
    n.inputs['Location'].default_value = ((i % 4) / 4, (ROWS - 1 - i // 4) / ROWS, 0)

def renders(folder):
    folder = Path(folder); folder.mkdir(parents=True, exist_ok=True)
    s = bpy.context.scene
    ground = bpy.data.meshes.new('ground'); ground.from_pydata([(-6000, -6000, -.2), (6000, -6000, -.2), (6000, 6000, -.2), (-6000, 6000, -.2)], [], [[0, 1, 2, 3]])
    turf = bpy.data.materials.new('turf'); turf.use_nodes = True; turf.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.055, .12, .025, 1)
    ground.materials.append(turf); s.collection.objects.link(bpy.data.objects.new('ground', ground))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.data.color = (1, .93, .82)
    sun.rotation_euler = (math.radians(55), 0, math.radians(35)); s.collection.objects.link(sun)
    w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (.28, .48, .85, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = .75
    s.render.engine = 'CYCLES'; s.cycles.samples = 24; s.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam; cam.data.clip_end = 20000
    def shot(name, eye, look, lens=28, size=(1600, 800)):
        cam.location = eye; cam.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens
        s.render.resolution_x, s.render.resolution_y = size; s.render.filepath = str(folder / name); bpy.ops.render.render(write_still=True)
    frame(0); shot('south.png', (0, 120, 12), (-200, -500, 75))
    shot('west.png', (150, -100, 12), (-500, 100, 90))
    shot('north.png', (0, -150, 12), (0, 1300, 120))
    shot('overhead.png', (900, 1300, 900), (-400, -200, 0), 35, (1600, 1000))
    for i in (1, 8, 11): frame(i); shot(f'sphere-{i}.png', (0, 60, 12), (-205, -520, 62), 85, (700, 500))
    frame(0)

def export(path=OUT / 'skyline.bin'):
    """'WSKY', the number of parts, then for each: name (8 bytes), vertex count, index count (uint32), 1 if it has uvs
    (uint32), positions as int16 triples in quarter metres (x east, y up, z south, as the game has them), colours as uint8
    triples, the uvs as uint16 pairs, then uint16 indices. Padded to 4 bytes after each array. A part of more than 65,000
    corners is cut into several of one name."""
    chunks = []
    for name, (v, f, c, u) in parts.items():
        seen, verts, index = {}, [], []
        for fc, colour, uv in zip(f, c, u):
            if len(verts) + len(fc) > 65000: chunks.append((name, verts, index)); seen, verts, index = {}, [], []
            ids = []
            for i, n in enumerate(fc):
                x, y, z = v[n]
                key = (round(x * 4), round(z * 4), round(-y * 4), *[min(255, round(k * 255)) for k in colour],
                       *([round(uv[i][0] * 65535), round(uv[i][1] * 65535)] if uv else []))
                if key not in seen: seen[key] = len(verts); verts.append(key)
                ids.append(seen[key])
            for i in range(1, len(ids) - 1): index += [ids[0], ids[i], ids[i + 1]]
        chunks.append((name, verts, index))
    blob = bytearray(b'WSKY') + struct.pack('<I', len(chunks))
    pad = lambda: blob.extend(b'\0' * (-len(blob) % 4))
    tris = {}
    for name, verts, index in chunks:
        tris[name] = tris.get(name, 0) + len(index) // 3
        uvs = len(verts[0]) == 8
        blob += name.encode().ljust(8, b'\0') + struct.pack('<III', len(verts), len(index), uvs)
        for k in verts: blob += struct.pack('<3h', *k[:3])
        pad()
        for k in verts: blob += struct.pack('<3B', *k[3:6])
        pad()
        if uvs:
            for k in verts: blob += struct.pack('<2H', *k[6:8])
        blob += struct.pack(f'<{len(index)}H', *index)
        pad()
    path.write_bytes(blob)
    print('triangles', tris, 'bytes', len(blob))
    return bytes(blob)

if __name__ == '__main__':
    args = sys.argv[1:]
    buildings(); sphere(); wheel(); strat(); guitar(); eiffel(); monorail()
    export(); scene()
    if '--blend' in args: bpy.ops.wm.save_as_mainfile(filepath=str(Path(args[args.index('--blend') + 1]).resolve()))
    if '--renders' in args: renders(args[args.index('--renders') + 1])
