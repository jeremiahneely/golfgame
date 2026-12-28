"""Greatest Hits: Parkland: eighteen great inland holes, each as it is surveyed at home, on an island that does not exist.

See fantasy-parkland.md for what is real and what is made up. The holes and their routing are staged on another branch:

    git archive origin/staging/fantasy-composite-surveys tools/courses/fantasy-staging | tar x -C /tmp/staging
    python3 tools/fetch_course.py fantasy-parkland      # PARKLAND_STAGING says where else the staged files are
"""
import json, math, sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np, shapely, shapely.geometry as sg, shapely.ops

sys.path.insert(0, str(Path(__file__).parent))
import fantasy_parkland_paths as routes, fantasy_parkland_survey as land, fantasy_parkland_woods as woods

OX, OY = land.ORIGIN
EXTENT = (-1160, 676, -850, 634)
HOLE = {h['id']: h for h in land.HOLES}
flip = lambda points: [(round(float(x), 2), round(-float(y), 2)) for x, y in points]  # from the property's y north to the game's z south
ring = lambda p: flip(p.exterior.coords[:-1])
pieces = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1]
corridor = {k: sg.shape(h['envelope']).buffer(0) for k, h in HOLE.items()}


def dem(W, S, E, N):
    x, y = np.meshgrid(np.arange(W + .5, E) - OX, np.arange(N - .5, S, -1) - OY); return land.h_at_many(land.ground(), x, y).astype(np.float32)


def around(e, n): return land.around(e - OX, n - OY)
def cloud(W, S, E, N, under): return np.array([[W, S, -100., 2]])  # no lidar of an invented place
BASE = float(land.h_at(land.ground(), 0, 1))
height = lambda x, y: float(land.h_at(land.ground(), x, y))

# ---------------------------------------------------------------- the surfaces
# Riviera's 10th has no mapped fairway: this one is traced from the staged aerial photograph.
RIVIERA_10 = [(158, 519), (176, 523), (189, 536), (196, 558), (197, 578), (188, 590), (172, 583), (157, 580), (143, 587), (130, 596), (125, 611), (133, 621), (148, 611), (163, 618), (166, 634), (164, 652), (152, 668), (143, 678), (139, 687),
              (127, 688), (119, 686), (126, 676), (130, 666), (126, 652), (114, 646), (105, 630), (103, 606), (109, 584), (122, 562), (139, 538)]
# Pads at home that belong to another hole, or that lie in a fairway, are left out.
GAME_IDS = {'fairways:52', 'fairways:53', 'tees:71'}  # numbers in the game's own Pinehurst; other courses count from 0 as well
SKIP = {'fairways:52', 'fairways:53', 'tees:71', '1182371332', '678345067'}


def surfaces():
    out = {k: [] for k in ('green', 'fairway', 'bunker', 'tee', 'water')}; seen = set(); own = {}
    for h in land.HOLES:
        for f, p in land.features(h):
            key = (h['id'].rsplit('-', 1)[0], f['source_id'], round(p.area)); own.setdefault((h['id'], f['kind']), [])
            if str(f['source_id']) in SKIP and not (f['source_id'] in GAME_IDS and h['id'] != 'pinehurst-2-02'): continue
            own[h['id'], f['kind']].append(p)
            if key not in seen: seen.add(key); out[f['kind']].append(p)
    own['riviera-10', 'fairway'] = [shapely.Polygon(land.winding([*RIVIERA_10, RIVIERA_10[0]], 2))]; out['fairway'] += own['riviera-10', 'fairway']
    return out, own


shapes, own = surfaces()
R, T = np.array(land.PRACTICE['rotation']), np.array(land.PRACTICE['translation_m'])
ground_ = {}
for f in land.PRACTICE['source_features']: ground_.setdefault(f['kind'].rstrip('s'), []).append(shapely.Polygon(np.array(f['coords']) @ R.T + T).buffer(0))
for k in ('green', 'fairway', 'bunker', 'tee'): shapes[k] += ground_[k]


