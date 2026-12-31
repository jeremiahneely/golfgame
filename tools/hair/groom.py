"""Grows a head of hair strand by strand: guide hairs that follow the comb, and Blender's own hair nodes (CC0, "Interpolate",
"Clump", "Noise" and "Frizz Hair Curves") to fill in some thirty thousand between them.

    python3 tools/hair/groom.py skull.json strands.npz [cut]

skull.json is how far the scalp is from the middle of the head, for every degree round (from the face) and up (from 50 below).
Writes strands.npz: `at` (strands, points, 3) in metres from the middle of the head, root first.
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np

SKULL, OUT, CUT = sys.argv[1], sys.argv[2], (sys.argv[3:] or ['swept'])[0]
R = np.array(json.load(open(SKULL)), np.float32).reshape(141, 360)
rng = np.random.default_rng(5)
rad = np.pi / 180
UP = np.array([0., 1, 0])


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def way(az, el):
    return np.stack([np.sin(az * rad) * np.cos(el * rad), np.sin(el * rad), np.cos(az * rad) * np.cos(el * rad)], -1)


def angles(d):
    return np.arctan2(d[..., 0], d[..., 2]) / rad, np.arcsin(np.clip(d[..., 1], -1, 1)) / rad


def reach(d):
    az, el = angles(d)
    u, v = az % 360, np.clip(el + 50, 0, 139.999)
    i, j = np.floor(u).astype(int) % 360, np.floor(v).astype(int)
    a, b = u - np.floor(u), v - j
    return mix(mix(R[j, i], R[j, (i + 1) % 360], a), mix(R[j + 1, i], R[j + 1, (i + 1) % 360], a), b)


# Where the hair begins, in degrees up, by how far round from the face; and lengths in millimetres.
CUTS = dict(swept=dict(
    line=[(0, 45), (14, 45.5), (28, 46), (38, 43), (47, 35), (54, 25), (60, 14), (64, 2), (68, -8), (79, -9), (84, 8), (104, 8), (115, -12), (135, -33), (180, -38)],
    front=52, top=38, crown=28, side=11, low=6, across=.85))
C = CUTS[CUT]


def line(az):
    a = np.abs((az + 180) % 360 - 180)
    return np.interp(a, *zip(*C['line']))


def field(d):
    """For roots in direction d: how much they belong to the top, their length, and which way the comb takes them."""
    az, el = angles(d)
    over = el - line(az)
    top = step(el, 24 - 8 * d[..., 2], 50 - 8 * d[..., 2])
    fore, back = step(d[..., 2], -.1, .62), step(-d[..., 2], .15, .75)
    long = mix(mix(C['low'], C['side'], step(el, -22, 30)), mix(mix(C['top'], C['crown'], back), C['front'], fore), top)
    long = long * mix(.75, 1, step(over, 0, mix(16, 7, top)))
    side = np.sign(d[..., 0])
    comb = np.stack([mix(C['across'], .12, back) * top + .05 * side * (1 - top), mix(.1, -.9, back) * top - (1 - top) * 1., -(.75 * top + .55 * (1 - top))], -1)
    comb = unit(comb - d * (comb * d).sum(-1, keepdims=True))
    return top, fore, long / 1000, comb, over


def guide(d, points=14):
    top, fore, long, comb, _ = field(d)
    k = lambda x: x[..., None]
    # Whole tufts agree with each other, and differ from the next.
    f = lambda s, m: np.sin(d[..., 0] * s + m) * np.sin(d[..., 2] * s * 1.3 + 2 * m) * np.sin(d[..., 1] * s * .8 + m * 3)
    turn = (.24 * f(9, 1) + .10 * f(23, 2)) * mix(.35, 1, top)
    wide = np.cross(d, comb)
    comb = unit(comb + k(turn) * wide)
    long = long * (1 + .10 * f(14, 4) + .05 * rng.standard_normal(len(d)))
    p = d * k(reach(d) - .0008)
    out = [p]
    for j in range(points - 1):
        t = j / (points - 2)
        n = unit(p)
        c = unit(comb - n * (comb * n).sum(-1, keepdims=True))
        # The front stands up out of the scalp and falls over; the sides lie nearly flat and still show their ends.
        rise = mix(mix(.16, -.1, t), mix(mix(1.1, 3.0, fore), mix(-.35, -1.0, fore), t ** .9), top)
        p = p + unit(c + n * k(rise)) * k(long / (points - 1))
        q = unit(p)
        least = reach(q) + .0006 + .0012 * t
        p = np.where(k(np.linalg.norm(p, axis=-1) < least), q * k(least), p)
        out.append(p)
    return np.stack(out, 1)


# ------------------------------------------------------------------------------------------- in Blender, ten times life size
BIG = 10
bpy.ops.wm.read_factory_settings(use_empty=True)
rows, around = 44, 180
grid, uv = [], []
for j in range(rows + 1):
    az = np.arange(around + 1) * 360 / around
    el = mix(line(az) - 1.2, 90, (j / rows))
    q = way(az, np.minimum(el, 89.7))
    grid.append(q * reach(q)[:, None])
    uv.append(np.stack([az / 360, np.full_like(az, j / rows)], -1))
grid, uv = np.concatenate(grid), np.concatenate(uv)
quad = np.array([[j * (around + 1) + i, j * (around + 1) + i + 1, (j + 1) * (around + 1) + i + 1, (j + 1) * (around + 1) + i] for j in range(rows) for i in range(around)])
mesh = bpy.data.meshes.new('scalp')
mesh.from_pydata((grid * BIG).tolist(), [], quad.tolist())
mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[quad.ravel()].ravel().astype('f4'))
rest = mesh.attributes.new('rest_position', 'FLOAT_VECTOR', 'POINT')
rest.data.foreach_set('vector', (grid * BIG).ravel().astype('f4'))
scalp = bpy.data.objects.new('scalp', mesh)
bpy.context.scene.collection.objects.link(scalp)

n = 1500
y = 1 - (np.arange(n) + .5) / n * 1.66
a = np.arange(n) * 2.39996
d = np.stack([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)], -1)
d = d[field(d)[4] > 0]
g = guide(d)
hair = bpy.data.hair_curves.new('hair')
hair.add_curves([g.shape[1]] * len(g))
hair.points.foreach_set('position', (g * BIG).ravel().astype('f4'))
az, el = angles(d)
low = line(az) - 1.2
at = hair.attributes.new('surface_uv_coordinate', 'FLOAT2', 'CURVE')
at.data.foreach_set('vector', np.stack([(az % 360) / 360, (el - low) / (90 - low)], -1).ravel().astype('f4'))
hair.surface, hair.surface_uv_map = scalp, 'UVMap'
ob = bpy.data.objects.new('hair', hair)
bpy.context.scene.collection.objects.link(ob)
ob.parent = scalp

LIB = str(Path(bpy.utils.resource_path('LOCAL')) / 'datafiles/assets/nodes/procedural_hair_node_assets.blend')
with bpy.data.libraries.load(LIB) as (_, to):
    to.node_groups = ['Interpolate Hair Curves', 'Clump Hair Curves', 'Hair Curves Noise', 'Frizz Hair Curves']


def nodes(name, **values):
    m = ob.modifiers.new(name, 'NODES')
    m.node_group = bpy.data.node_groups[name]
    for item in m.node_group.interface.items_tree:
        if item.item_type == 'SOCKET' and item.in_out == 'INPUT' and item.name in values:
            getattr(m.properties.inputs, item.identifier).value = values[item.name]


nodes('Interpolate Hair Curves', **{'Follow Surface Normal': False, 'Part by Mesh Islands': False, 'Interpolation Guides': 4, 'Density': 10000., 'Seed': 3})
nodes('Clump Hair Curves', **{'Factor': .5, 'Shape': .3, 'Tip Spread': .03, 'Guide Distance': .085, 'Existing Guide Map': False, 'Seed': 1})
nodes('Clump Hair Curves', **{'Factor': .35, 'Shape': .45, 'Tip Spread': .015, 'Guide Distance': .03, 'Existing Guide Map': False, 'Seed': 2})
nodes('Hair Curves Noise', **{'Factor': 1., 'Distance': .007, 'Scale': 3., 'Shape': .6, 'Offset per Curve': .25, 'Seed': 4})
nodes('Frizz Hair Curves', **{'Factor': 1., 'Distance': .0014, 'Shape': .6, 'Seed': 6})
bpy.context.view_layer.update()
done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
p = np.empty(len(done.points) * 3, 'f4')
done.points.foreach_get('position', p)
p = p.reshape(-1, g.shape[1], 3) / BIG
root = unit(p[:, 0])
top, fore, long, _, over = field(root)
# Thinner along the hairline, as real ones are, and a hair here and there cut short.
keep = rng.random(len(p)) < mix(.3, 1, step(over + 1.2 * rng.standard_normal(len(p)), -1, mix(6, 3, top)))
p = p[keep]
cut = 1 - .30 * rng.random(len(p)) ** 2.2
t = np.linspace(0, 1, p.shape[1])
new = np.empty_like(p)
for c in range(3):
    for j, s in enumerate(t):
        x = s * cut * (p.shape[1] - 1)
        i = np.minimum(np.floor(x).astype(int), p.shape[1] - 2)
        new[:, j, c] = mix(p[np.arange(len(p)), i, c], p[np.arange(len(p)), i + 1, c], x - i)
np.savez_compressed(OUT, at=new.astype('f4'))
print('guides', len(g), 'strands', new.shape, 'longest mm', 1000 * np.linalg.norm(np.diff(new, axis=1), axis=-1).sum(1).max())
