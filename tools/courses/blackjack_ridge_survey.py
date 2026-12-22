"""Where the woods, the bare rock and the creek lie at The Canyons at Blackjack Ridge. Writes blackjack-ridge-survey.json.

    python tools/courses/blackjack_ridge_survey.py

It reads the map that `fetch_course.py blackjack-ridge` leaves in the course cache, so run that once first, and again afterwards.

The lidar was flown in the winter of 2016 to 2017 with more than 20 points on each square metre, so the forest floor shows between bare
branches. The woods are post oak and blackjack oak standing in their own leaves, not in mown grass, so their floor is outlined here.
Rock is laid bare where the canyon walls are too steep for soil, and where the USGS photograph of 2022 shows pale ground.
The map draws the creek as long thin outlines that fall several metres. It is cut here into short reaches, each level.

Everything works on 1 m cells over BOX, UTM 14N, rows running north to south. Fetched data is kept in the course cache.
"""
import io, json, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy, numpy as np, shapely
from PIL import Image
from pyproj import Transformer
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
LIDAR = 'https://usgs-lidar-public.s3.amazonaws.com/USGS_LPC_OK_Woodward_UTM15_%s/'
FLIGHTS = ('B3_2016__LAS_2018', 'B6_2016_LAS_2019')
PHOTO = 'OK_Sand_Springs_20220421'
BOX = W, S, E, N = 760280, 4005330, 761570, 4006370
SHAPE = (N - S, E - W)
X0, Y0 = 760900.0, 4005850.0  # the frame's zero, as in blackjack-ridge.py
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'blackjack-ridge'; CACHE.mkdir(parents=True, exist_ok=True)
MERC = Transformer.from_crs(26914, 3857, always_xy=True); UTM = Transformer.from_crs(4326, 26914, always_xy=True)
AT = from_origin(W, N, 1, 1)
# The map has no outline for the property. This one, in metres from UTM 14N (760000, 4005000), follows the roads, the back fences and the
# edge of the woods round the holes. The woods and canyons between holes are in bounds.
PROPERTY = [(460, 1218), (562, 1218), (640, 1172), (705, 1128), (775, 1180), (780, 1235), (838, 1350), (884, 1318), (940, 1248), (1012, 1182), (1040, 1130), (1102, 1086), (1130, 1036), (1146, 985), (1185, 964), (1300, 951), (1392, 936), (1396, 952), (1434, 952), (1436, 900), (1428, 830), (1434, 742), (1462, 682), (1494, 620), (1508, 560), (1500, 520), (1496, 460), (1466, 432), (1436, 398), (1398, 392), (1378, 384), (1340, 384), (1322, 420), (1316, 488), (1268, 492), (1248, 490), (1218, 580), (1172, 652), (1184, 712), (1120, 700), (1060, 700), (1000, 686), (940, 674), (880, 688), (850, 716), (826, 744), (700, 752), (642, 744), (562, 722), (504, 680), (452, 630), (412, 596), (382, 602), (338, 636), (330, 660), (400, 706), (452, 744), (468, 785), (466, 900), (456, 930)]
OUT = HERE / 'blackjack-ridge-survey.json'

def _get(url): return urllib.request.urlopen(url, timeout=90).read()
def points(flight):
    """x, y, z and class of every return of one flight in the box."""
    f = CACHE / f'survey-{flight}.npy'
    if f.exists(): return np.load(f)
    url = LIDAR % flight; b = json.loads(_get(url + 'ept.json'))['bounds']; mx, my = MERC.transform([W, W, E, E], [S, N, S, N]); x0, x1, y0, y1 = min(mx), max(mx), min(my), max(my)
    tree, stack, keys = {}, ['0-0-0-0'], []
    def load(k): tree.update({a: c for a, c in json.loads(_get(f'{url}ept-hierarchy/{k}.json')).items() if a not in tree or c != -1})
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
        p = laspy.read(io.BytesIO(_get(f'{url}ept-data/{k}.laz'))); x, y = np.array(p.x), np.array(p.y); m = (x > x0) & (x < x1) & (y > y0) & (y < y1)
        return np.c_[x[m], y[m], np.array(p.z)[m], np.array(p.classification)[m]]
    with ThreadPoolExecutor(24) as ex: P = np.concatenate(list(ex.map(read, keys)))
    P[:, 0], P[:, 1] = MERC.transform(P[:, 0], P[:, 1], direction='INVERSE')
    P = P[(P[:, 0] > W) & (P[:, 0] < E) & (P[:, 1] > S) & (P[:, 1] < N) & np.isin(P[:, 3], (1, 2))]
    np.save(f, P); return P