def keyhole(p):
    """One outline for sand with islands of grass in it: a slit of no width runs in to each island, round it, and back."""
    edge = list(p.exterior.coords)[:-1]
    for r in sorted(p.interiors, key=lambda r: shapely.LineString(edge).distance(shapely.Polygon(r))):
        hole = list(r.coords)[:-1]; d = np.hypot(*(np.array(edge)[:, None] - np.array(hole)[None]).transpose(2, 0, 1)); i, j = np.unravel_index(d.argmin(), d.shape); edge = edge[:i + 1] + hole[j:] + hole[:j + 1] + edge[i:]
    return edge


def islands(p, seed):
    """Tufts of scrub left standing in a wide waste of sand, as in the photographs of Pine Valley."""
    rng = np.random.default_rng(seed); grow = []
    for x, y in woods.scattered(p.buffer(-3), 9.5, rng):
        a = np.arange(0, 2 * np.pi, .45); r = rng.uniform(1.1, 2.7) * (1 + .3 * np.sin(2 * a + rng.random() * 6) + .16 * np.sin(5 * a + rng.random() * 6)); grow.append(shapely.Polygon(np.c_[x + r * np.cos(a) * rng.uniform(.8, 1.5), y + r * np.sin(a)]).buffer(0))
    kept = p.difference(shapely.union_all(grow).buffer(.5).buffer(-.5)) if grow else p; return max(pieces(kept), key=lambda q: q.area)


# The staged outline of the Church Pews has lost its rows of grass, so Oakmont's sand comes from the game's own Oakmont.
_pews = [shapely.Polygon(woods.moved('oakmont-03', b['outline'])).buffer(0) for b in woods.game_course('oakmont')['bunkers']]
for i, p in enumerate(shapes['bunker']):
    if any(p.equals(q) for q in own['oakmont-03', 'bunker']): best = max(_pews, key=lambda q: q.intersection(p).area); shapes['bunker'][i] = max(pieces(best), key=lambda q: q.area) if best.intersection(p).area > .5 * p.area else p

scrub = [p for p in own['pine-valley-07', 'bunker'] if p.area > 650]
shapes['bunker'] = [islands(p.segmentize(2), i) if any(p.equals(q) for q in scrub) else p for i, p in enumerate(shapes['bunker'])]

# Rae's Creek past the end of Augusta's own survey: still water upstream, and pools that step down to the sea.
UP, DOWN = shapely.LineString(land.winding(land.CREEK_UP)), shapely.LineString(land.winding(land.CREEK_DOWN)).intersection(land.land())
def reach(line, a, b, wide): return shapely.ops.substring(line, a, b).buffer(wide, cap_style='flat')
POOLS = [reach(DOWN, a + 2, a + 13, 3.1) for a in np.arange(6, DOWN.length - 14, 17)]
shapes['water'] += [reach(UP, a, a + 23, 2.6) for a in np.arange(3, UP.length - 24, 22)] + POOLS
ISLE = land.land()
SEA = shapely.box(EXTENT[0], -EXTENT[3], EXTENT[1], -EXTENT[2]).difference(ISLE)

# ---------------------------------------------------------------- tees
SETS = ['Championship', 'Members', 'Forward']


GREEN = {h['id']: min(own[h['id'], 'green'], key=lambda q: q.distance(shapely.Point(h['green']))).centroid.coords[0] for h in land.HOLES}


def way(h, at):
    """The length of a hole in metres from a spot, along its line."""
    return shapely.LineString([at, *h['line'][1:-1], GREEN[h['id']]]).length


