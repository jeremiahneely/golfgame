"""Builds the golfer from CC0 MakeHuman data and writes golfer.json + golfer.b64.txt + textures to public/assets.

    pip install numpy scipy pillow
    npm pack ara3d-data && tar xzf ara3d-data-*.tgz        # only its CC0 data files are read
    python tools/build-golfer.py package/assets

The body faces +z with its left hand toward +x, feet on y = 0, in metres. Bones have no rest rotation: only positions.
"""
import base64, gzip, json, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'public' / 'assets'
TYPES = dict(Uint32Array='<u4', Float32Array='<f4', Uint8Array='u1', Uint16Array='<u2', Int16Array='<i2')


def pack(name):
    b = gzip.open(SRC / name).read()
    n = int.from_bytes(b[4:8], 'little')
    head = json.loads(b[8:8 + n])
    return head['meta'], {a['name']: np.frombuffer(b, TYPES[a['type']], a['length'], 8 + n + a['offset']) for a in head['arrays']}


# ---------------------------------------------------------------- body shape
base, arr = pack('base.pack')
pos = arr['positions'].reshape(-1, 3).astype(float).copy()
tmeta, tarr = pack('targets.pack')


def target(name, k=1.0):
    start, n, scale = tmeta['targets'][name]
    s = slice(start, start + n)
    idx = np.cumsum(tarr['idx'][s].astype(np.uint32)) & 65535
    for axis, c in enumerate('xyz'):
        v = np.cumsum(tarr[c + 'lo'][s].astype(np.uint32) | tarr[c + 'hi'][s].astype(np.uint32) << 8) & 65535
        pos[idx, axis] += np.where(v > 32767, v.astype(int) - 65536, v) * scale * k


target('macrodetails/caucasian-male-young')
target('macrodetails/universal-male-young-averagemuscle-averageweight', .7)
target('macrodetails/universal-male-young-maxmuscle-averageweight', .3)
target('macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions', .6)
target('macrodetails/height/male-young-averagemuscle-averageweight-maxheight', .12)