def surfaces():
    """Height of the ground, and of the tallest return above it."""
    P = np.concatenate([points(f) for f in FLIGHTS]); cell = np.floor(N - P[:, 1]).astype(int).clip(0, SHAPE[0] - 1) * SHAPE[1] + np.floor(P[:, 0] - W).astype(int).clip(0, SHAPE[1] - 1); g = P[:, 3] == 2; size = SHAPE[0] * SHAPE[1]
    count, total = (nd.gaussian_filter(np.bincount(cell[g], v, size).reshape(SHAPE).astype(float), .7) for v in (None, P[g, 2]))
    ground = total / np.maximum(count, 1e-6); ground = ground[tuple(nd.distance_transform_edt(count < .02, return_distances=False, return_indices=True))]
    top = np.full(size, -1e3); np.maximum.at(top, cell, P[:, 2]); top = (top.reshape(SHAPE) - ground).clip(0, 40)
    return ground, top

def photo():
    out = CACHE / 'survey-photo.png'
    if not out.exists(): subprocess.run([sys.executable, '-I', str(HERE.parent / 'fetch_aerial.py'), PHOTO, '26914', *map(str, BOX), str(out)], check=True)
    a = np.asarray(Image.open(out).convert('RGB')).astype(np.float32); return a.reshape(SHAPE[0], 2, SHAPE[1], 2, 3).mean((1, 3))

def cells(polys, grow=0):
    out = [p.buffer(grow) for p in polys if not p.is_empty]
    return rasterize(out, SHAPE, transform=AT, all_touched=True).astype(bool) if out else np.zeros(SHAPE, bool)

def outlines(mask, least, tol, overlap=0):
    """The mask as plain outlines in the frame. One with a clearing in it is cut there in two, a little overlapped so no seam shows."""
    out = []
    def add(p):
        if p.area < least: return
        gaps = [r for r in p.interiors if shapely.Polygon(r).area > 90]
        if not gaps: out.append([(round(x - X0, 1), round(Y0 - y, 1)) for x, y in p.exterior.simplify(tol).coords[:-1]]); return
        x = shapely.Polygon(gaps[0]).centroid.x; a, b, c, d = p.bounds
        for half in (shapely.box(a - 1, b - 1, x + overlap, d + 1), shapely.box(x - overlap, b - 1, c + 1, d + 1)):
            q = p.intersection(half)
            for part in getattr(q, 'geoms', [q]):
                if part.geom_type == 'Polygon': add(part)
    for g, v in shapes(mask.astype(np.uint8), mask, transform=AT): add(shapely.geometry.shape(g).buffer(0))
    return out

