"""The folds of the golfer's trousers: how they hang on straight legs, and what bent knees and bent hips do to them.

    python tools/golfer-folds.py work                       # build-golfer.py runs this, after golfer-cloth.py

Blender drapes the trousers three times on the body, once in each pose (about four minutes; what it makes is kept in `work`).
Each drape is then compared with the light mesh the game draws, bent into the same pose as the game bends it, and the difference
becomes a picture: how far the surface leans along u and v, and how deep in a fold it is. The standing drape goes into the
cloth's normal map. What a bend adds to it goes into public/assets/golfer-folds.webp, which the game mixes in as far as each leg
is bent (src/actors/creases.ts): knees on the left half, hips on the right. Metres, y up, soles at 0.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

WORK, SIZE = Path(sys.argv[1]), 1024
# Degrees the knees and hips bend, stiffness against bending, how much wider and longer than the leg, and room under the belt.
POSES = {
    'stand': dict(knee=0, hip=0, stiff=10, ease=.004, long=.020, room=0),
    'knee': dict(knee=60, hip=0, stiff=25, ease=.004, long=.030, room=0),
    'hip': dict(knee=0, hip=45, stiff=25, ease=.006, long=.020, room=.08),
}
HIP, KNEE = np.array([.095, 1.008, -.004]), np.array([.15411, .558, .03184])
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
blend = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)          # Blender has z up
back = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def turn(q, degrees):
    a = np.radians(degrees)
    return np.stack([q[:, 0], q[:, 1] * np.cos(a) - q[:, 2] * np.sin(a), q[:, 1] * np.sin(a) + q[:, 2] * np.cos(a)], 1)


def skin(p, w, pose, way=False):
    """Bends points, or directions, as the game's bones do. The columns of w are the bones of golfer.json."""
    out = p * (w[:, 0] + w[:, 1])[:, None]
    for side, b in ((1, 12), (-1, 37)):
        h, k = (np.zeros(3) if way else c * [side, 1, 1] for c in (HIP, KNEE))
        thigh = lambda q: h + turn(q - h, -pose['hip'])
        out = out + thigh(p) * w[:, b][:, None] + thigh(k + turn(p - k, pose['knee'])) * w[:, b + 1:b + 4].sum(1)[:, None]
    return out / w.sum(1)[:, None]


def shapes():
    s = np.load(WORK / 'shape.npz')
    metres = lambda p: (p - [0, float(s['sole']), 0]) / 10

    def compact(p, f):
        used, i = np.unique(f, return_inverse=True)
        return p[used], i.reshape(f.shape), used
    return s, metres, compact


def cut(bpy, points, faces, weight=None, uv=None):
    """The pattern divided three times, as golfer-cloth.py does it. Returns the object, its weights and its uv."""
    m = bpy.data.meshes.new('cloth')
    m.from_pydata([tuple(map(float, p)) for p in blend(points)], [], [[int(i) for i in dict.fromkeys(f)] for f in faces])
    m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    if uv is not None:
        m.uv_layers.new(name='uv').data.foreach_set('uv', np.asarray(uv, float).ravel())
    o = bpy.data.objects.new('cloth', m)
    bpy.context.scene.collection.objects.link(o)
    if weight is None and uv is None:
        return o
    used = np.where(weight.any(0))[0] if weight is not None else []
    for b in used:
        g = o.vertex_groups.new(name=str(b))
        for i in np.where(weight[:, b] > 0)[0]:
            g.add([int(i)], float(weight[i, b]), 'REPLACE')
    d = o.modifiers.new('divide', 'SUBSURF')
    d.levels, d.uv_smooth = 3, 'NONE'
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='divide')
    w = np.zeros((len(o.data.vertices), 0 if weight is None else weight.shape[1]))
    for v in o.data.vertices:
        for g in v.groups:
            w[v.index, int(o.vertex_groups[g.group].name)] = g.weight
    o.vertex_groups.clear()
    loops = None
    if uv is not None:
        loops = np.empty(len(o.data.loops) * 2)
        o.data.uv_layers[0].data.foreach_get('uv', loops)
        loops = loops.reshape(-1, 4, 2)
    return o, w, loops


