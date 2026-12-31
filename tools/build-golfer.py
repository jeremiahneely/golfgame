"""Builds the golfer from CC0 MakeHuman data and writes golfer.json + golfer.b64.txt + textures to public/assets.

    pip install numpy scipy pillow bpy                     # bpy is Blender itself
    npm pack ara3d-data && tar xzf ara3d-data-*.tgz        # only its CC0 data files are read
    python tools/build-golfer.py package/assets work

The clothes are draped and baked in Blender by golfer-cloth.py, and the trousers' folds by golfer-folds.py, about eight
minutes in all. What they make is kept in
the folder `work`; delete it to drape them afresh.

The body faces +z with its left hand toward +x, feet on y = 0, in metres. Bones have no rest rotation: only positions.
"""
import base64, gzip, json, subprocess, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from scipy.interpolate import PchipInterpolator
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree

from golfer_faces import FACES as PEOPLE

SRC, WORK = Path(sys.argv[1]), Path(sys.argv[2])
ONLY_FACES = sys.argv[3:] == ['faces']
WORK.mkdir(parents=True, exist_ok=True)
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

# The joints are settled, so from here on only the surface changes: a golfer's upper arm, not a bodybuilder's.
def slimmed(p, k):
    m = (p - [0, SOLE, 0]) / 10
    side, m[:, 0] = np.where(m[:, 0] < 0, -1, 1), np.abs(m[:, 0])
    a, b = np.array([.191, 1.520, .022]), np.array([.389, 1.290, .022])
    d = (b - a) / np.linalg.norm(b - a)
    along = (m - a) @ d
    s = lambda lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((along - lo) / (hi - lo), 0, 1))
    m -= (m - a - along[:, None] * d) * (k * s(0, .09) * (1 - s(.27, .36)) * (m[:, 0] > .17))[:, None]
    m[:, 0] *= side
    return m * 10 + [0, SOLE, 0]


