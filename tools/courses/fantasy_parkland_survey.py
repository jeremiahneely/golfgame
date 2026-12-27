"""The ground of Greatest Hits: Parkland: eighteen surveyed holes set side by side, and one invented landscape between them.

    git archive origin/staging/fantasy-composite-surveys tools/courses/fantasy-staging | tar x -C /tmp/staging
    python3 tools/courses/fantasy_parkland_survey.py        # prints how the holes sit, about a minute

Points here are (x east, y north) in metres from the middle of the property, as in the staged routing. The game's z is -y.

Every hole keeps the heights of its own survey, moved up or down as one piece and never tilted, stretched or smoothed. How far each one
moves is not chosen by hand: it is the answer that bends the land between the holes least, with the 10th fixed because its cliff
meets the sea. The land between is a sheet stretched from hole to hole that also remembers the slopes at each survey's edge.
"""
import base64, io, json, math, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np, shapely, shapely.geometry as sg
from scipy import ndimage as nd, sparse as sp
from scipy.sparse.linalg import splu, cg

STAGING = Path(os.environ.get('PARKLAND_STAGING', '/tmp/staging/tools/courses/fantasy-staging'))
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'fantasy-parkland-ground'
BOX = (-1500, -1000, 1050, 1200)  # west, south, east, north: past the detailed ground on every side
ORIGIN = (589000, 4051000)  # where the middle of the property lies in EPSG:32624, in open ocean
SEA = 0.0
ROUTE = json.loads((STAGING / 'parkland-routing.json').read_text())
SOURCE = {h['id']: h for h in json.loads((STAGING / 'source-holes.json').read_text())['holes']}
INDEX = {h['id']: h for h in next(c for c in json.loads((STAGING / 'builder-index.json').read_text())['courses'] if c['id'] == 'parkland')['holes']}
HOLES = ROUTE['holes']
PRACTICE = ROUTE['practice_facility']
AMEN = ('augusta-11', 'augusta-12', 'augusta-13')  # one survey, so one height


def unzipped(archive, member):
    import zipfile
    with zipfile.ZipFile(STAGING / archive) as z:
        return np.load(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(member)))))


def to_source(key):
    """Row matrix and shift from the property to the frame of a hole's own survey."""
    t = INDEX[key]['transform']['composite_to_source_terrain']
    return np.array(t['row_matrix']), np.array(t['translation_m'])


def place(hole, points):
    """Points of the staged hole frame, tee at zero and green up the y axis, on the property."""
    return np.asarray(points, float) @ np.array(hole['rotation']).T + np.array(hole['translation_m'])


def features(hole, unused=False):
    """The outlines of one hole, without those of its neighbours at home."""
    for f in SOURCE[hole['id']]['features']:
        if (f['context'] and not unused) or f.get('omit_from_composite'): continue
        p = shapely.Polygon(place(hole, f['coords']), [place(hole, r) for r in f.get('interior_rings', [])]).buffer(0)
        yield from ((f, q) for q in getattr(p, 'geoms', [p]) if q.geom_type == 'Polygon' and q.area > 1)


# ---------------------------------------------------------------- the surveys
MAPTERHORN = 'https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/'


def mapterhorn(lonlat, zoom, reach):
    """Elevation tiles round a spot, with the numbers of the first one. Open data: the attribution is in the course's notes."""
    from pmtiles.reader import Reader
    from PIL import Image
    n = 2 ** zoom; u = (lonlat[0] + 180) / 360 * n; v = (1 - math.asinh(math.tan(math.radians(lonlat[1]))) / math.pi) / 2 * n
    k = zoom - 6; name = f'6-{int(u) >> k}-{int(v) >> k}.pmtiles'

    def read(offset, length):
        ask = urllib.request.Request(MAPTERHORN + name, headers={'Range': f'bytes={offset}-{offset + length - 1}'})
        return urllib.request.urlopen(ask, timeout=90).read()
    r = Reader(read); r.header(); i0, j0 = int(u) - reach, int(v) - reach; side = 2 * reach + 1
    spots = [(i0 + i, j0 + j) for j in range(side) for i in range(side)]
    with ThreadPoolExecutor(8) as pool: got = list(pool.map(lambda s: r.get(zoom, *s), spots))
    out = np.full((side * 512, side * 512), np.nan)
    for (i, j), raw in zip(spots, got):
        if raw is None: continue
        a = np.asarray(Image.open(io.BytesIO(raw)).convert('RGB'), float)
        out[(j - j0) * 512:(j - j0 + 1) * 512, (i - i0) * 512:(i - i0 + 1) * 512] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    return out, i0, j0


