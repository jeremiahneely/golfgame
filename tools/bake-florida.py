"""Grows the trees that make the north of Florida look like itself, as a set of their own in the format of bake-foliage.py.

    python tools/bake-florida.py

Writes leaf-palm.webp, leaf-moss.webp, trees-florida.json and trees-florida.b64.txt: three heights of cabbage palm, and the live oak of
trees-georgia hung with Spanish moss. The fans and the moss are drawn here; the oak leaves come from leaf-oak.webp.
Heights and crown sizes here must match src/course/treeSpecs.ts.
"""
import base64, json, math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

OUT = Path(__file__).resolve().parent.parent / 'public/assets'
CELL = 512
rng = np.random.default_rng(1980)


def finish(cells, name):
    im = Image.new('RGBA', (CELL * 2, CELL * 2))
    for i, c in enumerate(cells):
        im.paste(c, (i % 2 * CELL, i // 2 * CELL))
    d = np.asarray(im).astype(np.float32)
    a = d[..., 3:] / 255
    # Spread leaf colour into the empty area so small mips do not pick up black.
    flat = (d[..., :3] * a).sum((0, 1)) / a.sum()
    near, fill = nd.gaussian_filter(a[..., 0], 8)[..., None], np.stack([nd.gaussian_filter(d[..., k] * a[..., 0], 8) for k in range(3)], -1)
    t = np.clip(near * 40, 0, 1)
    d[..., :3] = d[..., :3] * a + (fill / np.maximum(near, 1e-4) * t + flat * (1 - t)) * (1 - a)
    Image.fromarray(np.uint8(np.clip(d, 0, 255))).save(OUT / name, quality=84, method=6, exact=True)
    print(name, (OUT / name).stat().st_size, 'coverage', a.mean().round(2))


def fan(dead):
    """One leaf of a cabbage palm: a stalk that runs on through the blade, and some fifty folded fingers with split, hanging tips."""
    n = CELL * 3
    im = Image.new('RGBA', (n, n)); d = ImageDraw.Draw(im)
    foot, hub = np.array([n * .5, n * .99]), np.array([n * .5, n * .62])
    base = np.array([150, 122, 78]) if dead else np.array([92, 118, 62])
    d.line([tuple(foot), tuple(hub)], fill=(*(int(v) for v in base * 1.15), 255), width=20)
    fingers = np.linspace(-2.25, 2.25, 54)
    for i in rng.permutation(len(fingers)):
        a = fingers[i] + rng.normal(0, .02); long = n * (.44 - .035 * abs(a)) * rng.uniform(.9, 1.05)
        start = hub + np.array([0, -n * .05 * math.cos(a)]); droop = rng.uniform(.1, .32) * (1 if a > 0 else -1)
        ts = np.linspace(0, 1, 9)
        way = np.stack([start[0] + np.sin(a + droop * ts ** 2) * long * ts, start[1] - np.cos(a + droop * ts ** 2) * long * ts + n * .06 * ts ** 3], 1)
        wide = n * .0165 * np.sin(np.clip(ts * 1.35 + .28, 0, math.pi * .97)) ** .8
        t = np.gradient(way, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); side = np.stack([-t[:, 1], t[:, 0]], 1)
        lit = rng.uniform(.72, 1.12)
        for s, k in ((1, 1.12), (-1, .74)):                       # each finger is folded, one half to the light
            hue = np.clip(base * lit * k + rng.normal(0, 5, 3), 0, 255)
            d.polygon([tuple(p) for p in way] + [tuple(p) for p in (way + side * wide[:, None] * s)[::-1]], fill=(*(int(v) for v in hue), 255))
    return im.resize((CELL, CELL), Image.LANCZOS)


def curtain():
    """Spanish moss, drawn upside down because sprays grow upward: a hank of fine grey threads that thins toward its tips."""
    n = CELL * 2
    im = Image.new('RGBA', (n, n)); d = ImageDraw.Draw(im)
    for k in range(360):
        hank = rng.integers(5); x = n * (.2 + .15 * hank) + rng.normal(0, n * .03); long = n * (.3 + .42 * [.3, .85, .55, 1, .2][hank]) * rng.uniform(.3, 1)
        foot = n * (.99 - [.22, .06, 0, .1, .26][hank]) - abs(rng.normal(0, n * .05))    # hanks start at different heights, so no straight edge shows
        ts = np.linspace(0, 1, 14); wave = np.cumsum(rng.normal(0, n * .0075, 14)); toward = n * (.2 + .15 * hank)
        pts = [(x + (toward - x) * t * .8 + w, foot - long * t) for t, w in zip(ts, wave)]
        c = np.array([128, 138, 112]) * rng.uniform(.62, 1.12)
        d.line(pts, fill=(*(int(v) for v in np.clip(c, 0, 255)), 255), width=int(rng.integers(3, 5)))
    return im.resize((CELL, CELL), Image.LANCZOS)


finish([fan(False), fan(False), fan(False), fan(True)], 'leaf-palm.webp')
oak = Image.open(OUT / 'leaf-oak.webp').convert('RGBA').resize((CELL * 2, CELL * 2), Image.LANCZOS)
finish([oak.crop((0, 0, CELL, CELL)), oak.crop((CELL, 0, 2 * CELL, CELL)), oak.crop((0, CELL, CELL, 2 * CELL)), curtain()], 'leaf-moss.webp')

blob, meta = bytearray(), []
SPRAY = np.dtype([('c', '<i2', 3), ('u', 'i1', 3), ('s', 'i1', 3), ('size', 'u1'), ('cell', 'u1'), ('ao', 'u1'), ('pad', 'u1')])


def store(a):
    at = len(blob)
    blob.extend(np.ascontiguousarray(a).tobytes())
    while len(blob) % 4:
        blob.append(0)
    return dict(offset=at, length=int(a.size))


def sprays(c, up, side, size, cell, ao):
    rec = np.zeros(len(c), SPRAY)
    up, side = (v / np.linalg.norm(v, axis=1, keepdims=True) for v in (up, side))
    rec['c'], rec['u'], rec['s'] = np.round(c * 1000), np.round(up * 127), np.round(side * 127)
    rec['size'], rec['cell'], rec['ao'] = np.round(np.clip(size, 0, 2.55) * 100), cell, np.round(np.clip(ao, 0, 1) * 255)
    return rec


def keep(rec):
    at = len(blob); blob.extend(rec.tobytes()); return dict(offset=at, length=len(rec))


def palm(name, height, lean):
    """A bare grey trunk with a slight bow, a sleeve of old leaf bases near the top, and a round head of fans."""
    head = height - 1.5; sides, rings = 10, 15
    ts = np.linspace(0, 1, rings); path = np.stack([lean * np.sin(ts * math.pi * .5) * ts, ts * (head + .25) - .15 * (ts == 0), .3 * lean * ts ** 2], 1)
    wide = .2 - .035 * ts + .09 * np.exp(-ts * 14) + .06 * np.clip((ts - .84) / .1, 0, 1)
    P, U, V, I = [], [], [], []
    for i, (p, r) in enumerate(zip(path, wide)):
        for k in range(sides + 1):
            w = k / sides * 2 * math.pi; q = np.array([math.cos(w), 0, math.sin(w)])
            P.append(p + q * r * (1 + .05 * math.sin(3 * w + i * 2))); U.append(q); V.append([k / sides, p[1] / 1.1])
        if i:
            a, s = (i - 1) * (sides + 1), sides + 1
            for k in range(sides): I += [a + k, a + k + s, a + k + 1, a + k + 1, a + k + s, a + k + s + 1]
    P, U, V, I = map(np.array, (P, U, V, I))
    bark = dict(count=len(P), wide=False, position=store(np.round(P * 1000).astype('<i2')), normal=store(np.round(U * 127).astype('i1')), uv=store(V.astype('<f4')),
                ao=store(np.full(len(P), 235, 'u1')), index=store(I.astype('<u2')))
    # Young fans stand up in the middle, old ones hang below the head. A golden-angle spiral, as they grow.
    n = 74; i = np.arange(n); age = i / n; turn = i * 2.39996 + rng.normal(0, .12, n); rise = 1.25 - 2.15 * age + rng.normal(0, .08, n)
    out = np.stack([np.cos(turn) * np.cos(rise), np.sin(rise), np.sin(turn) * np.cos(rise)], 1); top = path[-1] + [0, .1, 0]
    size = rng.uniform(1.75, 2.2, n) * (.8 + .2 * np.minimum(1, age * 5)); flat = np.cross(out, [0, 1, 0]) + rng.normal(0, .22, (n, 3))
    bend = out - np.array([0, .28, 0]) * np.cos(rise)[:, None]
    rec = sprays(top + bend * size[:, None] * .4, bend, flat, size, np.where((age > .9) & (rng.random(n) < .7), 3, rng.integers(3, size=n)), .55 + .45 * np.clip(1 - age * .9, 0, 1) + rng.normal(0, .05, n))
    meta.append(dict(id=name, kind='oak', leaf='leaf-palm', trunk='oak', tint=[.92, 1.0, .8], barkTint=[1.0, .98, .95], height=height, bark=bark, sprays=keep(rec), crown=[round(float(top[1]), 2), 1.9, 1.7, round(float(top[0]), 2), round(float(top[2]), 2)]))
    print(name, 'tris', len(I) // 3 + n * 2)


def mossy():
    source = next(t for t in json.loads((OUT / 'trees-georgia.json').read_text()) if t['id'] == 'live-oak'); raw = base64.b64decode((OUT / 'trees-georgia.b64.txt').read_text())
    def part(k, kind): return np.frombuffer(raw, kind, source['bark'][k]['length'], source['bark'][k]['offset'])
    b = source['bark']; bark = dict(count=b['count'], wide=b['wide'], position=store(part('position', '<i2')), normal=store(part('normal', 'i1')), uv=store(part('uv', '<f4')), ao=store(part('ao', 'u1')), index=store(part('index', '<u2')))
    leaf = np.frombuffer(raw, SPRAY, source['sprays']['length'], source['sprays']['offset']).copy(); leaf = leaf[rng.random(len(leaf)) < .82]; leaf['cell'] = np.where(leaf['cell'] == 3, rng.integers(3, size=len(leaf)), leaf['cell'])
    # Moss hangs from the limbs themselves, mostly low and toward the ends.
    limbs = part('position', '<i2').reshape(-1, 3) / 1000; r = np.hypot(limbs[:, 0], limbs[:, 2]); ends = np.flatnonzero((r > 2.6) & (limbs[:, 1] > 4)); spots = limbs[rng.choice(ends, 210, replace=False)]
    n = 760; c = spots[rng.integers(len(spots), size=n)] + rng.normal(0, .42, (n, 3)) * [1, .5, 1]; size = rng.uniform(.8, 1.9, n) * np.where(c[:, 1] < 7, 1, .75)
    size = np.minimum(size, np.maximum(.6, (c[:, 1] - 2.1) * .8)); c[:, 1] -= size * .35; turn = rng.uniform(0, 2 * math.pi, n)
    moss = sprays(c, np.stack([rng.normal(0, .06, n), np.full(n, -1.), rng.normal(0, .06, n)], 1), np.stack([np.cos(turn), np.zeros(n), np.sin(turn)], 1), size, 3, rng.uniform(.6, .95, n))
    meta.append(dict(id='live-oak-moss', kind='oak', leaf='leaf-moss', trunk='oak', tint=[.74, .78, .68], height=source['height'], bark=bark, sprays=keep(np.concatenate([leaf, moss])), crown=source['crown']))
    print('live-oak-moss sprays', len(leaf) + n)


palm('palm-a', 13, .9); palm('palm-b', 10, .35); palm('palm-c', 7, .6); mossy()
(OUT / 'trees-florida.json').write_text(json.dumps(meta, separators=(',', ':')))
(OUT / 'trees-florida.b64.txt').write_text(base64.b64encode(blob).decode())
print('bytes', len(blob))
