"""Builds a course from open survey data and writes it to public/assets/<out>.json + .b64.txt

    pip install numpy scipy rasterio pyproj shapely pyarrow laspy lazrs pillow
    python tools/fetch_course.py

Sources
  Elevation  USGS 3DEP 1 m lidar terrain model (public domain)
  Trees      USGS lidar point cloud, NM_MRCOG_B1_2018 (public domain)
  Outlines   OpenStreetMap via Overture Maps (ODbL, credit OpenStreetMap contributors)
  Horizon    Terrain Tiles on AWS (USGS and others)

Every hole shares one frame. Its origin is the back tee of the 6th, the first hole built, with -z toward that
green and +x to the right: -z is close to west and +x close to north.
"""
import base64, io, json, math, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy, numpy as np, pyarrow.compute as pc, pyarrow.fs as pafs, pyarrow.parquet as pq
import rasterio, shapely
from PIL import Image
from pyproj import Transformer
from rasterio.windows import from_bounds
from scipy import ndimage as nd

COURSE = dict(
    out='dam9', name='Dam 9',
    tee=(357402.0, 3890064.0), green=(357255.0, 3890054.0),  # of the 6th, UTM 13N, metres
)
# Hole numbers repeat on the 18-hole course next door, so each feature is picked out by where it lies.
# Pars, stroke indexes and card yardages (back, middle, front) are from the club's scorecard as listed by GolfPass.
# `line` is the way the hole is meant to be played, from the tees to the green, drawn by hand over the mapped fairways.
HOLES = [
    dict(par=4, index=7, card=(388, 367, 340), green=(136, -268), tees=((-197, -278), (-190, -275), (-183, -273)), line=((-40, -238), (25, -216))),
    dict(par=4, index=5, card=(388, 330, 250), green=(84, 70), tees=((123, -212), (118, -198), (84, -145)), line=((72, -70), (58, -15))),
    dict(par=5, index=1, card=(548, 516, 450), green=(-402, 220), tees=((50, 91), (24, 76), (-35, 66)), line=((-130, 85), (-200, 120), (-300, 195))),
    dict(par=3, index=8, card=(175, 150, 125), green=(-276, 86), tees=((-403, 184), (-382, 173), (-361, 157)), line=[]),
    dict(par=4, index=6, card=(381, 333, 300), green=(-12, 29), tees=((-317, 58), (-286, 42), (-250, 38)), line=((-180, -5), (-120, -35), (-80, -2))),
    dict(par=3, index=9, card=(183, 150, 100), green=(0, -147), tees=((0, -1), (-4, -27), (5, -68)), line=[]),
    dict(par=4, index=3, card=(420, 396, 355), green=(-341, -265), tees=((-38, -168), (-59, -146), (-103, -136)), line=((-170, -130), (-250, -132), (-320, -235))),
    dict(par=4, index=4, card=(402, 385, 361), green=(-377, 117), tees=((-370, -245), (-364, -223), (-358, -204)), line=((-340, -60), (-342, 0), (-360, 60))),
    dict(par=5, index=2, card=(513, 490, 441), green=(-401, -253), tees=((-423, 183), (-419, 158), (-412, 127)), line=((-455, 30), (-447, -80), (-425, -190))),
]
OVERTURE = '2026-12-16.0'
DEM = ['USGS_1M_13_x35y390_NM_MRCOG_2018_C20', 'USGS_1M_13_x35y389_NM_MRCOG_2018_C20']
DEM_URL = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/NM_MRCOG_2018_C20/TIFF/%s.tif'
EPT = 'https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'
TILES = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/%d/%d/%d.png'
# Detailed ground in the hole frame: x min, x max, z min, z max.
EXTENT = (-540, 220, -360, 290)
TOWN_RADIUS = 1300

CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')); CACHE.mkdir(exist_ok=True)
OUT = Path(__file__).resolve().parent.parent / 'public/assets'
UTM = Transformer.from_crs(4326, 26913, always_xy=True)
MERC = Transformer.from_crs(26913, 3857, always_xy=True)
LL = Transformer.from_crs(26913, 4326, always_xy=True)