def drape(name):
    import bpy
    pose = POSES[name]
    s, metres, compact = shapes()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    def read(m, what='co'):
        a = np.empty(len(m.vertices) * 3)
        m.vertices.foreach_get(what, a)
        return back(a.reshape(-1, 3))
    part = ~s['split']
    cage, faces, taken = compact(metres(s['cloth']), s['quad'][part])
    weight = s['weight'][taken]

    def like(p):                        # the leg bends as the cloth next to it does
        w = np.zeros((len(p), weight.shape[1]))
        for side in (1, -1):
            k, c = np.where(p[:, 0] * side >= 0)[0], np.where(cage[:, 0] * side > -.005)[0]
            d, i = cKDTree(cage[c]).query(p[k], k=6)
            near = 1 / np.maximum(d, 1e-3) ** 2
            w[k] = (weight[c][i] * near[..., None]).sum(1) / near.sum(1)[:, None]
        return w
    q = s['quads'][(s['quads'] < 13380).all(1)]
    low = metres(s['pos'])[:, 1] < 1.25
    bp, bq, _ = compact(metres(s['pos']), q[low[q].all(1)])
    slim = 1 - pose['room'] * step(.955, 1.005, bp[:, 1])
    bp[:, 0], bp[:, 2] = bp[:, 0] * slim, .02 + (bp[:, 2] - .02) * slim
    sp, sq, _ = compact(metres(s['shoes']), s['shoe_quads'])
    for p, f in ((bp, bq), (sp, sq)):
        c = cut(bpy, skin(p, like(p), pose), f)
        c.modifiers.new('solid', 'COLLISION')
        c.collision.thickness_outer, c.collision.cloth_friction, c.collision.damping = .004, 4, .6

    o, w, _ = cut(bpy, cage, faces, weight)
    v, nor = read(o.data), read(o.data, 'normal')
    x, y, side = np.abs(v[:, 0]), v[:, 1], np.sign(v[:, 0])
    # Cut a little wider and longer than the leg, narrower to the hem, and exactly as wide as the waist, so that nothing gathers there.
    to = v + nor * (.002 + pose['ease'] * (1 - step(.80, 1.0, y)))[:, None]
    taper = .16 * (1 - step(.12, .62, y))
    to[:, 0] += (side * np.interp(y, [.09, .56], [.201, .154]) - to[:, 0]) * taper
    to[:, 2] += (.02 - to[:, 2]) * taper
    to[:, 1] -= pose['long'] * (1 - step(.09, .8, y))
    a, r = np.arctan2(to[:, 0] / .171, (to[:, 2] - .027) / .122), np.hypot(to[:, 0] / .177, (to[:, 2] - .027) / .128)
    held, belt = step(1.00, 1.035, y), np.stack([np.sin(a) * .177, .027 + np.cos(a) * .128], 1)
    slim = 1 + (np.minimum(1, 1.02 / r) - 1) * step(.93, 1.03, y)
    to[:, 0], to[:, 2] = to[:, 0] * slim, .027 + (to[:, 2] - .027) * slim
    to[:, [0, 2]] += (belt - to[:, [0, 2]]) * held[:, None]
    o.data.vertices.foreach_set('co', blend(skin(to, w, pose)).ravel())
    o.data.update()
    o.shape_key_add(name='Basis')
    pattern = o.shape_key_add(name='pattern')
    pattern.data.foreach_set('co', blend(to).ravel())
    pattern.value = 0
    group, level = o.vertex_groups.new(name='pin'), np.round(held.astype(float), 2)
    for k in np.unique(level[level > 0]):
        group.add([int(i) for i in np.where(level == k)[0]], float(k), 'REPLACE')
    c = o.modifiers.new('cloth', 'CLOTH')
    t = c.settings
    # The leg starts out bent as the game bends it, with the cloth pressed together behind the knee, and springs back to its pattern.
    t.rest_shape_key = pattern
    t.quality, t.mass, t.air_damping, t.vertex_group_mass, t.pin_stiffness = 8, .25, 2, 'pin', 1
    # Blender weighs every point, so with its usual gravity the cloth stretches like rubber and hangs in rows of ridges, as a curtain does.
    t.effector_weights.gravity, t.tension_stiffness, t.compression_stiffness = .3, 40, 40
    t.shear_stiffness, t.bending_stiffness = 12, pose['stiff']
    t.tension_damping = t.compression_damping = 10
    t.shear_damping, t.bending_damping = 8, 1
    c.collision_settings.collision_quality, c.collision_settings.distance_min = 3, .003
    c.point_cache.frame_end = scene.frame_end = 40
    for f in range(1, 41):
        scene.frame_set(f)
    np.save(WORK / f'folds-{name}.npy', read(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data))