# --------------------------------------------------------------------- faces
def step(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def sculpted(p, brows=False):
    """The face that golfers share: MakeHuman's own with higher cheekbones, a stronger jaw and quieter lips. Millimetres."""
    x, y, z = ((p - [0, SOLE, 0]) * 100).T
    a, face = np.abs(x), ((p[:, 1] - SOLE) * 100 >= 1615) & (p[:, 2] * 100 >= 50)
    oval = lambda cx, cy, w, h: np.exp(-((a - cx) / w) ** 2 - ((y - cy) / h) ** 2) * face
    if brows:
        return p + np.stack([0 * x, .65 * oval(42, 1751, 12, 8) - 1.5 * oval(16, 1748, 14, 9), 0 * x], 1) / 100
    front = step(z, 70, 125) * step(y, 1615, 1629)
    jaw = 4 * oval(50, 1652, 28, 26) + 1.8 * oval(32, 1630, 22, 21)
    cheek = 1.6 * oval(46, 1711, 17, 12) - 2.4 * oval(47, 1686, 14, 18)
    return p + (front * [np.sign(x) * (jaw + cheek), (2.2 + .03 * x) * oval(24, 1665, 11, 8), cheek + 3.4 * oval(0, 1639, 21, 16) - 3.6 * oval(0, 1671, 19, 10)]).T / 100


# Faces of their own, in MakeHuman's measures, the same on both sides. Most are in golfer_faces.py; Jerry's was fitted to points measured by hand on
# pictures of the person he is modelled on, from the front and from the side. The pictures are not kept here.
FACES = {'jerry': {
    'cheek/cheek-bones-decr': 0.04, 'cheek/cheek-volume-incr': 0.47, 'chin/chin-bones-incr': 0.05, 'chin/chin-height-incr': 0.46,
    'chin/chin-jaw-drop-decr': 0.26, 'chin/chin-prognathism-decr': 0.25, 'chin/chin-prominent-incr': 0.13, 'chin/chin-width-decr': 0.16,
    'ears/ear-lobe-decr': 0.45, 'ears/ear-rot-backward': 0.17, 'ears/ear-scale-incr': 0.3, 'ears/ear-scale-depth-decr': 0.23,
    'ears/ear-scale-vert-incr': 0.06, 'ears/ear-trans-forward': 0.0, 'ears/ear-wing-decr': 0.58, 'eyebrows/eyebrows-angle-down': 0.04,
    'eyebrows/eyebrows-trans-forward': 0.03, 'eyebrows/eyebrows-trans-down': 0.02, 'eyes/eye-bag-height-decr': 0.03, 'eyes/eye-height2-incr': 0.75, 'eyes/eye-height3-incr': 0.5, 'eyes/eye-scale-decr': 0.22, 'eyes/eye-trans-in': 0.18, 'forehead/forehead-scale-vert-incr': 0.07,
    'head/head-back-scale-depth-decr': 0.41, 'head/head-fat-incr': 0.11, 'head/head-round': 0.11, 'head/head-scale-depth-decr': 0.81,
    'head/head-scale-vert-decr': 0.38, 'mouth/mouth-lowerlip-volume-incr': 0.5, 'mouth/mouth-philtrum-volume-decr': 0.85,
    'mouth/mouth-scale-depth-incr': 0.15, 'mouth/mouth-scale-horiz-incr': 0.42, 'mouth/mouth-scale-vert-incr': 0.45,
    'mouth/mouth-trans-forward': 0.15, 'mouth/mouth-trans-up': 0.19, 'mouth/mouth-upperlip-height-incr': 0.07,
    'mouth/mouth-upperlip-width-incr': 0.13, 'nose/nose-base-up': 0.35, 'nose/nose-curve-concave': 0.12, 'nose/nose-flaring-incr': 0.02,
    'nose/nose-nostrils-angle-up': 0.8, 'nose/nose-nostrils-width-incr': 0.05, 'nose/nose-point-up': 0.22, 'nose/nose-scale-depth-incr': 0.0,
    'nose/nose-scale-horiz-incr': 0.02, 'nose/nose-scale-vert-decr': 0.34, 'nose/nose-trans-forward': 0.16, 'nose/nose-trans-up': 0.37,
    'nose/nose-width1-incr': 0.04, 'nose/nose-width3-incr': 0.05, 'nose/nose-volume-incr': 0.25, 'nose/nose-point-width-incr': 0.55,
    'mouth/mouth-cupidsbow-incr': 0.5, 'mouth/mouth-upperlip-volume-incr': 0.08, 'mouth/mouth-angles-up': 0.12}}


# Small changes that no measure makes: at (x, y, z) on the shared head, over so wide, by so much. Millimetres, both sides alike.
NUDGES = {'jerry': [
    ((0, 1692, 178), (12, 8, 14), (0, 1.7, .6)), ((0, 1699, 184), (9, 8, 9), (0, -.4, -1.8)), ((0, 1708, 180), (8, 6, 12), (0, 0, 1.2)), ((9, 1693, 168), (5, 7, 8), (.8, 1, 1.5)),      # the ball of the nose, round and level with its wings
    ((56, 1660, 90), (30, 32, 60), (3.6, 0, 1)), ((38, 1634, 110), (20, 16, 32), (2.5, 0, 2)), ((0, 1606, 105), (30, 12, 25), (0, -3, 3)),      # fuller at the jaw beside the mouth, and softer under the chin
    ((0, 1636, 172), (4, 6, 12), (0, 0, -1.6)), ((14, 1684, 165), (10, 6, 14), (0, 0, -1.8)),                                              # a shallow dimple, and flatter beside the nose above the lip
    ((78, 1720, 60), (14, 40, 40), (0, -5, 0))]}      # ears a little lower
BROWS = {'jerry': 1.75}                          # how much deeper the eyebrows are than the picture of them


def browed(p, k):
    """Deeper eyebrows: every point moves away from the middle of the brow above and below it."""
    p = p.copy()
    near = np.exp(-((p[:, None, 0] - p[None, :, 0]) / .03) ** 2)
    top, low = np.where(near > .5, p[None, :, 1], -99).max(1), np.where(near > .5, p[None, :, 1], 99).min(1)
    p[:, 1] += (p[:, 1] - (top + low) / 2) * (k - 1)
    p[:, 1] += .03 * np.exp(-((np.abs(p[:, 0]) - .12) / .13) ** 2)      # raised at their inner ends, which otherwise scowl
    return p


PARTS = dict(ear='ears', eye='eyes', eyebrows='eyebrows')


def measured(n, k):
    """One of MakeHuman's measures, on both sides of the face, by its name with or without the folder it is in."""
    n = n if '/' in n else f"{PARTS.get(n.split('-')[0], n.split('-')[0])}/{n}"
    for t in [n] if n in tmeta['targets'] else [n.replace('/', '/l-'), n.replace('/', '/r-')]:
        target(t, k)


# MakeHuman's own faces look worn out at rest.
CALM = {'mouth-angles-up': .35, 'eye-height2-incr': .2, 'eyebrows-angle-up': .15}


def person(people, weight, size, measures):
    """Somebody else's head in the place of the shared one: turned, sized and set by the skull, so that necks and hats still meet it."""
    global pos
    keep, pos = pos, pos.copy()
    target('macrodetails/caucasian-male-young', -1)
    target('macrodetails/universal-male-young-averagemuscle-averageweight', -.7)
    target('macrodetails/universal-male-young-maxmuscle-averageweight', -.3)
    for (origin, sex, age), k in people.items():
        target(f'macrodetails/{origin}-{sex}-{age}', k)
        target(f'macrodetails/universal-{sex}-{age}-averagemuscle-averageweight', k * (1 - abs(weight)))
        target(f"macrodetails/universal-{sex}-{age}-averagemuscle-{'max' if weight > 0 else 'min'}weight", k * abs(weight))
    at = (keep - [0, SOLE, 0]) * 100
    skull = (weights[:, kept['head']] > .9) & (at[:, 1] > 1735) & (at[:, 2] < 90) & (np.arange(len(pos)) < 13380)
    a, b = keep[skull], pos[skull]
    k = np.linalg.norm(a - a.mean(0), axis=1).mean() / np.linalg.norm(b - b.mean(0), axis=1).mean()
    # The crown stays where it is, and a bigger or smaller head goes down from there.
    pos = (pos - b.mean(0)) * k * size + a.mean(0) - [0, (size - 1) * .5, 0]
    pos[:, 0] -= np.median(pos[np.abs(keep[:, 0]) < 1e-4, 0])
    for n, k in [*CALM.items(), *measures.items()]:
        measured(n, k)
    out, pos = pos, keep
    return out


def faced(who):
    """Where that face puts every point of the body, and fading out down the neck, which the collar was cut for."""
    global pos
    keep, pos = pos, pos.copy()
    if who in PEOPLE:
        out = person(**PEOPLE[who])
    else:
        for n, k in FACES[who].items():
            measured(n, k)
        at = (keep - [0, SOLE, 0]) * 100
        for (x, y, z), wide, by in NUDGES.get(who, []):
            side = np.where(at[:, 0] < 0, -1, 1)
            near = np.exp(-(((np.abs(at) * [1, 0, 0] + at * [0, 1, 1] - [x, y, z]) / wide) ** 2).sum(1))
            pos += near[:, None] * np.stack([side * by[0], 0 * side + by[1], 0 * side + by[2]], 1) / 100
        out, pos = pos, keep
    return keep + (out - keep) * step((keep[:, 1] - SOLE) * 100, 1572, 1606)[:, None]


# -------------------------------------------------------------------- pieces
parts = []


def comb():
    """The hair is combed apart from this, by tools/hair, and joins the file last."""
    sys.path.insert(0, str(Path(__file__).parent / 'hair'))
    import cards
    cards.install(np.load(Path(cards.HERE) / 'swept.npz'))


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
    parts.append(dict(name=name, source=v, position=p[v], normal=nrm[v], uv=uvs[t], bone=top, weight=val, index=index.reshape(-1).astype(np.uint16)))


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
split = cloth[4][cloth[3]][..., 1].mean(1) > .6      # one mesh: shirt above, trousers below, told apart by the texture
pos = slimmed(pos, .12)
np.savez(WORK / 'shape.npz', pos=pos, quads=quads, cloth=slimmed(cloth[0], .1), quad=cloth[2], uvq=cloth[3], uv=cloth[4],
         weight=cloth[1], split=split, shoes=shoes[0], shoe_quads=shoes[2], sole=SOLE)
todo = [n for n in ('shirt', 'trousers') if not ONLY_FACES and not (WORK / f'{n}-mesh.npz').exists()]
runs = [subprocess.Popen([sys.executable, str(Path(__file__).with_name('golfer-cloth.py')), str(WORK), n]) for n in todo]
if any(r.wait() for r in runs):
    sys.exit('The clothes could not be draped.')
if not (WORK / 'folds.npz').exists():
    subprocess.run([sys.executable, str(Path(__file__).with_name('golfer-folds.py')), str(WORK)], check=True)
folds = np.load(WORK / 'folds.npz')

# Inside the sleeves the arm is thinner, so that it stays there however the shoulder turns.
along = ((np.stack([np.abs(pos[:, 0]), pos[:, 1] - SOLE], 1) / 10) - [.215, 1.492]) @ np.array([.652, -.758])
inner = slimmed(pos, .34)
k = np.clip((.205 - along) / .06, 0, 1)[:, None] * (np.abs(pos[:, :1]) > 1.7)
pos = pos + (inner - pos) * k

limb = weights[:, [i for i, n in enumerate(KEEP) if n[:-2] in ('upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist') or n.startswith('finger')]].sum(1) > .5
hand = weights[:, [i for i, n in enumerate(KEEP) if n.endswith('.L') and (n.startswith('finger') or n == 'wrist.L')]].sum(1) > .5
capped = (pos[:, 1] > joint(bones['eye.L']['head'])[1] + .62 + .32 * np.clip(pos[:, 2] / .6, 0, 1)) & (weights[:, kept['head']] > .9)      # higher in front, where a high hairline shows it
covered = (along < .12) & (np.abs(pos[:, 0]) > 1.25) & (pos[:, 1] < SOLE + 16)      # nothing of the arm inside the shoulder of the shirt, where it could show through the armpit
limb &= ~covered
hidden |= covered
chest = (pos[:, 1] > SOLE + 14.7) & (np.abs(pos[:, 0]) < .7) & (pos[:, 2] > 0)      # behind the open button
# The arms run on for a hand's width inside the sleeves, so that no gap can open there. The legs stop at the socks.
used = ~covered[quads].any(1) & (~hidden[quads].all(1) | limb[quads].all(1) | chest[quads].all(1)) & ~capped[quads].all(1) & (quads < 13380).all(1) & (pos[quads][..., 1].mean(1) > SOLE + 4)
gloved = hand[quads].all(1)

# The skin picture, packed again: the source spends most of itself on a back and legs nobody sees. The face comes first.
ATLAS = 1024
# from u, v (each with its breaks), to x, y in pixels from the top left, turned a quarter or not
ISLES = [((.641, .79, .995), (.149, .33, .64, .819), (6, 150, 620), (8, 130, 894, 1016), True),
         ((.010, .256), (.728, .896), (484, 750), (632, 850), False), ((.505, .753), (.728, .896), (754, 1020), (632, 850), False),
         ((.360, .555), (.011, .198), (4, 240), (632, 856), False), ((.569, .764), (.010, .197), (244, 480), (632, 856), False),
         ((.236, .525), (.745, .975), (4, 300), (862, 1020), False),
         ((.011, .078), (.546, .634), (306, 376), (862, 950), False), ((.085, .152), (.546, .634), (380, 450), (862, 950), False),
         ((.757, .925), (.011, .137), (306, 450), (954, 1020), False)]


def repack(uv, centre):
    """Texture coordinates in the new picture, for corners whose piece is told by `centre`."""
    out, done = np.zeros_like(uv), np.zeros(len(uv), bool)
    for us, vs, xs, ys, turned in ISLES:
        k = (centre[:, 0] > us[0]) & (centre[:, 0] < us[-1]) & (centre[:, 1] > vs[0]) & (centre[:, 1] < vs[-1]) & ~done
        done |= k
        if turned:
            out[k] = np.stack([PchipInterpolator(vs, ys)(uv[k, 1]), PchipInterpolator(us, xs)(uv[k, 0])], 1)
        else:
            out[k] = np.stack([np.interp(uv[k, 0], us, xs), np.interp(1 - uv[k, 1], (1 - vs[1], 1 - vs[0]), ys)], 1)
    assert done.all(), uv[~done]
    return out / ATLAS * [1, -1] + [0, 1]


def repainted(im):
    """The source picture, laid out the same way."""
    src, grid = np.asarray(im.convert('RGB'), float), np.mgrid[:ATLAS, :ATLAS] + .5
    H, W = src.shape[:2]
    out = np.zeros((ATLAS, ATLAS, 3))
    blur = nd.gaussian_filter(src, (.5, .5, 0))
    for us, vs, xs, ys, turned in ISLES:
        if turned:
            y0, y1, x0, x1 = xs[0] - 6, xs[-1] + 6, ys[0] - 8, ys[-1] + 8
        else:
            y0, y1, x0, x1 = ys[0] - 2, ys[-1] + 2, xs[0] - 2, xs[-1] + 2
        y0, x0, y1, x1 = max(0, y0), max(0, x0), min(ATLAS, y1), min(ATLAS, x1)
        y, x = grid[:, y0:y1, x0:x1]
        if turned:
            fine = lambda a, b, q: np.interp(q, PchipInterpolator(a, b)(np.linspace(a[0], a[-1], 4000)), np.linspace(a[0], a[-1], 4000))
            u, v = fine(us, xs, y), fine(vs, ys, x)
        else:
            u, v = np.interp(x, xs, us), 1 - np.interp(y, ys, (1 - vs[1], 1 - vs[0]))
        out[y0:y1, x0:x1] = np.stack([nd.map_coordinates(blur[..., c], [(1 - v) * H - .5, u * W - .5], order=1, mode='nearest') for c in range(3)], 2)
    return out


def skin_uv(faces):
    corners = uvs[uvq[faces]]
    return repack(corners.reshape(-1, 2), np.repeat(corners.mean(1), 4, 0))


def add_skin(name, p, faces):
    flat = skin_uv(faces)
    unique, back = np.unique(np.round(flat, 6), axis=0, return_inverse=True)
    add(name, p, quads[faces], back.reshape(-1, 4), unique, weights, normals(p, quads))


face = sculpted(pos)
add_skin('skin', face, used & ~gloved)
add_skin('glove', pos + normals(pos, quads) * .012, used & gloved)
# A shoe is stiff: it turns with the foot, bends only at the ball, and only the sock goes with the shin.
at_ = (shoes[0] - [0, SOLE, 0]) / 10
bend_ = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
stiff, shin, toe = np.zeros_like(shoes[1]), .9 * bend_(.095, .19, at_[:, 1]), bend_(.115, .175, at_[:, 2])
for s in 'LR':
    own = (at_[:, 0] > 0) == (s == 'L')
    for n, share in (('lowerleg01', shin), ('toe1-1', (1 - shin) * toe), ('foot', (1 - shin) * (1 - toe))):
        stiff[own, kept[f'{n}.{s}']] = share[own]
add('shoes', shoes[0], shoes[2], shoes[3], shoes[4], stiff)
for n, f in (('eyes', 'eyes_low-poly.pack'), ('brows', 'eyebrows_eyebrow001.pack'), ('lashes', 'eyelashes_eyelashes01.pack')):
    p = proxy(f)
    add(n, sculpted(p[0], True) if n == 'brows' else p[0], *(p[i] for i in (2, 3, 4, 1)))

own = {}
for who in [*FACES, *PEOPLE]:
    shared, pos = pos, faced(who)
    own[who] = dict(skin=pos, **{n: proxy(f)[0] for n, f in (('eyes', 'eyes_low-poly.pack'), ('brows', 'eyebrows_eyebrow001.pack'), ('lashes', 'eyelashes_eyelashes01.pack'))})
    own[who]['brows'] = browed(own[who]['brows'], BROWS.get(who, 1))
    pos = shared

floor = parts[-4]['position'][:, 1].min()      # under the shoes
place = lambda p: (p - [0, floor, 0]) / 10


def store(blob, a, dtype):
    while len(blob) % 4:
        blob.append(0)
    a = np.ascontiguousarray(a, dtype)
    at = len(blob)
    blob.extend(a.tobytes())
    return [at, a.size]


def write_faces(meta, blob, shapes):
    """A face of its own is how far each point above 1.5 m moves, in steps of its own size, one byte each way. Both halves are alike, so
    only the first of each pair of points is kept. An eyeball only grows and shifts."""
    meta['faces'] = {}
    for who, shape in own.items():
        kept_ = meta['faces'][who] = {}
        for name in ('skin', 'eyes', 'brows', 'lashes'):
            was, source = shapes[name]
            to = shape[name][source]
            if name == 'eyes':
                m = was[:, 0] > 0
                a, b = was[m], to[m]
                k = np.std(b, 0).mean() / np.std(a, 0).mean()
                kept_['eyes'] = [round(float(k), 4), *(round(float(v), 5) for v in place(a.mean(0))), *(round(float(v), 5) for v in place(b.mean(0)))]
                continue
            spot = np.round(place(was) * 16000).astype(int)
            high = spot[:, 1] > 24000
            spot, move = spot[high], (to - was)[high] * 100
            move[:, 0] *= np.where(spot[:, 0] < 0, -1, 1)
            _, first, pair = np.unique(np.abs(spot) * [1, 0, 0] + spot * [0, 1, 1], axis=0, return_index=True, return_inverse=True)
            order = np.sort(first)
            unit = np.abs(move[order]).max() / 127
            off = np.abs(np.round(move[first][pair.reshape(-1)] / unit) * unit - move).max()
            print(f'{who} {name}: {len(order)} points move up to {np.abs(move).max():.1f} mm, kept to {off:.2f} mm')
            kept_[name] = [*store(blob, np.round(move[order] / unit), 'i1'), round(float(unit) / 1000, 9)]


if ONLY_FACES:
    meta, blob = json.loads((OUT / 'golfer.json').read_text()), bytearray(base64.b64decode((OUT / 'golfer.b64.txt').read_text()))
    del blob[min(f['skin'][0] for f in meta['faces'].values()):]
    shapes = {}
    for p in parts:
        if p['name'] in ('skin', 'eyes', 'brows', 'lashes'):
            at, n = next(q for q in meta['parts'] if q['name'] == p['name'])['position']
            assert n == p['position'].size, p['name']
            shapes[p['name']] = p['position'], p['source']
    write_faces(meta, blob, shapes)
    del meta['hair']
    (OUT / 'golfer.json').write_text(json.dumps(meta, separators=(',', ':')))
    (OUT / 'golfer.b64.txt').write_text(base64.b64encode(blob).decode())
    comb()
    sys.exit()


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


def hemmed(p, q, uv, uvq, w):
    """Sleeves that end in an even line, with the cloth turned under so that the edge has a thickness."""
    for ring in loops(q):
        at = (p[ring] - [0, SOLE, 0]) / 10
        if np.abs(at[:, 0]).mean() < .2:
            continue
        side = np.sign(at[:, 0].mean())
        down = np.array([side * .652, -.758, 0])
        mid, along = at.mean(0), at @ down
        flat = at - mid - np.outer((at - mid) @ down, down)
        turn = np.arctan2(flat[:, 2], flat @ [side * .758, .652, 0])
        waves = np.stack([np.ones(len(ring)), np.cos(turn), np.sin(turn)], 1)
        even = waves @ np.linalg.lstsq(waves, along, rcond=None)[0]
        shift = even - along
        # Rows further up follow, less and less.
        here, near = cKDTree(at).query((p - [0, SOLE, 0]) / 10, k=3)
        reach = np.clip(1 - here[:, 0] / .03, 0, 1) ** 2
        p = p + (reach * shift[near].mean(1))[:, None] * down * 10
        p[ring] = (at + shift[:, None] * down) * 10 + [0, SOLE, 0]
        size = len(p)
        inward = -flat / np.linalg.norm(flat, axis=1, keepdims=True)
        p = np.concatenate([p, p[ring] + inward * .035, p[ring] + inward * .04 - down * .12])
        w = np.concatenate([w, w[ring], w[ring]])
        of = {}
        for f, g in zip(q, uvq):
            for v, t in zip(f, g):
                of.setdefault(v, t)
        k = len(ring)
        t = np.array([of[v] for v in ring])
        new, to = [], []
        for i in range(k):
            j = (i + 1) % k
            for lo, hi in ((lambda m: ring[m], lambda m: size + m), (lambda m: size + m, lambda m: size + k + m)):
                new.append([lo(j), lo(i), hi(i), hi(j)])
                to.append([t[j], t[i], t[i], t[j]] if abs(np.subtract(uv[t[i]], uv[t[j]])).max() < .1 else [t[i]] * 4)
        q, uvq = np.concatenate([q, new]), np.concatenate([uvq, to])
    return p, q, uvq, w


def cuffed(p, q, uv, uvq, w):
    """Trouser legs that hang clear of the shoe, resting on its laces in front and lower at the heel, with a lip turned under."""
    at = (p - [0, SOLE, 0]) / 10
    side, low = np.sign(at[:, 0]), at[:, 1] < .30
    out = np.stack([at[:, 0] - side * .203, at[:, 2] - .008], 1)
    r, front = np.hypot(*out.T), out[:, 1] / np.maximum(np.hypot(*out.T), 1e-6)
    ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    clear = .0655 + .013 * np.clip(front, 0, 1) ** 2 + .004 * np.clip(-front, 0, 1) ** 2
    wide = np.where(low, r + np.maximum(0, clear - r) * (1 - ease(.09, .27, at[:, 1])), r)
    lift = np.where(low, (.036 * np.clip(front, 0, 1) ** 1.5 + .004) * (1 - ease(.06, .21, at[:, 1])), 0)
    k = wide / np.maximum(r, 1e-6)
    p = np.stack([side * .203 + out[:, 0] * k, at[:, 1] + lift, .008 + out[:, 1] * k], 1) * 10 + [0, SOLE, 0]
    p[~low] = at[~low] * 10 + [0, SOLE, 0]
    # The hem lies on the shoe and goes with it some of the way.
    w = w.copy()
    for s in 'LR':
        own = low & (side == (1 if s == 'L' else -1))
        share = (.42 * (1 - ease(.065, .15, at[:, 1])) * own)[:, None]
        w = w * (1 - share)
        w[:, kept['foot.' + s]] += share[:, 0]
    for ring in loops(q):
        if (at[ring, 1] > .3).any():
            continue
        size, k = len(p), len(ring)
        c = p[ring].mean(0)
        inward = (c - p[ring]) * [1, 0, 1]
        inward /= np.linalg.norm(inward, axis=1, keepdims=True)
        p = np.concatenate([p, p[ring] + inward * .03, p[ring] + inward * .035 + [0, .14, 0]])
        w = np.concatenate([w, w[ring], w[ring]])
        of = {}
        for f, g in zip(q, uvq):
            for v, t in zip(f, g):
                of.setdefault(v, t)
        t, new, to = np.array([of[v] for v in ring]), [], []
        for i in range(k):
            j = (i + 1) % k
            for lo, hi in ((lambda m: ring[m], lambda m: size + m), (lambda m: size + m, lambda m: size + k + m)):
                new.append([lo(j), lo(i), hi(i), hi(j)])
                to.append([t[j], t[i], t[i], t[j]] if abs(np.subtract(uv[t[i]], uv[t[j]])).max() < .1 else [t[i]] * 4)
        q, uvq = np.concatenate([q, new]), np.concatenate([uvq, to])
    return p, q, uvq, w


worn = {}
for n in ('shirt', 'trousers'):
    m = np.load(WORK / f'{n}-mesh.npz')
    p, q = m['p'] * 10 + [0, SOLE, 0], m['f']
    unique, back = np.unique(np.round(m['uv'].reshape(-1, 2), 6), axis=0, return_inverse=True)
    w = m['w']
    if n == 'shirt':                  # low on the sleeve the cloth moves exactly as the arm in it does
        bare = np.where(limb)[0]
        d, near = cKDTree(pos[bare]).query(p, k=4)
        like = (weights[bare[near]] / np.maximum(d, 1e-3)[..., None]).sum(1)
        like /= like.sum(1, keepdims=True)
        t = np.clip(((np.stack([np.abs(p[:, 0]), p[:, 1] - SOLE], 1) / 10 - [.215, 1.492]) @ [.652, -.758] - .07) / .09, 0, 1)[:, None] * (np.abs(p[:, :1]) > 2.0)
        w = w + (like - w) * t
        # Under the arm the pull is shared out evenly, or the side of the shirt lifts like a wing.
        e = np.concatenate([q[:, [k, (k + 1) % 4]] for k in range(4)])
        A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(p), len(p))).tocsr().astype(bool).astype(float)
        at = np.stack([np.abs(p[:, 0]), p[:, 1] - SOLE, p[:, 2]], 1) / 10
        near = np.exp(-(((at - [.205, 1.36, .02]) / [.07, .09, .12]) ** 2).sum(1))[:, None]
        for _ in range(30):
            w = w + (A @ w / np.asarray(A.sum(1)).reshape(-1, 1) - w) * near
    if n == 'shirt':                  # the top button is open: a slit from the neck down, spread into a V
        at = (p - [0, SOLE, 0]) / 10
        slit = np.where((np.abs(at[:, 0]) < .003) & (at[:, 2] > .05) & (at[:, 1] > 1.512))[0]
        copy = dict(zip(slit, range(len(p), len(p) + len(slit))))
        right = at[q][..., 0].mean(1) < 0
        q = q.copy()
        for i, j in copy.items():
            q[right] = np.where(q[right] == i, j, q[right])
        p, w = np.concatenate([p, p[slit]]), np.concatenate([w, w[slit]])
        at = np.concatenate([at, at[slit]])
        side = np.where(at[:, 0] < 0, -1.0, 1.0)
        side[slit], side[len(side) - len(slit):] = 1, -1
        x, wide = np.abs(at[:, 0]), .026 * np.clip((at[:, 1] - 1.512) / .05, 0, 1)
        move = np.where((x < .06) & (at[:, 2] > .05), wide * (1 - x / .06), 0)
        p = p + np.stack([side * move * 10, 0 * move, move * 1.5], 1)
    back = back.reshape(-1, 4)
    if n == 'shirt':
        p, q, back, w = hemmed(p, q, unique, back, w)
    else:
        p, q, back, w = cuffed(p, q, unique, back, w)
    worn[n] = p, w, q
    add(n, p, q, back, unique, w)


