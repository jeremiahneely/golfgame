"""Shadow Creek's own things, drawn in Blender: pip install bpy, then python3 tools/bake-shadow-creek.py <folder> [--preview] [--game].

--game writes the ones the course draws into src/courses/planting/shadow-creek-things.json, packed small; src/courses/shadow-creek.ts unpacks them.

Writes one .glb a thing (metres, y up in the file, vertex colours, no textures) and, with --preview, a picture of each.
Sizes are judged from photographs, not surveyed. Nothing here carries a logo or a name.
"""
import base64, json, math, random, struct, sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector, noise

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)

def lin(h):  # an sRGB hex colour as the linear numbers a vertex colour holds
    return tuple(((c / 255 + .055) / 1.055) ** 2.4 if c > 10 else c / 255 / 12.92 for c in ((h >> 16) & 255, (h >> 8) & 255, h & 255)) + (1,)

class Thing:
    def __init__(self): self.v, self.f, self.c = [], [], []

    def face(self, pts, colour, jitter=.0):
        n = len(self.v); self.v += [Vector(p) for p in pts]; self.f.append(list(range(n, n + len(pts))))
        k = 1 + random.uniform(-jitter, jitter); c = lin(colour)
        self.c.append((c[0] * k, c[1] * k, c[2] * k, 1))

    def mesh(self, bm, colour, jitter=.08, m=Matrix.Identity(4)):
        for f in bm.faces: self.face([m @ v.co for v in f.verts], colour, jitter)
        bm.free()

    def box(self, x0, x1, y0, y1, z0, z1, colour, jitter=0, m=Matrix.Identity(4)):  # z is up
        p = [m @ Vector((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            self.face([p[i] for i in q], colour, jitter)

    def rod(self, a, b, r, colour, sides=6, r2=None, jitter=0):
        a, b = Vector(a), Vector(b); r2 = r if r2 is None else r2
        axis = (b - a).normalized(); u = axis.orthogonal().normalized(); w = axis.cross(u)
        ring = lambda p, rr: [p + (u * math.cos(t) + w * math.sin(t)) * rr for t in (2 * math.pi * i / sides for i in range(sides))]
        s, e = ring(a, r), ring(b, r2)
        for i in range(sides): self.face([s[i], s[(i + 1) % sides], e[(i + 1) % sides], e[i]], colour, jitter)
        self.face(s[::-1], colour, jitter); self.face(e, colour, jitter)

    def rock(self, at, size, colour, rough=.28, turn=0, jitter=.12, detail=2):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
        seed = Vector((random.random() * 50, random.random() * 50, random.random() * 50))
        for v in bm.verts:
            d = v.co.normalized()
            # squared off, as the quarried sandstone is, then broken up
            b = Vector((math.copysign(abs(d.x) ** .6, d.x), math.copysign(abs(d.y) ** .6, d.y), math.copysign(abs(d.z) ** .6, d.z)))
            k = 1 + rough * noise.noise(d * 1.7 + seed) * 2
            v.co = Vector((b.x * size[0] / 2, b.y * size[1] / 2, b.z * size[2] / 2)) * k
        self.mesh(bm, colour, jitter, Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'Z'))

    def make(self, name):
        me = bpy.data.meshes.new(name); me.from_pydata(self.v, [], self.f); me.update()
        col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); i = 0
        for poly, c in zip(me.polygons, self.c):
            for _ in poly.loop_indices: col.data[i].color = c; i += 1
        mat = bpy.data.materials.new('paint'); mat.use_nodes = True
        nodes = mat.node_tree.nodes; a = nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'
        b = nodes['Principled BSDF']; mat.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .85
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        return o

RED_STONE = (0x8e5a45, 0x9c6a52, 0x7a4b3b, 0xa8785c)
GREY_STONE = (0x8d8a83, 0x9d9a92, 0x77746e, 0xaca79c)
WHITE, GREEN, SLATE, BRICK, GLASS = 0xe8e6de, 0x0f6b4a, 0x8f9294, 0x8a4a38, 0x1a232b

def waterfall(t):
    """The fall behind the 17th green: stepped red sandstone, about 9 m wide and 4 m high, water in three drops."""
    for row, (z, y, n) in enumerate([(0.2, 0, 11), (1.1, .9, 9), (2.0, 1.8, 8), (2.9, 2.7, 6), (3.6, 3.5, 4)]):
        width = 9.5 - row * 1.35
        for i in range(n):
            x = -width / 2 + width * (i + .5) / n + random.uniform(-.2, .2)
            if abs(x - (.3 if row % 2 else -.3)) < .75: x += math.copysign(.55, x or 1);
            t.rock((x, y + random.uniform(-.3, .3), z), (width / n * 1.7, 1.5, 1.15), random.choice(RED_STONE), turn=random.uniform(-.4, .4))
    for z, y in [(3.6, 3.4), (2.4, 2.1), (1.2, .8)]:
        w = random.uniform(.9, 1.4); lip = y - .8
        t.face([(-w / 2, y, z + .1), (w / 2, y, z + .1), (w / 2, lip, z), (-w / 2, lip, z)], 0x9db3b6, .05)
        for i in range(9):  # broken strands of white water
            x = -w / 2 + w * i / 9; dz = random.uniform(-.1, .1)
            t.face([(x, lip, z), (x + w / 11, lip, z), (x + w / 10, lip - .35 + dz, z - 1.25), (x, lip - .35 + dz, z - 1.25)], 0xd9e4e4, .12)

def ledge(t):
    """A 6 m run of the stacked stone wall that holds the water's edge at the 17th and 18th. Lay end to end."""
    for z, dy in [(.15, 0), (.5, .12), (.82, .2)]:
        x = -3
        while x < 3:
            w = random.uniform(.6, 1.3); t.rock((x + w / 2, dy, z), (w * 1.12, .8, .42), random.choice(RED_STONE), .16); x += w

def bridge(t):
    """The fieldstone bridge that carries the drive over the creek: one round arch, 14 m long, 8.6 m wide."""
    L, W, R = 14.0, 8.6, 2.5
    top = lambda x: 3.55 + .3 * math.cos(x / L * math.pi)
    under = lambda x: math.sqrt(max(R * R - x * x, 0)) if abs(x) < R else 0
    n = 44
    xs = [-L / 2 + L * i / n for i in range(n + 1)]
    for a, b in zip(xs, xs[1:]):
        for side in (-W / 2, W / 2):  # walls, with the parapet above the deck
            t.face([(a, side, under(a)), (b, side, under(b)), (b, side, top(b)), (a, side, top(a))][::1 if side < 0 else -1], 0x6f6b63)
        t.face([(a, -W / 2, top(a) - .6), (b, -W / 2, top(b) - .6), (b, W / 2, top(b) - .6), (a, W / 2, top(a) - .6)], 0xb7a88c, .04)
        if under(a) or under(b):
            t.face([(a, W / 2, under(a)), (b, W / 2, under(b)), (b, -W / 2, under(b)), (a, -W / 2, under(a))], 0x4f4b45, .15)
    for side in (-W / 2 - .03, W / 2 + .03):
        for _ in range(330):
            x, z = random.uniform(-L / 2 + .15, L / 2 - .15), random.uniform(.12, 3.7)
            if z > top(x) - .18 or math.hypot(x, z) < R + .38: continue
            t.rock((x, side, z), (random.uniform(.3, .75), .16, random.uniform(.2, .42)), random.choice(GREY_STONE), .2, detail=1)
        for i in range(23):  # the ring of arch stones
            a = math.pi * (i + .5) / 23
            m = Matrix.Translation((math.cos(a) * (R + .18), side, math.sin(a) * (R + .18))) @ Matrix.Rotation(-a, 4, 'Y')
            t.box(-.19, .19, -.09, .09, -.13, .13, random.choice(GREY_STONE), .06, m)
        for x in xs[::2]:
            t.rock((x, side * .94, top(x) + .06), (.6, .42, .2), 0xa9a49a, .12, detail=1)

def telephone(t):
    """The red British telephone box by the 9th and 17th tees, 2.5 m tall."""
    red = 0xb3121c
    t.box(-.55, .55, -.55, .55, 0, .12, 0x9b988f)
    for x in (-.45, .37):
        for y in (-.45, .37): t.box(x, x + .08, y, y + .08, .12, 2.2, red)
    for turn in range(4):
        m = Matrix.Rotation(turn * math.pi / 2, 4, 'Z')
        t.box(-.37, .37, -.43, -.40, .18, 1.95, GLASS, 0, m)
        for x in (-.37, -.125, .11, .34): t.box(x, x + .03, -.455, -.43, .42, 1.95, red, 0, m)
        for z in (.18, .42, .64, .86, 1.08, 1.30, 1.52, 1.74, 1.93): t.box(-.37, .37, -.46, -.43, z, z + (.24 if z == .18 else .03), red, 0, m)
        t.box(-.45, .45, -.47, -.40, 1.96, 2.2, red, 0, m)
        t.box(-.30, .30, -.475, -.47, 2.02, 2.14, WHITE, 0, m)
    for i, (w, z, h) in enumerate([(.5, 2.2, .08), (.44, 2.28, .08), (.34, 2.36, .07), (.2, 2.43, .05)]): t.box(-w, w, -w, w, z, z + h, red)

def log_edging(t):
    """The two lines of logs that edge the path to a tee: a 3 m pair, 1.5 m apart."""
    for y in (-.75, .75):
        x = -1.5
        while x < 1.45:
            w = min(random.uniform(.9, 1.7), 1.5 - x)
            t.rod((x, y + random.uniform(-.03, .03), .1), (x + w - .03, y + random.uniform(-.03, .03), .1), .13, random.choice((0x8a4e33, 0x75412c, 0x9a5b3a)), 8, jitter=.1); x += w
    t.box(-1.5, 1.5, -.62, .62, 0, .02, 0xc4b193)

def pampas(t, plumes=9):
    """A clump of pampas grass with its plumes, about 2 m: few enough faces to plant a hundred."""
    for i in range(54):
        a, lean, h, w = random.uniform(0, 6.283), random.uniform(.25, 1.1), random.uniform(.8, 1.35), random.uniform(.035, .06); c = random.choice((0xa7a56a, 0x8f9459, 0xc2b47c, 0xb5a86e)); prev = None
        for k in range(4):
            s = k / 3; r = .12 + lean * s * s * 1.3; p = Vector((math.cos(a) * r, math.sin(a) * r, h * (s - .45 * lean * s * s))); side = Vector((-math.sin(a), math.cos(a), 0)) * w * (1 - s * .8)
            if prev: t.face([prev[0], prev[1], p + side, p - side], c, .15)
            prev = (p - side, p + side)
    for _ in range(plumes):
        a, r = random.uniform(0, 6.283), random.uniform(.05, .4); base = Vector((math.cos(a) * r, math.sin(a) * r, 0)); tip = base * 1.9 + Vector((0, 0, random.uniform(1.5, 2.0)))
        side = Vector((-math.sin(a), math.cos(a), 0)) * .012; t.face([base - side, base + side, tip + side, tip - side], 0xb9a977)
        for turn in (0, 1.05, 2.1):  # a plume: three crossed leaf shapes, widest a third of the way up
            d = Vector((math.cos(a + turn), math.sin(a + turn), 0)) * .085; up = Vector((0, 0, 1)); t.face([tip - up * .12, tip + d + up * .1, tip + up * .48 + base * .15, tip - d + up * .1], 0xe4d6b4, .1)
def tuft(t): pampas(t, 0)
def boulder_a(t): t.rock((0, 0, 0), (1.5, 1.1, .8), RED_STONE[0], .3)
def boulder_b(t): t.rock((0, 0, 0), (1.1, 1.0, .9), RED_STONE[3], .34)
def boulder_c(t): t.rock((0, 0, 0), (2.0, 1.2, .7), RED_STONE[1], .24)

def light_tower(t):
    """One of the Showdown's light towers: a scaffold wrapped in dark screening, about 12 m, with LED heads held out
    from its top and a ladder up one side. Musco reports 87 towers and 332 fixtures, so about four heads a tower.
    The height is judged from their photographs."""
    H, s, steel, scrim = 12.0, .95, 0x9aa0a4, 0x3f4a47
    corners = [(-s, -s), (s, -s), (s, s), (-s, s)]
    for x, y in corners: t.rod((x, y, 0), (x, y, H + 1.1), .035, steel)
    for i, (a, b) in enumerate(zip(corners, corners[1:] + corners[:1])):
        for k in range(6):  # the screening, a sheet a lift, each a shade off its neighbour
            t.face([(*a, k * 2 + .05), (*b, k * 2 + .05), (*b, k * 2 + 2), (*a, k * 2 + 2)], scrim, .07)
        for z in (H + .55, H + 1.1): t.rod((*a, z), (*b, z), .028, steel, 4)  # the rail round the deck
    t.box(-s, s, -s, s, H - .02, H + .04, 0x6a6e70)
    for y in (-.22, .22): t.rod((s + .08, y, 0), (s + .08, y, H + 1.1), .02, steel, 4)
    for k in range(40): t.rod((s + .08, -.22, k * .32 + .3), (s + .08, .22, k * .32 + .3), .012, steel, 3)
    for i in range(4):  # the heads step up and out from the front rail
        at = Vector((-s + i * (2 * s / 3), -s - .45, H + .65 + i * .22))
        t.rod((at.x, -s, H + .55), tuple(at), .025, steel, 4)
        m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(32), 4, 'X')
        t.box(-.3, .3, -.14, .14, -.19, .19, 0x24272a, 0, m)
        t.box(-.26, .26, -.155, -.14, -.15, .15, 0xfbfbf2, 0, m)  # the lit face: the game's glare sits here

