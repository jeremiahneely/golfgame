"""Grows the trees of the Monterey coast as a set of their own: the cypress the wind has shaped, and the Monterey pine behind it.

    python tools/bake-cypress.py

Writes trees-cypress.json and trees-cypress.b64.txt. The foliage picture is the juniper's, a close cousin, so this needs no download.
Models that lean do so toward +x, and the game turns them away from the sea wind. Heights and crown sizes here must match
src/course/treeSpecs.ts.
"""
import base64, importlib.util, json
from pathlib import Path

import numpy as np

_spec = importlib.util.spec_from_file_location('junipers', Path(__file__).with_name('bake-junipers.py'))
J = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(J)
OUT, limb, store, blob = J.OUT, J.limb, J.store, J.blob
rng = np.random.default_rng(1919); meta = []


def bent(a, b, sag, steps=7, rough=.03):
    """A crooked path from a to b that rises or sags in the middle."""
    a, b = np.array(a, float), np.array(b, float); t = np.linspace(0, 1, steps)[:, None]; l = np.linalg.norm(b - a)
    p = a + (b - a) * t + np.array([0, 1, 0]) * sag * l * 4 * t * (1 - t); p[1:-1] += rng.normal(0, rough * l, (steps - 2, 3)) * [1, .6, 1]; return p