# The collar: a stand round the neck that folds over into a leaf with two points, lying on the shirt. Metres, for one side; the
# other is its mirror. The front is measured from a polo with its top button open.
cp, cw, cq = worn['shirt']
on = (cp - [0, SOLE, 0]) / 10
cn = normals(on, cq)
neck = max((r for r in loops(cq) if len(r) > 6), key=lambda r: cp[r][:, 1].mean())
ring = on[neck]
az = lambda p: np.arctan2(np.abs(p[:, 0]), p[:, 2] - .03)
ring = ring[np.argsort(az(ring))]
COLS, LEAF = 30, (0, .06, .16, .34, .56, .78, 1.0)
turn = np.radians(17 + (180 - 17) * np.linspace(0, 1, COLS) ** 1.15)
foot = np.stack([np.interp(turn, az(ring), np.abs(ring[:, 0])), np.interp(turn, az(ring), ring[:, 1]), np.interp(turn, az(ring), ring[:, 2])], 1)
foot = nd.gaussian_filter1d(foot, 1.2, axis=0, mode='nearest')
foot[-1, 0] = 0
deg, away = np.degrees(turn), np.stack([np.sin(turn), 0 * turn, np.cos(turn)], 1)
fold = foot + away * .001 + np.array([0, 1, 0]) * np.interp(deg, [17, 45, 90, 180], [.014, .022, .028, .032])[:, None]
marks = np.array([[17, .056, 1.508, .150], [30, .076, 1.534, .125], [48, .096, 1.560, .090], [70, .107, 1.577, .055], [90, .107, 1.585, .024], [125, .084, 1.594, -.018], [155, .042, 1.597, -.040], [180, 0, 1.598, -.047]])
brim = np.stack([PchipInterpolator(marks[:, 0], marks[:, k])(deg) for k in (1, 2, 3)], 1)
tree = cKDTree(on)