def augusta():
    """The ground of the game's own Augusta National, in the frame the staged crops use."""
    assets = Path(__file__).resolve().parents[2] / 'public/assets'; c = json.loads((assets / 'augusta.json').read_text()); g = c['grid']
    h = np.frombuffer(base64.b64decode((assets / 'augusta.b64.txt').read_text()), '<i2', g['nx'] * g['nz']).reshape(g['nz'], g['nx']) * g['scale'] + c['elevation']
    return dict(dem=h, x0=g['x'], y0=-g['z'], cell_m=g['cell'])


TILES = {'banff-springs-04': (15, 1), 'valderrama-18': (17, 2)}
COARSE = {'royal-melbourne-06': 'royal-melbourne-06-official-5m-planning-dem.npz'}


def survey(key):
    """A function from the property to one survey's heights, NaN where it has none."""
    CACHE.mkdir(parents=True, exist_ok=True)
    if key == 'practice':
        d = unzipped('practice-terrain.zip', 'augusta-practice-dem.npz'); R = np.array(PRACTICE['rotation']); t = np.array(PRACTICE['translation_m'])
        a = np.array(PRACTICE['source_anchor_x_neg_z_m']) + (405000, 3707300)  # the zero of the game's own Augusta
        move = lambda x, y: ((np.stack([x, y], -1) - t) @ R + a)
    else:
        M, t = to_source(key); move = lambda x, y: np.stack([x, y], -1) @ M + t
        if key in TILES:
            from pyproj import Transformer
            zoom, reach = TILES[key]; f = CACHE / f'{key}-{zoom}.npz'
            if not f.exists():
                line = SOURCE[key]['lonlat_route']; a, i, j = mapterhorn(np.mean([line[0], line[-1]], 0), zoom, reach); np.savez(f, a=a, i=i, j=j)
            got = np.load(f); a, i, j = got['a'], int(got['i']), int(got['j']); n = 2 ** zoom * 512
            back = Transformer.from_crs(SOURCE[key]['source_crs'], 3857, always_xy=True); half = 20037508.342789244

            def sample(x, y):
                p = move(np.asarray(x, float), np.asarray(y, float)); mx, my = back.transform(p[..., 0], p[..., 1])
                return nd.map_coordinates(a, [(half - my) / (2 * half) * n - j * 512 - .5, (mx + half) / (2 * half) * n - i * 512 - .5], order=1, cval=np.nan)
            return sample
        if key in AMEN: d = augusta()  # the staged crops stop short of Rae's Creek
        else: d = unzipped('planning-only-elevation.zip', COARSE[key]) if key in COARSE else unzipped('parkland-survey-terrain.zip', INDEX[key]['terrain']['member'].split('/')[-1])
    h, x0, y0, cell = d['dem'].astype(float), float(d['x0']), float(d['y0']), float(d['cell_m'])
    h = h[tuple(nd.distance_transform_edt(np.isnan(h), return_distances=False, return_indices=True))]

    def sample(x, y):
        p = move(np.asarray(x, float), np.asarray(y, float)); at = [(y0 - p[..., 1]) / cell, (p[..., 0] - x0) / cell]
        if cell < 2: return nd.map_coordinates(h, at, order=1, cval=np.nan)
        inside = nd.map_coordinates(h, at, order=1, cval=np.nan); return np.where(np.isnan(inside), np.nan, nd.map_coordinates(h, at, order=3, mode='nearest'))
    return sample


# ---------------------------------------------------------------- the shore
# From the west along Amen Corner's woods, round the cape of the 10th green, up the cove between the 10th and the 1st, past the 2nd tee,
# and out along the foot of the mountain. Land is on the left.
SHORE = [(-2600, -900), (-1900, -760), (-1500, -640), (-1290, -575), (-1130, -590), (-1010, -545), (-915, -560), (-868, -505), (-812, -548), (-700, -535), (-610, -580), (-520, -548),
         (-448, -531), (-420, -548), (-392, -563), (-352, -574), (-318, -578), (-282, -585), (-268, -560), (-250, -536), (-236, -505), (-226, -470), (-207, -432), (-196, -400), (-181, -360), (-166, -330), (-147, -290), (-129, -252), (-110, -222), (-92, -206),
         (-78, -212), (-69, -238), (-64, -276), (-54, -318), (-44, -356), (-36, -400), (-12, -422), (28, -430), (46, -462), (58, -508), (98, -522), (142, -492), (184, -452),
         (228, -424), (262, -438), (286, -486), (304, -560), (318, -700), (300, -900), (240, -1150), (180, -1500), (250, -2000), (600, -2500), (1400, -2750), (2600, -2500), (4500, -2600)]
