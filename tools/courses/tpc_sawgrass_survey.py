"""The ground, the timber walls and the woods of TPC Sawgrass, from the survey. Writes tpc-sawgrass-survey.json.

    python tools/courses/tpc_sawgrass_survey.py

It reads the map that `fetch_course.py tpc-sawgrass` leaves in the course cache, so run that once first, and again afterwards.

Pete Dye dug the lakes to raise the holes, and held the banks with upright timber. A metre of survey smears each of those steps into a slope,
so the ground beside a walled bank is put back to the height of the lawn just behind it. The game draws the timber itself.
The land is flat Florida swamp: everything that rises more than a couple of metres was built, most of it for spectators to stand on.

Everything works on 1 m cells over BOX, UTM 17N, rows running north to south. Fetched data is kept in the course cache.
"""
import io, json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy, numpy as np, rasterio, shapely
from pyproj import Transformer
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
LIDAR = 'https://usgs-lidar-public.s3.amazonaws.com/FL_Peninsular_FDEM_StJohns_2018/'
DEM = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/FL_Peninsular_FDEM_2018_D19_DRRA/TIFF/USGS_1M_17_%s_FL_Peninsular_FDEM_2018_D19_DRRA.tif'
X0, Y0 = 462230.0, 3340715.0  # the frame's zero, in the middle of the course; north is straight ahead
BOX = W, S, E, N = 461530, 3339880, 462930, 3341550
SHAPE = (N - S, E - W)
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'tpc-sawgrass'; CACHE.mkdir(parents=True, exist_ok=True)
MERC = Transformer.from_crs(26917, 3857, always_xy=True); UTM = Transformer.from_crs(4326, 26917, always_xy=True)
AT = from_origin(W, N, 1, 1)
OUT = HERE / 'tpc-sawgrass-survey.json'