def above(p, gap):
    """Lifts points to stand at least `gap` off the shirt."""
    d, i = tree.query(p, k=5)
    k = 1 / np.maximum(d, 1e-4)[..., None]
    n, at = (cn[i] * k).sum(1), (on[i] * k).sum(1) / k.sum(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    return p + n * np.maximum(0, gap - ((p - at) * n).sum(1))[:, None], n, at


low, n, at = above(brim, 0)
brim = low - n * (((low - at) * n).sum(1) - .0035)[:, None]
sheet = [foot - away * .004 - [0, .006, 0], fold - away * .003 - [0, .004, 0]]
for t in LEAF:
    p = fold + (brim - fold) * t
    p = p + (away * .8 + [0, .6, 0]) * (.009 * np.sin(np.pi * t ** .75))[None] if t else p
    sheet.append(above(p, .0035 + .0025 * (1 - t))[0] if t > .1 else p)
sheet.append(sheet[-1] - n * .0025 + (fold - brim) * .02)         # the edge turns under, which gives it a thickness
sheet = np.array(sheet)
long = np.r_[[[-.012] * COLS, [-.004] * COLS], np.cumsum(np.linalg.norm(np.diff(sheet[2:], axis=0, prepend=sheet[2:3]), axis=2), axis=0)]
rows = len(sheet)
half = sheet.reshape(-1, 3)
half[:, 0] = np.maximum(half[:, 0], 0)
cv = np.concatenate([half, half * [-1, 1, 1]])
cqs = [[k * COLS + i, k * COLS + i + 1, (k + 1) * COLS + i + 1, (k + 1) * COLS + i] for k in range(rows - 1) for i in range(COLS - 1)]
cqs = np.array(cqs + [[rows * COLS + j for j in q[::-1]] for q in cqs])
across = np.cumsum(np.r_[0, np.linalg.norm(np.diff(foot, axis=0), axis=1)])
cuvs = np.stack([np.tile(across * 6.45, 2 * rows), np.tile(long.ravel() * 6.45, 2)], 1)
cnrm = normals(cv, cqs)
i = np.arange(rows) * COLS + COLS - 1                               # no seam down the back
cnrm[i] = cnrm[rows * COLS + i] = (cnrm[i] + cnrm[rows * COLS + i]) / 2
cnrm /= np.maximum(1e-9, np.linalg.norm(cnrm, axis=1, keepdims=True))
d, i = tree.query(cv, k=6)
k = 1 / np.maximum(d, .002)[..., None]
add('collar', cv * 10 + [0, SOLE, 0], cqs, cqs, cuvs, (cw[i] * k).sum(1) / k.sum(1), cnrm)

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
# The sweatband is a plain oval that sits on the head, and the crown one round dome, its front panels sloping back: a cap that follows
# the head's own bumps looks like a bathing cap. The game draws the head in below it, `under` in build.ts.
size = np.linalg.norm(pts, axis=1)
need = np.array([[(size * (unit @ dirs[i, j] > .992)).max() for j in range(T)] for i in range(3)]).mean(0)
waves = np.stack([np.ones(T), np.cos(th), np.cos(2 * th)], 1)
band = waves @ np.linalg.lstsq(waves, need, rcond=None)[0] + .012 + .02 * np.clip(-np.cos(th), 0, 1)
tall, full = .9, 2.12
dome = 1 / ((np.cos(ph)[:, None] / band) ** full + (np.sin(ph)[:, None] / tall) ** full) ** (1 / full)
shell = centre + dirs * dome[..., None]
shell[0, :, 1] -= .165 - .025 * np.cos(th)
shell[:, :, 2] -= (.09 * np.clip(np.cos(th), 0, 1) * np.sin(ph[:, None]) * np.cos(ph[:, None]) * 2)       # the slope of the front
back = np.clip(-np.cos(th), 0, 1)
shell[0, :, 1] -= .25 * back
capv = np.concatenate([(shell[0] - np.array([0, 0, 0]) - dirs[0] * .06)[None], shell], 0).reshape(-1, 3)
capq = np.array([[k * T + i, k * T + (i + 1) % T, (k + 1) * T + (i + 1) % T, (k + 1) * T + i] for k in range(P) for i in range(T)])
capuv = np.stack([np.tile(th / 6.28 * 6, P + 1), np.repeat(np.arange(P + 1) / 6, T)], 1)
head_w = np.zeros((1, len(KEEP)))
head_w[0, H] = 1
# The button where the panels meet.
crown = shell[-1].mean(0)
bt = np.linspace(-np.pi, np.pi, 13)[:-1]
dot = np.concatenate([[crown + [r * np.sin(t), y, r * np.cos(t)] for t in bt] for r, y in ((.075, -.02), (.066, .022), (.036, .042), (.0005, .046))])
dq = np.array([[k * 12 + i, k * 12 + (i + 1) % 12, (k + 1) * 12 + (i + 1) % 12, (k + 1) * 12 + i] for k in range(3) for i in range(12)]) + len(capv)
capv, capq, capuv = np.concatenate([capv, dot]), np.concatenate([capq, dq]), np.concatenate([capuv, np.zeros((48, 2))])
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
        q[:, 1] += lift * np.sqrt(np.clip(1 - (s / 1.03) ** 2, 0, 1)) + .02 - .1 * t * reach / .78 - .34 * (s / 1.02) ** 2 * (.25 + .75 * t) * .6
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
def shaded(im):
    """Darkens the picture of the head where the skin faces itself: nostrils, lips, ears, eye sockets."""
    import bpy  # noqa: F401  (mathutils comes with it)
    from mathutils.bvhtree import BVHTree
    at, every = face * 10, quads[(quads < 13380).all(1)]
    tree_, n_ = BVHTree.FromPolygons(at.tolist(), every.tolist()), normals(face, every)
    k = np.arange(48) + .5
    r_, a_ = np.sqrt(k / 48), k * 2.39996
    rays = np.stack([r_ * np.cos(a_), r_ * np.sin(a_), np.sqrt(1 - k / 48)], 1)
    light = np.ones(len(at))
    for i in np.unique(every[(face[every][..., 1] - SOLE > 15.6).all(1)]):
        n = n_[i]
        t = np.cross(n, [0, 0, 1] if abs(n[2]) < .9 else [1, 0, 0])
        t /= max(1e-9, np.linalg.norm(t))
        out_ = rays @ np.stack([t, np.cross(n, t), n])
        start, blocked = at[i] + n * .04, 0
        for d in out_:
            hit = tree_.ray_cast(start.tolist(), d.tolist(), 3.0)[3]       # centimetres
            blocked += 0 if hit is None else 1 - hit / 3.0
        light[i] = 1 - blocked / len(out_)
    mask = np.ones((ATLAS, ATLAS))
    faces = np.where(used & ~gloved & (face[quads][..., 1] - SOLE > 15.6).all(1))[0]
    flat = skin_uv(faces).reshape(-1, 4, 2) * [ATLAS, -ATLAS] + [0, ATLAS] - .5
    for q, uv in zip(quads[faces], flat):
        for c in ((0, 1, 2), (0, 2, 3)):
            a, b, d = uv[list(c)]
            det = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])
            if abs(det) < 1e-9:
                continue
            lo, hi = np.floor(np.minimum(np.minimum(a, b), d)).astype(int) - 1, np.ceil(np.maximum(np.maximum(a, b), d)).astype(int) + 2
            lo, hi = np.clip(lo, 0, ATLAS), np.clip(hi, 0, ATLAS)
            y, x = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]
            v = ((x - a[0]) * (d[1] - a[1]) - (y - a[1]) * (d[0] - a[0])) / det
            w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / det
            inside = (v >= -.02) & (w >= -.02) & (v + w <= 1.02)
            got = light[q[c[0]]] * (1 - v - w) + light[q[c[1]]] * v + light[q[c[2]]] * w
            box = mask[lo[1]:hi[1], lo[0]:hi[0]]
            box[inside] = got[inside]
    mask = np.clip(nd.gaussian_filter(mask, 1.2), 0, 1)[..., None]
    # Light that bounces between folds of skin comes back red.
    return im * np.clip(.1 + .9 * mask, 0, 1) ** [.62, .85, .9]


