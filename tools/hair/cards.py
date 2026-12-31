"""Turns a head of hair grown by groom.py into something a phone can draw, and puts it in the golfer's file.

    python3 tools/hair/cards.py skull.json strands.npz [cards]

Hairs that run together become one narrow ribbon that follows them. What is seen on a ribbon is one of a few tufts, each made of
the very hairs of one of them. Everything is kept as a direction from the middle of the head and a height above the scalp, so the
same cut fits any head. Writes tools/hair/<cut>.npz, which build-golfer.py puts in golfer.json and golfer.b64.txt again.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

HERE = Path(__file__).parent
POINTS, TUFTS, MOST = 6, 16, 13
rad = np.pi / 180


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def install(data, assets=HERE.parents[1] / 'public/assets'):
    """Puts the cut at the end of the golfer's file, in place of the one there."""
    import base64
    meta, blob = json.loads((assets / 'golfer.json').read_text()), bytearray(base64.b64decode((assets / 'golfer.b64.txt').read_text()))
    if 'hair' in meta:
        del blob[meta['hair']['at'][0]:]
    meta['hair'] = dict(points=POINTS, tufts=TUFTS, hairs=MOST)
    for name, a in data.items():
        blob.extend(b'\0' * (-len(blob) % 4))
        meta['hair'][name] = [len(blob), int(a.size)]
        blob.extend(np.ascontiguousarray(a).tobytes())
    (assets / 'golfer.json').write_text(json.dumps(meta, separators=(',', ':')))
    (assets / 'golfer.b64.txt').write_text(base64.b64encode(blob).decode())


