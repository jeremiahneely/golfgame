"""The ground of Greatest Hits: Links, eighteen real holes from sixteen surveys, set down on one invented headland.

Every hole keeps the ground it has in life, turned and moved but never stretched. What lies between the holes is invented: a base that
runs smoothly from one hole's edge to the next, with the relief of the nearest survey fading out over it and dunes laid on top.

The surveys, outlines and routing were staged on a branch of this repository; `staged` reads them from the commit named below, so they
need not be shipped with the game. fantasy-links.md says where each comes from and what is guessed.

Frame: metres, x to the right on the routing map and z down it, the game's own frame. Height 0 is the sea of the staging notes; the water
stands at SEA. Everything works on 1 m cells over BOX, rows running from the top of the map to the bottom.
"""
import base64, functools, io, json, math, os, subprocess, urllib.request, zipfile
from pathlib import Path

import numpy as np, shapely, shapely.affinity
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]
STAGED = '581a37f'  # the last commit of the branch staging/fantasy-composite-surveys
FOLDER = 'tools/courses/fantasy-staging'
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'fantasy-links'; CACHE.mkdir(parents=True, exist_ok=True)
E0, N0 = 435000, 5985000  # UTM zone 26: open Atlantic at 54 N, 28 W, where no map has a house or a road to put in the way
EXTENT = (-1225, 1410, -700, 732)  # x and z; past it there is only sea
BOX = (E0 - 1320, N0 - 795, E0 + 1440, N0 + 765)
SHAPE = (BOX[3] - BOX[1], BOX[2] - BOX[0])
SEA = .3
AT = from_origin(BOX[0] - E0, BOX[3] - N0, 1, 1)  # in x and -z

# How far each hole was raised or lowered as a whole, in metres, to bring sixteen datums to one sea and to make the walks between
# neighbours possible. Only Cape Kidnappers moves far: its green stands 145 m over the Pacific and 48 m over this sea.
LIFT = {'machrihanish-01': 0, 'lahinch-04': 0, 'royal-dornoch-14': 30, 'cape-kidnappers-15': -97, 'royal-troon-08': 14, 'royal-county-down-09': 5, 'ballybunion-11': 0,
        'pebble-beach-07': -1.1, 'pebble-beach-08': -1.1, 'carnoustie-06': 0, 'cabot-cliffs-16': .8, 'cypress-point-16': -1.0, 'carnoustie-18': 0, 'royal-portrush-16': 0,
        'turnberry-10': 0, 'north-berwick-13': -.9, 'st-andrews-17': 0, 'pebble-beach-18': -1.1}
PARKLAND = ('pebble-beach-07', 'pebble-beach-08', 'pebble-beach-18', 'cypress-point-16')
# Shores that are sand and shingle; the rest of the coast is rock.
SANDY = ('machrihanish-01', 'lahinch-04', 'ballybunion-11', 'north-berwick-13')


@functools.lru_cache(None)
def staged(name):
    f = CACHE / 'staged' / name
    if not f.exists():
        f.parent.mkdir(exist_ok=True); path = f'{FOLDER}/{name}'
        got = subprocess.run(['git', '-C', str(ROOT), 'show', f'{STAGED}:{path}'], capture_output=True)
        f.write_bytes(got.stdout if got.returncode == 0 else urllib.request.urlopen(f'https://raw.githubusercontent.com/jeremiahneely/golfgame/{STAGED}/{path}', timeout=120).read())
    return f.read_bytes()
def table(name): return json.loads(staged(name))
def member(archive, name): return zipfile.ZipFile(io.BytesIO(staged(archive))).read(name)

ROUTE = table('links-routing.json')
HOLES = {h['id']: h for h in ROUTE['holes']}
SOURCE = {h['id']: h for h in table('source-holes.json')['holes'] if h['id'] in HOLES}
def shaped(g): return shapely.from_geojson(json.dumps(g))