def teeing(h):
    """Three spots on the hole's own pads: the back tee as staged, the front of the last pad, and one halfway."""
    back = tuple(h['tee']); pads = [p for p in own[h['id'], 'tee'] if p.distance(shapely.Point(h['green'])) > 25]; home = min(pads, key=lambda p: p.distance(shapely.Point(back)))
    if h['id'] in woods.HOLE and h['id'].startswith('augusta'): pads = [p for p in pads if way(h, p.centroid.coords[0]) > {'augusta-11': 340, 'augusta-12': 100, 'augusta-13': 380}[h['id']]]
    pads = [p for p in pads if p.distance(shapely.Point(h['green'])) > .3 * math.dist(h['tee'], h['green'])]  # the 12th's tee at Augusta is beside the 11th green
    toward = np.array(h['line'][1]); spots = []
    for p in pads:
        inner = p.buffer(-1.7) if p.buffer(-1.7).area > 4 else p.buffer(-1.1); inner = max(pieces(inner), key=lambda q: q.area); c = np.array(inner.representative_point().coords[0]); f = (toward - c) / np.linalg.norm(toward - c)
        run = inner.intersection(shapely.LineString([c - f * 60, c + f * 60])); run = max(getattr(run, 'geoms', [run]), key=lambda q: q.length); spots += [tuple(run.interpolate(k, normalized=True).coords[0]) for k in (0, .5, 1)]
    if not home.buffer(-1).contains(shapely.Point(back)): back = min(spots, key=lambda s: math.dist(s, back))
    most = way(h, back); spots = [s for s in spots if way(h, s) < most - 3]; front = min(spots, key=lambda s: way(h, s)); half = (most + way(h, front)) / 2; mid = min((s for s in spots if s != front), key=lambda s: abs(way(h, s) - half))
    return [back, mid, front]


# Names say where each hole comes from. The order of difficulty is the author's own.
NAMES = [('Royal Melbourne, West 6th', 11), ('Pinehurst No. 2, 2nd', 7), ('Banff Springs, 4th', 15), ('Bethpage Black, 4th', 5), ('Oakmont, 3rd', 9), ('Merion East, 18th', 1), ('Riviera, 6th', 17), ('Riviera, 10th', 13), ('Pine Valley, 7th', 3),
         ('Kawana Fuji, 11th', 8), ('Augusta National, 11th', 2), ('Augusta National, 12th', 18), ('Augusta National, 13th', 6), ('Sunningdale Old, 10th', 12), ('Crans-sur-Sierre, 7th', 14), ('TPC Sawgrass, 17th', 16), ('Valderrama, 18th', 10), ('Winged Foot West, 18th', 4)]
HOLES = []
for h, (name, index) in zip(land.HOLES, NAMES):
    tees = teeing(h); HOLES.append(dict(name=name, par=h['par'], index=index, card=tuple(round(way(h, t) / .9144) for t in tees), green=flip([h['green']])[0], tees=flip(tees), line=flip(h['line'][1:-1]), exact=True))

# ---------------------------------------------------------------- bridges
def deck(course, key, i, **more):
    """A bridge of a course in the game, at its place here."""
    c = woods.game_course(course); d = c['decks'][i]; lift = land.lifts()[land.GROUP[key]] + c['elevation'] - BASE; return {**d, 'line': flip(woods.moved(key, d['line'])), 'top': [round(t + lift, 3) for t in d['top']], **more}


DECKS = [deck('augusta', 'augusta-12', 0), deck('augusta', 'augusta-12', 1)]  # Hogan and Nelson
back = lambda line: [(x, -z) for x, z in line]