def tree(name, height, trunk, fork, plates, count, size, tint, bark, thick, lean=0., stems=1, puff=.35):
    """`plates` are clumps of foliage: x, y, z and radius, flat below and domed above. Limbs run to each from the nearest stem."""
    parts, plates = [], np.array(plates, float); tops = []
    for k in range(stems):
        a = k / stems * 2 * np.pi + .6; out = 0 if stems == 1 else trunk * 1.1
        foot = np.array([np.cos(a) * out, -.25, np.sin(a) * out]); top = np.array([lean * .55 + np.cos(a) * fork * .3 * (stems > 1), fork, np.sin(a) * fork * .3 * (stems > 1)])
        w = trunk / (1 if stems == 1 else 1.35); path = bent(foot, top, 0, 8, .022); parts.append(limb(path, np.r_[w * 1.45, np.linspace(w * 1.08, w * .72, 7)], 9)); tops.append(path)
    for x, y, z, r in plates:
        tip = np.array([x, y - r * .1, z]); stem = min(tops, key=lambda p: np.linalg.norm((p[-1] - tip) * [1, .4, 1])); low = max(2, int(np.argmin(np.abs(stem[:, 1] - (tip[1] - np.hypot(*(tip - stem[-1])[[0, 2]]) * .55)))))
        w = max(.045, trunk * .15 * (r / 1.8 + .4)); parts.append(limb(bent(stem[low], tip, -.06 if thick else .04), np.linspace(w * 1.5, w * .4, 7), 6))
        for b in range(3):
            q = rng.uniform(0, 2 * np.pi); parts.append(limb(bent(tip - (tip - stem[low]) * .25, tip + [np.cos(q) * r * .7, r * .12, np.sin(q) * r * .7], .03, 4), np.linspace(w * .5, w * .15, 4), 4))
    P, N, U, I, n = [], [], [], [], 0
    for p, q, u, i in parts: P.append(p); N.append(q); U.append(u); I.append(i + n); n += len(p)
    P, N, U, I = map(np.concatenate, (P, N, U, I)); assert n < 65536
    wood = dict(count=n, wide=False, position=store(np.round(P * 1000).astype('<i2')), normal=store(np.round(N * 127).astype('i1')), uv=store(U.astype('<f4')),
                ao=store(np.round(np.clip(.95 - .5 * P[:, 1] / height, .35, 1) * 255).astype('u1')), index=store(I.astype('<u2')))
    own = rng.choice(len(plates), count, p=plates[:, 3] ** 2 / (plates[:, 3] ** 2).sum()); at, r = plates[own, :3], plates[own, 3:]
    d = rng.normal(size=(count, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); d *= rng.uniform(.35, 1, (count, 1)) ** .5
    rel = d.copy(); rel[:, 1] = np.where(d[:, 1] > 0, d[:, 1] * puff * 1.5, d[:, 1] * puff * .55)
    c = at + rel * r; c[:, 1] = np.minimum(c[:, 1], height - size * .3)
    up = d * [1, .8, 1] + [0, .75, 0] + rng.normal(0, .35, (count, 3)); up /= np.linalg.norm(up, axis=1, keepdims=True)
    side = np.cross(up, rng.normal(0, .8, (count, 3)) + [0, 1.2, 0]); side /= np.linalg.norm(side, axis=1, keepdims=True)
    s = size * rng.uniform(.7, 1.25, count); over = np.array([sum((q[1] > v[1] + .4) & (np.hypot(q[0] - v[0], q[2] - v[2]) < q[3] * .8) for q in plates) for v in c])
    ao = np.clip(.62 + .36 * d[:, 1] + .12 * np.linalg.norm(d[:, [0, 2]], axis=1) - .1 * np.minimum(over, 3), .2, 1)
    rec = np.zeros(count, dtype=[('c', '<i2', 3), ('u', 'i1', 3), ('s', 'i1', 3), ('size', 'u1'), ('cell', 'u1'), ('ao', 'u1'), ('pad', 'u1')])
    rec['c'], rec['u'], rec['s'] = np.round(c * 1000), np.round(up * 127), np.round(side * 127); rec['size'], rec['cell'], rec['ao'] = np.round(s * 100), rng.integers(4, size=count), np.round(ao * 255)
    where = len(blob); blob.extend(rec.tobytes()); mid = c.mean(0); low, high = np.percentile(c[:, 1], [2, 100]); wide = np.percentile(np.hypot(c[:, 0] - mid[0], c[:, 2] - mid[2]), 90)
    meta.append(dict(id=name, kind='pine', leaf='leaf-juniper', tint=tint, barkTint=bark, height=height, bark=wood, sprays=dict(offset=where, length=count),
                     crown=[round(float(v), 2) for v in ((low + high) / 2, wide, (high - low) / 2, mid[0], mid[2])]))
    print(name, 'tris', len(I) // 3 + count * 2, 'canopy from', round(float(low), 2), 'radius', round(float(wide), 2), 'lean', round(float(mid[0]), 2), 'top', round(float(high), 2))


def layers(rows, lean, height):
    """Rows of plates, each: height, how far out they sit, how many, and how wide each is."""
    out = []
    for y, reach, n, r in rows:
        turn = rng.uniform(0, 2 * np.pi)
        for i in range(n):
            a = turn + i / n * 2 * np.pi + rng.normal(0, .25); d = reach * rng.uniform(.75, 1.1)
            out.append((lean * (y / height) ** 1.5 * 1.25 + np.cos(a) * d, y + rng.normal(0, .035 * height) * (reach > 0), np.sin(a) * d, r * rng.uniform(.85, 1.15)))
    return out


if __name__ == '__main__':
    GREEN, GREY, PINE = [.50, .58, .50], [1.0, .98, .95], [.52, .66, .46]
    # Out on the cliffs: a flat table of foliage pushed inland by the wind, on a bare and twisted trunk.
    tree('cypress-a', 12, .48, 5.2, layers([(6.6, 4.6, 5, 2.0), (8.6, 4.2, 6, 2.3), (10.2, 2.3, 4, 2.6), (10.9, 0, 1, 2.8)], 3.2, 12), 2500, 1.0, GREEN, GREY, True, 3.2)
    # An old one with room: several stems and a wide, lumpy dome.
    tree('cypress-b', 18, .62, 5.5, layers([(5.6, 6.2, 6, 2.2), (8.8, 6.0, 7, 2.6), (12.2, 4.7, 6, 2.8), (15, 2.6, 4, 2.9), (16.4, 0, 1, 3)], 1.2, 18), 3400, 1.25, GREEN, GREY, True, 1.2, 3, .5)
    # Young or clipped by salt: foliage nearly to the ground.
    tree('cypress-c', 7, .24, 2.2, layers([(1.5, 2.6, 5, 1.4), (3.2, 2.5, 6, 1.5), (4.9, 1.5, 4, 1.6), (6, 0, 1, 1.6)], .7, 7), 1700, .85, GREEN, GREY, True, .7, 2, .7)
    # Monterey pine: a tall stem, bare for half its height, under an open, rounded crown.
    tree('monterey-a', 25, .40, 17, layers([(12.5, 3.4, 4, 1.7), (15.5, 3.6, 5, 2.0), (18.6, 3.2, 5, 2.1), (21.4, 2.0, 4, 2.1), (23.6, 0, 1, 2.2)], .6, 25), 2600, 1.2, PINE, [.8, .85, .95], False, .6, 1, .75)
    tree('monterey-b', 18, .32, 13, layers([(6.4, 3.0, 4, 1.6), (9, 3.4, 5, 1.8), (12, 2.9, 5, 2.0), (14.8, 1.7, 4, 1.9), (16.8, 0, 1, 1.8)], .4, 18), 2400, 1.1, PINE, [.8, .85, .95], False, .4, 1, .75)
    # The landmark by Pebble Beach's 18th green, shaped by eye from photographs: one straight trunk under ragged, level tiers with sky between them.
    tree('cypress-d', 20, .72, 14, [(-4.4, 7.8, 1.0, 2.5), (4.6, 8.6, -.8, 2.7), (.8, 8.2, 4.4, 2.3), (-1.4, 7.6, -4.4, 2.2), (.6, 8.8, .4, 2.2),
                                   (-5.4, 10.8, -1.6, 2.5), (5.2, 11.4, 1.8, 2.4), (-1.0, 11.2, 4.8, 2.4), (1.2, 10.8, -4.8, 2.4), (.4, 11.2, .2, 2.6), (2.8, 10.2, 3.0, 2.0),
                                   (-4.0, 13.6, 2.2, 2.6), (3.8, 14.2, -2.0, 2.6), (1.4, 13.4, 3.4, 2.3), (-2.2, 14.4, -3.2, 2.3), (-.4, 13.8, .2, 2.5),
                                   (-2.8, 16.6, -.4, 2.5), (2.8, 16.8, 1.2, 2.3), (.2, 16.2, -2.6, 2.2), (.4, 15.8, 2.0, 2.0), (-.6, 18.6, .4, 2.4), (1.8, 18.0, -.8, 1.8)],
         5200, 1.15, [.40, .47, .40], GREY, True, .15, 1, .34)
    (OUT / 'trees-cypress.json').write_text(json.dumps(meta, separators=(',', ':')))
    (OUT / 'trees-cypress.b64.txt').write_text(base64.b64encode(blob).decode()); print('bytes', len(blob))