class Hole:
    """One real hole, and the way from its own survey to the headland. Points come in rows; `y` runs up the map, against z."""
    def __init__(self, id):
        s, r = SOURCE[id], HOLES[id]; self.id, self.s, self.r = id, s, r; g = s['source_grid']; self.cell = g['cell_m']; self.x0, self.y0 = g['x0'], g['y0']
        self.L, self.o, self.Q, self.t = (np.array(v, float) for v in (s['local_R'], s['local_origin'], r['rotation'], r['translation_m']))
        self.dem = np.load(io.BytesIO(member('links-survey-terrain.zip', s['terrain_member'])))['dem'].astype(np.float32) + LIFT[id]
        self.envelope = shaped(r['envelope']); self.ocean = shaped(r['source_ocean']) if r.get('source_ocean') else shapely.Polygon()
    def place(self, p): return np.asarray(p, float) @ self.Q.T + self.t  # from the hole's own frame: tee at 0, 0 and the green up y
    def bring(self, p): return self.place((np.asarray(p, float) - self.o) @ self.L.T)  # from its survey
    def back(self, p): return ((np.asarray(p, float) - self.t) @ self.Q) @ self.L + self.o  # to its survey
    def sample(self, x, y, a=None, order=1):
        p = self.back(np.c_[np.ravel(x), np.ravel(y)])
        return nd.map_coordinates(self.dem if a is None else a, [(self.y0 - p[:, 1]) / self.cell, (p[:, 0] - self.x0) / self.cell], order=order, cval=np.nan).reshape(np.shape(x))
    def features(self, kind):
        """This hole's own outlines of one kind, by their number in the staged list. Those of its neighbours in life are left out."""
        return {i: shapely.Polygon(self.place(f['coords'])).buffer(0) for i, f in enumerate(self.s['features']) if f['kind'] == kind and not f.get('context') and len(f['coords']) > 2}
    def outline(self, i): return shapely.Polygon(self.place(self.s['features'][i]['coords'])).buffer(0)

@functools.lru_cache(None)
def holes(): return {id: Hole(id) for id in HOLES}


# ---------------------------------------------------------------- the two practice grounds, from Bandon
class Range:
    """The Bandon Dunes practice centre: its range, tees and the Big Putt, from Oregon's own 1 m survey."""
    lift = 3.0
    def __init__(self):
        import rasterio
        p = ROUTE['practice_facility']; self.Q, self.t, self.a = (np.array(p[k], float) for k in ('rotation', 'translation_m', 'source_anchor_e_n_m')); self.p = p; self.envelope = shaped(p['reservation'])
        with rasterio.open(io.BytesIO(member('practice-terrain.zip', 'bandon-practice-terrain.tif'))) as d: a = d.read(1).astype(np.float32); self.T = ~d.transform; self.dem = np.where(a < -100, np.nan, a) + self.lift
    def place(self, p): return np.asarray(p, float) @ self.Q.T + self.t
    def sample(self, x, y):
        q = (np.c_[np.ravel(x), np.ravel(y)] - self.t) @ self.Q + self.a; c, r = self.T * (q[:, 0], q[:, 1]); return nd.map_coordinates(self.dem, [r - .5, c - .5], order=1, cval=np.nan).reshape(np.shape(x))
    def features(self, kind): return [(f.get('name'), shapely.Polygon(self.place(f['coords'])).buffer(0)) for f in self.p['source_features'] if f['kind'] == kind]
class Punchbowl:
    """The putting course beside the clubhouse, from the 1 m survey already in the game."""
    lift = -20.0
    def __init__(self):
        p = ROUTE['putting_facility']; self.Q, self.t, self.a = (np.array(p[k], float) for k in ('rotation', 'translation_m', 'source_anchor_x_neg_z_m')); self.a += p['source_origin_e_n_m']; self.p = p; self.envelope = shaped(p['reservation'])
        z = np.load(io.BytesIO(member('practice-terrain.zip', 'punchbowl-dem.npz')), allow_pickle=True); self.z = z; self.dem = z['dem'].astype(np.float32); self.x0, self.y0, self.cell = float(z['x0']), float(z['y0']), float(z['cell_m'])
    def place(self, p): return np.asarray(p, float) @ self.Q.T + self.t
    def sample(self, x, y):
        q = (np.c_[np.ravel(x), np.ravel(y)] - self.t) @ self.Q + self.a; return nd.map_coordinates(self.dem, [(self.y0 - q[:, 1]) / self.cell, (q[:, 0] - self.x0) / self.cell], order=1, cval=np.nan).reshape(np.shape(x)) + self.lift
    def features(self, kind): return [(None, shapely.Polygon(self.place(f['coords'])).buffer(0)) for f in self.p['source_features'] if f['kind'] == kind]