def awning(t, x0, x1, y, z):
    t.face([(x0, y, z + .6), (x0, y - 1.1, z), (x1, y - 1.1, z), (x1, y, z + .6)], GREEN)
    t.face([(x0, y - 1.1, z), (x0, y - 1.1, z - .22), (x1, y - 1.1, z - .22), (x1, y - 1.1, z)], GREEN)

def hip_roof(t, x0, x1, y0, y1, z, rise, colour, over=.5):
    x0, x1, y0, y1 = x0 - over, x1 + over, y0 - over, y1 + over
    d = (y1 - y0) / 2; r0, r1, ym = x0 + d, x1 - d, (y0 + y1) / 2
    t.face([(x0, y0, z), (x1, y0, z), (r1, ym, z + rise), (r0, ym, z + rise)], colour, .03)
    t.face([(x1, y1, z), (x0, y1, z), (r0, ym, z + rise), (r1, ym, z + rise)], colour, .03)
    t.face([(x0, y1, z), (x0, y0, z), (r0, ym, z + rise)], colour, .03)
    t.face([(x1, y0, z), (x1, y1, z), (r1, ym, z + rise)], colour, .03)

def window(t, x, y, z, w, h):
    t.box(x - w / 2 - .08, x + w / 2 + .08, y - .06, y, z - .08, z + h + .08, WHITE)
    t.box(x - w / 2, x + w / 2, y - .08, y - .06, z, z + h, GLASS)
    t.box(x - .03, x + .03, y - .1, y - .08, z, z + h, WHITE); t.box(x - w / 2, x + w / 2, y - .1, y - .08, z + h / 2, z + h / 2 + .05, WHITE)

