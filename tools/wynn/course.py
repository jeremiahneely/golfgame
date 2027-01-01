"""The Wynn's own landmarks, modelled in Blender (the bpy module): the waterfall behind the 18th green and the white
event pavilion by the 16th tee.

    python3 tools/wynn/course.py [--renders folder]

Sizes: the waterfall is 35 ft high and 100 ft wide (golfcoursearchitecture.net, 2019); the pavilion's 52 m roof was
measured on the aerial photograph. Their shapes and colours are drawn by eye from photographs on GolfPass.
Each is built about its own middle with its front toward -y, so the course's build can stand it where it belongs.
Writes out/waterfall.bin and out/pavilion.bin in the layout of skyline.py's export.
"""
import math, random, sys
from pathlib import Path

import bpy
from mathutils import Vector, noise

sys.path.insert(0, str(Path(__file__).resolve().parent))
import skyline as sk
from skyline import face, rgb, shade, tube, disc_ring, OUT

HIGH, WIDE = 10.7, 30.5
STONES = [rgb(c) for c in (0x9a7b5c, 0x8a6c50, 0xae9272, 0x75604c, 0xa58a6a)]

def bend(x):          # the wall stands in a shallow bay: its ends come forward
    return -5.5 * (abs(x) / (WIDE * .75)) ** 2.4

def rock(x, z):
    """How far forward the rock stands at a spot on the wall: ledges in layers, broken up."""
    ledge = math.floor((z + noise.noise(Vector((x * .11, z * .2, 3))) * 1.4) / 1.9)
    return bend(x) - (HIGH - z) * .16 - noise.noise(Vector((x * .32, ledge * 7.3, 0))) * 1.1 - noise.noise(Vector((x * .9, z * 1.1, 9))) * .45

def boulder(cx, cy, cz, rx, ry, rz, rng):
    """A lumpy stone: a ball of 10 by 6, pushed about."""
    seed = rng.random() * 50; colour = shade(rng.choice(STONES), rng.uniform(.9, 1.12))
    def p(i, j):
        a, e = i / 10 * math.tau, -math.pi / 2 + j / 6 * math.pi
        d = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
        k = 1 + noise.noise(d * 1.7 + Vector((seed, 0, 0))) * .55
        return (cx + d.x * rx * k, cy + d.y * ry * k, cz + d.z * rz * k)
    for i in range(10):
        for j in range(6):
            q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]
            face('solid', q[:2] + [q[2]] if j == 5 else ([q[0], q[2], q[3]] if j == 0 else q), shade(colour, .82 + .26 * j / 6))

def waterfall():
    rng = random.Random(35)
    half, nx, nz = WIDE * .75, 90, 22
    top = lambda x: HIGH * (1 - .5 * max(0, abs(x) / half - .62) / .38) + noise.noise(Vector((x * .25, 5, 0))) * (.9 if abs(x) > WIDE / 2 else .3)
    at = lambda i, j: (x := -half + 2 * half * i / nx, rock(x, top(x) * j / nz), top(x) * j / nz)
    for i in range(nx):
        for j in range(nz):
            q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
            c = STONES[int((noise.noise(Vector((q[0][0] * .2, math.floor(q[0][2] / 1.9) * 3.1, 1))) + 1) * 2.49) % 5]
            face('solid', q, shade(c, .9 + .2 * rng.random() - (.25 if q[0][2] < .6 else 0)))
        a, b = at(i, nz), at(i + 1, nz)     # the bank behind the lip, planted
        face('solid', [a, b, (b[0], b[1] + 7, b[2] - 1.5), (a[0], a[1] + 7, a[2] - 1.5)], shade(rgb(0x4d5b2e), .85 + .3 * rng.random()))
    # Water: many narrow strands of unequal brightness that leave the lip, strike a shelf part way and fall again, each
    # along a smooth arc that stays just clear of the rock.
    front = lambda x, z: bend(x) - (HIGH - z) * .16 - 1.25
    x = -WIDE / 2
    while x < WIDE / 2:
        w = rng.uniform(.12, .5); gap = rng.uniform(0, .16) if rng.random() < .93 else rng.uniform(.4, .9); m = x + w / 2
        if any(abs(m - at) < .8 for at in (-8.5, 1.5, 9.5)): x += w + gap; continue     # dry ribs of rock through the fall
        step = HIGH * (.46 + .1 * noise.noise(Vector((m * .18, 2, 0))) + rng.uniform(-.04, .04))
        bright = rng.uniform(.72, 1.06)
        for z1, z0, out in ((top(m) - .1, step, 0), (step + .05, -.1, .35)):
            n = 9; sway = rng.uniform(-.12, .12)
            for k in range(n):
                def point(k, px):
                    t = k / n; z = z1 - (z1 - z0) * t
                    y = front(px, z) - out - .8 * math.sqrt(t) + max(0, z - top(px) + .9) * 1.5
                    return (px + sway * t, y, z)
                c = shade(rgb(0xf4fafc), bright * (.86 + .2 * k / n))
                spread = .1 * k / n
                face('water', [point(k + 1, x - spread), point(k + 1, x + w + spread), point(k, x + w + spread), point(k, x - spread)], c)
        x += w + gap
    for _ in range(260):      # foam where it lands
        x = rng.uniform(-WIDE / 2, WIDE / 2); r = rng.uniform(.15, .55)
        y = front(x, 0) - .9 - rng.uniform(0, 1.1); z = rng.uniform(0, .18)
        face('water', [(px, py, z) for px, py in disc_ring(x, y, r, 6)], shade(rgb(0xeef7f8), rng.uniform(.85, 1.05)))
    for _ in range(70):       # boulders at its foot and its two ends
        x = rng.uniform(-half - 2, half + 2); end = abs(x) > WIDE / 2
        r = rng.uniform(.6, 2.4 if end else 1.1)
        boulder(x, rock(x, .3) - rng.uniform(.2, 2.2 if end else .9), r * rng.uniform(0, .35), r, r * rng.uniform(.7, 1.2), r * rng.uniform(.5, .9), rng)