# ---------------------------------------------------------------- one ground
def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
XS, YS = np.meshgrid(np.arange(SHAPE[1]) + BOX[0] - E0 + .5, BOX[3] - N0 - np.arange(SHAPE[0]) - .5)  # x and -z of every cell
def drawn(*g): return rasterize([(p, 1) for p in g if not p.is_empty], SHAPE, transform=AT, dtype='uint8').astype(bool)
def far(m): return nd.distance_transform_edt(~m)
def noise(size, seed, turn=0., stretch=1.):
    """Smooth random relief about `size` metres across, between -1 and 1 or so, drawn out along a bearing."""
    c, s = math.cos(turn), math.sin(turn); u, v = (XS * c + YS * s) / (size * stretch), (-XS * s + YS * c) / size; g = np.random.default_rng(seed).standard_normal((97, 97)).astype(np.float32)
    return nd.map_coordinates(g, [np.mod(v, 97), np.mod(u, 97)], order=3, mode='grid-wrap').astype(np.float32)

def fill(z, known, step=6, rounds=900):
    """The smoothest surface through the known cells: heat spreading between them, on a coarse grid and then once more on a finer one."""
    out = None
    for s in (24, step):
        r, c = SHAPE[0] // s, SHAPE[1] // s; k = known[:r * s, :c * s].reshape(r, s, c, s).astype(np.float32); n = k.sum((1, 3)); v = (np.where(known, z, 0)[:r * s, :c * s].reshape(r, s, c, s)).sum((1, 3)) / np.maximum(n, 1); fixed = n > 0
        if out is None: i = nd.distance_transform_edt(~fixed, return_indices=True)[1]; a = v[tuple(i)]
        else: a = nd.zoom(out, (r / out.shape[0], c / out.shape[1]), order=1); a = np.where(fixed, v, a)
        for _ in range(rounds): b = nd.uniform_filter(a, 3, mode='nearest'); a = np.where(fixed, v, b)
        out = a
    y, x = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32); return nd.map_coordinates(nd.gaussian_filter(out, .8), [(y + .5) / step - .5, (x + .5) / step - .5], order=1, mode='nearest')

@functools.lru_cache(None)
def point():
    """The rocks under Turnberry's lighthouse and castle, which stand beyond the drafted envelope of their hole but inside its survey."""
    return shapely.Polygon(holes()['turnberry-10'].place(shapely.Point(-122, 42).buffer(52).exterior.coords)).union(shapely.Polygon(holes()['turnberry-10'].place([(-122, 0), (-40, 0), (-40, 90), (-122, 90)])))
def bailout():
    """The rest of the 16th fairway at Cypress Point, which runs on to the left of the drafted envelope."""
    return shapely.Polygon(holes()['cypress-point-16'].place([(-60, 88), (-90, 90), (-104, 100), (-118, 128), (-126, 150), (-126, 200), (-100, 206), (-50, 204), (-50, 100)])).buffer(8)
ISLE = shapely.affinity.rotate(shapely.affinity.scale(shapely.Point(959, 389).buffer(1, 48), 112, 92), 28)  # where the Slieve Donard stands, the 6th's line past its green
@functools.lru_cache(None)
def dry():
    """The headland, on every cell. The staged outline reaches 400 m further east round a second driving range that is not used; it ends at
    the first. Its straight stretches between the holes were only sketched, so coves and points are worked into them; beside a surveyed
    hole the shore is where that hole's own survey has it."""
    g = drawn(shaped(ROUTE['proposed_land_outline'])) & (XS < EAST + 16 * np.sin(YS / 71) + 9 * np.sin(YS / 29 + 1)); D = near()[1]; d = np.minimum.reduce(list(D.values()))
    out = far(g) - far(~g); m = out + (26 * noise(95, 11) + 11 * noise(34, 12) + 5 * noise(13, 13) + 6) * smooth((d - 8) / 60) < 0
    z = holes()['turnberry-10'].sample(XS, YS); m |= drawn(point()) & (np.nan_to_num(z) > 1.7)
    for k, h in holes().items():  # these surveys are level where they found water, and in the coves that is well inside the mapped coast
        if k in ('cabot-cliffs-16', *PARKLAND): m &= ~(drawn(h.envelope) & nd.binary_opening(np.nan_to_num(h.sample(XS, YS), nan=9) < SEA, iterations=2))
    label, _ = nd.label(m); m = nd.binary_fill_holes(label == np.bincount(label[m]).argmax())
    return m | (far(drawn(ISLE)) - far(~drawn(ISLE)) + 9 * noise(34, 12) + 4 * noise(13, 13) < 0)
