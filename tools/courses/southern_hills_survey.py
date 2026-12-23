"""The ground of Southern Hills brought up to the restoration of 2018 to 2019, and its creeks. Writes southern-hills-survey.json.

    python tools/courses/southern_hills_survey.py

It reads the map that `fetch_course.py southern-hills` leaves in the course cache, so run that once first, and again afterwards.

The only lidar here was flown in the winter of 2016 to 2017, before Gil Hanse and Jim Wagner restored the course. The map was drawn after it.
Most of the ground agrees. Where it does not, `ground()` changes the survey:

- bunkers that were filled in are closed over from their rims, and bunkers that the survey has no hollow for are dug;
- greens that moved are laid as one gentle slope: the 6th, 7th, 14th and 17th;
- creek beds follow the mapped creek and always run downhill. Two branches reopened across the 10th and the 17th are cut fresh.

The creek is stored as short reaches, each level, because the game's water is level.
Points are metres from UTM 15N (230000, 3990000).
"""
import json, os
from functools import cache
from pathlib import Path

import numpy as np, rasterio, shapely
from pyproj import Transformer
from rasterio.warp import Resampling, reproject
from rasterio.transform import from_origin
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
E0, N0 = 230000, 3990000
X0, Y0 = 234450.0, 3996050.0  # the frame's zero, as in southern-hills.py
DEM = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/OK_Woodward_UTM15_B6_2016/TIFF/USGS_one_meter_x23y400_OK_Woodward_UTM15_B6_2016.tif'
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'southern-hills'; CACHE.mkdir(parents=True, exist_ok=True)
OUT = HERE / 'southern-hills-survey.json'
UTM = Transformer.from_crs(4326, 26915, always_xy=True)
BOX = (3600, 5500, 5300, 6600)  # west, south, east, north of the ground this file looks at

# Bunkers in the survey and the older photograph that the map no longer has.
FILLED = [(4587, 6027), (4596, 6015), (4341, 5976), (4386, 6293), (4403, 6303), (4392, 6274), (4402, 6110), (4643, 6212), (4742, 6501), (4750, 6504), (4764, 6506), (4782, 6502),
          (4770, 6479), (4752, 6488), (4915, 6298), (4988, 6201), (4977, 5989), (4012, 6304), (4034, 6295)]
# Greens that moved: a point in each, the compass bearing the green falls toward, and how steeply.
MOVED = [((4028, 6302), 160, .026), ((4448, 6277), 165, .03), ((4766, 6483), 130, .024), ((4657, 6191), 285, .028)]
MAIN, BRANCH = 1.7, 1.25  # half the width of the creek and of its branches

@cache
def mapped(table):
    """Rows of the map that fetch_course.py has fetched, as (class, tags, shape) in metres from (E0, N0)."""
    f = CACHE / f'{table}.npy'
    if not f.exists(): return []
    out = []
    for r in np.load(f, allow_pickle=True):
        if r is None: continue
        g = shapely.from_wkb(r['geometry'])
        for p in getattr(g, 'geoms', [g]):
            p = shapely.transform(p, lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])] - (E0, N0))
            if p.intersects(shapely.box(*BOX)): out.append((r['class'], dict(r.get('source_tags') or []), p))
    return out
@cache
def turf(*kinds): return [p for k, _, p in mapped('land') if k in kinds]