def pavilion():
    white, seam, glass = rgb(0xf1f0ea), rgb(0xc9c8c2), rgb(0x47616f)
    n, R, eave, peak = 48, 26.0, 6.0, 15.5
    # a tensile roof: steep by the mast, flat at the eaves, each panel sagging a little between its ribs
    prof = [(R, eave), (20, 7.1), (14, 8.6), (9, 10.3), (5, 12.2), (2, 14), (.4, peak)]
    for k in range(n):
        a, b = k / n * math.tau, (k + 1) / n * math.tau; m = (a + b) / 2
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            A, B = (r0 * math.cos(a), r0 * math.sin(a), z0), (r0 * math.cos(b), r0 * math.sin(b), z0)
            C, D = (r1 * math.cos(b), r1 * math.sin(b), z1), (r1 * math.cos(a), r1 * math.sin(a), z1)
            M0, M1 = (r0 * .99 * math.cos(m), r0 * .99 * math.sin(m), z0 - .35), (r1 * .99 * math.cos(m), r1 * .99 * math.sin(m), z1 - .25)
            face('solid', [A, M0, M1, D], white); face('solid', [M0, B, C, M1], shade(white, .94))
        tube((R * math.cos(a), R * math.sin(a), eave), (9 * math.cos(a), 9 * math.sin(a), 10.35), .09, .09, seam, sides=4)
        P, Q = (23 * math.cos(a), 23 * math.sin(a)), (23 * math.cos(b), 23 * math.sin(b))
        face('glass', [(*P, 0), (*Q, 0), (*Q, 6.4), (*P, 6.4)], shade(glass, .9 + .2 * (k % 3) / 2))
        tube((*P, 0), (*P, 6.6), .14, .14, white, sides=6)
    tube((0, 0, peak - .3), (0, 0, peak + 2.5), .25, .08, seam, sides=8)

def build(name, make):
    sk.parts.clear(); make(); sk.export(OUT / f'{name}.bin')

def render(name, make, eye, look, lens, folder):
    sk.parts.clear(); make(); sk.scene()
    s = bpy.context.scene
    def flat(pts, colour, z):
        me = bpy.data.meshes.new('flat'); me.from_pydata([(x, y, z) for x, y in pts], [], [list(range(len(pts)))])
        m = bpy.data.materials.new('flat'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = .12 if colour[2] > colour[1] else .9
        me.materials.append(m); s.collection.objects.link(bpy.data.objects.new('flat', me))
    flat([(-200, -200), (200, -200), (200, 200), (-200, 200)], (.05, .11, .022), -.05)
    if name == 'waterfall': flat([(-22, -22), (24, -20), (22, -3), (8, .5), (-14, -1), (-24, -8)], (.012, .05, .045), .02)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.4; sun.data.color = (1, .93, .82)
    sun.rotation_euler = (math.radians(50), 0, math.radians(25)); s.collection.objects.link(sun)
    w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (.28, .48, .85, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = .8
    s.render.engine = 'CYCLES'; s.cycles.samples = 32; s.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.location = eye; cam.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens
    s.render.resolution_x, s.render.resolution_y = 1200, 650; s.render.filepath = str(Path(folder) / f'{name}.png'); bpy.ops.render.render(write_still=True)

# `scene` in skyline.py knows three kinds of surface; the water is a fourth.
_make = sk.scene
def scene_with_water():
    water = sk.parts.pop('water', None); _make()
    if water:
        v, f, c, _ = water
        me = bpy.data.meshes.new('water'); me.from_pydata(v, [], f)
        col = me.color_attributes.new('colour', 'FLOAT_COLOR', 'CORNER')
        for p, colour in zip(me.polygons, c):
            for li in p.loop_indices: col.data[li].color = (*[x ** 2.2 for x in colour], 1)
        m = bpy.data.materials.new('water'); m.use_nodes = True; nodes, link = m.node_tree.nodes, m.node_tree.links.new
        b = nodes['Principled BSDF']; attr = nodes.new('ShaderNodeVertexColor'); attr.layer_name = 'colour'
        link(attr.outputs['Color'], b.inputs['Base Color']); link(attr.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = .12; b.inputs['Roughness'].default_value = .2; b.inputs['Alpha'].default_value = .6
        me.materials.append(m); bpy.context.collection.objects.link(bpy.data.objects.new('water', me))
sk.scene = scene_with_water

if __name__ == '__main__':
    build('waterfall', waterfall); build('pavilion', pavilion)
    if '--renders' in sys.argv:
        folder = sys.argv[sys.argv.index('--renders') + 1]
        render('waterfall', waterfall, (-9, -52, 7.5), (0, 0, 4.2), 45, folder)
        render('pavilion', pavilion, (-50, -75, 16), (0, 0, 7), 45, folder)