def clubhouse(t):
    """The clubhouse's front: white, one storey under a grey hipped roof with dormers, green awnings, a columned porch.
    The build should fit its wings to the mapped footprint; this is the face a golfer sees."""
    t.box(-18, 18, 0, 9, 0, 3.4, WHITE); hip_roof(t, -18, 18, 0, 9, 3.4, 3.2, SLATE)
    for x in (-15.6, -13.4, -11.2, -9, -6.8, 6.8, 9, 11.2, 13.4, 15.6): window(t, x, 0, .7, 1.3, 1.7); t.box(x - .95, x - .75, -.07, 0, .65, 2.45, 0x1f3d2c); t.box(x + .75, x + .95, -.07, 0, .65, 2.45, 0x1f3d2c)
    awning(t, -17, -5.2, 0, 2.55); awning(t, 5.2, 17, 0, 2.55)
    for x in (-12.5, -8.5, 8.5, 12.5):  # dormers
        t.box(x - .85, x + .85, 1.0, 3.2, 3.9, 5.3, WHITE); window(t, x, 1.0, 4.15, .9, .95)
        a, b, c = (x - 1.05, .85, 5.3), (x + 1.05, .85, 5.3), (x, .85, 6.0)
        d, e, f = (x - 1.05, 3.6, 5.3), (x + 1.05, 3.6, 5.3), (x, 3.6, 6.0)
        t.face([a, b, c], WHITE); t.face([a, c, f, d], SLATE); t.face([b, e, f, c], SLATE)
    # the porch
    t.box(-5, 5, -3.6, 0, 3.1, 3.7, WHITE); hip_roof(t, -5, 5, -3.6, 2, 3.7, 2.4, SLATE, .35)
    for x in (-4.6, -1.7, 1.7, 4.6): t.box(x - .28, x + .28, -3.4, -2.84, 0, 3.1, WHITE)
    t.box(-1.2, 1.2, -.06, 0, 0, 2.5, 0x3a2a1e); awning(t, -4.9, -1.9, -3.6, 2.5); awning(t, 1.9, 4.9, -3.6, 2.5)
    t.box(-2.4, -1.2, 4.4, 5.4, 5.2, 8.0, BRICK, .1)