EAST = 1382
@functools.lru_cache(None)
def near():
    """For every cell, how far it is from each surveyed piece: (names, distances)."""
    P = {**holes(), 'range': Range(), 'punchbowl': Punchbowl()}; P['turnberry-10'].envelope = P['turnberry-10'].envelope.union(point()).buffer(12).buffer(-12); P['cypress-point-16'].envelope = P['cypress-point-16'].envelope.union(bailout()).buffer(8).buffer(-8)
    P['range'].envelope = P['range'].envelope.intersection(shapely.box(-2000, -900, EAST - 28, 900)); return P, {k: far(drawn(h.envelope)).astype(np.float32) for k, h in P.items()}

REACH = 70  # metres over which a hole's own ground gives way to invented ground
@functools.lru_cache(None)
def raw():
    P, D = near(); land = dry(); known = np.zeros(SHAPE, np.float32); inside = np.zeros(SHAPE, bool)
    for k, h in P.items():
        m = (D[k] == 0) & ~inside; known[m] = h.sample(XS[m], YS[m]); inside |= m
    inside &= np.isfinite(known) & land; sea = far(land); shore = far(~land)
    sandy = sands()
    # The invented coast stands low behind the sands and higher behind the rocks, and never at the very edge of a surveyed hole.
    rim = land & (shore < 14) & (shore > 6) & (far(inside) > 60); z = np.where(inside, known, 0); z[rim] = np.where(sandy, 4.5, 8 + 3 * noise(160, 5))[rim]
    pad = drawn(CLUBHOUSE.buffer(14)); z[pad & ~inside] = PAD; crown = drawn(ISLE.buffer(-20)); z[crown] = 9
    base = fill(z, inside | rim | pad | crown)
    # Each hole's ground carries on past its edge and fades; where two are near each other each gives way before the other begins.
    d0 = np.minimum.reduce(list(D.values())); a = np.zeros(SHAPE, np.float32); w = np.zeros(SHAPE, np.float32)
    for k, h in P.items():
        m = (D[k] > 0) & (D[k] < REACH) & land & ~inside
        if not m.any(): continue
        other = np.minimum.reduce([D[j][m] for j in D if j != k]); d = D[k][m]; f = (1 - smooth(d / REACH)) * smooth(other / (d + other + 1e-6)); v = h.sample(XS[m], YS[m]) - base[m]; ok = np.isfinite(v); v = np.where(ok, 7 * np.tanh(np.nan_to_num(v) / 7), 0)
        a[m] += f * v; w[m] += f
    g = base + a
    # Dunes where nothing was surveyed: ridges along the shore wind, hollows between, none by the clubhouse.
    free = smooth(d0 / 55) * smooth((shore - 4) / 30) * smooth((far(pad) - 5) / 60) * ~drawn(ISLE); ridge = 1 - np.abs(noise(46, 1, .6, 2.2)) * 1.3
    g = g + free * (2.6 * ridge * (0.55 + .45 * noise(170, 2)) + .8 * noise(17, 3, .6, 1.5) + .25 * noise(7, 4))
    g[crown] = 9
    g = np.where(inside, known, np.maximum(g, 1.6)); g = np.maximum(g, SEA + .25)
    bed = np.where(sandy, np.minimum(.12 + sea * .035, 5), np.minimum(.4 + sea * .28, 9)); g = np.where(land, g, SEA - bed)
    return g.astype(np.float32)