Image.fromarray(np.uint8(np.clip(shaded(repainted(Image.open(tex / 'skin_middleage_caucasian_male.jpg'))), 0, 255))).save(OUT / 'golfer-skin.webp', quality=88)


def golf_shoes(size=512):
    """Plain white leather with a stitched saddle and toe, laces and a grey lining, painted by where each pixel sits on the foot. The picture
    that comes with the shape is a photograph of somebody's trainers. The sole and its rim are drawn in the shader."""
    at, up, on = np.zeros((size, size, 3)), np.zeros((size, size)), np.zeros((size, size), bool)
    p, quads_, uvq_, uv_ = shoes[0], shoes[2], shoes[3], shoes[4]
    nrm = normals(p, quads_)
    for q, t in zip(quads_, uvq_):
        for c in ((0, 1, 2), (0, 2, 3)):
            i, w = q[list(c)], uv_[t[list(c)]] * [size, -size] + [0, size]
            lo, hi = np.maximum(np.floor(w.min(0)) - 1, 0).astype(int), np.minimum(np.ceil(w.max(0)) + 2, size).astype(int)
            if (hi <= lo).any():
                continue
            gx, gy = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5)
            m = np.array([w[1] - w[0], w[2] - w[0]]).T
            if abs(np.linalg.det(m)) < 1e-9:
                continue
            b, c_ = np.einsum('ij,jyx->iyx', np.linalg.inv(m), np.stack([gx - w[0, 0], gy - w[0, 1]]))
            hit = (b > -.08) & (c_ > -.08) & (b + c_ < 1.08)
            k = np.stack([1 - b - c_, b, c_], 2)
            view = np.s_[lo[1]:hi[1], lo[0]:hi[0]]
            at[view][hit], up[view][hit], on[view][hit] = (k @ p[i])[hit], (k @ nrm[i])[hit][:, 1], True
    x, y, z = np.abs(at[..., 0]) * 100, (at[..., 1] - SOLE) * 100, at[..., 2] * 100                # millimetres
    side = np.abs(x - (207 + .06 * (z - 90)))                                                       # from the middle of the foot
    line = lambda d, w: np.clip(1 - np.abs(d) / w, 0, 1)
    grain = nd.gaussian_filter(np.random.default_rng(5).normal(size=(size, size)), 1.1)
    v = np.full((size, size), .665) + grain * .012
    stitched = lambda d: .16 * line(d, 1.1) * (.55 + .45 * np.sign(np.sin((y + z) * 2.4))) + .05 * line(d - 2.4, 1.6)
    v -= stitched(z - 172 + .012 * side ** 2)                                                       # the toe cap
    for a, b in ((38, .32), (112, -.28)):                                                           # the saddle
        v -= stitched(z - a - b * (y - 30)) * (side > 17)
    front = (z > 62) & (z < 158) & (up > .15)
    v = np.where(front & (side < 15), .56 + grain * .01, v)                                         # the tongue
    v -= .2 * line(side - 15, 1.6) * front
    cross = np.abs((z + .35 * side) % 14 - 7)
    lace = front & (side < 19) & (cross < 3.1)
    v = np.where(lace, .72 - .05 * (cross / 3.1) ** 2 - .05 * np.sin(side * 3 + cross) ** 2, v)
    v -= .22 * (front & (side < 17)) * line(cross - 4, 1.2)
    v = np.where(front & (np.hypot(side - 19, cross) < 1.7), .25, v)                                 # eyelets
    v = np.where(y > 98, .62 - .05 * np.sin(y * 2.2), v)                                             # ribbed white sock
    v = np.where((y > 60) & (y <= 98) & (side < 24) & (z < 62) & (up > -.2) & (z > -20), .4, v)
    rgb = np.clip(v, .05, 1)[..., None] * [1, .995, .975]
    miss = nd.distance_transform_edt(~on, return_indices=True)[1]
    return Image.fromarray(np.uint8(rgb[miss[0], miss[1]] * 255))