def _get(url): return urllib.request.urlopen(url, timeout=90).read()
def raw_ground():
    f = CACHE / 'survey-dem.npy'
    if f.exists(): return np.load(f)
    out = np.full(SHAPE, np.nan, np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
        for name in ('x46y335', 'x46y334'):
            part = np.full(SHAPE, np.nan, np.float32)
            with rasterio.open(DEM % name) as d: reproject(rasterio.band(d, 1), part, dst_transform=AT, dst_crs=26917, dst_nodata=np.nan, resampling=Resampling.bilinear)
            out[np.isnan(out)] = part[np.isnan(out)]
    np.save(f, out); return out

def points():
    """x, y, z, class, intensity and number of returns of every echo in the box."""
    f = CACHE / 'survey-points.npy'
    if f.exists(): return np.load(f)
    b = json.loads(_get(LIDAR + 'ept.json'))['bounds']; mx, my = MERC.transform([W, W, E, E], [S, N, S, N]); x0, x1, y0, y1 = min(mx), max(mx), min(my), max(my)
    tree, stack, keys = {}, ['0-0-0-0'], []
    def load(k): tree.update({a: c for a, c in json.loads(_get(f'{LIDAR}ept-hierarchy/{k}.json')).items() if a not in tree or c != -1})
    load('0-0-0-0')
    while stack:
        k = stack.pop()
        if k not in tree: continue
        d, x, y, z = map(int, k.split('-')); s = (b[3] - b[0]) / 2 ** d
        if b[0] + x * s > x1 or b[0] + (x + 1) * s < x0 or b[1] + y * s > y1 or b[1] + (y + 1) * s < y0: continue
        if tree[k] == -1: load(k)
        if tree.get(k, 0) > 0: keys.append(k)
        stack += [f'{d+1}-{2*x+i}-{2*y+j}-{2*z+l}' for i in (0, 1) for j in (0, 1) for l in (0, 1)]
    def read(k):
        p = laspy.read(io.BytesIO(_get(f'{LIDAR}ept-data/{k}.laz'))); x, y = np.array(p.x), np.array(p.y); m = (x > x0) & (x < x1) & (y > y0) & (y < y1)
        return np.c_[x[m], y[m], np.array(p.z)[m], np.array(p.classification)[m], np.array(p.intensity)[m], np.array(p.number_of_returns)[m]].astype(np.float64)
    with ThreadPoolExecutor(24) as ex: P = np.concatenate(list(ex.map(read, keys)))
    P[:, 0], P[:, 1] = MERC.transform(P[:, 0], P[:, 1], direction='INVERSE')
    P = P[(P[:, 0] > W) & (P[:, 0] < E) & (P[:, 1] > S) & (P[:, 1] < N) & ~np.isin(P[:, 3], (7, 18))]
    np.save(f, P); return P

# ---------------------------------------------------------------- the map
def _table(name):
    f = CACHE / f'{name}.npy'
    return [r for r in np.load(f, allow_pickle=True) if r is not None] if f.exists() else []
def _polygons(row):
    g = shapely.transform(shapely.from_wkb(row['geometry']), lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])])
    return [p.buffer(0) for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
def split(p, overlap):
    """A shape with islands in it as plain pieces: cut through each island, with patches laid over the cut away from the island so no seam shows."""
    gaps = [r for r in p.interiors if shapely.Polygon(r).area > 6]
    if not gaps: return [shapely.Polygon(p.exterior)]
    isle = shapely.Polygon(gaps[0]); x = isle.centroid.x; a, b, c, d = p.bounds; _, low, _, high = isle.bounds; out = []
    for part in (shapely.box(x - overlap, b - 1, x + overlap, low), shapely.box(x - overlap, high, x + overlap, d + 1), shapely.box(a - 1, b - 1, x, d + 1), shapely.box(x, b - 1, c + 1, d + 1)):  # patches first: the map step drops a piece that mostly lies on an earlier one
        q = p.intersection(part); out += [s for q in getattr(q, 'geoms', [q]) if q.geom_type == 'Polygon' and q.area > 1 for s in split(q, overlap)]
    return out
def frame(p, tol=0): return [(round(x - X0, 2), round(Y0 - y, 2)) for x, y in (p.simplify(tol) if tol else p).exterior.coords[:-1]]
def found(): return json.loads(OUT.read_text()) if OUT.exists() else dict(water=[], walled=[], woods=[], bunkers=[], islands=[], decks=[])
def cells(polys): return rasterize([p for p in polys if not p.is_empty], SHAPE, transform=AT).astype(bool) if polys else np.zeros(SHAPE, bool)

# ---------------------------------------------------------------- the ground
def walls_up(ground, wet):
    """Lifts the last couple of metres of lawn, which the survey rounds off, back to the top of the timber. Runs on a little into the water, where the game digs the bed again."""
    if not wet.any(): return ground
    out = ground.copy(); r, c = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32); back = 2.6
    dry, near = nd.distance_transform_edt(~wet, return_indices=True); k = (dry > 0) & (dry <= back)
    away = np.stack([r - near[0], c - near[1]])[:, k] / dry[k]
    lawn = nd.map_coordinates(ground, [r[k] + away[0] * (back - dry[k]), c[k] + away[1] * (back - dry[k])], order=1, mode='nearest')
    out[k] = np.maximum(ground[k], np.minimum(lawn, ground[k] + 1.3))
    deep, edge = nd.distance_transform_edt(wet, return_indices=True); k = (deep > 0) & (deep <= 2); out[k] = out[edge[0][k], edge[1][k]]
    return out
def ground():
    ponds = [shapely.Polygon([(X0 + x, Y0 - z) for x, z in o]) for o in found()['walled']]
    return walls_up(raw_ground(), cells(ponds))

def base():
    """Height above the sea of the frame's zero, as fetch_course.py works it out."""
    return float(nd.map_coordinates(ground(), [[N - Y0 - 1.5], [X0 - W - .5]], order=1)[0])