_built = []
def ground(): return _built[-1] if _built else raw()
def build(g):
    """Takes the ground with the tracks, the burn and the pads worked into it. All that asks after it gets this."""
    _built.append(g.astype(np.float32)); slopes.cache_clear(); strand.cache_clear()
@functools.lru_cache(None)
def sands():
    """Where the shore is sand: nearer a sandy hole than a rocky one, for as far as that hole is the nearest."""
    P, D = near(); own = [k for k in D if k in HOLES and not HOLES[k]['source_ocean'] is None and (holes()[k].ocean.area > 0 or k in SANDY + ('turnberry-10',))]
    return np.array([k in SANDY for k in own])[np.argmin(np.stack([D[k] for k in own]), 0)]
CLUBHOUSE = shapely.affinity.rotate(shapely.box(81.6 - 27, -71.5 - 20, 81.6 + 27, -71.5 + 20), 15); PAD = 9.0


# ---------------------------------------------------------------- the courses in the game that these holes were taken from
# Eight holes come from courses that are already here, whose thickets, long grass, trees and shore were read from photographs and lidar.
KIN = {'cape-kidnappers-15': 'cape-kidnappers', 'royal-county-down-09': 'royal-county-down', 'royal-portrush-16': 'royal-portrush', 'st-andrews-17': 'st-andrews',
       **{k: 'pebble-beach' for k in ('pebble-beach-07', 'pebble-beach-08', 'pebble-beach-18')}}
@functools.lru_cache(None)
def kin(course):
    d = json.loads((ROOT / f'public/assets/{course}.json').read_text()); b = base64.b64decode((ROOT / f'public/assets/{course}.b64.txt').read_text()); g, h, c, p = d['grid'], d['horizon'], d['cover'], d.get('prairie')
    if p: n = p['nx'] * p['nz']; at = 2 * g['nx'] * g['nz'] + 2 * h['rings'] * h['spokes'] + c['nx'] * c['nz']; d['deep'] = np.frombuffer(b, np.uint8, n, at).reshape(p['nz'], p['nx']) * np.float32(p['scale'])
    return d
def own(hole, p):
    """Points of a course in the game, x and z, as x and -z here."""
    p = np.asarray(p, float).reshape(-1, 2); return hole.bring(np.c_[p[:, 0], -p[:, 1]])
def theirs(id, kind):
    """Trees or shrubs of the course a hole came from that stand on that hole: x, z and the rest as they were."""
    h = holes()[id]; rows = kin(KIN[id]).get(kind) or []
    if not rows: return []
    q = own(h, [r[:2] for r in rows]); m = shapely.contains_xy(h.envelope.buffer(4), q[:, 0], q[:, 1]); return [[round(float(a), 1), round(float(-b), 1), *r[2:5]] for (a, b), r, k in zip(q, rows, m) if k]
def their_grass(id):
    h = holes()[id]; d = kin(KIN[id])
    if 'deep' not in d: return None
    m = shapely.prepared.prep(h.envelope) and drawn(h.envelope); q = h.back(np.c_[XS[m], YS[m]]); p = d['prairie']; out = np.full(SHAPE, np.nan, np.float32)
    out[m] = nd.map_coordinates(d['deep'], [(-q[:, 1] - p['z']) / p['cell'], (q[:, 0] - p['x']) / p['cell']], order=1, mode='nearest'); return out


# ---------------------------------------------------------------- the shore
def whole(p):
    """A polygon cut through its holes until no piece has one, since a ring in the course file cannot say that its middle is left out."""
    if p.geom_type != 'Polygon': return [r for q in getattr(p, 'geoms', []) for r in whole(q)]
    if not p.interiors: return [p]
    c = shapely.Polygon(max(p.interiors, key=lambda r: shapely.Polygon(r).area)).centroid.x; return whole(p.intersection(shapely.box(-1e5, -1e5, c, 1e5))) + whole(p.intersection(shapely.box(c, -1e5, 1e5, 1e5)))
def outlines(m, area=12, slack=.7):
    """Edges of a mask, as rings of x and z without holes."""
    out = []
    for g, _ in shapes(m.astype(np.uint8), mask=m, transform=AT):
        p = shapely.geometry.shape(g).buffer(0).simplify(slack)
        for q in whole(p):
            if q.area >= area: out.append([(round(x, 1), round(-y, 1)) for x, y in list(q.exterior.coords)[:-1]])
    return out