def raster(uv, faces):
    """For each pixel the three points of the triangle it lies in, as (face, corners), and their shares."""
    who, share = np.full((SIZE, SIZE), -1), np.zeros((SIZE, SIZE, 3))
    at = np.stack([uv[..., 0] * SIZE - .5, (1 - uv[..., 1]) * SIZE - .5], 2)
    for half, corners in enumerate(((0, 1, 2), (0, 2, 3))):
        for i, (a, b, c) in enumerate(at[:, corners]):
            d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) < 1e-12:
                continue
            (x0, y0), (x1, y1) = np.maximum(0, np.floor(np.min([a, b, c], 0))).astype(int), np.ceil(np.max([a, b, c], 0)).astype(int)
            x, y = np.meshgrid(np.arange(x0, min(x1, SIZE - 1) + 1), np.arange(y0, min(y1, SIZE - 1) + 1))
            u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d
            v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d
            k = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
            who[y[k], x[k]], share[y[k], x[k]] = i * 2 + half, np.stack([u, v, 1 - u - v], -1)[k]
    on = who >= 0
    return on, who[on] // 2, np.array([[0, 1, 2], [0, 2, 3]])[who[on] % 2], share[on][..., None]


def normals(p, f):
    t, n = np.cross(p[f[:, 2]] - p[f[:, 0]], p[f[:, 3]] - p[f[:, 1]]), np.zeros_like(p)
    for k in range(4):
        np.add.at(n, f[:, k], t)
    return unit(n)