def reaches(creek, step=11):
    """A creek as short pieces in order downstream, each with an outline in the frame."""
    x0, y0, x1, y1 = (int(v) for v in creek.bounds); at = from_origin(x0 - 2, y1 + 3, .5, .5); wet = rasterize([creek], ((y1 - y0 + 6) * 2, (x1 - x0 + 6) * 2), transform=at, all_touched=True).astype(bool)
    def spread(seed):
        far, front, i = np.full(wet.shape, -1), seed, 0
        while front.any(): far[front] = i; i += 1; front = nd.binary_dilation(front, np.ones((3, 3))) & wet & (far < 0)
        return far
    first = np.zeros_like(wet); first[tuple(np.argwhere(wet)[0])] = True
    end = np.zeros_like(wet); f = spread(first); end[np.unravel_index(f.argmax(), f.shape)] = True
    far = spread(end); n = max(1, round(far.max() * .5 / step)); part = np.where(far >= 0, (far * n // (far.max() + 1)), -1)
    middles = [np.argwhere(part == i).mean(0) for i in range(n)]
    middles = shapely.MultiPoint([(at.c + (c + .5) * .5, at.f - (r + .5) * .5) for r, c in middles])
    pieces = [creek] if n == 1 else [creek.intersection(c) for c in shapely.voronoi_polygons(middles, extend_to=creek).geoms]
    return [q for p in pieces for q in getattr(p, 'geoms', [p]) if q.geom_type == 'Polygon' and q.area > 6]

def weeds(turf, built, hard):
    """Height of the grass nobody mows, in metres. Photographs show it waist high wherever the ground is too steep for a mower: along the canyon rims and
    down the banks until the woods close over."""
    ground, top = surfaces(); far = lambda m: nd.distance_transform_edt(~m)
    gy, gx = np.gradient(nd.gaussian_filter(ground, 2)); steep = nd.gaussian_filter(np.hypot(gx, gy), 1.5) > .3
    woods = nd.gaussian_filter((top > 2.5).astype(np.float32), 5) > .5
    wild = nd.binary_opening(steep, iterations=2) & (far(turf) > 5) & (far(built) > 8) & (far(hard) > 1.6) & (nd.distance_transform_edt(woods) < 9)
    labels, n = nd.label(wild); size = np.bincount(labels.ravel()); wild &= size[labels] > 60
    patch = nd.gaussian_filter(np.random.default_rng(4).standard_normal(SHAPE), 5); patch /= np.abs(patch).max()
    return nd.gaussian_filter(np.where(wild, .72 + .35 * patch, 0), .7).astype(np.float32)

def survey(land, ways, houses):
    """Called with the map's rows. Returns the outlines the course file adds."""
    def utm(rows, *kinds): return [p for r in rows if not kinds or r['class'] in kinds for g in [shapely.transform(shapely.from_wkb(r['geometry']), lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])])] for p in getattr(g, 'geoms', [g])]
    ground, top = surfaces(); rgb = photo()
    mown = cells(utm(land, 'green', 'fairway', 'tee', 'driving_range', 'bunker'), 3); laid = cells(utm(ways), 3) | cells(utm(houses), 4)
    wet = cells(utm(land, 'water_hazard', 'lateral_water_hazard'), 1.5)
    # Forest is where crowns close over nearly everything, not where single trees stand in the rough.
    crowns = nd.gaussian_filter((top > 2.5).astype(np.float32), 5); woods = nd.binary_opening(crowns > .5, iterations=3) & ~mown & ~wet
    gy, gx = np.gradient(nd.gaussian_filter(ground, 1)); steep = np.degrees(np.arctan(np.hypot(gx, gy)))
    cliff = nd.binary_closing(steep > 39, iterations=1) & ~mown & ~laid & ~wet
    r, g, b = np.moveaxis(nd.gaussian_filter(rgb, (1, 1, 0)), 2, 0); pale = nd.binary_opening((r > g - 2) & (r + g + b > 400) & (top < 1.5)) & ~mown & ~laid & ~wet
    print('woods', round(woods.mean(), 2), 'cliff m2', cliff.sum(), 'pale m2', pale.sum())
    inside = cells([shapely.Polygon([(760000 + e, 4005000 + n) for e, n in PROPERTY])], 12); inside[:, :310] = False  # not the car park and the range
    creeks = [q for p in utm(land, 'water_hazard') if p.area < 600 and p.length > 60 for q in reaches(p)]
    frame = lambda p: [(round(x - X0, 2), round(Y0 - y, 2)) for x, y in p.exterior.coords[:-1]]
    return dict(woods=outlines(woods, 400, 1.2, 4), rock=outlines(nd.binary_dilation(cliff | pale) & inside & ~mown & ~laid & ~wet, 40, .7, 2), creek=[frame(p) for p in creeks])

if __name__ == '__main__':
    out = survey(*(list(np.load(CACHE / f'{k}.npy', allow_pickle=True)) for k in ('land', 'ways', 'houses'))); OUT.write_text(json.dumps(out, separators=(',', ':')) + '\n'); print({k: (len(v), sum(map(len, v))) for k, v in out.items()}, OUT.stat().st_size)