def raw(W, S, E, N):
    out = np.full((int(N - S), int(E - W)), np.nan, np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'), rasterio.open(DEM) as d:
        reproject(rasterio.band(d, 1), out, dst_transform=from_origin(W, N, 1, 1), dst_crs='EPSG:26915', dst_nodata=np.nan, resampling=Resampling.bilinear)
    assert not np.isnan(out).any(); return out

def ground(W, S, E, N):
    """The survey as it is now, rows from the north at 1 m."""
    z = raw(W, S, E, N).astype(np.float64); x, y = np.meshgrid(np.arange(W, E) + .5 - E0, np.arange(N, S, -1) - .5 - N0)
    def window(p, room):
        a, b, c, d = p.bounds; return np.s_[int(N - N0 - d - room):int(N - N0 - b + room) + 1, int(a - room - W + E0):int(c + room - W + E0) + 1]
    for at in FILLED:
        p = shapely.Point(at).buffer(8.5); k = window(p, 3); zz = z[k]; hole = shapely.contains_xy(p, x[k], y[k])
        for _ in range(500): zz[hole] = nd.uniform_filter(zz, 3)[hole]
    for at, fall, steep in MOVED:
        g = [p for p in turf('green') if p.contains(shapely.Point(at))]
        if not g: continue
        k = window(g[0], 9); xx, yy = x[k], y[k]; off = shapely.distance(g[0], shapely.points(xx, yy)); near = off < 5; a = np.radians(fall)
        along = (xx - at[0]) * np.sin(a) + (yy - at[1]) * np.cos(a); across = (xx - at[0]) * np.cos(a) - (yy - at[1]) * np.sin(a)
        flat = np.median(z[k][near] + along[near] * steep) - along * steep + .07 * np.sin(across / 4.2 + 1) * np.cos(along / 6)
        mix = np.clip((6.5 - off) / 5, 0, 1); mix = mix * mix * (3 - 2 * mix); z[k] = z[k] * (1 - mix) + flat * mix
    for p in turf('bunker'):
        k = window(p, 6); q = shapely.points(x[k], y[k]); off = shapely.distance(p, q); deep = shapely.distance(p.exterior, q) * (off == 0); rim = (off > .8) & (off < 3.5)
        if (off == 0).sum() < 6: continue
        gap = np.median(z[k][rim]) - np.median(z[k][off == 0])
        if gap < .3: z[k] -= (.75 - max(gap, 0)) * np.clip(deep / 2, 0, 1) ** .7
    if OUT.exists():
        for reach in json.loads(OUT.read_text())['creek']:
            l = shapely.LineString(reach['line']); k = window(l, 7); off = shapely.distance(l, shapely.points(x[k], y[k]))
            z[k] = np.minimum(z[k], reach['level'] + np.maximum(0, off - reach['half']) * .85)
    return z.astype(np.float32)

def creeks():
    """The mapped creek as reaches: a line, half its width and the level of its water."""
    W, S, E, N = E0 + BOX[0], N0 + BOX[1], E0 + BOX[2], N0 + BOX[3]; z = raw(W, S, E, N); low = nd.minimum_filter(z, 5)
    look = lambda a, c: nd.map_coordinates(a, [N - N0 - c[:, 1] - .5, c[:, 0] - W + E0 - .5], order=1, mode='nearest')
    ponds = shapely.union_all([p for k, t, p in mapped('land') + mapped('water') if (k in ('water_hazard', 'lateral_water_hazard') or k in ('water', 'reservoir')) and p.geom_type == 'Polygon'])
    lines = []
    for k, t, p in mapped('water'):
        if k not in ('stream', 'drain') or p.geom_type != 'LineString' or p.length > 2000: continue
        c = np.array(p.coords)[:, :2]
        # The map joins the outlet of the pond on the 12th to the branch across the 10th in one line.
        if shapely.Point(4955, 5834).distance(shapely.Point(c[-1])) < 3:
            i = int(np.hypot(*(c - (4948, 5909)).T).argmin()); lines += [(c[:i + 1], MAIN, 0), (c[i:][::-1], BRANCH, .75)]
        else: lines.append((c, MAIN if p.length > 400 or c[:, 1].max() < 5950 else BRANCH, .6 if shapely.Point(4697, 6230).distance(p) < 3 else 0))
    out = []
    for c, half, cut in lines:
        l = shapely.LineString(c); n = max(2, int(l.length / 2)); c = np.array([l.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n)])
        bed = look(low, c)
        if bed[:5].mean() < bed[-5:].mean(): c, bed = c[::-1], bed[::-1]
        bed = np.minimum.accumulate(nd.uniform_filter1d(bed, 7, mode='nearest')) - cut
        level = bed + (.28 if half == MAIN else .2); start = 0
        for i in range(1, n):
            if i == n - 1 or level[start] - level[i] > .4 or i - start > 30:
                line = shapely.LineString(c[start:i + 1]); wet = line.buffer(half, cap_style='flat', join_style='round').difference(ponds.buffer(.3))
                for q in getattr(wet, 'geoms', [wet]):
                    if q.geom_type == 'Polygon' and q.area > 6: out.append(dict(line=[[round(float(a), 1), round(float(b), 1)] for a, b in line.simplify(.3).coords], half=half, level=round(float(level[i]), 2), outline=[[round(a, 1), round(b, 1)] for a, b in q.simplify(.15).exterior.coords[:-1]]))
                start = i
    return out

def bridges(creek):
    """A deck wherever a path or a road crosses the creek, with the height of the ground at its ends."""
    W, S, E, N = E0 + BOX[0], N0 + BOX[1], E0 + BOX[2], N0 + BOX[3]; z = ground(W, S, E, N); up = lambda p: float(nd.map_coordinates(z, [[N - N0 - p[1] - .5], [p[0] - W + E0 - .5]], order=1)[0])
    wet = shapely.union_all([shapely.LineString(r['line']).buffer(r['half'] + .2) for r in creek]); out = []
    for k, _, p in mapped('ways'):
        if k not in ('path', 'footway', 'service', 'track', 'cycleway') or not p.intersects(wet): continue
        cut = p.intersection(wet)
        for q in getattr(cut, 'geoms', [cut]):
            if q.geom_type != 'LineString' or q.length < 1.5 or q.length > 14: continue
            a, b = (np.array(q.coords[i]) for i in (0, -1)); u = (b - a) / np.linalg.norm(b - a); ends = [(a - u * 3).round(1).tolist(), (b + u * 3).round(1).tolist()]
            out.append(dict(line=ends, top=[round(up(e) + .03, 2) for e in ends], width=5.5 if k == 'service' else 2.8, kind='road' if k == 'service' else 'cart'))
    return [d for i, d in enumerate(out) if all(np.hypot(*(np.mean(d['line'], 0) - np.mean(o['line'], 0))) > 3 for o in out[:i])]

if __name__ == '__main__':
    creek = creeks(); OUT.write_text(json.dumps(dict(creek=creek, decks=[]))); decks = bridges(creek); OUT.write_text(json.dumps(dict(creek=creek, decks=decks), separators=(',', ':')) + '\n')
    for f in CACHE.glob('dem-*.npy'): f.unlink()  # the ground changes with the creek
    print('reaches', len(creek), 'levels', [r['level'] for r in creek][:80], 'decks', decks)