# ---------------------------------------------------------------- buildings that stop a ball; src/courses/fantasy-parkland.ts draws them
CLUB = land.clubhouse()
TALL = {'620455459': 9.5, '620455451': 6.5, '620455453': 5, '620455458': 6, '620455456': 7, '849324916': 4.2, '620455455': 8.5}
LIGHTHOUSE = tuple(woods.moved('kawana-fuji-11', [(1256.45, 79.16)])[0])
HUT = [tuple(p) for p in woods.moved('sunningdale-old-10', woods.game_course('sunningdale-old')['buildings'][21]['outline'])]
RANGE_HOUSE = max(ground_['building'], key=lambda p: p.area)
BUILDINGS = [dict(outline=ring(p), above=TALL[k], kind='house', hidden=True) for k, p in CLUB.items()]
BUILDINGS += [dict(outline=flip(HUT), above=2.6, kind='house', hidden=True), dict(outline=ring(shapely.Point(LIGHTHOUSE).buffer(1.9, 4)), above=11, kind='wall', hidden=True)]
# The shelter behind the practice tee, in four straight lengths, open toward the range.
_front = [(-22.9, 304.6), (-35.7, 286.5), (-48, 273.1), (-64.1, 259.7), (-76, 251.2)]
for a, b in zip(_front, _front[1:]):
    a, b = np.array(a), np.array(b); u = (b - a) / np.linalg.norm(b - a); back_ = np.array([-u[1], u[0]]) * 6; BUILDINGS.append(dict(outline=flip([a, b, b + back_, a + back_]), above=3.6, kind='shed', hidden=True))
STANDING = [*CLUB.values(), shapely.Polygon(HUT), RANGE_HOUSE, shapely.Point(LIGHTHOUSE).buffer(3)]

# ---------------------------------------------------------------- paths
GATE = [(-64, 846), (-60, 790), (-42, 700), (-24, 600), (-18, 520), (-24, 450), (-40, 415)]


def network():
    p = routes.Paths(shapes, [*shapes['water'], SEA], STANDING, [back(d['line']) for d in DECKS]); by = {h['id']: h for h in land.HOLES}; keys = [h['id'] for h in land.HOLES]
    drive = land.winding(GATE); p.laid |= routes.painted([shapely.LineString(drive).buffer(3)]); door = (-24, 176); yard = (-34, 352)
    pads = {k: [q for q in own[k, 'tee']] for k in keys}; stops = {}
    for h in land.HOLES:
        k = h['id']; green = min(own[k, 'green'], key=lambda q: q.distance(shapely.Point(h['green']))); tee = min(pads[k], key=lambda q: q.distance(shapely.Point(h['tee']))); n = keys.index(k); on = land.HOLES[(n + 1) % 18]['tee'] if n not in (8, 17) else door
        stops[k] = (p.beside([tee], h['line'][1], 5), p.beside([green], on, 11))
    p.lay(yard, door, width=3); at = door
    for n, k in enumerate(keys):
        tee, green = stops[k]
        if k == 'augusta-11': p.lay(at, tee)
        elif at != tee: p.lay(at, tee)
        # Round each pair of corners by way of the next one, so that a path follows its hole.
        h = by[k]; middle = []
        if h['par'] > 3 and k != 'augusta-13':
            line = shapely.LineString([h['tee'], *h['line'][1:-1], h['green']]); lawn = own.get((k, 'fairway')) or []; here = line.interpolate(.55, normalized=True).coords[0]
            if lawn: middle = [p.beside([shapely.union_all(lawn).intersection(shapely.Point(here).buffer(45)).buffer(.1)], here, 9)]
        p.lay(tee, *middle, green); at = green
        if n == 8: p.lay(at, door)
    p.lay(at, door); p.lay(door, p.beside(ground_['tee'], (-40, 290), 4)); p.lay(door, p.beside([min(ground_['green'], key=lambda q: q.distance(shapely.Point(-115, 236)))], door, 6)); p.lay(door, p.beside([min(ground_['green'], key=lambda q: q.distance(shapely.Point(-154, 284)))], door, 6))
    # The car park: asphalt strips side by side, off the private drive.
    lot = shapely.Polygon(land.CAR_PARK).buffer(-4); rows = [shapely.LineString([(-120, y), (20, y)]).intersection(lot) for y in np.arange(346, 432, 7.5)]
    out = [dict(line=flip(l['line']), width=l['width'], kind=l['kind']) for l in p.lines]; out.append(dict(line=flip(drive), width=5.6, kind='road'))
    out += [dict(line=flip(r.coords), width=10, kind='road') for r in rows if r.geom_type == 'LineString' and r.length > 8]; return out


