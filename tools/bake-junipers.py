"""Grows the junipers of New Mexico's high desert as a tree set of their own, in the format of bake-foliage.py.

    python tools/bake-junipers.py [download cache dir]

Writes leaf-juniper.webp, trees-juniper.json and trees-juniper.b64.txt. One-seed junipers branch from the ground into
several stems under a lumpy dome of foliage that nearly touches the soil. Leaf scans: Poly Haven (CC0).
Heights and crown sizes here must match src/course/treeSpecs.ts.
"""
import base64, json, sys, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

CACHE = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/polyhaven')
OUT = Path(__file__).resolve().parent.parent / 'public/assets'
SITE = 'https://dl.polyhaven.org/file/ph-assets/Models/png/1k/'
CELL = 512
rng = np.random.default_rng(87083)


def fetch(path):
    f = CACHE / path.split('/')[-1]
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(SITE + path, headers={'User-Agent': 'curl/8'})).read())
    return Image.open(f)


def scan(model, part):
    rgb = np.asarray(fetch(f'{model}/{model}_{part}_diff_1k.png').convert('RGB'))
    a = np.asarray(fetch(f'{model}/{model}_{part}_alpha_1k.png'))
    a = (a if a.ndim == 2 else a[..., 0]).astype(float)
    a /= 65535 if a.max() > 255 else 255
    return Image.fromarray(np.dstack([rgb, np.uint8(a * 255)]))


def cut(im, box, turn):
    w, h = im.size
    c = im.crop([int(v * s) for v, s in zip(box, (w, h, w, h))]).rotate(turn, expand=True, resample=Image.BICUBIC)
    a = np.asarray(c)[..., 3]
    lab, n = nd.label(a > 90)
    d = np.asarray(c).copy()
    d[..., 3] = np.where(nd.binary_dilation(lab == 1 + np.argmax(nd.sum(a > 90, lab, range(1, n + 1))), iterations=2), a, 0)
    c = Image.fromarray(d)
    return c.crop(c.getbbox())


