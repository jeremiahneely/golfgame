"""Drapes the golfer's polo or trousers on the body in Blender, and bakes the folds for the light mesh the game draws.

    python tools/golfer-cloth.py work shirt|trousers        # build-golfer.py runs this

The cage is MakeHuman's own outfit. Divided three times and cut a little larger than the body, it falls under gravity until it
hangs from the shoulders or the waist. The game's mesh is the cage divided once, laid on the draped cloth. What that mesh is too
coarse for goes into a normal map, and the depth of the folds into a shadow map. Metres, y up, soles at 0.
"""
import sys
from pathlib import Path

import bpy
import numpy as np
from scipy import sparse
from scipy.spatial import cKDTree

WORK, WHICH, FRAMES, SIZE = Path(sys.argv[1]), sys.argv[2], 45, 1024
S = np.load(WORK / 'shape.npz')
SHIRT = WHICH == 'shirt'
metres = lambda p: (p - [0, float(S['sole']), 0]) / 10
blend = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)          # Blender has z up
back = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mesh(name, points, faces, uv=None):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(map(float, p)) for p in blend(points)], [], [[int(i) for i in dict.fromkeys(f)] for f in faces])
    if uv is not None:
        m.uv_layers.new(name='uv').data.foreach_set('uv', np.asarray(uv, float).ravel())
    m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    m.update()
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    return o


def compact(points, faces):
    used, i = np.unique(faces, return_inverse=True)
    return points[used], i.reshape(faces.shape), used


def read(m, what='co'):
    a = np.empty(len(m.vertices) * 3)
    m.vertices.foreach_get(what, a)
    return back(a.reshape(-1, 3))


def divide(o, levels):
    s = o.modifiers.new('divide', 'SUBSURF')
    s.levels, s.uv_smooth = levels, 'NONE'
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='divide')


# ------------------------------------------------------------------- draping
quads = S['quads']
bp, bq, _ = compact(metres(S['pos']), quads[(quads < 13380).all(1)])
sp, sq, _ = compact(metres(S['shoes']), S['shoe_quads'])
solid = [mesh('body', bp, bq), mesh('shoes', sp, sq)]
part = S['split'] if SHIRT else ~S['split']
cage, faces, taken = compact(metres(S['cloth']), S['quad'][part])
o = mesh('cloth', cage, faces)
divide(o, 3)
v, nor = read(o.data), read(o.data, 'normal')
limit, n = v.copy(), len(v)
x, y, z, side = np.abs(v[:, 0]), v[:, 1], v[:, 2], np.sign(v[:, 0])


def waist(p, off):
    a = np.arctan2(p[:, 0] / .171, (p[:, 2] - .027) / .122)
    return np.sin(a) * (.171 + off), .027 + np.cos(a) * (.122 + off)


start = v.copy()
if SHIRT:
    arm = step(.20, .26, x)
    start += nor * (.004 + .011 * (1 - arm) * (1 - step(1.44, 1.52, y)) + .004 * arm * step(.24, .34, x))[:, None]
    a, d = np.array([.191, 1.520, .022]), np.array([.652, -.758, 0])
    more = .045 * step(.05, .17, (np.stack([x, y, z], 1) - a) @ d) * (x > .21)      # a longer sleeve
    start += np.stack([side * d[0] * more, d[1] * more, 0 * more], 1)
    held = 1 - step(1.045, 1.075, y)
    ex, ez = waist(start, .006)
    neck = (y > 1.555) | ((np.hypot(v[:, 0], z - .029) < .088) & (y > 1.50))
    pin, lift = np.maximum(held, neck), .022                                         # gathered at the belt, and full above it
else:
    start += nor * (.002 + .004 * (1 - step(.80, 1.0, y)))[:, None]
    taper = .16 * (1 - step(.12, .62, y))
    start[:, 0] += (side * np.interp(y, [.09, .56], [.201, .154]) - start[:, 0]) * taper
    start[:, 2] += (.02 - start[:, 2]) * taper
    start[:, 1] -= .020 * (1 - step(.09, .8, y))
    held = step(1.00, 1.035, y)
    ex, ez = waist(start, .004)
    pin, lift = held, 0