# The rest of the island, which is only ever seen far off.
ISLAND = [(7500, -1500), (8500, 3000), (6500, 7500), (1500, 9500), (-4000, 8500), (-7000, 4500), (-6500, 1500), (-4500, -400)]
# Peaks: x, y, height and reach. The first two are the foothills of the rock wall behind the 3rd, which src/courses/fantasy-parkland.ts draws.
PEAKS = [(820, -1650, 330, 760), (1700, -2150, 380, 1000), (2900, 200, 760, 1500), (3300, 1900, 980, 1700), (1700, 3300, 640, 1500), (-900, 4600, 520, 1700), (-4300, 3200, 600, 1700)]


def shoreline():
    """The shore with its corners rounded and broken up into small coves and points."""
    q = np.array(SHORE, float)
    for _ in range(3): q = np.concatenate([[q[0]], np.stack([q[:-1] * .75 + q[1:] * .25, q[:-1] * .25 + q[1:] * .75], 1).reshape(-1, 2), [q[-1]]])
    line = shapely.LineString(q).segmentize(4); p = np.array(line.coords); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    rng = np.random.default_rng(7); step = np.gradient(p, axis=0); normal = np.stack([-step[:, 1], step[:, 0]], 1) / np.hypot(*step.T)[:, None]
    wave = sum(a * np.interp(s, np.arange(0, s[-1] + w, w / 2), nd.gaussian_filter1d(rng.standard_normal(len(np.arange(0, s[-1] + w, w / 2))), .8)) for a, w in ((7, 60), (4, 24), (2, 11)))
    return shapely.LineString(p - normal * np.clip(np.abs(wave), 0, 14)[:, None])  # only ever outward, so no hole loses ground


def land():
    return shapely.Polygon([*shoreline().coords, *ISLAND]).buffer(0)


# ---------------------------------------------------------------- putting it together
def grid(cell):
    w, s, e, n = BOX; x = np.arange(w + cell / 2, e, cell); y = np.arange(n - cell / 2, s, -cell); return np.meshgrid(x, y)


def cores():
    """The ground of each hole that must stay as surveyed: its reserved corridor, and the practice ground."""
    out = {h['id']: sg.shape(h['envelope']).buffer(0) for h in HOLES}
    out['practice'] = practice_ground().buffer(0)
    return out


def practice_ground():
    R, t = np.array(PRACTICE['rotation']), np.array(PRACTICE['translation_m'])
    return shapely.union_all([shapely.Polygon(np.array(f['coords']) @ R.T + t).buffer(9) for f in PRACTICE['source_features'] if f['kind'] != 'buildings'])


GROUP = {k: 'amen' if k in AMEN else k for k in [h['id'] for h in HOLES] + ['practice']}


def owners(gx, gy):
    """Which hole's core each spot is in, -1 between them. The holes of Amen Corner share ground, and any of them will do."""
    out = np.full(gx.shape, -1); keys = list(GROUP)
    for i, c in cores().items():
        x0, y0, x1, y1 = c.bounds; shapely.prepare(c); rows = np.flatnonzero((gy[:, 0] >= y0) & (gy[:, 0] <= y1)); cols = np.flatnonzero((gx[0] >= x0) & (gx[0] <= x1))
        part = np.ix_(rows, cols); out[part] = np.where((out[part] < 0) & shapely.contains_xy(c, gx[part], gy[part]), keys.index(i), out[part])
    return out, keys