def stamp(canvas, piece, x, y, length, angle, shade):
    k = length / piece.height
    p = piece.resize((max(2, int(piece.width * k)), max(2, int(length))), Image.LANCZOS)
    pad = Image.new('RGBA', (int(length * 2 + 8),) * 2)
    m = pad.width // 2
    pad.paste(p, (m - p.width // 2, m - p.height))
    d = np.asarray(pad.rotate(-np.degrees(angle), resample=Image.BICUBIC)).astype(float)
    grey = d[..., :3].mean(-1, keepdims=True)
    d[..., :3] = np.clip((d[..., :3] * .55 + grey * .45) * shade * np.array([1.0, 1.06, .74]), 0, 255)   # dusty yellow-green
    layer = Image.new('RGBA', canvas.size)
    layer.paste(Image.fromarray(np.uint8(d)), (int(x - m), int(y - m)))
    canvas.alpha_composite(layer)


def sprays():
    f = scan('fir_tree_01', 'twig')
    twigs = [cut(f, (.3, .39, .65, .79), 0), cut(f, (.62, .44, .96, .85), 0)]
    cells = []
    for _ in range(4):
        c = Image.new('RGBA', (CELL, CELL))
        # Short, crowded sprigs all over a rounded tuft: juniper has scales, not long needles.
        spots = [(a, r) for r in (.25, .5, .72, .92) for a in rng.uniform(-1.35, 1.35, int(14 + 26 * r))]
        spots = [spots[i] for i in rng.permutation(len(spots))]
        for n, (a, r) in enumerate(spots):
            x, y = CELL / 2 + np.sin(a) * r * 185, CELL - 70 - np.cos(a) * r * 330
            stamp(c, twigs[rng.integers(2)], x, y, rng.uniform(60, 105), a * .8 + rng.normal(0, .5), .7 + .55 * n / len(spots))
        cells.append(c)
    im = Image.new('RGBA', (CELL * 2, CELL * 2))
    for i, c in enumerate(cells):
        im.paste(c, (i % 2 * CELL, i // 2 * CELL))
    d = np.asarray(im).astype(float)
    a = d[..., 3:] / 255
    # Spread leaf colour into the empty area so small mips do not pick up black.
    flat = (d[..., :3] * a).sum((0, 1)) / a.sum()
    near, fill = nd.gaussian_filter(a[..., 0], 8)[..., None], np.stack([nd.gaussian_filter(d[..., k] * a[..., 0], 8) for k in range(3)], -1)
    t = np.clip(near * 40, 0, 1)
    d[..., :3] = d[..., :3] * a + (fill / np.maximum(near, 1e-4) * t + flat * (1 - t)) * (1 - a)
    Image.fromarray(np.uint8(np.clip(d, 0, 255))).resize((1024, 1024), Image.LANCZOS).save(OUT / 'leaf-juniper.webp', quality=84, method=6, exact=True)
    print('coverage', a.mean().round(2))


def limb(points, radii, sides=7):
    """A tapering tube along a path."""
    P, N, U, I = [], [], [], []
    points = np.array(points)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    for i, (p, r) in enumerate(zip(points, radii)):
        t = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        a = np.cross(t, [.3, .1, 1]); a /= np.linalg.norm(a); b = np.cross(t, a)
        for k in range(sides + 1):
            w = k / sides * 2 * np.pi
            n = a * np.cos(w) + b * np.sin(w)
            P.append(p + n * r * (1 + .12 * np.sin(3 * w + i))); N.append(n); U.append([k / sides, along[i] / 1.2])
        if i:
            q, s = (i - 1) * (sides + 1), sides + 1
            for k in range(sides):
                I += [q + k, q + k + s, q + k + 1, q + k + 1, q + k + s, q + k + s + 1]
    return np.array(P), np.array(N), np.array(U), np.array(I)


blob, meta = bytearray(), []


def store(a):
    at = len(blob)
    blob.extend(np.ascontiguousarray(a).tobytes())
    while len(blob) % 4:
        blob.append(0)
    return dict(offset=at, length=int(a.size))


def grow(name, height, radius, stems, clumps, count, size, taper):
    """taper 0 is a dome, 1 a cone."""
    # Clumps of foliage over the skin of the crown, with gaps between them.
    tips = []
    while len(tips) < clumps:
        a, v = rng.uniform(0, 2 * np.pi), rng.uniform(.06, 1)
        shape = (1 - v ** 2.4) ** .5 * (1 - taper * .55 * v) * (.82 + .18 * min(1, v * 6))
        q = np.array([np.cos(a) * shape * radius * .82, v * height * .86, np.sin(a) * shape * radius * .82]) * [1, 1, 1] * rng.uniform(.85, 1.05)
        if all(np.linalg.norm(q - o) > radius * .3 for o in tips) or rng.random() < .02:
            tips.append(q)
    tips = np.array(tips)
    parts = []
    bases = [np.array([np.cos(a), 0, np.sin(a)]) * .12 * radius for a in np.linspace(0, 2 * np.pi, stems, endpoint=False) + rng.uniform(0, 1)]
    for tip in tips:
        base = bases[int(np.argmin([np.linalg.norm(tip * [1, 0, 1] - b * 4) for b in bases]))]
        mid = base + (tip - base) * [.32, .5, .32] + rng.normal(0, .05 * radius, 3)
        t = np.linspace(0, 1, 6)[:, None]
        path = (1 - t) ** 2 * (base - [0, .15, 0]) + 2 * t * (1 - t) * mid + t ** 2 * tip
        path[1:-1] += rng.normal(0, .035 * radius, (4, 3))
        parts.append(limb(path, np.linspace(.055, .008, 6) * height / 3.5 * rng.uniform(.8, 1.25)))
    P, N, U, I, n = [], [], [], [], 0
    for p, q, u, i in parts:
        P.append(p); N.append(q); U.append(u); I.append(i + n); n += len(p)
    P, N, U, I = map(np.concatenate, (P, N, U, I))
    assert n < 65536
    bark = dict(count=n, wide=False, position=store(np.round(P * 1000).astype('<i2')), normal=store(np.round(N * 127).astype('i1')), uv=store(U.astype('<f4')),
                ao=store(np.round(np.clip(.5 + .3 * np.hypot(P[:, 0], P[:, 2]) / radius, 0, 1) * 255).astype('u1')), index=store(I.astype('<u2')))
    own = rng.integers(clumps, size=count)
    c = tips[own] + rng.normal(0, 1, (count, 3)) * radius * [.17, .13, .17]
    c[:, 1] = np.clip(c[:, 1], size * .3, height - size * .35)
    low, high = np.percentile(c[:, 1], 2), height
    mid, r90 = np.array([0, (low + high) / 2, 0]), np.percentile(np.hypot(c[:, 0], c[:, 2]), 90)
    rel = (c - mid) / [r90, (high - low) / 2, r90]
    up = rel / np.maximum(.2, np.linalg.norm(rel, axis=1, keepdims=True)) + rng.normal(0, .5, (count, 3)) + [0, .45, 0]
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    side = np.cross(up, rng.normal(0, .8, (count, 3)) + [0, 1.2, 0]); side /= np.linalg.norm(side, axis=1, keepdims=True)
    s = size * rng.uniform(.7, 1.25, count)
    inner = (tips[own] - c) @ np.array([0, 1, 0]) / (.13 * radius)                     # the underside of each clump is darker
    ao = np.clip(.3 + .58 * np.clip(np.linalg.norm(rel, axis=1), 0, 1) ** 1.6 + .12 * rel[:, 1] - .09 * inner, .18, 1)
    rec = np.zeros(count, dtype=[('c', '<i2', 3), ('u', 'i1', 3), ('s', 'i1', 3), ('size', 'u1'), ('cell', 'u1'), ('ao', 'u1'), ('pad', 'u1')])
    rec['c'], rec['u'], rec['s'] = np.round(c * 1000), np.round(up * 127), np.round(side * 127)
    rec['size'], rec['cell'], rec['ao'] = np.round(s * 100), rng.integers(4, size=count), np.round(ao * 255)
    at = len(blob); blob.extend(rec.tobytes())
    meta.append(dict(id=name, kind='pine', leaf='leaf-juniper', tint=[.62, .56, .5], height=height, bark=bark, sprays=dict(offset=at, length=count),
                     crown=[round(float(v), 2) for v in (mid[1], r90, (high - low) / 2)]))
    print(name, 'tris', len(I) // 3 + count * 2, 'canopy from', round(float(low), 2), 'radius', round(float(r90), 2))


if __name__ == '__main__':
    sprays()
    grow('juniper-a', 3.0, 2.0, 4, 34, 1500, .62, .1)
    grow('juniper-b', 4.2, 2.0, 3, 40, 1800, .66, .55)
    grow('juniper-c', 2.2, 1.7, 5, 26, 1100, .56, 0)
    (OUT / 'trees-juniper.json').write_text(json.dumps(meta, separators=(',', ':')))
    (OUT / 'trees-juniper.b64.txt').write_text(base64.b64encode(blob).decode())
    print('bytes', len(blob))