# ---------------------------------------------------------------- everything else
def main():
    shown = shapely.box(X0 - 680, Y0 - 820, X0 + 680, Y0 + 820); land, base = _table('land'), raw_ground()
    # Every pond, lagoon and canal, whether or not the map calls it a hazard. The lagoon round the houses by the 1st is a ring.
    water, walled, seen = [], [], []
    timber = shapely.union_all([p for r in _table('lots') if r['class'] == 'retaining_wall' for p in _polygons(r)] or [shapely.Point(0, 0)])
    edges = shapely.union_all([shapely.transform(g, lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])]).buffer(2) for r in _table('lots') if r['class'] == 'retaining_wall' for g in [shapely.from_wkb(r['geometry'])] if g.geom_type == 'LineString'] or [shapely.Point(0, 0)])
    for r in _table('water'):
        if r['class'] not in ('water', 'pond', 'lagoon', 'canal'): continue
        for p in _polygons(r):
            q = p.intersection(shown)
            for part in getattr(q, 'geoms', [q]):
                if part.geom_type != 'Polygon' or part.area < 40 or any(part.intersection(o).area > .5 * part.area for o in seen): continue
                seen.append(part); pieces = [frame(s) for s in split(part, 9)]; water += pieces
                if part.intersection(timber).area > .5 * part.area or part.exterior.intersection(edges).length > .5 * part.exterior.length: walled += pieces
    wet = shapely.union_all(seen)
    # Bunkers with grass islands in them, the 11th's most of all.
    bunkers, islands = [], []
    for r in land:
        if r['class'] == 'bunker':
            for p in _polygons(r):
                if p.interiors and p.intersects(shown): islands.append(frame(shapely.Polygon(p.representative_point().buffer(.1).exterior))[0]); bunkers += [frame(s) for s in split(p, .6)]
    # Woods: tall crowns close together. Their floor is pine straw and leaves, never mown.
    P = points(); rows, cols = np.floor(N - P[:, 1]).astype(int).clip(0, SHAPE[0] - 1), np.floor(P[:, 0] - W).astype(int).clip(0, SHAPE[1] - 1)
    tall = np.full(SHAPE, -99.); veg = P[:, 3] == 1; np.maximum.at(tall, (rows[veg], cols[veg]), P[veg, 2]); tall -= base
    kept = cells([p.buffer(4 if r['class'] in ('green', 'tee') else 3) for r in land if r['class'] in ('green', 'fairway', 'tee', 'bunker', 'driving_range') for p in _polygons(r)]) | cells([wet.buffer(1.5)])
    crowns = nd.gaussian_filter((tall > 5).astype(float), 3.5) > .62
    woods = nd.binary_opening(crowns & ~kept, iterations=4)
    strips = [q for g, v in shapes(woods.astype(np.uint8), woods, transform=AT) for q in split(shapely.geometry.shape(g).buffer(0).simplify(1.6).buffer(0), .5) if q.area > 260]
    # Paths over water run on timber bridges.
    decks = []
    for r in _table('ways'):
        if r['subtype'] != 'road' or r['class'] not in ('path', 'footway', 'service', 'track', 'cycleway', 'residential'): continue
        l = shapely.transform(shapely.from_wkb(r['geometry']), lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])])
        q = l.intersection(wet).intersection(shown)
        for s in getattr(q, 'geoms', [q]):
            if s.geom_type != 'LineString' or s.length < 2.5 or s.length > 60: continue
            (ax, ay), (bx, by) = s.coords[0], s.coords[-1]; span = np.hypot(bx - ax, by - ay)
            if span < .8 * s.length or max(wet.exterior.distance(s.interpolate(f, True)) if wet.geom_type == 'Polygon' else wet.boundary.distance(s.interpolate(f, True)) for f in (.3, .5, .7)) < .9: continue
            ux, uy = (bx - ax) / span, (by - ay) / span; ends = [(ax - ux * 2, ay - uy * 2), (bx + ux * 2, by + uy * 2)]
            tops = [float(nd.map_coordinates(base, [[N - y - .5], [x - W - .5]], order=1)[0]) for x, y in ends]
            decks.append(dict(line=[(round(x - X0, 2), round(Y0 - y, 2)) for x, y in ends], top=tops, road=r['class'] in ('service', 'residential')))
    OUT.write_text(json.dumps(dict(water=water, walled=walled, woods=[frame(p) for p in strips], bunkers=bunkers, islands=islands, decks=decks), separators=(',', ':')) + '\n')
    print('water', len(water), 'walled', len(walled), 'woods', len(strips), 'points', sum(len(p.exterior.coords) for p in strips), 'bunkers', len(bunkers), 'islands', islands)
    for d in decks: print('deck', d)

if __name__ == '__main__': main()