def gatehouse(t):
    """The white gatehouse on the entrance drive, with its green band."""
    for x in (-2.4, 2.4):
        for y in (-1.6, 1.6): t.box(x - .22, x + .22, y - .22, y + .22, 0, 3.4, WHITE)
    t.box(-2.4, -.9, -1.6, 1.6, 0, 3.1, WHITE); window(t, -1.65, -1.6, 1.0, 1.0, 1.4)
    t.box(-2.9, 2.9, -2.1, 2.1, 3.4, 3.8, GREEN); t.box(-2.9, 2.9, -2.1, 2.1, 3.8, 4.1, WHITE); hip_roof(t, -2.6, 2.6, -1.8, 1.8, 4.1, 1.6, SLATE)

THINGS = dict(waterfall=waterfall, ledge=ledge, bridge=bridge, telephone=telephone, log_edging=log_edging, pampas=pampas, tuft=tuft, boulder_a=boulder_a, boulder_b=boulder_b, boulder_c=boulder_c,
              light_tower=light_tower, clubhouse=clubhouse, gatehouse=gatehouse)

GAME = ('ledge', 'bridge', 'telephone', 'pampas', 'tuft', 'boulder_a', 'boulder_b', 'boulder_c', 'light_tower', 'gatehouse')

def pack(t, name):
    """Corners in centimetres as 16-bit numbers, x right, y up and z toward the viewer; then, for each triangle, three corners and a colour of the palette.
    Faces that nothing can see, on the back of the stones set in the bridge's walls, are left out."""
    at, corners, palette, tris = {}, [], [], []
    def corner(v):
        k = (round(v.x * 100), round(v.z * 100), round(-v.y * 100))
        if k not in at: at[k] = len(corners); corners.append(k)
        return at[k]
    for f, c in zip(t.f, t.c):
        p = [t.v[i] for i in f]
        if name == 'bridge' and len(p) == 3 and (p[1] - p[0]).cross(p[2] - p[0]).y * (p[0].y + p[1].y + p[2].y) < 0 and max(q.z for q in p) < 3.4: continue
        hexed = ''.join(f'{min(31, max(0, round((v ** (1 / 2.2)) * 31))) * 255 // 31:02x}' for v in c[:3])
        if hexed not in palette: palette.append(hexed)
        k = [corner(q) for q in p]
        for i in range(1, len(k) - 1):
            if len({k[0], k[i], k[i + 1]}) == 3: tris.append((k[0], k[i], k[i + 1], palette.index(hexed)))
    data = b''.join(struct.pack('<3h', *c) for c in corners) + b''.join(struct.pack('<4H', *q) for q in tris)
    return dict(corners=len(corners), triangles=len(tris), palette=palette, data=base64.b64encode(data).decode())