def stretched(cell, fixed=None):
    """Heights on a grid. With `fixed` None the height of each hole's survey is part of the answer."""
    gx, gy = grid(cell); own, keys = owners(gx, gy); groups = sorted(set(GROUP.values())); n = gx.size; shape = gx.shape
    known = np.zeros(shape); slope_x = np.zeros(shape); slope_y = np.zeros(shape); weight = np.full(shape, 1e-6)
    for i, k in enumerate(keys):
        h = survey(k)(gx, gy); mine = own == i; gone = mine & np.isnan(h); own[gone] = -1; mine &= ~gone  # behind the 13th tee the survey ends inside the corridor
        assert gone.sum() < .03 * mine.sum(), (k, 'has no survey under part of its corridor')
        known[mine] = h[mine]
        far = nd.distance_transform_edt(~mine) * cell; w = np.exp(-(far / 26) ** 2)
        seen = np.isfinite(h); s = 6 / cell; smooth = np.where(seen, nd.gaussian_filter(np.nan_to_num(h), s) / np.maximum(nd.gaussian_filter(seen.astype(float), s), 1e-6), np.nan)
        dx = np.diff(smooth, axis=1, append=np.nan); dy = np.diff(smooth, axis=0, append=np.nan); ok = np.isfinite(dx) & np.isfinite(dy); w = np.where(ok, w, 0)
        slope_x += w * np.nan_to_num(dx); slope_y += w * np.nan_to_num(dy); weight += w
    fade = np.clip(weight, 0, 1); slope_x = np.clip(slope_x / weight * fade, -.7 * cell, .7 * cell); slope_y = np.clip(slope_y / weight * fade, -.7 * cell, .7 * cell)
    # Unknowns: every free cell, then one height for each group.
    free = own < 0; number = np.full(shape, -1); number[free] = np.arange(free.sum()); m = int(free.sum()); lift = np.array([groups.index(GROUP[k]) for k in keys])
    rows, cols, vals, rhs = [], [], [], []; at = 0
    for a, b, g in (((slice(None), slice(None, -1)), (slice(None), slice(1, None)), slope_x[:, :-1]), ((slice(None, -1), slice(None)), (slice(1, None), slice(None)), slope_y[:-1])):
        A, B = own[a].ravel(), own[b].ravel(); use = ~((A >= 0) & (B >= 0)); r = np.arange(use.sum()) + at; t = g.ravel()[use].copy()
        for o, nn, kk, sign in ((B, number[b], known[b], 1.), (A, number[a], known[a], -1.)):
            o, nn, kk = o[use], nn.ravel()[use], kk.ravel()[use]; f = o < 0
            rows.append(r[f]); cols.append(nn[f]); vals.append(np.full(f.sum(), sign)); c = ~f; t[c] -= sign * kk[c]
            if fixed is None: rows.append(r[c]); cols.append(m + lift[o[c]]); vals.append(np.full(c.sum(), sign))
            else: t[c] -= sign * np.array([fixed[g_] for g_ in groups])[lift[o[c]]]
        rhs.append(t); at += len(t)
    size = m + (len(groups) if fixed is None else 0)
    if fixed is None:  # the sea sets the 10th, and gentle walks between the holes count for more than the woods beside them
        big = 1000.; rows.append([at]); cols.append([m + groups.index('kawana-fuji-11')]); vals.append([big]); rhs.append([0.]); at += 1
        for a, b, w_ in WALKS:
            ka, ha = a; kb, hb = b; rows.append([at, at]); cols.append([m + groups.index(GROUP[ka]), m + groups.index(GROUP[kb])]); vals.append([w_, -w_]); rhs.append([w_ * (hb - ha)]); at += 1
    A = sp.csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(at, size)); b = np.concatenate(rhs); N = (A.T @ A + sp.identity(size) * 1e-9).tocsc()
    x = splu(N).solve(A.T @ b) if fixed is None else None
    if fixed is None: return {g: float(v) for g, v in zip(groups, x[m:])}
    start = coarse_start(gx, gy, fixed)[free] if cell < 5 else None
    x, bad = cg(N, A.T @ b, x0=start, rtol=1e-7, maxiter=4000, M=sp.diags(1 / N.diagonal())); assert not bad, 'the land did not settle'
    out = np.zeros(shape); out[free] = x; out[~free] = (known + np.array([fixed[GROUP[k]] for k in keys])[own])[~free]
    return out


_coarse = {}
def coarse_start(gx, gy, fixed):
    if not _coarse: _coarse['h'] = stretched(8, fixed)
    h = _coarse['h']; w, s, e, n = BOX; return nd.map_coordinates(h, [(n - gy) / 8 - .5, (gx - w) / 8 - .5], order=1, mode='nearest')