import pickle  # the routing takes half a minute, so a second run reads it back
_kept = land.CACHE / 'paths.pkl'
if not _kept.exists(): _kept.write_bytes(pickle.dumps(network()))
PATHS = pickle.loads(_kept.read_bytes())
PAVED = shapely.union_all([shapely.LineString(back(p['line'])).buffer(p['width'] / 2 + 1) for p in PATHS])

# ---------------------------------------------------------------- the property
_hull = shapely.union_all([c.buffer(75) for c in corridor.values()] + [land.practice_ground().buffer(45), shapely.Polygon(land.CAR_PARK).buffer(25), *[c.buffer(25) for c in CLUB.values()], shapely.LineString(GATE).buffer(18)]).buffer(90).buffer(-90)
PROPERTY = max(pieces(shapely.Polygon(_hull.exterior).intersection(shapely.box(EXTENT[0] + 6, -EXTENT[3] + 6, EXTENT[1] - 6, -EXTENT[2] + 6))), key=lambda p: p.area).simplify(1)

# ---------------------------------------------------------------- the trees
# Winged Foot's back tee is played out of a grove. A photograph from the tee shows what stands there: tall bare trunks, crowns that begin high up, and a lane of sky between them.
GROVES = {17: (-24, 130, 34)}  # hole, from 0: metres from behind the back tee to ahead of it, and to each side

# A picture from Valderrama's tees shows its cork oaks with short trunks on the left of the tee shot and with leaves down to the ground on the right.
# Past the start of the fairway they are pruned high. The lone oak left of the back tee
# is in that picture and in the aerial photograph; it stands 10 m further on here, because the game's cart path runs where it is in life.
SKIRTED = (-24, 165, 50)  # metres from behind the back tee to ahead of it, and to each side
LONE_OAK = (23, 12.5, 11, 5)  # metres ahead of the back tee and to its left, height, crown radius


def valderrama():
    """The back tee, the way from there to the bend and the way to the left of that."""
    t, to = (np.array(p) * (1, -1) for p in (HOLES[16]['tees'][0], HOLES[16]['line'][0])); f = (to - t) / np.linalg.norm(to - t); return t, f, np.array((-f[1], f[0]))


def groomed(tree):
    """The same tree in the same place, on a longer trunk and with its crown held back from the line of play, if it stands in one of GROVES; and Valderrama's oaks with the branches that SKIRTED gives them."""
    for i, (first, last, side) in GROVES.items():
        t, to = (np.array(p) * (1, -1) for p in (HOLES[i]['tees'][0], HOLES[i]['line'][0])); f = (to - t) / np.linalg.norm(to - t); d = np.array(tree[:2]) - t; on, off = d @ f, abs(d @ (-f[1], f[0]))
        if first < on < last and off < side and tree[4] in (woods.OAK, woods.ELM): return (*tree[:3], min(tree[3], max(3.2, off - 2.5)), woods.LIMBED)
    t, f, left = valderrama(); d = np.array(tree[:2]) - t
    if tree[4] == woods.CORK_OAK and SKIRTED[0] < d @ f < SKIRTED[1] and abs(d @ left) < SKIRTED[2]: return (*tree[:4], woods.LOW_CORK_OAK if d @ left > 0 else woods.LIVE_OAK)
    return tree