def sea():
    """The ocean inside the detailed ground, cut down the middle of the headland so that no piece runs right round it."""
    p = shapely.union_all([shapely.geometry.shape(g).buffer(0) for g, _ in shapes((~dry()).astype(np.uint8), mask=~dry(), transform=AT)]).simplify(.8).intersection(shapely.box(EXTENT[0] - 5, -EXTENT[3] - 5, EXTENT[1] + 5, -EXTENT[2] + 5)); out = []
    for a, b in ((-2000, 0), (0, ISLE.centroid.x), (ISLE.centroid.x, 2000)):
        q = p.intersection(shapely.box(a, -2000, b, 2000)); out += [r for r in getattr(q, 'geoms', [q]) if r.geom_type == 'Polygon' and r.area > 20]
    assert not any(r.interiors for r in out), 'an island'
    return [[(round(x, 1), round(-y, 1)) for x, y in list(r.exterior.coords)[:-1]] for r in out]
@functools.lru_cache(None)
def strand(play):
    """What is bare by the sea: (sand, rock). Sand lies low and flat before the dunes; rock is what is too steep for grass or washed by the waves."""
    g, land = ground(), dry(); gy, gx = np.gradient(nd.gaussian_filter(g, .7)); steep = np.hypot(gx, gy); by = far(~land); clear = far(drawn(*play)); sandy = sands(); free = land & (clear > 2.5)
    sand = free & sandy & (by < 48) & (g < 2.6 + .4 * noise(23, 21)) & (steep < .3); sand |= free & sandy & (by < 5); sand |= free & (g < 2.2) & (steep < .16) & (by < 40)
    rock = free & ~sand & ~sandy & (((by < 60) & (steep > .62)) | ((by < 30) & (g < SEA + 2.3)) | (by < 3)); rock |= free & ~sand & (steep > 1.05) & (by < 130)
    tidy = lambda m: nd.binary_opening(nd.binary_closing(m, iterations=2), iterations=1) & free
    sand = tidy(sand); label, _ = nd.label(sand); sand &= np.bincount(label.ravel())[label] > 120; rock = tidy(rock) & ~sand; label, _ = nd.label(rock); rock &= np.bincount(label.ravel())[label] > 25; return sand, rock


# ---------------------------------------------------------------- what grows
GORSE, MARRAM = 1.12, .8
def grow(play, hard, lawns, lines, sand):
    """Depth of the long grass on every cell, and gorse as x, z and radius. The eight holes from the game keep theirs; the rest is planted as links are:
    tawny fescue off the fairways, marram on the crests along the shore, and gorse in banks well away from the line of play."""
    g, land = ground(), dry(); clear, by = far(play), far(~land); drift, fine, broad = noise(9, 31), noise(2.6, 32), noise(60, 33); hump = np.clip((g - nd.gaussian_filter(g, 9)) / .8, -.6, 1.6)
    fescue = np.clip(.36 + .16 * hump + .13 * drift + .06 * fine, .14, .7); crest = nd.gaussian_filter(np.clip((g - nd.gaussian_filter(g, 22)) / 2.4, 0, 1), 3)
    share = np.clip(np.maximum(crest * 1.1 - .2, np.where(sands(), np.clip((95 - by) / 60, 0, 1), 0)), 0, 1); deep = fescue * (1 - share) + np.maximum(MARRAM * np.clip(.62 + .2 * hump + .25 * drift, .28, 1), fescue) * share
    deep *= np.clip((clear - 3) / 5, 0, 1); deep = np.minimum(deep, .18 + .7 * np.clip((clear - 6) / 9, 0, 1))
    borrowed = np.zeros(SHAPE, bool); spots = []
    for id in KIN:
        spots += [(x, z, r) for x, z, r, *_ in theirs(id, 'shrubs')]; own_ = their_grass(id)
        if own_ is not None: m = np.isfinite(own_); deep[m] = own_[m]; borrowed |= m
    gy, gx = np.gradient(nd.gaussian_filter(g, 3)); bank = np.hypot(gx, gy)
    bush = land & ~borrowed & ~hard & ~lawns & (clear > 17) & (by > 16) & (far(lines) > 24) & (broad + .55 * drift + 1.1 * np.clip(bank - .2, 0, .5) > .92) & (far(sand) > 14) & (far(hard) > 5)
    bush = nd.binary_opening(nd.binary_closing(bush), iterations=2); deep = np.where(lawns & ~borrowed, np.where(clear > 16, np.minimum(deep, .3), 0), deep); deep[bush] = GORSE; deep[hard | ~land | sand] = 0
    inner = nd.distance_transform_edt(bush); tall = np.where(bush, np.clip(1.5 + .45 * noise(4, 35), 1, 2.4), 0); taken = np.zeros(SHAPE, bool); rng = np.random.default_rng(1851)
    for k in np.argsort(-tall, axis=None)[:int(bush.sum())]:
        r, c = divmod(int(k), SHAPE[1])
        if taken[r, c]: continue
        inside = inner[r, c] >= 4; wide = max(.8, float(tall[r, c]) * .74); q = int(np.ceil(wide * (2.9 if inside else 1.8))); taken[max(0, r - q):r + q + 1, max(0, c - q):c + q + 1] = True
        spots.append((round(float(XS[r, c]) + rng.uniform(-.5, .5), 1), round(-float(YS[r, c]) + rng.uniform(-.5, .5), 1), round(wide * (1.5 if inside else 1), 2)))
    print('gorse', len(spots), 'planted share', round(float(bush.sum() / land.sum()), 3)); return nd.gaussian_filter(deep, .6).astype(np.float32), spots