def main():
    R = np.array(json.load(open(sys.argv[1])), np.float32).reshape(141, 360)
    hair = np.load(sys.argv[2])['at'].astype('f8')
    K = int((sys.argv[3:] or [3800])[0])
    rng = np.random.default_rng(3)

    def reach(d):
        u, v = (np.arctan2(d[..., 0], d[..., 2]) / rad) % 360, np.clip(np.arcsin(np.clip(d[..., 1], -1, 1)) / rad + 50, 0, 139.999)
        i, j = np.floor(u).astype(int) % 360, np.floor(v).astype(int)
        a, b = u - np.floor(u), v - j
        return (R[j, i] * (1 - a) + R[j, (i + 1) % 360] * a) * (1 - b) + (R[j + 1, i] * (1 - a) + R[j + 1, (i + 1) % 360] * a) * b

    x = np.linspace(0, hair.shape[1] - 1, POINTS)
    i = np.minimum(x.astype(int), hair.shape[1] - 2)
    s = hair[:, i] * (1 - (x - i))[None, :, None] + hair[:, i + 1] * (x - i)[None, :, None]
    # Together means close at the root, in the middle and at the tip.
    f = np.concatenate([s[:, 0], .8 * s[:, POINTS // 2], .6 * s[:, -1]], 1)
    # Finer along the hairline, where single hairs show.
    high = np.linalg.norm(s[:, -1] - s[:, 0], axis=1)
    c = f[rng.choice(len(f), K, replace=False, p=(w := 1 / (.006 + high)) / w.sum())]
    for _ in range(12):
        who = cKDTree(c).query(f, workers=-1)[1]
        n = np.bincount(who, minlength=K)
        c = np.stack([np.bincount(who, f[:, k], K) for k in range(f.shape[1])], 1) / np.maximum(n, 1)[:, None]
        c[n == 0] = f[rng.choice(len(f), (n == 0).sum())]
    who = cKDTree(c).query(f, workers=-1)[1]
    n = np.bincount(who, minlength=K)
    # How deep in the hair a place is: the share of the hairs around it that stand higher.
    d = unit(s)
    off = np.linalg.norm(s, axis=-1) - reach(d)
    near = cKDTree(d.reshape(-1, 3))
    some = rng.choice(d.shape[0] * POINTS, 60000)
    near, tall = cKDTree(d.reshape(-1, 3)[some]), off.ravel()[some]
    cards = []
    for k in np.flatnonzero(n >= 3):
        t = s[who == k]
        mid = t.mean(0)
        along = unit(np.gradient(mid, axis=0))
        dev = t - mid
        dev -= (dev * along).sum(-1, keepdims=True) * along
        flat = unit(np.cross(along, unit(mid)))
        q = dev.reshape(-1, 3)
        e = np.linalg.eigh(q.T @ q)[1][:, -1]
        e = e * np.sign((e * flat.mean(0)).sum() or 1)
        across = unit(unit(flat.mean(0)) * .6 + e * .4)
        b = unit(across - (along * across).sum(-1, keepdims=True) * along)
        u = (dev * b).sum(-1)
        half = np.clip(1.6 * u.std(), .0008, min(.0030, .0005 + .14 * np.linalg.norm(mid[-1] - mid[0])))
        cards.append((mid, across, half, u / half, len(t)))
    print('cards', len(cards), 'hairs each', np.percentile([c[4] for c in cards], [5, 50, 95]), 'half width mm', np.percentile([c[2] * 1000 for c in cards], [5, 50, 95]))
    mid = np.stack([c[0] for c in cards])
    d = unit(mid)
    off = np.linalg.norm(mid, axis=-1) - reach(d)
    _, i = near.query(d.reshape(-1, 3), k=40, workers=-1)
    deep = (tall[i] > off.reshape(-1, 1)).mean(1).reshape(off.shape)
    # Half way up through the hair, for the dark coat between the hairs: every 10 degrees round and up from 50 below.
    az, el = np.meshgrid(np.arange(36) * 10, np.arange(15) * 10 - 50)
    g = np.stack([np.sin(az * rad) * np.cos(el * rad), np.sin(el * rad), np.cos(az * rad) * np.cos(el * rad)], -1)
    far, i = near.query(g.reshape(-1, 3), k=150, workers=-1)
    half = np.where(far[:, 40] < .25, np.quantile(tall[i], .5, axis=1), 0).reshape(az.shape)
    coat = np.round(np.clip(half, 0, .03) * 1e6 / 125).astype('u1')
    print('coat mm', (half[[6, 9, 11, 13]][:, ::4] * 1000).round(1).tolist())
    # The tufts: a few of them thin, for the hairline, and the rest thick.
    size = np.array([c[4] for c in cards])
    order = np.argsort(size)
    pick = np.concatenate([order[(np.linspace(.04, .16, 4) * len(order)).astype(int)], order[(np.linspace(.45, .97, TUFTS - 4) * len(order)).astype(int)]])
    tuft = np.zeros((TUFTS, MOST, POINTS + 1), 'i1')
    for a, k in enumerate(pick):
        u = cards[k][3]
        # Spread evenly across the tuft, not bunched in its middle.
        u = u[np.argsort(u.mean(1))]
        u = u[np.linspace(0, len(u) - 1, min(len(u), MOST if a > 3 else 6)).round().astype(int)]
        tuft[a, :len(u), :POINTS] = np.round(np.clip(u, -1.2, 1.2) * 100)
        tuft[a, :len(u), POINTS] = np.round(127 * (.45 + .5 * rng.random(len(u))))
    kind = np.where(size < np.quantile(size, .2), rng.integers(0, 4, len(size)), rng.integers(4, TUFTS, len(size)))
    place = np.concatenate([np.round(d * 30000), np.round(off * 1e6 / 2)[..., None]], -1).clip(-32768, 32767)
    look = np.concatenate([np.round(np.stack([c[1] for c in cards]) * 127), np.round(np.array([c[2] for c in cards]) * 1e6 / 50)[:, None], kind[:, None]], 1)
    # In no order, so that every third of them is a fair share of the whole.
    o = rng.permutation(len(off))
    data = dict(at=place[o].astype('<i2'), deep=np.round(deep[o] * 255).astype('u1'), card=look[o].astype('i1'), tuft=tuft, coat=coat)
    np.savez_compressed(HERE / 'swept.npz', **data)
    install(data)
    print({k: v.shape for k, v in data.items()}, sum(v.nbytes for v in data.values()) // 1024, 'kB')


if __name__ == '__main__':
    main()
