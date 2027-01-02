"""The Wynn's white event pavilion by the 16th tee, modelled in Blender (the bpy module).

    python3 tools/wynn/course.py [--renders folder]

Its 52 m roof was measured on the aerial photograph; its shape and colours are drawn by eye from photographs on GolfPass.
Each is built about its own middle with its front toward -y, so the course's build can stand it where it belongs.
Writes out/pavilion.bin in the layout of skyline.py's export.
"""
import math, sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import skyline as sk
from skyline import face, rgb, shade, tube, OUT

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
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.4; sun.data.color = (1, .93, .82)
    sun.rotation_euler = (math.radians(50), 0, math.radians(25)); s.collection.objects.link(sun)
    w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (.28, .48, .85, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = .8
    s.render.engine = 'CYCLES'; s.cycles.samples = 32; s.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.location = eye; cam.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens
    s.render.resolution_x, s.render.resolution_y = 1200, 650; s.render.filepath = str(Path(folder) / f'{name}.png'); bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
    build('pavilion', pavilion)
    if '--renders' in sys.argv:
        folder = sys.argv[sys.argv.index('--renders') + 1]
        render('pavilion', pavilion, (-50, -75, 16), (0, 0, 7), 45, folder)