# ---------------------------------------------------------------- tracks
STEP = 3
@functools.lru_cache(None)
def slopes(): z = ground()[STEP // 2::STEP, STEP // 2::STEP]; return nd.gaussian_filter(z, 1.0)
def track(cost, a, b):
    """The easiest way from a to b, x and -z, for a cart: `cost` a metre on every third cell, and more the steeper it climbs."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    z = slopes(); r, c = z.shape; cell = lambda p: (int((BOX[3] - N0 - p[1]) // STEP), int((p[0] - BOX[0] + E0) // STEP)); (r0, c0), (r1, c1) = cell(a), cell(b)
    R0, R1, C0, C1 = max(0, min(r0, r1) - 50), min(r, max(r0, r1) + 51), max(0, min(c0, c1) - 50), min(c, max(c0, c1) + 51); z, k = z[R0:R1, C0:C1], cost[R0:R1, C0:C1]; h, w = z.shape; at = np.arange(h * w).reshape(h, w); rows, cols, val = [], [], []
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1)):
        s = (slice(0, h - dr), slice(max(0, -dc), w - max(0, dc))); t = (slice(dr, h), slice(max(0, dc), w - max(0, -dc))); d = math.hypot(dr, dc) * STEP; climb = np.abs(z[t] - z[s]) / d; v = d * (k[s] + k[t]) / 2 * (1 + (climb / .09) ** 2 + 60 * np.clip(climb - .2, 0, 1))
        rows += [at[s].ravel(), at[t].ravel()]; cols += [at[t].ravel(), at[s].ravel()]; val += [v.ravel(), v.ravel()]
    n = h * w; start, end = (r0 - R0) * w + c0 - C0, (r1 - R0) * w + c1 - C0; d, back = dijkstra(coo_matrix((np.concatenate(val), (np.concatenate(rows), np.concatenate(cols))), (n, n)).tocsr(), indices=start, return_predecessors=True); way = [end]
    while way[-1] != start: way.append(back[way[-1]])
    q = np.array([[(v % w + C0 + .5) * STEP + BOX[0] - E0, BOX[3] - N0 - (v // w + R0 + .5) * STEP] for v in way[::-1]], float); q[0], q[-1] = a, b
    line = shapely.LineString(q).simplify(1.6); q = np.array(line.coords)
    for _ in range(2): m = np.r_[q[:1], np.stack([q[:-1] * .75 + q[1:] * .25, q[:-1] * .25 + q[1:] * .75], 1).reshape(-1, 2), q[-1:]]; q = m
    return shapely.LineString(q).simplify(.25)
def bench(g, line, wide=1.6, ease=5.0, keep=None):
    """Cuts a track into the ground: level across, evened out along its length, and eased into the slope on either side."""
    n = max(2, int(line.length)); q = np.array([line.interpolate(t, True).coords[0] for t in np.linspace(0, 1, n)]); h = nd.map_coordinates(g, [BOX[3] - N0 - q[:, 1] - .5, q[:, 0] - BOX[0] + E0 - .5], order=1); h = nd.gaussian_filter1d(h, 7, mode='nearest')
    x0, y0, x1, y1 = line.buffer(wide + ease + 2).bounds; r = slice(max(0, int(BOX[3] - N0 - y1)), int(BOX[3] - N0 - y0) + 1); c = slice(max(0, int(x0 - BOX[0] + E0)), int(x1 - BOX[0] + E0) + 1); d, i = shapely.STRtree(shapely.points(q)).query_nearest(shapely.points(XS[r, c].ravel(), YS[r, c].ravel()), return_distance=True, all_matches=False)[::-1]
    d = d.reshape(XS[r, c].shape); h = h[i[1]].reshape(d.shape); w = 1 - smooth((d - wide) / ease)
    if keep is not None: w *= keep[r, c]
    g[r, c] = g[r, c] * (1 - w) + h * w; return g


# ---------------------------------------------------------------- the Barry Burn
# Its middle, read off the survey of Carnoustie's last as x and -z, from the upper end down to the sea beside the green. The two reaches that
# leave the surveyed hole are filled in by hand.
BURN = [(-345, 203), (-325, 180), (-311, 160), (-311, 130), (-310, 108), (-297, 92), (-298, 70), (-292, 45), (-292, 10), (-272, -28), (-250, -58), (-225, -76), (-203, -84), (-190, -75), (-185, -60), (-193, -45), (-215, -38), (-231, -28), (-231, -5), (-225, 12), (-205, 21),
        (-190, 20), (-170, 5), (-145, -12), (-122, -27), (-105, -30), (-88, -42), (-65, -70), (-48, -95), (-37, -115), (-34, -130), (-38, -142), (-62, -160), (-70, -180), (-79, -206)]
def eased(p):
    q = np.array(p, float)
    for _ in range(3): q = np.r_[q[:1], np.stack([q[:-1] * .75 + q[1:] * .25, q[:-1] * .25 + q[1:] * .75], 1).reshape(-1, 2), q[-1:]]
    return shapely.LineString(q)
def heights(g, q): q = np.asarray(q, float); return nd.map_coordinates(g, [BOX[3] - N0 - q[:, 1] - .5, q[:, 0] - BOX[0] + E0 - .5], order=1, mode='nearest')
def burn(g, wide=5.2, reach=32):
    """Cuts the burn, and gives the ground with it and its water as (outline, level), in reaches that step down to the tide."""
    line = eased(BURN); n = int(line.length); q = np.array([line.interpolate(i).coords[0] for i in range(n)]); tree = shapely.STRtree(shapely.points(q)); m = drawn(line.buffer(14)); (_, i), d = tree.query_nearest(shapely.points(XS[m], YS[m]), return_distance=True, all_matches=False)
    low = np.full(n, np.inf); np.minimum.at(low, i[d < 3.5], g[m][d < 3.5]); low = np.where(np.isfinite(low), low, 3); level, water = 9.0, []
    for a in range(0, n, reach):
        level = max(SEA + .12, min(level, float(np.percentile(low[a:a + reach], 60)) + .22, 2.6)); b = min(n, a + reach + 1); p = shapely.LineString(q[a:b]).buffer(wide / 2, cap_style='flat'); water.append((p, round(level, 2))); low[a:b] = level
    bed = low[i] - .62 * (1 - smooth((d - .8) / 1.8)); top = np.maximum(g[m], low[i] + .3); near_ = smooth((d - wide / 2 + .5) / 1.3); cut = np.where(d < wide / 2 + .8, bed * (1 - near_) + top * near_, g[m] + (top - g[m]) * (1 - smooth((d - 4) / 5))); g = g.copy(); g[m] = np.where(dry()[m], cut, g[m]); return g, water