def planting():
    out = []; keys = list(corridor); clear = shapely.union_all([*[q.buffer(3.5) for k in ('green', 'fairway', 'tee', 'bunker') for q in shapes[k]], PAVED, *[c.buffer(4) for c in STANDING], shapely.Polygon(land.CAR_PARK).buffer(2), SEA.buffer(5), *[w.buffer(1.5) for w in shapes['water']]]); shapely.prepare(clear)
    for k in keys:
        others = [c for j, c in corridor.items() if land.GROUP[j] != land.GROUP[k]] + [land.practice_ground()]; q = woods.of_hole(k, corridor[k].buffer(34)); p = shapely.points([(t[0], t[1]) for t in q])
        near = shapely.distance(corridor[k], p); away = np.min([shapely.distance(c, p) for c in others], 0); out += [t for t, a, b in zip(q, near, away) if a <= b and (b > 0)]
    # Each Amen Corner tree was found once for every hole that it stands beside.
    seen = {}; [seen.setdefault((round(t[0], 1), round(t[1], 1)), t) for t in out]; out = list(seen.values())
    t, f, left = valderrama(); out.append((*(t + LONE_OAK[0] * f + LONE_OAK[1] * left), *LONE_OAK[2:], woods.CORK_OAK)); out = [groomed(t) for t in out]
    settled = shapely.union_all([c.buffer(31) for c in corridor.values()]); wild = shapely.box(EXTENT[0] + 5, -EXTENT[3] + 5, EXTENT[1] - 5, -EXTENT[2] - 5).intersection(ISLE.buffer(-9)).difference(shapely.union_all([settled, land.practice_ground().buffer(5)]))
    shore = ISLE.exterior; ocean = shapely.union_all([corridor[k].buffer(135) for k in ('royal-melbourne-06', 'pinehurst-2-02', 'kawana-fuji-11')]); shapely.prepare(ocean); g = land.ground()
    coast = lambda x, y: shapely.distance(shore, shapely.points(x, y))
    def open_(x, y):
        view = shapely.contains_xy(ocean, x, y) * land.ramp(95, 45, coast(x, y)); glade = .8 * land.ramp(.35, .6, land.noise(x, y, 64, 7)); up = land.h_at_many(g, x, y); s = np.hypot(land.h_at_many(g, x + 2, y) - land.h_at_many(g, x - 2, y), land.h_at_many(g, x, y + 2) - land.h_at_many(g, x, y - 2)) / 4
        return np.clip(np.maximum.reduce([.93 * view, glade, .45 * land.ramp(90, 40, coast(x, y)), land.ramp(150, 215, up), land.ramp(.65, 1, s)]), 0, 1)
    out += woods.between(wild, open_, coast); p = np.array([(t[0], t[1]) for t in out]); ok = ~shapely.contains_xy(clear, p[:, 0], p[:, 1])
    slope = np.hypot(land.h_at_many(g, p[:, 0] + 2, p[:, 1]) - land.h_at_many(g, p[:, 0] - 2, p[:, 1]), land.h_at_many(g, p[:, 0], p[:, 1] + 2) - land.h_at_many(g, p[:, 0], p[:, 1] - 2)) / 4; ok &= (slope < .7) | (coast(p[:, 0], p[:, 1]) > 90)  # nothing stands on the sea cliffs
    return [(round(x, 1), round(-y, 1), round(h, 1), round(r, 1), k) for (x, y, h, r, k), o in zip(out, ok) if o]


TREES = planting()

# ---------------------------------------------------------------- tall grass, scrub and bare ground
survey = SimpleNamespace(BOX=(OX - 1260, OY - 760, OX + 800, OY + 960), SHAPE=(1720, 2060))  # what fetch_course.py asks for, on 1 m squares from the north


def grown(name, key, x, y):
    """How tall the grass of a course in the game stands at spots of the property."""
    import base64
    c = woods.game_course(name); g, k, q = c['grid'], c['cover'], c['prairie']; raw = base64.b64decode((woods.ASSETS / f'{name}.b64.txt').read_text()); n = q['nx'] * q['nz']
    a = np.frombuffer(raw, np.uint8, n, len(raw) - n).reshape(q['nz'], q['nx']) * q['scale']; M, t = land.to_source(key); p = np.stack([x, y], -1) @ M + t
    return woods.nd.map_coordinates(a, [(-p[..., 1] - q['z']) / q['cell'], (p[..., 0] - q['x']) / q['cell']], order=1, mode='constant')


