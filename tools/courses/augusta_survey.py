"""Works out what fetch_course.py cannot know about Augusta National, and writes tools/courses/augusta-survey.json.

    python tools/courses/augusta_survey.py            # everything
    python tools/courses/augusta_survey.py practice   # only the trees of the practice ground, north of the course

- Trees and azaleas. The pines stand 38 m tall over beds of shrubs, so crowns are split more coarsely than elsewhere and the
  understorey is read from its own height band. Species follow the shape of the crown in the lidar, flown in November 2018.
- Trees that stood where the 2nd, 5th, 11th, 13th and 15th tees have since moved back are cleared from the line of play.
- The two creeks, cut into short level ponds.
- The buildings that src/courses/augusta.ts draws, and footways that only mark where spectators cross.
"""
import importlib.util, json, math, os, sys
from pathlib import Path

import numpy as np, shapely
from pyproj import Transformer
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('augusta', HERE / 'augusta.py'); config = importlib.util.module_from_spec(spec); spec.loader.exec_module(config)
COURSE, HOLES = config.COURSE, config.HOLES
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'augusta'     # filled by a first run of fetch_course.py
EX, (OE, ON) = COURSE['extent'], COURSE['origin']
UTM = Transformer.from_crs(4326, COURSE['epsg'], always_xy=True)
rng = np.random.default_rng(4)
def load(name): return [r for r in np.load(CACHE / f'{name}.npy', allow_pickle=True) if r is not None]
def frame(lonlat): e, n = UTM.transform(*np.array(lonlat)[:, :2].T); return np.c_[e - OE, ON - n]
def polys(rows, *classes):
    out = []
    for r in rows:
        if classes and r['class'] not in classes: continue
        g = shapely.from_wkb(r['geometry'])
        out += [shapely.Polygon(frame(p.exterior.coords), [frame(h.coords) for h in p.interiors]).buffer(0) for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
    return out
def ring(p, places=2): return [[round(x, places), round(z, places)] for x, z in list(p.exterior.coords)[:-1]]
def parts(g): return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']

dem = sorted(CACHE.glob('dem-*.npy'))[-1]; W, S, E, N = map(float, dem.stem[4:].split('-')); D = np.load(dem)
def ground(x, z): return nd.map_coordinates(D, [N - (ON - np.asarray(z, float)) - .5, np.asarray(x, float) + OE - W - .5], order=1, mode='nearest')
BASE = float(ground([0], [-(COURSE['toward'][1] - ON)])[0])

land, water, houses, ways = map(load, ('land', 'water', 'houses', 'ways'))
fairways = polys(land, 'fairway'); union = shapely.union_all
fair, green, sand, tee = (union(polys(land, k)) for k in ('fairway', 'green', 'bunker', 'tee'))
wet = polys(water, 'water'); lakes = union(wet); roofs = union(polys(houses)).buffer(1.5)
grounds = max(polys(land, 'golf_course'), key=lambda p: p.area)
pads = polys(land, 'tee'); greens = polys(land, 'green')
def centre(shapes, at):
    p = next(p for p in shapes if p.contains(shapely.Point(at))); return p.centroid.coords[0]
lines = [[shapely.LineString([t if h.get('pad') else centre(pads, t), *h['line'], centre(greens, h['green'])]) for t in h['tees']] for h in HOLES]
every = union([l for ls in lines for l in ls])

# ---------------------------------------------------------------- canopy
C = .5
P = np.load(sorted(CACHE.glob('cloud-*.npy'))[-1]); X, Z = P[:, 0] - OE, ON - P[:, 1]; ABOVE = P[:, 2] - ground(X, Z)
# The practice ground north of here was added later. It is surveyed and planted apart, so that the course's own trees stay as they were.
NORTH = -490
def crowns(EX):
    """Tree crowns inside a window, and the grids of returns they came from."""
    ok = ~np.isin(P[:, 3], (6, 7, 18)) & (ABOVE < 48) & (X > EX[0]) & (X < EX[1]) & (Z > EX[2]) & (Z < EX[3]); x, z, above = X[ok], Z[ok], ABOVE[ok]
    shape = int((EX[3] - EX[2]) / C) + 1, int((EX[1] - EX[0]) / C) + 1; ij = ((z - EX[2]) / C).astype(int), ((x - EX[0]) / C).astype(int)
    canopy = np.zeros(shape); np.maximum.at(canopy, ij, np.maximum(0, above)); canopy = nd.grey_closing(canopy, size=5)
    smooth = nd.gaussian_filter(canopy, 2.2); peaks = (smooth == nd.maximum_filter(smooth, size=11)) & (smooth > 1.8)
    labels, count = nd.label(peaks); near = nd.distance_transform_edt(labels == 0, return_indices=True, return_distances=False); owner = labels[tuple(near)] * (smooth > 1.2)
    at = np.array(nd.center_of_mass(peaks, labels, range(1, count + 1))); tx, tz = EX[0] + at[:, 1] * C, EX[2] + at[:, 0] * C
    height = nd.maximum(canopy, owner, range(1, count + 1)); radius = np.sqrt(np.minimum(np.bincount(owner.ravel(), minlength=count + 1)[1:] * C * C, 230) / math.pi)
    own = owner[ij]; own = np.where((own > 0) & (np.hypot(x - tx[own - 1], z - tz[own - 1]) < 9), own, 0); top = np.r_[1, height][own]
    def tally(m): return np.bincount(own[m], minlength=count + 1)[1:]
    # Pines are bare below the crown, so few pulses stop between a fifth and half of their height.
    skirt = tally((above > 1.5) & (above > .18 * top) & (above < .45 * top)) / np.maximum(tally(above > 1.5), 1)
    return tx, tz, height, radius, skirt, above, ij, shape
*found, above, ij, shape = crowns((*EX[:2], NORTH, EX[3])); extra = crowns((*EX[:2], EX[2], NORTH))[:5] if EX[2] < NORTH else [np.zeros(0)] * 5

LANE = shapely.LineString([(324, -268), (440, -480)])                            # Magnolia Lane
OAKS = [(256, -187, 15.5, 13.5), (195, -20, 14, 12)]                             # the oak behind the clubhouse and the one between 10 and 18
PINE, YOUNG, MAGNOLIA, HARDWOOD, OAK, DOGWOOD, PINK = range(7)                   # COURSE['species']; magenta and white follow pink
firm = union([green, sand, tee, lakes]).buffer(1.5); inner = fair.buffer(-2); zone = every.buffer(20)
for g in (firm, inner, zone, roofs, grounds): shapely.prepare(g)
trees, cut = [], {}
dice, late = rng, np.random.default_rng(9)
for k, (x_, z_, h, r, low) in enumerate(zip(*(np.concatenate(q) for q in zip(found, extra)))):
    rng = dice if k < len(found[0]) else late
    p = shapely.Point(x_, z_)
    if h < 4 or roofs.contains(p) or firm.contains(p) or inner.contains(p) or any(math.hypot(x_ - a, z_ - b) < c + 4 for a, b, _, c in OAKS): continue
    if zone.contains(p):
        hit = [i for i, ls in enumerate(lines, 1) for l in ls if 3 < l.project(p) < l.length and l.distance(p) < min(16, 6 + .09 * l.project(p)) + r * .35]
        if hit: cut[hit[0]] = cut.get(hit[0], 0) + 1; continue
    if LANE.distance(p) < 17: kind = MAGNOLIA
    elif h < 9: kind = [DOGWOOD, MAGNOLIA, MAGNOLIA, YOUNG][rng.integers(4)] if grounds.contains(p) else HARDWOOD
    elif low < (.36 if h > 22 else .24): kind = PINE if h > 15 else YOUNG
    elif h < 15 and rng.random() < .5: kind = YOUNG
    else: kind = HARDWOOD
    trees.append([round(x_, 1), round(z_, 1), round(h, 1), round(min(r, 8.5), 1), kind])
rng = dice; trees += [[a, b, h, r, OAK] for a, b, h, r in OAKS]
# Lidar flown over bare November woods misses the lower storey behind the 12th green, which photographs show as a solid wall of
# hardwoods and evergreens under the pines. Estimated: filled in here, clear of the chute from the 13th tee.
tee13 = max(q[1] for l in lines[12] for q in l.coords)
spots = [(t[0], t[1]) for t in trees if -245 < t[0] < 90 and t[1] > 700]
for _ in range(9000):
    a, b = rng.uniform(-235, 80), rng.uniform(748, 829); p = shapely.Point(a, b); depth = b - 748
    if min((math.hypot(a - c, b - d) for c, d in spots), default=99) < 4.4 or firm.contains(p) or inner.contains(p): continue
    if any(l.distance(p) < (20 if b < tee13 - 2 else 5) for l in lines[12]): continue
    kind = DOGWOOD if depth < 9 and rng.random() < .3 else [HARDWOOD, HARDWOOD, PINE, MAGNOLIA, YOUNG][rng.integers(5)]
    h = {DOGWOOD: rng.uniform(5, 7.5), HARDWOOD: rng.uniform(12, 22), PINE: rng.uniform(26, 33), MAGNOLIA: rng.uniform(6, 11), YOUNG: rng.uniform(12, 18)}[kind]
    spots.append((a, b)); trees.append([round(a, 1), round(b, 1), round(h, 1), round(min(h * .36, 6), 1), kind])
trees += [[a, b, 7, 3.4, DOGWOOD] for a, b in ((-24, 737), (-108, 741), (-103, 752))]
print('trees', len(trees), np.bincount([t[4] for t in trees]), 'cleared from the line of play, by hole', cut)

# ---------------------------------------------------------------- creeks
TRIBUTARY = [(-274, 404), (-262, 413), (-252, 422), (-246, 433), (-237, 441), (-241, 455), (-236, 465), (-224, 475), (-205, 473), (-198, 478), (-196, 490), (-185, 497), (-165, 498),
             (-150, 503), (-133, 516), (-118, 523), (-109, 530), (-106, 545), (-97, 560), (-90, 568), (-89, 585), (-90, 598), (-82, 608), (-72, 616), (-67, 624)]
RAES = [(-264, 692), (-200, 703), (-150, 707), (-98, 708), (-50, 700), (3, 692), (30, 689), (73, 676), (120, 670), (170, 685), (210, 689), (280, 665), (309, 661)]
def reaches(creek, middle, step):
    """Slices a creek across its middle line into pieces about `step` long."""
    l = shapely.LineString(middle); n = max(1, round(l.length / step)); spots = [l.interpolate((i + .5) / (n * 6), normalized=True) for i in range(n * 6)]
    cells = shapely.voronoi_polygons(shapely.MultiPoint(spots), extend_to=creek.buffer(50)).geoms
    who = {i: next(c for c in cells if c.contains(p)) for i, p in enumerate(spots)}
    return [q for k in range(n) for q in parts(union([who[i] for i in range(k * 6, k * 6 + 6)]).buffer(.15).intersection(creek)) if q.area > 15]
tributary = next(p for p in wet if p.contains(shapely.Point(-150, 503)) or (900 < p.area < 940 and p.centroid.x < -100)); raes = next(p for p in wet if 8000 < p.area < 8200 and p.centroid.y > 600)
creeks = reaches(tributary.buffer(.35), TRIBUTARY, 21) + reaches(raes, RAES, 80)
# The mapped creeks are dropped by a point inside each: one on the bank, nicked out of the pieces so that it takes none of them along.
creek_spots = [q.exterior.interpolate(.3, normalized=True).buffer(.2).intersection(q).representative_point() for q in (tributary, raes)]
creeks = [max(parts(q.difference(shapely.union_all(creek_spots).buffer(.5))), key=lambda p: p.area) for q in creeks]
print('creek pieces', len(creeks))

# ---------------------------------------------------------------- azaleas
low = (above > .5) & (above < 3); hits, all_ = np.zeros(shape), np.zeros(shape); np.add.at(hits, (ij[0][low], ij[1][low]), 1); low = above < 3.5; np.add.at(all_, (ij[0][low], ij[1][low]), 1)
a, b = nd.gaussian_filter(hits, 1.6), nd.gaussian_filter(all_, 1.6); shrubby = np.where(b > .05, a / np.maximum(b, .05), 0)
tarmac = [shapely.LineString(frame(shapely.from_wkb(r['geometry']).coords)).buffer(3.4) for r in ways if r['subtype'] == 'road' and shapely.from_wkb(r['geometry']).geom_type == 'LineString']
bare = union([fair, green, sand, tee]).buffer(2.4).union(lakes.buffer(1)).union(roofs).union(union(tarmac)).union(every.buffer(9))
beds = every.buffer(62).union(shapely.Point(300, -190).buffer(110)).intersection(grounds.union(shapely.box(-110, 680, 60, 770))).difference(bare)
shapely.prepare(bare); shapely.prepare(beds)
azaleas, taken = [], {}
def colour(x, z): return PINK + int((math.sin(x * .061 + 1) + math.sin(z * .083 - x * .02) + math.sin((x + z) * .031)) * 1.7 + .4 * rng.normal() + 30) % 3  # planted in drifts of one colour
def plant(x, z, h, gap=1.9):
    k = int(x // 2), int(z // 2)
    if any(math.hypot(x - a, z - b) < gap for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in taken.get((k[0] + i, k[1] + j), [])) or bare.contains(shapely.Point(x, z)): return
    taken.setdefault(k, []).append((x, z)); azaleas.append([round(x, 1), round(z, 1), round(h, 1), round(h * .72, 1), colour(x, z)])
# Estimated: the bank across the creek on 13, and the beds behind the 12th green.
bank = shapely.LineString(TRIBUTARY[7:-2])
for off in (5, 7.2, 9.5, 12, 14.5):
    for s in (1, -1):
        l = bank.offset_curve(off * s)
        for d in np.arange(0, l.length, 2.1):
            p = l.interpolate(d)
            if p.distance(fair) > off + 2: plant(p.x + rng.normal(0, .5), p.y + rng.normal(0, .5), rng.uniform(1.5, 2.6))
for px in np.arange(-74, -8, 1.7):
    for d in (0, 2.2, 4.4, 6.6): plant(px + rng.normal(0, .4), 738 + d + rng.normal(0, .4) + (px + 40) ** 2 * .002, rng.uniform(1.6, 2.8))
# Seen in photographs: thick banks of azaleas on both sides of the grass chute from the 13th tee, running down to the creek.
chute = lines[12][0]
for off in (10, 11.8, 13.6, 15.4, 17.2):
    for s in (1, -1):
        l = chute.offset_curve(off * s)
        for d in np.arange(0, 78, 1.8):
            p = l.interpolate(d) if l.interpolate(0).y > l.interpolate(5).y else l.interpolate(l.length - d)
            plant(p.x + rng.normal(0, .3), p.y + rng.normal(0, .3), rng.uniform(1.3, 2.0), 1.6)
rows, cols = np.nonzero(shrubby > .32); sx, sz = EX[0] + cols * C, NORTH + rows * C; good = np.flatnonzero(shapely.contains_xy(beds, sx, sz))
for i in rng.permutation(good)[:14000]:
    if len(azaleas) >= 2600: break
    plant(sx[i], sz[i], rng.uniform(1.2, 2.5), 2.3)
print('azaleas', len(azaleas))

# ---------------------------------------------------------------- buildings, paths, bridges
# Everything drawn by src/courses/augusta.ts keeps its mapped walls but is not drawn twice.
DRAWN = [(300, -200), (384.5, -170), (350, -118), (217.5, -243), (197, -260), (363.5, -65.5), (298.3, -65.7), (292.6, -32.8), (295, -3), (364.5, -28.5), (363.8, -.8), (328, 12.7), (309.5, 185.9), (307, 150.8), (323.7, 122.8)]
hidden, gone = [], []
for spot in DRAWN:
    p = min(polys(houses), key=lambda p: p.distance(shapely.Point(spot))); gone.append(list(p.representative_point().coords[0]))
    hidden.append(dict(outline=ring(p.simplify(.2)), base=round(float(np.median(ground(*np.array(p.exterior.coords).T))) - BASE, 2), eaves=6.8 if p.area > 3000 else 3.6, ridge=7.5 if p.area > 3000 else 6.5, roof='flat', kind='clubhouse', hidden=True))
# Estimated: the club paints its huts and stores along the holes green, so those keep the footprints and heights
# fetch_course.py measured, up to one storey where a crown leans over the roof, and change colour.
play_lines = shapely.union_all([l for tees in lines for l in tees])
for b in json.loads((HERE.parent.parent / 'public/assets/augusta.json').read_text())['buildings']:
    p = shapely.Polygon(b['outline'])
    if b.get('hidden') or p.distance(play_lines) > 110 or p.area > 2600: continue
    gone.append([round(v, 2) for v in p.representative_point().coords[0]]); hidden.append({**b, 'eaves': round(min(b['eaves'], 4.6), 2), 'ridge': round(min(b['eaves'], 4.6) + min(b['ridge'] - b['eaves'], 3.2), 2), 'kind': 'shed', 'wall': '#2b3b2e', 'roofColour': '#474b45', 'trim': '#8d9484'})
# The main scoreboard is wide enough to need walls: 20 m by half a metre, facing a bearing of 130.
board = shapely.affinity.rotate(shapely.box(135, -264.05, 155, -263.55), -(180 - 130), origin=(145, -264))
hidden.append(dict(outline=ring(board), base=round(float(np.median(ground(*np.array(board.exterior.coords).T))) - BASE, 2), eaves=4.6, ridge=4.6, roof='flat', kind='shed', hidden=True))
walks = []
for r in ways:
    g = shapely.from_wkb(r['geometry'])
    if r['class'] not in ('path', 'footway', 'cycleway', 'track') or g.geom_type != 'LineString': continue
    l = shapely.LineString(frame(g.coords))
    if l.intersects(every.buffer(75)) and l.distance(shapely.Point(330, -190)) > 95: walks.append([round(v, 2) for v in l.interpolate(.5, normalized=True).coords[0]])
decks = []
for b in config.BRIDGES:
    d = np.array([math.cos(math.radians(b['dir'])), -math.sin(math.radians(b['dir']))]); half = b['length'] / 2; t = np.linspace(-1, 1, 9)
    at = np.array([b['x'], -b['n']]) + np.outer(t * half, d); ends = ground(*(np.array([b['x'], -b['n']]) + np.outer([-half, half], d)).T) - BASE + .05
    decks.append(dict(line=[[round(v, 2) for v in p] for p in at], width=b['width'], top=[round(float(ends.mean() + (ends[1] - ends[0]) / 2 * s + b['rise'] * (1 - s * s)), 3) for s in t], thick=.45, kind='stone', hidden=True, rail=b['kerb']))
# Crowns meet over Magnolia Lane, so lidar puts some of its trees on the road: they are stood at its edge.
road = [np.array(a['line'], float) for a in COURSE['paths']][0]
for t in trees:
    if t[4] != MAGNOLIA: continue
    q = np.array(t[:2]); lane_ = shapely.LineString(road); near = np.array(lane_.interpolate(lane_.project(shapely.Point(q))).coords[0]); off = q - near; d = np.hypot(*off)
    if 0 < d < 4.4: t[0], t[1] = (round(float(v), 1) for v in near + off / d * 4.4)
planted = trees + azaleas
if 'practice' in sys.argv:  # keep the course as it was planted, and only replace what grows on the practice ground
    planted = [q for q in json.loads((HERE / 'augusta-survey.json').read_text())['trees'] if q[1] >= NORTH] + [q for q in planted if q[1] < NORTH]
out = dict(trees=planted, creeks=[ring(q) for q in creeks], creek_spots=[list(q.coords[0]) for q in creek_spots], buildings=hidden, gone=gone, walks=walks, decks=decks)
(HERE / 'augusta-survey.json').write_text(json.dumps(out, separators=(',', ':')))
print({k: len(v) for k, v in out.items()})