def preview(o, path):
    scene = bpy.context.scene
    lo = Vector([min(v.co[i] for v in o.data.vertices) for i in range(3)]); hi = Vector([max(v.co[i] for v in o.data.vertices) for i in range(3)])
    mid, r = (lo + hi) / 2, (hi - lo).length / 2
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.lens = 60; way = Vector((.45, -1, .32)).normalized(); cam.location = mid + way * r * 4.3
    cam.rotation_euler = (-way).to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scene.collection.objects.link(sun)
    sun.data.energy = 3.5; sun.rotation_euler = (math.radians(48), 0, math.radians(-25))
    ground = Thing(); ground.box(-60, 60, -60, 60, lo.z - .2, lo.z - .001, 0x4f7a37); g = ground.make('ground')
    scene.world = bpy.data.worlds.new('w'); scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (.35, .5, .8, 1); bg.inputs[1].default_value = .8
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 24; scene.render.resolution_x, scene.render.resolution_y = 640, 440
    scene.view_settings.view_transform = 'Standard'; scene.render.filepath = str(path); bpy.ops.render.render(write_still=True)

packed = {}
for name, make in THINGS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True); random.seed(name)
    t = Thing(); make(t); o = t.make(name); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT / f'{name}.glb'), use_selection=True, export_format='GLB')
    print(name, sum(len(f) - 2 for f in t.f), 'triangles', (OUT / f'{name}.glb').stat().st_size // 1024, 'KB')
    if name in GAME: packed[name] = pack(t, name)
    if '--preview' in sys.argv: preview(o, OUT / f'{name}.png')
if '--game' in sys.argv:
    f = Path(__file__).resolve().parent.parent / 'src/courses/planting/shadow-creek-things.json'; f.write_text(json.dumps(packed, separators=(',', ':')) + '\n')
    print('game', {k: v['triangles'] for k, v in packed.items()}, f.stat().st_size // 1024, 'KB')