def tufts(x, y):
    """Where wiregrass stands in the sand beside Pinehurst's 2nd, from 0 to 1: tussocks a stride or two across, thicker in some places."""
    q = shapely.points(x, y); near = 1 - land.ramp(0, 24, shapely.distance(corridor['pinehurst-2-02'], q)); return near * land.ramp(.34, .62, .75 * land.noise(x, y, 4.6, 6) + .45 * land.noise(x, y, 19, 8))


def plant(mown, houses, roads, property_):
    x, y = np.meshgrid(np.arange(-1260 + .5, 800), np.arange(960 - .5, -760, -1)); tall = np.zeros(x.shape, np.float32); off = woods.nd.distance_transform_edt(~mown)
    n = .6 * land.noise(x, y, 17, 2) + .5 * land.noise(x, y, 6, 3)
    for name, key in (('bethpage-black', 'bethpage-black-04'), ('oakmont', 'oakmont-03'), ('sunningdale-old', 'sunningdale-old-10')):
        area = corridor[key].buffer(22); a, b, c, d = map(int, area.bounds); s = (slice(960 - d, 960 - b), slice(a + 1260, c + 1260)); w = 1 - land.ramp(0, 22, shapely.distance(corridor[key], shapely.points(x[s], y[s]))); tall[s] = np.maximum(tall[s], grown(name, key, x[s], y[s]) * w)
    def clumps(key, height, share, first, reach=26):
        area = corridor[key].buffer(reach); a, b, c, d = map(int, area.bounds); s = (slice(960 - d, 960 - b), slice(a + 1260, c + 1260)); w = (1 - land.ramp(0, reach, shapely.distance(corridor[key], shapely.points(x[s], y[s])))) * land.ramp(first, first + 5, off[s])
        tall[s] = np.maximum(tall[s], height * w * land.ramp(share - .12, share + .3, n[s]))
    clumps('royal-melbourne-06', .75, -.12, 12); tall = np.maximum(tall, .55 * tufts(x, y)); clumps('pine-valley-07', .62, .05, 5)
    for p in scrub:  # the islands in Pine Valley's sand, and the ragged ground round it
        a, b, c, d = map(int, p.buffer(9).bounds); s = (slice(960 - d, 960 - b), slice(a + 1260, c + 1260)); w = 1 - land.ramp(2, 9, shapely.distance(p, shapely.points(x[s], y[s]))); tall[s] = np.maximum(tall[s], .62 * w * land.ramp(-.5, .2, n[s]) * land.ramp(2, 6, off[s]))
    # The brow of the cliffs, where nobody mows.
    sea = land.rasterised(SEA); brow = woods.nd.distance_transform_edt(~sea); tall = np.maximum(tall, .6 * land.ramp(34, 20, brow) * land.ramp(9, 15, brow) * land.ramp(-.35, .25, n) * land.ramp(10, 16, off))
    return np.where(houses | roads, 0, tall), []


def cover(e, n):
    """1 for turf and 0 for bare ground: the cliffs, and the sand under the pines of Pinehurst and Pine Valley."""
    import base64
    x, y = e - OX, n - OY; g = land.ground(); s = np.hypot(land.h_at_many(g, x + 1.5, y) - land.h_at_many(g, x - 1.5, y), land.h_at_many(g, x, y + 1.5) - land.h_at_many(g, x, y - 1.5)) / 3; q = shapely.points(x, y); sea = shapely.distance(SEA, q)
    out = np.ones(x.shape); out = np.minimum(out, 1 - land.ramp(.62, .95, s) * (sea < 90)); out = np.minimum(out, land.ramp(3, 8, sea))
    c = woods.game_course('pinehurst-2'); k = c['cover']; grid = c['grid']; raw = base64.b64decode((woods.ASSETS / 'pinehurst-2.b64.txt').read_text()); at = 2 * grid['nx'] * grid['nz'] + 2 * c['horizon']['rings'] * c['horizon']['spokes']
    a = np.frombuffer(raw, np.uint8, k['nx'] * k['nz'], at).reshape(k['nz'], k['nx']) / 255; M, t = land.to_source('pinehurst-2-02'); p = np.stack([x, y], -1) @ M + t; bare = woods.nd.map_coordinates(a, [(-p[..., 1] - k['z']) / k['cell'], (p[..., 0] - k['x']) / k['cell']], order=1, cval=1)
    w = 1 - land.ramp(0, 24, shapely.distance(corridor['pinehurst-2-02'], q)); out = np.minimum(out, 1 - w * (1 - np.maximum(bare, tufts(x, y))))
    lawn = shapely.distance(shapely.union_all(own['pine-valley-07', 'fairway'] + own['pine-valley-07', 'tee'] + own['pine-valley-07', 'green']), q); w = (1 - land.ramp(0, 24, shapely.distance(corridor['pine-valley-07'], q))) * land.ramp(4, 9, lawn)
    return np.minimum(out, 1 - w * land.ramp(-.1, .25, land.noise(x, y, 14, 1) * .7 + land.noise(x, y, 5, 2) * .4))