# ------------------------------------------------------------------ skeleton
KEEP = ['root', 'spine05', 'spine03', 'spine01', 'neck01', 'head']
for s in ('.L', '.R'):
    KEEP += [b + s for b in ('clavicle', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', 'upperleg01', 'lowerleg01', 'foot', 'toe1-1')]
    KEEP += [f'finger{f}-{j}{s}' for f in range(1, 6) for j in range(1, 4)]
bones = {b['name']: b for b in base['bones']}
kept = {n: i for i, n in enumerate(KEEP)}


def owner(name):
    if name.startswith('toe'):
        name = 'toe1-1' + name[-2:]
    while name not in kept:
        name = bones[name]['parent']
    return name


parent = [kept[owner(bones[n]['parent'])] if bones[n]['parent'] else -1 for n in KEEP]
joint = lambda k: pos[base['joints'][k]].mean(0)
heads = np.array([joint(bones[n]['head']) for n in KEEP])
tails = np.array([joint(bones[n]['tail']) for n in KEEP])
weights = np.zeros((len(pos), len(KEEP)))
remap = np.array([kept[owner(b['name'])] for b in base['bones']])
off = arr['wOff'].astype(int)
np.add.at(weights, (np.repeat(np.arange(len(pos)), np.diff(off)), remap[arr['wBone']]), arr['wVal'])

# Where the joints really are, in decimetres from the sole. Leaving bones out of the source skeleton leaves some of the
# rest hinged part of the way along: the shoulder 3.6 cm down the upper arm, the hips 2 cm too far apart and the pelvis
# about the tailbone. These follow de Leva's segment lengths (J. Biomech. 29, 1996) for a man of this height.
SOLE = -8.3598
heads[:, 1] -= SOLE
tails[:, 1] -= SOLE
for n, at in dict([('root', (0, 10.08, -.04)), ('spine05', (0, 10.80, -.30)), ('spine03', (0, 11.80, -.22)), ('spine01', (0, 13.00, -.36)),
                   ('upperarm01.L', (1.91, 15.20, .22)), ('upperleg01.L', (.95, 10.08, -.04)), ('toe1-1.L', (1.95, .45, 1.50))]).items():
    for side in (1, -1) if n.endswith('.L') else (0,):
        heads[kept[n if side >= 0 else n[:-1] + 'R']] = np.array(at) * [side or 1, 1, 1]
for s in ('.L', '.R'):                      # the roll bones lie on the line of the limb
    a, b = heads[kept['upperarm01' + s]], heads[kept['lowerarm01' + s]]
    heads[kept['upperarm02' + s]] = a + (b - a) * .4
# A bone ends where the next begins.
for a, b in (('root', 'spine05'), ('spine05', 'spine03'), ('spine03', 'spine01'), ('spine01', 'neck01'), ('neck01', 'head')):
    tails[kept[a]] = heads[kept[b]]
for s in ('.L', '.R'):
    for a, b in zip(('clavicle', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'upperleg01', 'lowerleg01', 'foot'),
                    ('upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', 'lowerleg01', 'foot', 'toe1-1')):
        tails[kept[a + s]] = heads[kept[b + s]]
heads[:, 1] += SOLE
tails[:, 1] += SOLE
# The trunk bends evenly from the pelvis to the ribs, which move as one.
spine = [kept[n] for n in ('root', 'spine05', 'spine03', 'spine01')]
whole = weights[:, spine].sum(1)
ease = lambda y, at, w: (lambda t: t * t * (3 - 2 * t))(np.clip((y - at) / (2 * w) + .5, 0, 1))
steps = [ease(pos[:, 1] - SOLE, at, w) for at, w in ((10.7, .55), (11.8, .6), (12.9, .7))]
share = np.stack([1 - steps[0], steps[0] * (1 - steps[1]), steps[0] * steps[1] * (1 - steps[2]), steps[0] * steps[1] * steps[2]], 1)
weights[:, spine] = share * whole[:, None]

# -------------------------------------------------------------------- pieces
parts = []


def normals(p, quads):
    n = np.cross(p[quads[:, 2]] - p[quads[:, 0]], p[quads[:, 3]] - p[quads[:, 1]])
    out = np.zeros_like(p)
    for c in range(4):
        np.add.at(out, quads[:, c], n)
    return out / np.maximum(1e-12, np.linalg.norm(out, axis=1, keepdims=True))


def add(name, p, quads, uvq, uvs, w, nrm=None):
    """Splits shared corners by texture coordinate and stores one drawable piece."""
    nrm = normals(p, quads) if nrm is None else nrm
    tri = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    tuv = np.concatenate([uvq[:, [0, 1, 2]], uvq[:, [0, 2, 3]]])
    ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    pairs, index = np.unique(np.stack([tri[ok].ravel(), tuv[ok].ravel()], 1), axis=0, return_inverse=True)
    v, t = pairs[:, 0], pairs[:, 1]
    top = np.argsort(-w[v], axis=1)[:, :4]
    val = np.take_along_axis(w[v], top, 1)
    val /= val.sum(1, keepdims=True)
    parts.append(dict(name=name, position=p[v], normal=nrm[v], uv=uvs[t], bone=top, weight=val, index=index.reshape(-1).astype(np.uint16)))


def proxy(file):
    m, a = pack('proxies/' + file)
    refs, w, o = a['refs'].reshape(-1, 3), a['weights'].reshape(-1, 3), a['offsets'].reshape(-1, 3)
    size = np.array([abs(pos[i][k] - pos[j][k]) / d for k, (i, j, d) in enumerate(m['scale'])])
    p = (pos[refs] * w[..., None]).sum(1) + o * size
    pw = np.clip((weights[refs] * w[..., None]).sum(1), 0, None)
    return p, pw / pw.sum(1, keepdims=True), a['faceVerts'].reshape(-1, 4).astype(int), a['faceUVs'].reshape(-1, 4).astype(int), a['uvs'].reshape(-1, 2), a['deleteVerts']


quads, uvq, uvs = arr['faceVerts'].reshape(-1, 4).astype(int), arr['faceUVs'].reshape(-1, 4).astype(int), arr['uvs'].reshape(-1, 2)
cloth = proxy('outfit_male_casualsuit04.pack')
shoes = proxy('shoes_shoes05.pack')
hair = proxy('hair_short02.pack')
hidden = np.zeros(len(pos), bool)
hidden[cloth[5]] = hidden[shoes[5]] = True
body_n = normals(pos, quads)
hand = weights[:, [i for i, n in enumerate(KEEP) if n.endswith('.L') and (n.startswith('finger') or n == 'wrist.L')]].sum(1) > .5
capped = (pos[:, 1] > joint(bones['eye.L']['head'])[1] + .62) & (weights[:, kept['head']] > .9)
used = ~hidden[quads].all(1) & ~capped[quads].all(1)
gloved = hand[quads].all(1)
add('skin', pos, quads[used & ~gloved], uvq[used & ~gloved], uvs, weights, body_n)
add('glove', pos + body_n * .012, quads[used & gloved], uvq[used & gloved], uvs, weights, body_n)
add('shoes', *(shoes[i] for i in (0, 2, 3, 4, 1)))
for n, f in (('eyes', 'eyes_low-poly.pack'), ('brows', 'eyebrows_eyebrow001.pack'), ('lashes', 'eyelashes_eyelashes01.pack')):
    p = proxy(f)
    add(n, *(p[i] for i in (0, 2, 3, 4, 1)))

# The outfit is one mesh: a shirt above and trousers below, told apart by where they sit in the texture.
cp, cw, cq, cuvq, cuv, _ = cloth
split = cuv[cuvq][..., 1].mean(1) > .6
cn = np.zeros_like(cp)
for sel in (split, ~split):
    n = normals(cp, cq[sel])
    cn[np.unique(cq[sel])] = n[np.unique(cq[sel])]
cp = cp.copy()
shirt_v = np.unique(cq[split])
cp[shirt_v] += cn[shirt_v] * .03          # a looser fit than the original t-shirt
sleeve = cw[:, [kept['upperarm01.L'], kept['upperarm02.L'], kept['upperarm01.R'], kept['upperarm02.R']]].sum(1) > .5
hem = np.intersect1d(shirt_v, np.where(sleeve)[0])
cp[hem] += cn[hem] * .05
add('shirt', cp, cq[split], cuvq[split], cuv, cw, cn)
add('trousers', cp, cq[~split], cuvq[~split], cuv, cw, cn)


def loops(q):
    edges = {}
    for f in q:
        ring = [v for i, v in enumerate(f) if v != f[i - 1]]
        for i, v in enumerate(ring):
            edges[(v, ring[(i + 1) % len(ring)])] = 1
    nxt = {a: b for a, b in edges if (b, a) not in edges}
    out = []
    while nxt:
        a, b = nxt.popitem()
        ring = [a]
        while b in nxt:
            ring.append(b)
            b = nxt.pop(b)
        out.append(ring)
    return out


# Polo collar: grown from the neck opening, standing up and then folding over.
neck = max((r for r in loops(cq[split]) if len(r) > 6), key=lambda r: cp[r][:, 1].mean())
ring, rw = cp[neck], cw[neck]
c = ring.mean(0)
ang = np.arctan2(ring[:, 0] - c[0], ring[:, 2] - c[2])
order = np.argsort(ang)
ring, rw, ang = ring[order], rw[order], ang[order]
N = 64
a = np.linspace(-np.pi + 1e-3, np.pi - 1e-3, N)
wrap = lambda col: np.interp(a, np.r_[ang[-1] - 2 * np.pi, ang, ang[0] + 2 * np.pi], np.r_[col[-1], col, col[0]])
r0 = nd.gaussian_filter1d(np.stack([wrap(ring[:, k]) for k in range(3)], 1), 1.5, axis=0, mode='wrap')
w0 = np.stack([wrap(rw[:, k]) for k in range(rw.shape[1])], 1)
out = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
front = np.clip(1 - np.abs(a) / .5, 0, 1)
rows = [(-.02, 0.0), (.0, .16), (.02, .25), (.07, .27), (.15, .2), (.27, .05), (.4, -.08)]      # out, up (decimetres)
grid, side = [], []
for k, (o_, u) in enumerate(rows):
    drop = front[:, None] * np.array([[0, 1, 0]]) * (-.16 if k > 0 else -.1)
    g = r0 + out * (o_ - .06) + np.array([[0, 1, 0]]) * u + drop
    if k >= 4:
        g = g + front[:, None] * out * .05 + np.array([[0, 1, 0]]) * front[:, None] * -.12 * (k - 3) / 3
    grid.append(g)
grid = np.array(grid)
keep = [i for i in range(N - 1)]
gap = np.abs(a) < .1
cv, cwv, cuvs, cqs = grid.reshape(-1, 3), np.tile(w0, (len(rows), 1)), [], []
cuvs = np.stack([np.tile(a / 6.28 * 3, len(rows)), np.repeat(np.arange(len(rows)) / 12, N)], 1)
for k in range(len(rows) - 1):
    for i in range(N):
        j = (i + 1) % N
        if gap[i] or gap[j]:
            continue
        cqs.append([k * N + i, k * N + j, (k + 1) * N + j, (k + 1) * N + i])
cqs = np.array(cqs)
cnrm = normals(cv, cqs)
add('collar', cv, cqs, cqs, cuvs, cwv, cnrm)

# Baseball cap: a smooth shell just outside the skull, plus a curved peak.
H = kept['head']
skull = np.where((weights[:, H] > .9))[0]
top, brow = pos[skull][:, 1].max(), joint(bones['eye.L']['head'])[1] + .36
centre = np.array([0, brow, pos[skull][pos[skull][:, 1] > brow][:, 2].mean()])
pts = pos[skull][pos[skull][:, 1] > brow - .1] - centre
T, P = 72, 15
th = np.linspace(-np.pi, np.pi, T, endpoint=False)
dome = np.zeros((P, T))
ph = np.linspace(0, np.pi / 2 * .985, P)
dirs = np.stack([np.sin(th)[None] * np.cos(ph)[:, None], np.sin(ph)[:, None] * np.ones((1, T)), np.cos(th)[None] * np.cos(ph)[:, None]], 2)
unit = pts / np.linalg.norm(pts, axis=1, keepdims=True)
for i in range(P):
    for j in range(T):
        near = np.argsort(-(unit @ dirs[i, j]))[:7]
        dome[i, j] = np.percentile(np.linalg.norm(pts[near], axis=1), 70)
dome = nd.gaussian_filter(dome, (1.4, 3), mode=('nearest', 'wrap')) + .05
dome[1:] -= (.1 * np.sin(2 * ph[1:]) ** 2)[:, None]
shell = centre + dirs * dome[..., None]
shell[0, :, 1] -= .1
back = np.clip(-np.cos(th), 0, 1)
shell[0, :, 1] -= .25 * back
capv = np.concatenate([(shell[0] - np.array([0, 0, 0]) - dirs[0] * .06)[None], shell], 0).reshape(-1, 3)
capq = np.array([[k * T + i, k * T + (i + 1) % T, (k + 1) * T + (i + 1) % T, (k + 1) * T + i] for k in range(P) for i in range(T)])
capuv = np.stack([np.tile(th / 6.28 * 6, P + 1), np.repeat(np.arange(P + 1) / 6, T)], 1)
head_w = np.zeros((1, len(KEEP)))
head_w[0, H] = 1
add('cap', capv, capq, capq, capuv, np.repeat(head_w, len(capv), 0))
rim = lambda s: np.stack([np.interp(s, th, shell[0, :, k]) for k in range(3)], 1)
S, R = 33, 9
s = np.linspace(-1.02, 1.02, S)
edge = rim(s)
brim = []
for layer, lift in ((0, 0), (1, -.035)):
    for k in range(R):
        t = k / (R - 1)
        reach = .78 * np.sqrt(np.clip(1 - (s / 1.03) ** 2, 0, 1)) ** 1.1
        q = edge + np.stack([np.sin(s) * .12, 0 * s, np.ones(S)], 1) * (reach * t)[:, None]
        q[:, 1] += lift + .02 - .1 * t * reach / .78 - .34 * (s / 1.02) ** 2 * (.25 + .75 * t) * .6
        brim.append(q)
brim = np.concatenate(brim)
bq = []
for k in range(R - 1):
    for i in range(S - 1):
        bq.append([k * S + i, (k + 1) * S + i, (k + 1) * S + i + 1, k * S + i + 1])
        bq.append([(R + k) * S + i, (R + k) * S + i + 1, (R + k + 1) * S + i + 1, (R + k + 1) * S + i])
for i in range(S - 1):
    bq.append([(R - 1) * S + i, (2 * R - 1) * S + i, (2 * R - 1) * S + i + 1, (R - 1) * S + i + 1])
bq = np.array(bq)
add('cap', brim, bq, bq, np.stack([brim[:, 0], brim[:, 2]], 1), np.repeat(head_w, len(brim), 0))

# Hair is pressed flat where the cap covers it.
hp = hair[0].copy()
rel = hp - centre
d = np.linalg.norm(rel, axis=1)
az, el = np.arctan2(rel[:, 0], rel[:, 2]), np.arcsin(np.clip(rel[:, 1] / d, -1, 1))
lim = nd.map_coordinates(np.concatenate([dome, dome[:, :1]], 1), [np.clip(el, 0, None) / (np.pi / 2 * .985) * (P - 1), (az + np.pi) / (2 * np.pi) * T], order=1, mode='nearest') - .1
under = el > -.12
hp[under] = centre + rel[under] * np.minimum(1, lim[under] / d[under])[:, None]
add('hair', hp, hair[2], hair[3], hair[4], hair[1])

# ------------------------------------------------------------------ textures
tex = SRC / 'textures'
rng = np.random.default_rng(4)


def noise(size, sigma, seed):
    v = nd.gaussian_filter(np.random.default_rng(seed).standard_normal((size, size)), sigma, mode='wrap')
    return v / v.std()


def bump(h, strength):
    gx, gy = nd.sobel(h, 1, mode='wrap') / 8, nd.sobel(h, 0, mode='wrap') / 8
    n = np.stack([-gx * strength, gy * strength, np.ones_like(h)], 2)
    return n / np.linalg.norm(n, axis=2, keepdims=True)


image = lambda n: Image.fromarray(np.uint8(np.clip(n * 127.5 + 127.5, 0, 255)))
Image.open(tex / 'skin_middleage_caucasian_male.jpg').convert('RGB').resize((1024, 1024), 1).save(OUT / 'golfer-skin.webp', quality=84)
Image.open(tex / 'outfit_shoes05.jpg').convert('RGB').resize((512, 512), 1).save(OUT / 'golfer-shoes.webp', quality=82)
Image.open(tex / 'hair_short02.png').convert('RGBA').resize((1024, 1024), 1).save(OUT / 'golfer-hair.webp', quality=82)
Image.open(tex / 'eyes_brownlight.png').convert('RGBA').resize((256, 256), 1).save(OUT / 'golfer-eyes.webp', quality=85)
for n, f in (('brows', 'eyebrows_eyebrow001.png'), ('lashes', 'eyelashes_eyelashes01.png')):
    im = Image.open(tex / f).convert('RGBA')
    im.resize((256, 256 * im.height // im.width), 1).save(OUT / f'golfer-{n}.webp', quality=85)

S_ = 1024
denim = np.asarray(Image.open(tex / 'outfit_male_casualsuit04_dye.jpg').convert('L').resize((S_, S_), 1), float) / 255
seams = denim - nd.gaussian_filter(denim, 9)
tone = 1 + np.clip(seams, -.25, .15) * .55 + noise(S_, 40, 1) * .012
# Shirt pattern pieces carry a soft drape; stitching follows their outline.
piece = np.asarray(Image.open(tex / 'outfit_male_casualsuit04_dye.jpg').convert('L').resize((S_, S_), 1), float)
col = np.ones((S_, S_, 3)) * np.array([[[250, 250, 250]]]) / 255 * np.clip(tone, .7, 1.12)[..., None]
top_half = np.arange(S_)[:, None] < S_ * .4
folds = noise(S_, (40, 17), 2) * .5 + noise(S_, (15, 21), 3) * .22
col = np.where(top_half[..., None], (1 + folds * .01)[..., None] * np.ones(3) * .97, col)
im = Image.fromarray(np.uint8(np.clip(col, 0, 1) * 255))
# Placket and buttons down the front of the shirt, found from the front of the neck opening.
front_v = neck[int(np.argmax(cp[neck][:, 2] - 4 * np.abs(cp[neck][:, 0])))]
f = np.argwhere(cq == front_v)[0]
u, v = cuv[cuvq[f[0], f[1]]]
x, y = u * S_, (1 - v) * S_
draw = ImageDraw.Draw(im)
L, W = 62, 7
draw.rectangle([x - W, y - 4, x + W, y + L], outline=(196, 196, 196), width=1)
for k in range(3):
    draw.ellipse([x - 2, y + 12 + k * 19, x + 2, y + 16 + k * 19], fill=(255, 255, 255), outline=(120, 120, 120))
im.save(OUT / 'golfer-cloth.webp', quality=86)
base_n = np.asarray(Image.open(tex / 'outfit_male_casualsuit04_normal.jpg').convert('RGB').resize((S_, S_), 1), float) / 127.5 - 1
fold_n = bump(folds * 9, .75)
image(np.where(top_half[..., None], fold_n, base_n * [1.1, 1.1, 1])).save(OUT / 'golfer-cloth-normal.webp', quality=88)
# Pique knit for close range, tiled finely over all cloth.
k = 128
yy, xx = np.mgrid[:k, :k] / k * 2 * np.pi * 8
image(bump(np.cos(xx) * np.cos(yy) * 1.2 + noise(k, 1, 8) * .1, 2)).save(OUT / 'golfer-knit.webp', quality=88)

# -------------------------------------------------------------------- export
floor = min(p['position'][:, 1].min() for p in parts)
place = lambda p: (p - [0, floor, 0]) / 10
meta, blob = dict(bones=[], parts=[]), bytearray()


def store(a, dtype):
    while len(blob) % 4:
        blob.append(0)
    a = np.ascontiguousarray(a, dtype)
    at = len(blob)
    blob.extend(a.tobytes())
    return [at, a.size]


for i, n in enumerate(KEEP):
    meta['bones'].append([n, parent[i], *[round(float(v), 5) for v in place(heads[i])], *[round(float(v), 5) for v in place(tails[i])]])
for p in parts:
    q = place(p['position'])
    w8 = np.round(p['weight'] * 255).astype(int)
    w8[:, 0] += 255 - w8.sum(1)      # must total exactly one, or the vertex drifts
    meta['parts'].append(dict(
        name=p['name'], position=store(np.round(q * 16000), '<i2'), normal=store(np.round(p['normal'] * 127), 'i1'),
        uv=store(p['uv'], '<f4'), bone=store(p['bone'], 'u1'), weight=store(w8, 'u1'), index=store(p['index'], '<u2')))
(OUT / 'golfer.json').write_text(json.dumps(meta, separators=(',', ':')))
(OUT / 'golfer.b64.txt').write_text(base64.b64encode(blob).decode())
print('height', (max(p['position'][:, 1].max() for p in parts) - floor) / 10, 'triangles', {p['name']: len(p['index']) // 3 for p in parts}, 'bytes', len(blob))