def walks():
    """From each green to the next tee: the surveyed heights at both ends, and how much a climb between them costs."""
    out = []
    for a, b in zip(HOLES, HOLES[1:]):
        if a['id'] in AMEN and b['id'] in AMEN: continue
        ha = float(survey(a['id'])(*np.array(a['green'])[:, None])[0]); hb = float(survey(b['id'])(*np.array(b['tee'])[:, None])[0]); out.append(((a['id'], ha), (b['id'], hb), 260 / max(60, math.dist(a['green'], b['tee']))))
    return out


WALKS = []


def lifts():
    f = CACHE / 'lifts.json'
    if not f.exists(): WALKS[:] = walks(); CACHE.mkdir(parents=True, exist_ok=True); f.write_text(json.dumps(stretched(8)))
    return json.loads(f.read_text())


# ---------------------------------------------------------------- the invented land
_table = np.random.default_rng(2026).standard_normal((9, 128, 128))


def noise(x, y, size, seed):
    """Smooth noise of about -1 to 1, with hills `size` metres across."""
    return nd.map_coordinates(_table[seed], [np.asarray(y) / size % 128, np.asarray(x) / size % 128], order=1 if np.size(x) > 4e6 else 3, mode='grid-wrap') * .7


def ramp(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def upland(x, y, off):
    """Hills and mountains, rising from nothing at the edge of the holes; `off` is the distance from them."""
    ridge = sum(w * (1 - 2 * np.sqrt(noise(x, y, s, k) ** 2 + .02)) for w, s, k in ((.5, 520, 0), (.3, 210, 1), (.2, 90, 2)))
    top = 0.
    for px, py, h, r in PEAKS:
        d = np.hypot(x - px, y - py) / r; top = top + (h * np.exp(-1.15 * d ** 1.35)) ** 4
    top = top ** .25 * (.72 + .34 * ridge); rolling = 16 * (1 + noise(x, y, 420, 3)) * ramp(120, 900, off)
    return ramp(25, 420, off) * (9 * np.logaddexp(0, (top - 24) / 9) + rolling)


def winding(line, rounds=3):
    """The line with its corners rounded."""
    q = np.array(line, float)
    for _ in range(rounds): q = np.concatenate([[q[0]], np.stack([q[:-1] * .75 + q[1:] * .25, q[:-1] * .25 + q[1:] * .75], 1).reshape(-1, 2), [q[-1]]])
    return q


def carve(h, gx, gy, line, levels, bank=.42, flat=3.):
    """Cuts a stream bed down to `levels` along a line, with banks that ease in and out."""
    q = winding(line); levels = np.interp(np.linspace(0, 1, len(q)), np.linspace(0, 1, len(levels)), levels); line = q; l = shapely.LineString(line); s = np.array([l.project(shapely.Point(p)) for p in line]); x0, y0, x1, y1 = l.buffer(70).bounds
    k = (gx > x0) & (gx < x1) & (gy > y0) & (gy < y1); q = shapely.points(gx[k], gy[k]); d = shapely.distance(l, q); along = shapely.line_locate_point(l, q)
    steep = bank * np.clip(1 + .5 * noise(gx[k], gy[k], 23, 5) + .3 * noise(gx[k], gy[k], 9, 6), .5, 1.7); side = np.interp(along, s, levels) + np.maximum(0, d - flat) * steep
    h[k] = -2.2 * np.logaddexp(-h[k] / 2.2, -side / 2.2); bed = 1 - ramp(flat, flat + 7, d); h[k] = h[k] * (1 - bed) + side * bed  # filled where the land dips, too


# Rae's Creek beyond Augusta's survey: up into the woods, and down to the sea.
CREEK_UP = [(-951, -83), (-968, -28), (-1002, 34), (-1012, 98), (-1058, 158), (-1078, 236), (-1130, 300)]
CREEK_DOWN = [(-848, -381), (-850, -412), (-862, -446), (-858, -478), (-868, -508)]


def green_of(hole): return next(p for f, p in features(hole) if f['kind'] == 'green')


def sculpt(key, h, gx, gy):
    """Greens, banks and bunkers that a coarse survey can't hold, shaped by eye from photographs."""
    hole = next(o for o in HOLES if o['id'] == key); R, t = np.array(hole['rotation']), np.array(hole['translation_m']); edge = sg.shape(hole['envelope']); x0, y0, x1, y1 = edge.buffer(24).bounds
    k = (gx > x0) & (gx < x1) & (gy > y0) & (gy < y1); x, y, z = gx[k], gy[k], h[k]; q = shapely.points(x, y); p = np.stack([x, y], -1) - t; u, v = (p @ R).T  # across and along the hole
    green = green_of(hole); c = np.array(green.centroid.coords[0]) - t; cu, cv = c @ R; out = shapely.distance(green, q); at = float(np.median(z[out == 0]))
    if key == 'royal-melbourne-06':
        # The 6th green stands above its fairway and falls hard from back to front, with a bank of bracken behind it.
        surface = at + .9 + .042 * (v - cv) + .012 * (u - cu) + .16 * np.sin((u - cu) / 5.5) * np.cos((v - cv) / 8)
        w = 1 - ramp(1.5, 13, out); z = z * (1 - w) + surface * w
        behind = ramp(-4, 16, v - cv); z = z + 2.6 * ramp(5, 20, out) * behind * (1 - ramp(28, 46, out))
        z = z + .35 * noise(x, y, 26, 4) * ramp(6, 20, out); depth, lip = 1.9, .45
    else:
        # A punchbowl: the green drains to the front, its rim rises behind and at both sides, and the front falls to the water.
        lake = next(p for f, p in features(hole) if f['kind'] == 'water'); wet = shapely.distance(lake, q); level = float(np.median(z[wet == 0])); shore = lake.exterior
        z = np.where(wet == 0, level, np.maximum(z, level + .25 + .3 * np.minimum(wet, 3) + .12 * np.maximum(0, wet - 3) * ramp(0, 30, wet)))
        surface = at + .036 * (v - cv) + .02 * np.abs(u - cu) * ramp(4, 14, np.abs(u - cu)); w = 1 - ramp(1, 11, out); z = np.where(wet == 0, z, z * (1 - w) + surface * w)
        rim = ramp(-9, 4, v - cv); z = z + 1.7 * ramp(1.5, 10, out) * rim * (1 - ramp(14, 34, out) * .6)
        z = np.where(wet == 0, level, z + .4 * noise(x, y, 19, 5) * ramp(4, 14, out) * ramp(1, 8, wet)); depth, lip = 1.35, .4
    for f, b in features(hole):
        if f['kind'] != 'bunker': continue
        into = np.where(shapely.contains_xy(b, x, y), shapely.distance(b.exterior, q), 0); away = shapely.distance(b, q); wide = max(1.2, float(into.max())); front = np.array(b.centroid.coords[0]) - t; bv = (front @ R)[1]
        z = z - depth * min(1, wide / 3.5) * ramp(0, min(2.6, wide * .8), into); z = z + lip * ramp(-1, 3, v - bv) * (1 - ramp(.4, 3.2, away)) * (into == 0)
    w = 1 - ramp(0, 22, shapely.distance(edge, q)); h[k] = h[k] * (1 - w) + z * w  # and no step where the corridor ends


# Winged Foot's clubhouse stands behind the 18th green as it does at home. Its terrace, and the car park beyond the range, are invented.
CAR_PARK = [(-30, 338), (-70, 350), (-92, 420), (-58, 432), (-26, 420), (-20, 372)]


def clubhouse():
    """The mapped outlines of the clubhouse and its outbuildings, on the property."""
    notes = json.loads((STAGING / 'architecture-manifest.json').read_text())['holes']; hole = next(h for h in HOLES if h['id'] == 'winged-foot-18')
    return {g['source_ref'].split('/')[-1]: shapely.Polygon(place(hole, g['local_xy_m'])).buffer(0) for h in notes if h['id'] == 'winged-foot-18' for l in h['landmarks'] for g in l['geometry']}


def terrace(h, gx, gy, area, run, level=None):
    """Makes the ground level under buildings, and lets it run out into what lies around."""
    x0, y0, x1, y1 = area.buffer(run + 2).bounds; k = (gx > x0) & (gx < x1) & (gy > y0) & (gy < y1); off = shapely.distance(area, shapely.points(gx[k], gy[k])); mix = 1 - ramp(0, run, off)
    h[k] = h[k] * (1 - mix) + (float(np.median(h[k][off == 0])) if level is None else level) * mix


def rasterised(poly):
    """True in each square metre of WINDOW whose middle is inside."""
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    W, S, E, N = WINDOW; return rasterize([poly], (N - S, E - W), transform=from_origin(W, N, 1, 1)).astype(bool)


DRY = '678345067'  # the pond beside Valderrama's 18th tee, left out because it would hang above Sawgrass's lake


def eased(h, gx, gy, sea):
    """Takes down the walls where two surveys meet: ground steeper than a mower's bank slumps, but never near play, water or the coast."""
    play = shapely.union_all([p for hole in HOLES for f, p in features(hole) if f['kind'] not in ('waste', 'water')] + [shapely.LineString(l).buffer(5) for l in (CREEK_UP, CREEK_DOWN)]); wet = shapely.union_all([p for hole in HOLES for f, p in features(hole) if f['kind'] == 'water' and str(f['source_id']) != DRY])
    away = lambda p: nd.distance_transform_edt(~rasterised(p)); free = ramp(3, 13, away(play)) * ramp(.5, 5, away(wet)) * ramp(60, 95, sea)
    for turn in range(70):
        y, x = np.gradient(h); steep = np.hypot(x, y) > .5; steep &= free > 0
        if not steep.any(): break
        w = np.clip(nd.gaussian_filter(nd.binary_dilation(steep, iterations=5).astype(np.float32), 3), 0, 1) * free; h = h + w * (nd.gaussian_filter(h, 4) - h)
    # And no pond lies at the foot of a wall: its banks climb no faster than a man can.
    loose = ramp(3, 9, away(play))
    for p in (p for hole in HOLES for f, p in features(hole) if f['kind'] == 'water' and str(f['source_id']) != DRY):
        x0, y0, x1, y1 = (int(v) for v in p.buffer(16).bounds); s = (slice(WINDOW[3] - y1, WINDOW[3] - y0), slice(x0 - WINDOW[0], x1 - WINDOW[0])); q = shapely.distance(p, shapely.points(gx[s], gy[s])); level = float(np.median(h[s][q == 0]))
        h[s] -= loose[s] * (1 - ramp(12, 16, q)) * np.maximum(0, h[s] - (level + .5 + .55 * q))
    return h


def ground():
    """The finished ground at 1 m over WINDOW, rows from the north."""
    f = CACHE / 'ground.npy'
    if f.exists(): return np.load(f)
    lift = lifts(); cell = 2.5; sheet = stretched(cell, lift); w, s, e, n = BOX; W, S, E, N = WINDOW
    gx, gy = np.meshgrid(np.arange(W + .5, E), np.arange(N - .5, S, -1)); h = nd.map_coordinates(sheet, [(n - gy) / cell - .5, (gx - w) / cell - .5], order=3, mode='nearest')
    own, keys = owners(gx, gy); true = np.full(gx.shape, np.nan)
    for i, k in enumerate(keys):
        box = cores()[k].bounds; m = (gx > box[0] - 2) & (gx < box[2] + 2) & (gy > box[1] - 2) & (gy < box[3] + 2) & (own == i)
        true[m] = survey(k)(gx[m], gy[m]) + lift[GROUP[k]]
    own[np.isnan(true)] = -1; free = own < 0; off, near = nd.distance_transform_edt(free, return_indices=True)
    even = nd.gaussian_filter(off, 14) * ramp(0, 40, off)  # no creases halfway between two holes
    h = h + ramp(12, 70, off) * 1.5 * (noise(gx, gy, 62, 6) + .4 * noise(gx, gy, 24, 7)) + upland(gx, gy, even)
    inland = rasterised(land()); d = nd.distance_transform_edt(inland); sunk = nd.distance_transform_edt(~inland)
    rough = 1 + .45 * noise(gx, gy, 38, 8) + .2 * noise(gx, gy, 13, 1); cap = 66 * (1 - np.exp(-(d / 19 * np.clip(rough, .45, 1.8)) ** 1.35)) + .6
    soft = 3.; cliff = -soft * np.logaddexp(-h / soft, -cap / soft); h = np.where(d < 140, cliff * (1 - ramp(80, 140, d)) + h * ramp(80, 140, d), h)
    gap = np.where(free, 0, true - h)[tuple(near)]; blur = nd.gaussian_filter(gap, 2.5); h = np.where(free, h + np.where(off < 3, gap, blur) * np.exp(-(off / 11) ** 2), true)
    carve(h, gx, gy, CREEK_UP, np.linspace(float(h_at(h, *CREEK_UP[0])), float(h_at(h, *CREEK_UP[0])) + 9, len(CREEK_UP)))
    last = float(h_at(h, *CREEK_DOWN[0])); carve(h, gx, gy, CREEK_DOWN, [last, last - 1.5, last * .6, last * .25, .3], .6)
    houses = clubhouse(); terrace(h, gx, gy, shapely.union_all([p for k, p in houses.items() if k != '849324916']).convex_hull.buffer(3), 18, 41.2); terrace(h, gx, gy, houses['849324916'].buffer(2), 10, 42)
    terrace(h, gx, gy, shapely.Polygon(CAR_PARK), 20, 43)
    for key in ('royal-melbourne-06', 'banff-springs-04'): sculpt(key, h, gx, gy)
    # The game deepens every bunker, which would make a well of the little one in the middle of Riviera's 6th green.
    pit = next(p for f, p in features(HOLES[6]) if f['kind'] == 'bunker' and p.area < 20); x0, y0, x1, y1 = pit.buffer(1).bounds; k = (gx > x0) & (gx < x1) & (gy > y0) & (gy < y1); q = shapely.points(gx[k], gy[k])
    h[k] += .3 * ramp(0, 1.2, np.where(shapely.contains(pit, q), shapely.distance(pit.exterior, q), 0))
    h = eased(h, gx, gy, d)
    h = h - .4 * np.exp(-(((gx + 531) ** 2 + (gy - 331) ** 2) / 5 ** 2))  # a stand for the crowd behind the 17th green
    h = np.where(inland, h, np.maximum(-6, -1.2 - .12 * sunk)).astype(np.float32)
    np.save(f, h); return h


WINDOW = (-1260, -760, 800, 960)
def h_at(h, x, y): return nd.map_coordinates(h, [[WINDOW[3] - y - .5], [x - WINDOW[0] - .5]], order=1, mode='nearest')[0]


def around(x, y):
    """The horizon: heights anywhere on the island, and the sea bed round it."""
    h = ground(); inside = (x > WINDOW[0]) & (x < WINDOW[2]) & (y > WINDOW[1]) & (y < WINDOW[3]); near = h_at_many(h, x, y)
    hull = shapely.union_all(list(cores().values())); q = shapely.points(x, y); off = shapely.distance(hull, q); isle = land(); into = np.where(shapely.contains_xy(isle, x, y), shapely.distance(isle.exterior, q), 0)
    out = 40 + upland(x, y, off); out = np.minimum(out, .6 + 66 * (1 - np.exp(-(into / 24) ** 1.3)) + np.maximum(0, into - 60) * .9); edge = ramp(0, 250, np.maximum(np.maximum(WINDOW[0] - x, x - WINDOW[2]), np.maximum(WINDOW[1] - y, y - WINDOW[3])))
    beyond = np.where(into > 0, near * (1 - edge) + out * edge, -8); beyond = np.where((into > 0) & (beyond < 1), 1, beyond)
    return np.where(inside, near, beyond)


def h_at_many(h, x, y): return nd.map_coordinates(h, [WINDOW[3] - np.asarray(y) - .5, np.asarray(x) - WINDOW[0] - .5], order=1, mode='nearest')


if __name__ == '__main__':
    L = lifts(); print({k: round(v, 1) for k, v in L.items()})
    for h in HOLES:
        s, o = survey(h['id']), L[GROUP[h['id']]]; at = [round(float(s(*np.array(p, float)[:, None])[0]) + o, 1) for p in (h['tee'], h['green'])]; print(h['number'], h['id'], 'tee', at[0], 'green', at[1])
    for (a, ha), (b, hb), _ in walks(): print(a, '->', b, round(hb + L[GROUP[b]] - ha - L[GROUP[a]], 1))
    print('practice', round(float(survey('practice')(*np.array(PRACTICE['range_tee_m'])[:, None])[0]) + L['practice'], 1))
    print('shore clears the corridors by', {k: round(c.distance(shapely.LineString(SHORE)), 1) for k, c in cores().items() if c.distance(shapely.LineString(SHORE)) < 60})
    g = ground(); print('ground', g.shape, float(g.min()), float(g.max()))