def compare():
    """Writes work/folds.npz: for each pose the lean along u and v, and the shade, over the trousers' part of the cloth's picture."""
    import bpy
    s, _, compact = shapes()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    part, flat = ~s['split'], []
    cage, faces, _ = compact(s['cloth'], s['quad'][part])
    for q, corner in zip(faces, s['uvq'][part]):
        flat += [s['uv'][c] for c in dict(zip(map(int, q[::-1]), corner[::-1])).values()][::-1] if len(set(q)) == 4 else [s['uv'][corner[list(q).index(i)]] for i in dict.fromkeys(q)]
    o, _, fine_uv = cut(bpy, cage, faces, uv=flat)
    fine_f = np.array([list(p.vertices) for p in o.data.polygons])
    m = np.load(WORK / 'trousers-mesh.npz')
    p, f, w = m['p'].astype(float), m['f'], m['w'] / m['w'].sum(1, keepdims=True)
    on, i, corner, share = raster(m['uv'], f)
    on2, j, corner2, share2 = raster(fine_uv, fine_f)
    assert (on == on2).all()
    row, straight, out = np.arange(len(i))[:, None], normals(p, f), {'on': on}
    height = (p[f[i][row, corner]] * share).sum(1)[:, 1]
    uv = m['uv'][i][row, corner]
    d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    whole = on.astype(float)
    blur = lambda a, r: nd.gaussian_filter(a, r) / np.maximum(nd.gaussian_filter(whole, r), 1e-3)

    def smooth(a, r):
        full = np.zeros(on.shape + a.shape[1:])
        full[on] = a
        return np.stack([blur(full[..., c], r) for c in range(a.shape[1])], 2)[on]
    for name, pose in POSES.items():
        fine = np.load(WORK / f'folds-{name}.npy')
        at = skin(p, w, pose)[f[i][row, corner]]
        n = unit((unit(skin(straight, w, pose, True))[f[i][row, corner]] * share).sum(1))
        goal = unit((normals(fine, fine_f)[fine_f[j][row, corner2]] * share2).sum(1))
        # The frame of a normal map, as `leaning` in creases.ts has it: where u and v grow in the plane across the normal.
        e1, e2 = at[:, 1] - at[:, 0], at[:, 2] - at[:, 0]
        r1, r2, s_ = np.cross(e2, n), np.cross(n, e1), np.sign((np.cross(e1, e2) * n).sum(1))[:, None]
        t, b = (r1 * d1[:, :1] + r2 * d2[:, :1]) * s_, (r1 * d1[:, 1:] + r2 * d2[:, 1:]) * s_
        # That frame jumps from triangle to triangle, most of all in the stretched ones at a bent knee, and would leave lines in the cloth.
        t, b = (unit(smooth(unit(v), 7)) for v in (t, b))
        lean = np.linalg.solve(np.stack([t, b, n], 2) + 1e-9 * np.eye(3), goal[..., None])[..., 0]
        slope = lean[:, :2] / np.maximum(lean[:, 2:], .35)
        # The broad shape is the mesh's own affair, and only the folds are wanted.
        # Where a sharp bend crushes the light mesh, behind the knee and just under it, what is left over is mostly its fault.
        broad = np.linalg.norm(smooth(np.clip(slope, -1.5, 1.5), 9), axis=1)
        slope = (slope - smooth(slope, 26) * .7) * (1 - .8 * step(.18, .5, broad))[:, None]
        # Toned down by eye, for a pressed pair of trousers in a low sun, and more so in the crumpled cloth above the shoe.
        slope *= (.8 - .45 * (1 - step(.25, .5, height)) * (name != 'stand'))[:, None]
        slope *= np.minimum(1, 1.1 / np.maximum(np.linalg.norm(slope, axis=1), 1e-6))[:, None]
        # The belt covers the top, and the bottom of the hem is cloth curling over the shoe.
        slope *= ((1 - step(.97, 1.0, height)) * step(.10, .17, height))[:, None]
        where, nor = np.zeros(on.shape + (3,)), np.zeros(on.shape + (3,))
        where[on], nor[on] = (fine[fine_f[j][row, corner2]] * share2).sum(1), goal
        # In a fold the cloth round about stands further out, by some millimetres.
        deep = sum(((np.stack([blur(where[..., c], r) for c in range(3)], 2) - where) * nor).sum(2) * k for r, k in ((5, 65), (11, 28)))
        deep = deep - blur(deep * whole, 28)                             # a leg is round, and that alone is no fold
        shade = np.ones(on.shape)
        shade[on] = 1 - np.clip(deep[on], -.04, .3) * (1 - step(.95, .99, height)) * step(.10, .17, height) * (1 if name == 'stand' else .4 + .6 * step(.25, .5, height))
        a = np.zeros(on.shape + (3,))
        a[on, :2], a[..., 2] = slope, shade - 1
        out[name] = np.stack([blur(a[..., c] * whole, .8 if name == 'stand' else 1.7) for c in range(3)], 2) * whole[..., None]
    np.savez_compressed(WORK / 'folds.npz', **{k: np.float32(v) if k != 'on' else v for k, v in out.items()})


if __name__ == '__main__':
    if len(sys.argv) > 2:
        drape(sys.argv[2])
    else:
        runs = [subprocess.Popen([sys.executable, __file__, str(WORK), n]) for n in POSES if not (WORK / f'folds-{n}.npy').exists()]
        if any([r.wait() for r in runs]):
            sys.exit('The trousers could not be draped.')
        compare()