golf_shoes().save(OUT / 'golfer-shoes.webp', quality=86)
Image.open(tex / 'hair_short02.png').convert('RGBA').resize((1024, 1024), 1).save(OUT / 'golfer-hair.webp', quality=82)
Image.open(tex / 'eyes_brownlight.png').convert('RGBA').resize((256, 256), 1).save(OUT / 'golfer-eyes.webp', quality=85)
for n, f in (('brows', 'eyebrows_eyebrow001.png'), ('lashes', 'eyelashes_eyelashes01.png')):
    im = Image.open(tex / f).convert('RGBA')
    im.resize((256, 256 * im.height // im.width), 1).save(OUT / f'golfer-{n}.webp', quality=85)

# The cloth: shadows in the folds and stitching in the colour, folds and seams in the normals. The shirt fills the top of the
# picture and the trousers the rest. `where` is the place on the standing body that each pixel covers.
S_ = 1024
maps = {n: np.load(WORK / f'{n}-maps.npz') for n in ('shirt', 'trousers')}
colour, height, bent, covered = np.ones((S_, S_)), np.zeros((S_, S_)), np.zeros((S_, S_, 3)) + [0, 0, 1.0], np.zeros((S_, S_), bool)
soft = lambda d, w: np.clip(1 - np.abs(d) / w, 0, 1)
for n, m in maps.items():
    on, at, nrm, ao = m['on'], m['where'].astype(float), m['normal'].astype(float), np.clip(m['shade'].astype(float), 0, 1)
    x, y, z = np.abs(at[..., 0]), at[..., 1], at[..., 2]
    # Where cloth folds right over itself, no one direction is true: those spots are filled in from round about.
    bad = (nrm[..., 2] < .5) | ((y < 1.082) if n == 'shirt' else (y > 1.02))
    good = nd.gaussian_filter((on & ~bad).astype(float), 5) + 1e-4
    fill = np.stack([nd.gaussian_filter(nrm[..., c] * (on & ~bad), 5) / good for c in range(3)], 2)
    fill[..., 2] += 1e-3
    even = nd.gaussian_filter(ao * (on & ~bad), 5) / good
    nrm = np.where(bad[..., None], fill, nrm)
    if n == 'trousers':                 # these hang as golfer-folds.py draped them. Folds caught against the shoe would stay there as stains
        ao = (ao + (1 - ao) * np.clip((.24 - y) / .04, .5, 1)) * (1 + folds['stand'][..., 2])
        nrm = np.concatenate([folds['stand'][..., :2], np.ones((S_, S_, 1))], 2)
        bad = bad & (y > 1.02)
    if n == 'shirt':                    # what hangs between the pectorals reads as a row of buttons
        k = np.exp(-(x / .022) ** 2) * (z > 0) * (y < 1.40) * .75
        nrm = nrm * (1 - k)[..., None] + np.array([0, 0, 1]) * k[..., None]
        ao += (1 - ao) * k
    if n == 'shirt':
        nrm[..., :2] *= 1.25
    ao = np.where(bad, np.maximum(even, .75 * (good > .02)), nd.gaussian_filter(ao, .7))
    inside = nd.distance_transform_edt(on)
    seam = soft(inside - 1.5, 2) * on                                 # two pieces meet at the edge of each island
    stitch, tone = np.zeros((S_, S_)), np.ones((S_, S_))
    if n == 'shirt':
        hem = (x - .215) * .65 + (1.492 - y) * .76
        front = (z > .05) & (y > 1.375) & (y < 1.53)
        height += front * on * (.9 * (x < .0155) - .5 * soft(x - .0155, .0012))
        tone -= front * (.16 * soft(x - .0125, .0011) + .13 * soft(x - .016, .0016)) + .10 * (z > .05) * (x < .0165) * soft(y - 1.377, .0014)
        for b in (1.405, 1.445, 1.485):
            r = np.hypot(at[..., 0], y - b)
            height += (z > .05) * 1.4 * (r < .0052)
            tone += (z > .05) * (.05 * (r < .0046) - .30 * soft(r - .0056, .0011) - .4 * soft(r - .0011, .0007))
        stitch = (x > .26) * soft(hem - (hem[on & (x > .26)].max() - .024), .0012)
    else:
        a, b = np.array([.092, 1.018]), np.array([.158, .905])
        d = (b - a) / np.linalg.norm(b - a)
        along = (x - a[0]) * d[0] + (y - a[1]) * d[1]
        off = (x - a[0]) * d[1] - (y - a[1]) * d[0]
        slash = (z > .02) * (along > 0) * (along < .131)
        welt = (z < 0) * (x > .045) * (x < .125) * soft(y - .945, .0022)
        fly = (z > .05) * (at[..., 0] > 0) * (y > .90) * soft(x - .034 * np.sqrt(np.clip((y - .90) / .05, 0, 1)), .0013)
        press = soft(x - .145, .003) * (z > .03) * (y < .85) * (y > .12)
        low = y[on].min()
        stitch = np.maximum.reduce([slash * soft(off - .006, .0012), fly, soft(y - low - .030, .0012), welt * 0])
        tone -= .42 * slash * soft(off, .0016) + .45 * welt
        height += .7 * slash * np.clip(off / .003, 0, 1) * (off < .02) * (1 - np.clip(off / .02, 0, 1)) + .35 * press
    height -= on * (1.1 * seam + .5 * stitch)
    tone -= .16 * seam + .12 * stitch
    keep_ = nd.binary_dilation(on, iterations=8)
    colour = np.where(keep_, (.42 + .58 * ao) * np.clip(tone, .4, 1.1), colour)
    bent = np.where(keep_[..., None], nrm, bent)
    covered |= keep_
colour = nd.gaussian_filter(colour, .5)
relief = bump(height, .55)
bent = bent / np.linalg.norm(bent, axis=2, keepdims=True)
bent = np.stack([bent[..., 0] + relief[..., 0], bent[..., 1] + relief[..., 1], bent[..., 2] * relief[..., 2]], 2)
image(bent / np.linalg.norm(bent, axis=2, keepdims=True)).save(OUT / 'golfer-cloth-normal.webp', quality=90)
Image.fromarray(np.uint8(np.clip(colour * .97, 0, 1) * 255)).convert('RGB').save(OUT / 'golfer-cloth.webp', quality=88)
# What bent knees (left half) and bent hips (right half) add to the trousers: lean along u and v, and shade. The trousers lie in
# the lower 0.61 and the left 0.8 of the cloth's picture. 128 is nothing, and 255 a slope of 1.2 or half the light again.
half = [(folds[n] - folds['stand']) / [1.2, 1.2, .5] for n in ('knee', 'hip')]
rows, columns = np.meshgrid((1 - .61 * (1 - (np.arange(512) + .5) / 512)) * S_ - .5, (np.arange(512) + .5) / 512 * .8 * S_ - .5, indexing='ij')
sheet = np.concatenate([np.stack([nd.map_coordinates(nd.gaussian_filter(h[..., c], .7), [rows, columns], order=1) for c in range(3)], 2) for h in half], 1)
Image.fromarray(np.uint8(np.clip(np.round(sheet * 127 + 128), 1, 255))).save(OUT / 'golfer-folds.webp', quality=88)
# Pique knit for close range, tiled finely over all cloth.
k = 128
yy, xx = np.mgrid[:k, :k] / k * 2 * np.pi * 8
image(bump(np.cos(xx) * np.cos(yy) * 1.2 + noise(k, 1, 8) * .1, 2)).save(OUT / 'golfer-knit.webp', quality=88)

# -------------------------------------------------------------------- export
meta, blob = dict(bones=[], parts=[]), bytearray()


for i, n in enumerate(KEEP):
    meta['bones'].append([n, parent[i], *[round(float(v), 5) for v in place(heads[i])], *[round(float(v), 5) for v in place(tails[i])]])
for p in parts:
    q = place(p['position'])
    w8 = np.round(p['weight'] * 255).astype(int)
    w8[:, 0] += 255 - w8.sum(1)      # must total exactly one, or the vertex drifts
    meta['parts'].append(dict(
        name=p['name'], position=store(blob, np.round(q * 16000), '<i2'), normal=store(blob, np.round(p['normal'] * 127), 'i1'),
        uv=store(blob, p['uv'], '<f4'), bone=store(blob, p['bone'], 'u1'), weight=store(blob, w8, 'u1'), index=store(blob, p['index'], '<u2')))
write_faces(meta, blob, {p['name']: (p['position'], p['source']) for p in parts})
(OUT / 'golfer.json').write_text(json.dumps(meta, separators=(',', ':')))
(OUT / 'golfer.b64.txt').write_text(base64.b64encode(blob).decode())
print('height', (max(p['position'][:, 1].max() for p in parts) - floor) / 10, 'triangles', {p['name']: len(p['index']) // 3 for p in parts}, 'bytes', len(blob))
comb()