tee, green = np.array(COURSE['tee']), np.array(COURSE['green'])
fwd = (green - tee) / np.linalg.norm(green - tee)
right = np.array([fwd[1], -fwd[0]])
def to_hole(e, n): return (e - tee[0]) * right[0] + (n - tee[1]) * right[1], -((e - tee[0]) * fwd[0] + (n - tee[1]) * fwd[1])
def to_utm(x, z): return tee[0] + x * right[0] - z * fwd[0], tee[1] + x * right[1] - z * fwd[1]

def cached(name, make):
    f = CACHE / f'{name}.npy'
    if not f.exists(): np.save(f, make(), allow_pickle=True)
    return np.load(f, allow_pickle=True)

def fetch(url): return urllib.request.urlopen(url, timeout=90).read()

# ---------------------------------------------------------------- elevation
corners = np.array([to_utm(x, z) for x in EXTENT[:2] for z in EXTENT[2:]])
W, S = np.floor(corners.min(0)) - 5; E, N = np.ceil(corners.max(0)) + 5
def dem():
    out = np.full((int(N - S), int(E - W)), np.nan, np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
        for name in DEM:
            d = rasterio.open(DEM_URL % name)
            b, t = max(S, math.ceil(d.bounds.bottom)), min(N, math.floor(d.bounds.top))
            a = d.read(1, window=from_bounds(W, b, E, t, d.transform))
            r0 = int(N - t); part = out[r0:r0 + a.shape[0]]
            part[np.isnan(part)] = a[np.isnan(part)]
    return out
D = cached(f'dem-{W:.0f}-{S:.0f}-{E:.0f}-{N:.0f}', dem)
def ground(e, n, order=1): return nd.map_coordinates(D, [N - n - .5, e - W - .5], order=order, mode='nearest')

base = float(ground(*[np.array([v]) for v in green])[0])
xs, zs = np.arange(EXTENT[0], EXTENT[1] + 1), np.arange(EXTENT[2], EXTENT[3] + 1)
gx, gz = np.meshgrid(xs, zs)
heights = ground(*to_utm(gx, gz)) - base

# ---------------------------------------------------------------- outlines
px = os.environ.get('HTTPS_PROXY')
ca = os.path.expanduser('~/.ccr/ca-bundle.crt')
s3 = pafs.S3FileSystem(anonymous=True, region='us-west-2', **(dict(proxy_options=px, tls_ca_file_path=ca) if px else {}))
lon, lat = LL.transform(*tee)
def overture(theme, kind, columns, radius):
    dlat, dlon = radius / 111000, radius / (111000 * math.cos(math.radians(lat)))
    w, e, s, n = lon - dlon, lon + dlon, lat - dlat, lat + dlat
    def scan(path):
        f = pq.ParquetFile(s3.open_input_file(path)); m = f.metadata
        names = [m.schema.column(i).path for i in range(m.num_columns)]
        rows = []
        for g in range(m.num_row_groups):
            st = {k: m.row_group(g).column(names.index('bbox.' + k)).statistics for k in ('xmin', 'xmax', 'ymin', 'ymax')}
            if st['xmin'].min > e or st['xmax'].max < w or st['ymin'].min > n or st['ymax'].max < s: continue
            t = f.read_row_group(g, columns=columns + ['bbox']); b = t['bbox'].combine_chunks()
            keep = pc.and_(pc.and_(pc.less(b.field('xmin'), e), pc.greater(b.field('xmax'), w)),
                           pc.and_(pc.less(b.field('ymin'), n), pc.greater(b.field('ymax'), s)))
            rows += t.filter(keep).to_pylist()
        return rows
    root = f'overturemaps-us-west-2/release/{OVERTURE}/theme={theme}/type={kind}/'
    with ThreadPoolExecutor(32) as ex:
        return [r for rs in ex.map(scan, [f.path for f in s3.get_file_info(pafs.FileSelector(root))]) for r in rs]

def rings(row):
    g = shapely.from_wkb(row['geometry'])
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type == 'Polygon':
            x, z = to_hole(*UTM.transform(*np.array(p.exterior.coords)[:-1, :2].T))
            yield shapely.Polygon(np.c_[x, z])
def points(poly): return [[round(a, 2), round(b, 2)] for a, b in list(poly.exterior.coords)[:-1]]

land = cached('land', lambda: np.array(overture('base', 'land_use', ['class', 'geometry', 'source_tags'], 600), dtype=object))
water = cached('water', lambda: np.array(overture('base', 'water', ['class', 'geometry', 'source_tags'], 600), dtype=object))
houses = cached('houses', lambda: np.array(overture('buildings', 'building', ['geometry', 'height', 'num_floors'], TOWN_RADIUS), dtype=object))
window = shapely.box(EXTENT[0] + 4, EXTENT[2] + 4, EXTENT[1] - 4, EXTENT[3] - 4)
shapes = {k: [] for k in ('green', 'fairway', 'bunker', 'tee')}
for r in land:
    if r['class'] not in shapes: continue
    tags = dict(r['source_tags'] or [])
    for p in rings(r):
        if not p.intersects(window): continue
        if any(p.intersection(q['poly']).area > .5 * p.area for q in shapes[r['class']]): continue  # mapped twice
        shapes[r['class']].append(dict(poly=p, hole=tags.get('hole'), colour=tags.get('tee')))
ponds = []
for r in water:
    if dict(r['source_tags'] or []).get('golf') != 'water_hazard': continue
    for p in rings(r):
        if not p.intersects(window): continue
        inside = shapely.contains_xy(p.buffer(-2), gx, gz)
        level = float(np.percentile(heights[inside], 30)) if inside.any() else 0
        ponds.append(dict(outline=points(p), level=round(level, 2)))
# The arroyo and its side channels are dry sand and brush for most of the year.
washes = [points(p) for r in water if r['class'] in ('river', 'drain') for p in rings(r) if p.intersects(window) and p.area < 2e5]
property_ = shapely.union_all([p for r in land if r['class'] == 'golf_course' for p in rings(r)]).buffer(3).buffer(-1).intersection(shapely.box(*[EXTENT[i] for i in (0, 2, 1, 3)]))
property_ = max(getattr(property_, 'geoms', [property_]), key=lambda p: p.area).simplify(.5)

# ---------------------------------------------------------------- holes
def mapped(kind, at):
    i = min(range(len(shapes[kind])), key=lambda i: shapes[kind][i]['poly'].distance(shapely.Point(at)))
    assert shapes[kind][i]['poly'].contains(shapely.Point(at)), (kind, at)
    return i
holes = []
for number, h in enumerate(HOLES, 1):
    tees = [shapes['tee'][mapped('tee', t)]['poly'].centroid for t in h['tees']]
    assert all(property_.contains(t) for t in tees)
    holes.append(dict(number=number, par=h['par'], index=h['index'], green=mapped('green', h['green']), tees=[[round(t.x, 2), round(t.y, 2)] for t in tees], line=h['line']))

# ---------------------------------------------------------------- trees
def cloud():
    info = json.loads(fetch(EPT + 'ept.json')); b = info['bounds']
    (x0, y0), (x1, y1) = MERC.transform(W, S), MERC.transform(E, N)
    tree = {}
    def load(k): tree.update({a: c for a, c in json.loads(fetch(f'{EPT}ept-hierarchy/{k}.json')).items() if a not in tree or c != -1})
    load('0-0-0-0'); stack, keys = ['0-0-0-0'], []
    while stack:
        k = stack.pop()
        if k not in tree: continue
        d, x, y, z = map(int, k.split('-')); s = (b[3] - b[0]) / 2 ** d
        if b[0] + x * s > x1 or b[0] + (x + 1) * s < x0 or b[1] + y * s > y1 or b[1] + (y + 1) * s < y0: continue
        if tree[k] == -1: load(k)
        if tree.get(k, 0) > 0: keys.append(k)
        stack += [f'{d+1}-{2*x+i}-{2*y+j}-{2*z+l}' for i in (0, 1) for j in (0, 1) for l in (0, 1)]
    def read(k):
        p = laspy.read(io.BytesIO(fetch(f'{EPT}ept-data/{k}.laz')))
        x, y = np.array(p.x), np.array(p.y); m = (x > x0) & (x < x1) & (y > y0) & (y < y1)
        return np.c_[x[m], y[m], np.array(p.z)[m], np.array(p.classification)[m]]
    with ThreadPoolExecutor(16) as ex: P = np.concatenate(list(ex.map(read, keys)))
    P[:, 0], P[:, 1] = MERC.transform(P[:, 0], P[:, 1], direction='INVERSE')
    return P
P = cached(f'cloud-{W:.0f}-{S:.0f}-{E:.0f}-{N:.0f}', cloud)
above = P[:, 2] - ground(P[:, 0], P[:, 1])
px_, pz_ = to_hole(P[:, 0], P[:, 1])
ok = (P[:, 3] != 7) & (above < 32) & (px_ > EXTENT[0]) & (px_ < EXTENT[1]) & (pz_ > EXTENT[2]) & (pz_ < EXTENT[3])
px_, pz_, above = px_[ok], pz_[ok], above[ok]
CELL = .5
shape = (int((EXTENT[3] - EXTENT[2]) / CELL) + 1, int((EXTENT[1] - EXTENT[0]) / CELL) + 1)
canopy = np.zeros(shape); ij = (((pz_ - EXTENT[2]) / CELL).astype(int), ((px_ - EXTENT[0]) / CELL).astype(int))
np.maximum.at(canopy, ij, np.maximum(0, above))
canopy = nd.grey_closing(canopy, size=5)
smooth = nd.gaussian_filter(canopy, 1.6)
peaks = (smooth == nd.maximum_filter(smooth, size=9)) & (smooth > 1.8)
labels, count = nd.label(peaks)
crowns = nd.distance_transform_edt(labels == 0, return_indices=True, return_distances=False)
owner = labels[tuple(crowns)] * (smooth > 1.2)
roofs = shapely.union_all([p.buffer(1.5) for r in houses for p in rings(r) if p.intersects(window)])
shapely.prepare(roofs)
trees = []
for i, (r, c) in enumerate(nd.center_of_mass(peaks, labels, range(1, count + 1)), 1):
    x, z = EXTENT[0] + c * CELL, EXTENT[2] + r * CELL
    cells = owner == i; h = float(canopy[cells].max()) if cells.any() else 0
    radius = math.sqrt(cells.sum() * CELL ** 2 / math.pi)
    if h < 2.5 or radius < .8 or shapely.contains_xy(roofs, x, z): continue
    near = np.hypot(px_ - x, pz_ - z) < radius * .7
    # Surveyed in March: bare broadleaf crowns let most pulses through to the grass.
    solid = (above[near] > 1.5).mean() if near.any() else 0
    trees.append([round(x, 1), round(z, 1), round(h, 1), round(min(radius, 7), 1), int(solid > .62)])

# ---------------------------------------------------------------- horizon
RINGS, SPOKES, R0, R1 = 96, 360, 260, 45000
def tile(z, x, y):
    def load(): return np.array(Image.open(io.BytesIO(fetch(TILES % (z, x, y)))).convert('RGB')).astype(np.float32)
    a = cached(f't{z}-{x}-{y}', load)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
def terrain(e, n, zoom):
    lo, la = LL.transform(e, n); k = 2 ** zoom
    u = (lo + 180) / 360 * k; v = (1 - np.arcsinh(np.tan(np.radians(la))) / np.pi) / 2 * k
    out = np.zeros_like(u)
    for tx, ty in {(int(a), int(b)) for a, b in zip(np.floor(u).ravel(), np.floor(v).ravel())}:
        m = (np.floor(u) == tx) & (np.floor(v) == ty)
        out[m] = nd.map_coordinates(tile(zoom, tx, ty), [(v[m] - ty) * 256 - .5, (u[m] - tx) * 256 - .5], order=1, mode='nearest')
    return out
rad = R0 * (R1 / R0) ** (np.arange(RINGS) / (RINGS - 1)); ang = np.arange(SPOKES) / SPOKES * 2 * np.pi
cx, cz = (EXTENT[0] + EXTENT[1]) / 2, (EXTENT[2] + EXTENT[3]) / 2
hx, hz = cx + rad[:, None] * np.sin(ang), cz - rad[:, None] * np.cos(ang)
he, hn = to_utm(hx, hz)
far = np.zeros_like(hx)
for lo_, hi_, zoom in ((0, 2500, 14), (2500, 12000, 12), (12000, 1e9, 10)):
    m = (rad >= lo_) & (rad < hi_)
    far[m] = terrain(he[m], hn[m], zoom)
far -= base + rad[:, None] ** 2 / (2 * 6371000 * 1.16)  # curvature less refraction

# ---------------------------------------------------------------- town
town = []
for r in houses:
    for p in rings(r):
        box = p.minimum_rotated_rectangle
        if box.geom_type != 'Polygon' or box.area < 40: continue
        c = np.array(box.exterior.coords)[:4]; a, b = c[1] - c[0], c[2] - c[1]
        mid = c.mean(0); la, lb = np.hypot(*a), np.hypot(*b)
        e, n = to_utm(*mid); y = terrain(np.array([e]), np.array([n]), 14)[0] - base
        h = r['height'] or (r['num_floors'] or 1) * 3.2 + 1
        town.append([round(float(mid[0]), 1), round(float(mid[1]), 1), round(float(y), 1), round(float(la), 1), round(float(lb), 1),
                     round(math.atan2(a[1], a[0]), 3), round(float(h), 1)])

# ---------------------------------------------------------------- write
def out_shapes(kind): return [{k: v for k, v in dict(outline=points(s['poly']), hole=s['hole'], colour=s['colour']).items() if v} for s in shapes[kind]]
heading = math.degrees(math.atan2(fwd[0], fwd[1])) % 360
data = dict(
    name=COURSE['name'], holes=holes, bounds=points(property_), elevation=round(base, 1), heading=round(heading, 2),
    latitude=round(lat, 4), longitude=round(lon, 4),
    grid=dict(x=EXTENT[0], z=EXTENT[2], nx=len(xs), nz=len(zs), cell=1, scale=.002),
    horizon=dict(rings=RINGS, spokes=SPOKES, r0=R0, r1=R1, x=cx, z=cz, scale=.1),
    greens=out_shapes('green'), fairways=out_shapes('fairway'), bunkers=out_shapes('bunker'), tees=out_shapes('tee'),
    water=ponds, washes=washes, trees=trees, town=town,
    credits='Elevation and trees: USGS 3DEP. Course outlines and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
OUT.mkdir(parents=True, exist_ok=True)
(OUT / f"{COURSE['out']}.json").write_text(json.dumps(data, separators=(',', ':')))
(OUT / f"{COURSE['out']}.b64.txt").write_text(base64.b64encode(
    np.round(heights / .002).clip(-32767, 32767).astype('<i2').tobytes() + np.round(far / .1).astype('<i2').tobytes()).decode())
for h in holes:
    way = shapely.LineString([h['tees'][0], *h['line'], shapes['green'][h['green']]['poly'].centroid])
    print('hole', h['number'], 'measures', round(way.length / .9144), 'yards, card says', HOLES[h['number'] - 1]['card'][0])
print('base', base, 'heading', heading, {k: len(v) for k, v in shapes.items()}, 'ponds', [p['level'] for p in ponds])
print('trees', len(trees), 'conifers', sum(t[4] for t in trees), 'heights', np.percentile([t[2] for t in trees], [5, 50, 95]), 'town', len(town))
print('heights', heights.min(), heights.max(), 'horizon', far.min(), far.max())