def lie_of(e, n, far, spot):
    """The island beyond the holes is wood, with beach at its rim and bare rock on its mountains."""
    return np.where(far < 1.6, 1, 2)


STRAW = []
for name, key in (('pinehurst-2', 'pinehurst-2-02'), ('tpc-sawgrass', 'tpc-sawgrass-17')):
    area = corridor[key].buffer(24)
    for o in woods.game_course(name)['straw']: STRAW += pieces(shapely.Polygon(woods.moved(key, o)).buffer(0).intersection(area))

pick = lambda x, y: flip([min((p for p in ground_['green']), key=lambda q: q.distance(shapely.Point(x, y))).representative_point().coords[0]])[0]
COURSE = dict(
    name='Greatest Hits: Parkland', place='The Realm, North Atlantic',
    blurb='Eighteen great inland holes from around the world, surveyed at home and set side by side on one island.',
    order=1, epsg=32624, origin=land.ORIGIN, toward=(OX, OY + 1), extent=EXTENT, cell=1.45, mapped=False, sea=0., ept=[], detail=40,
    add=dict(**{k: [ring(p) for p in v] for k, v in shapes.items() if k != 'bunker'}, bunker=[flip(keyhole(p)) for p in shapes['bunker']], sea=[ring(p) for p in pieces(SEA)], straw=[ring(p) for p in STRAW]),
    walled=[ring(p) for p in own['tpc-sawgrass-17', 'water']], bounds=ring(PROPERTY), paths=PATHS, buildings=BUILDINGS, decks=DECKS, trees=TREES,
    level_tees=True, tee_slide=0, teeNames=SETS, opening=12, stimp=12,
    practice=dict(range=dict(tee=flip([land.PRACTICE['range_tee_m']])[0], toward=flip([land.PRACTICE['range_toward_m']])[0], width=60, greens=[pick(-114, 329), pick(-168, 361), pick(-190, 417), pick(-143, 425)]), putting=[pick(-115, 236)], chipping=[pick(-154, 284), pick(-197, 315)]),
    species=woods.SPECIES, treeSets=['trees', 'trees-georgia', 'trees-cypress', 'trees-florida'],
    look=dict(region='woods', forest=True, fescue=True, plants='bluestem', sand='#ece4d2', native=False, reeds=False, birds=True, flag='#f2c81a', stick='#f4efe4', stars=5, farTrees=['loblolly-a', 'hardwood-a', 'elm-b', 'pine-a']),
    credits='See tools/courses/fantasy-parkland.md for the source of every hole. Elevation: USGS 3DEP; North Carolina Emergency Management; Virtual Shizuoka (CC BY 4.0); swisstopo; Environment Agency (OGL v3.0); Geoscience Australia (CC BY 4.0); Mapterhorn, with MDT02 CC-BY 4.0 scne.es (Spain) and Natural Resources Canada (Open Government Licence - Canada). Outlines: © OpenStreetMap contributors (ODbL). The land between the holes, the coast and the mountains are invented.',
)