end = start + np.stack([(ex - start[:, 0]) * held, lift * held, (ez - start[:, 2]) * held], 1)
o.data.vertices.foreach_set('co', blend(start).ravel())
o.data.update()
o.shape_key_add(name='Basis')
key = o.shape_key_add(name='end')
key.data.foreach_set('co', blend(end).ravel())
for value, frame in ((0, 1), (1, FRAMES // 3)):
    key.value = value
    key.keyframe_insert('value', frame=frame)
group, level = o.vertex_groups.new(name='pin'), np.round(pin.astype(float), 2)
for w in np.unique(level[level > 0]):
    group.add([int(i) for i in np.where(level == w)[0]], float(w), 'REPLACE')
for c in solid:
    c.modifiers.new('solid', 'COLLISION')
    c.collision.thickness_outer, c.collision.cloth_friction, c.collision.damping = .004, 12, .6
c = o.modifiers.new('cloth', 'CLOTH')
t = c.settings
t.quality, t.mass, t.air_damping, t.vertex_group_mass, t.pin_stiffness = 7, .25, 2, 'pin', 1
t.tension_stiffness = t.compression_stiffness = 20
t.shear_stiffness, t.bending_stiffness = 6, .35 if SHIRT else 4                     # a knit, and a twill
t.tension_damping = t.compression_damping = 10
t.shear_damping, t.bending_damping = 8, .8
c.collision_settings.collision_quality, c.collision_settings.distance_min = 3, .003
c.point_cache.frame_end = scene.frame_end = FRAMES
hung = WORK / f'{WHICH}-hung.npy'
if not hung.exists():
    for f in range(1, FRAMES + 1):
        scene.frame_set(f)
    np.save(hung, read(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data))
fine = np.load(hung)
ff = np.array([list(p.vertices) for p in o.data.polygons])
bpy.data.objects.remove(o)

# ---------------------------------------------------------------------- hems
ring = lambda q: np.unique(np.sort(np.concatenate([q[:, [k, (k + 1) % 4]] for k in range(4)]), 1), axis=0, return_counts=True)
edges, count = ring(ff)
rim = np.unique(edges[count == 1])
hem = rim[np.abs(fine[rim, 0]) > .2] if SHIRT else rim[fine[rim, 1] < .5]
gap = cKDTree(limit[hem]).query(limit)[0]
A = sparse.coo_matrix((np.ones(len(edges) * 2), (np.r_[edges[:, 0], edges[:, 1]], np.r_[edges[:, 1], edges[:, 0]])), (n, n)).tocsr()
on = np.zeros(n, bool)
on[hem] = True
share = lambda m: sparse.diags(1 / np.maximum(1, np.asarray(m.sum(1)).ravel())) @ m
P, H, soft = share(A), share(A.multiply(on[None, :]).tocsr()), 1 - step(.008, .022, gap)
if SHIRT:                           # and under the arms, where the cloth gets caught and folds through itself
    soft = np.maximum(soft, np.exp(-(((np.abs(limit) - [.215, 1.37, .02]) / [.05, .06, .09]) ** 2).sum(1)))
for _ in range(60):                 # the last centimetre, where single rows of cloth curl
    to = P @ fine
    to[on] = (H @ fine)[on]
    fine += (to - fine) * soft[:, None]
if SHIRT:                           # the sleeves end straight across the arm
    a, d = np.array([.215, 1.492, .023]), np.array([.652, -.758, 0])
    along = (np.stack([np.abs(fine[:, 0]), fine[:, 1], fine[:, 2]], 1) - a) @ d
    away, i = cKDTree(limit[hem]).query(limit)
    arm = np.abs(limit[:, 0]) > .19
    move = (.176 - along[hem][i]) * (1 - step(.004, .06, away)) * arm
    fine += np.stack([np.sign(fine[:, 0]) * d[0] * move, d[1] * move, 0 * move], 1)
else:                               # and the trousers' hems hang straight
    for s in (1, -1):
        own = np.sign(fine[:, 0]) == s
        k, ref = own & (gap < .055), own & (gap >= .055) & (gap < .075)
        c = fine[ref][:, [0, 2]].mean(0)
        turn, far = (lambda p: np.arctan2(p[:, 0] - c[0], p[:, 2] - c[1])), np.hypot(fine[ref][:, 0] - c[0], fine[ref][:, 2] - c[1])
        a = turn(fine[k])
        W = np.exp(-(np.angle(np.exp(1j * (a[:, None] - turn(fine[ref])[None]))) / .18) ** 2)
        r = (W * far).sum(1) / W.sum(1) * 1.01
        q = (1 - step(.035, .055, gap[k]))[:, None]
        fine[k] += (np.stack([c[0] + np.sin(a) * r, fine[k][:, 1], c[1] + np.cos(a) * r], 1) - fine[k]) * q
        fine[k, 1] = fine[ref][:, 1].min() - (.055 - gap[k])

# ------------------------------------------------------------- the light mesh
flat = []
for q, corner in zip(faces, S['uvq'][part]):
    seen = set()
    for i, c in zip(q, corner):
        if int(i) not in seen:
            seen.add(int(i))
            flat.append(S['uv'][c])
light, weight = mesh('light', cage, faces, flat), S['weight'][taken]
for b in range(weight.shape[1]):
    g = light.vertex_groups.new(name=str(b))
    for i in np.where(weight[:, b] > .002)[0]:
        g.add([int(i)], float(weight[i, b]), 'REPLACE')
divide(light, 1)
lp, tree = read(light.data), cKDTree(limit)
off, near = tree.query(lp)
assert off.max() < 1e-4
d, k = tree.query(lp, k=24)
w = np.exp(-(d / .006) ** 2)
low = (fine[k] * w[..., None]).sum(1) / w.sum(1)[:, None]
lf = np.array([list(p.vertices) for p in light.data.polygons])
edges, count = ring(lf)
rim = np.unique(edges[count == 1])
low[rim] = fine[near[rim]]
light.data.vertices.foreach_set('co', blend(low).ravel())
light.data.update()
lw = np.zeros((len(lp), weight.shape[1]))
for p in light.data.vertices:
    for g in p.groups:
        lw[p.index, int(light.vertex_groups[g.group].name)] = g.weight
luv = np.empty(len(light.data.loops) * 2)
light.data.uv_layers[0].data.foreach_get('uv', luv)

# -------------------------------------------------------------------- baking
full = mesh('full', fine, ff)
scene.render.engine = 'CYCLES'
scene.world = bpy.data.worlds.new('world')
scene.world.light_settings.distance = .05
for m in (light, full):
    m.data.materials.append(bpy.data.materials.new(m.name))
    m.active_material.use_nodes = True
nodes = light.active_material.node_tree.nodes


def bake(kind, samples, size, from_full, **more):
    image = bpy.data.images.new(kind, size, size, float_buffer=True, alpha=True)
    image.generated_color, image.colorspace_settings.name = (0, 0, 0, 0), 'Non-Color'
    node = nodes.new('ShaderNodeTexImage')
    node.image, nodes.active = image, node
    for m in bpy.data.objects:
        m.select_set(m is light or (from_full and m is full))
    bpy.context.view_layer.objects.active, scene.cycles.samples = light, samples
    if from_full:
        more.update(cage_extrusion=.012, max_ray_distance=.03)
    bpy.ops.object.bake(type=kind, use_selected_to_active=from_full, margin=12 if from_full else 0, margin_type='EXTEND', use_clear=True, **more)
    a = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(a)
    return a.reshape(size, size, 4)[::-1]


normal = bake('NORMAL', 1, SIZE, True, normal_space='TANGENT')
shade = bake('AO', 64, SIZE, True)
where = bake('POSITION', 1, SIZE, False)
np.savez(WORK / f'{WHICH}-maps.npz', normal=normal[..., :3] * 2 - 1, shade=shade[..., 0], where=back(where[..., :3].reshape(-1, 3)).reshape(SIZE, SIZE, 3), on=where[..., 3] > .5)
np.savez(WORK / f'{WHICH}-mesh.npz', p=low, f=lf, uv=luv.reshape(-1, 4, 2), w=lw, fine=fine, ff=ff)
