"""Builds one course from open survey data.

    pip install numpy scipy rasterio pyproj shapely pyarrow laspy lazrs pillow pymupdf
    python tools/fetch_course.py dam9

Reads tools/courses/<id>.py and writes public/assets/<id>.json, <id>.b64.txt and the picker's card, src/courses/<id>.json.
tools/courses/README.md describes every setting a course can give.

Sources
  Elevation  USGS 3DEP lidar terrain models (public domain), or any raster or lidar the config names
  Trees      USGS lidar point clouds (public domain)
  Outlines   OpenStreetMap via Overture Maps (ODbL, credit OpenStreetMap contributors)
  Turf       Copernicus Sentinel-2 summer images: where the ground is watered and where it is bare
  Photo      USGS US Topo maps carry an aerial photograph (public domain), used to find bare ground
  Horizon    Terrain Tiles on AWS (USGS and others)

Everything shares one frame in metres. Its origin is COURSE['origin'], -z runs toward COURSE['toward'] and +x to the right.
"""
import base64, importlib.util, io, json, math, os, re, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy, numpy as np, pyarrow.compute as pc, pyarrow.fs as pafs, pyarrow.parquet as pq
import rasterio, shapely
from PIL import Image
from pyproj import Transformer
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ID = sys.argv[1]
ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('course', ROOT / f'tools/courses/{ID}.py')
config = importlib.util.module_from_spec(spec); spec.loader.exec_module(config)
COURSE, HOLES = config.COURSE, config.HOLES
OVERTURE = '2026-12-16.0'
USGS = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/%s.tif'
TILES = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/%d/%d/%d.png'
SENTINEL = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/'
EXTENT = COURSE['extent']  # detailed ground: x min, x max, z min, z max
CX, CZ = (EXTENT[0] + EXTENT[1]) / 2, (EXTENT[2] + EXTENT[3]) / 2
REACH = math.hypot(EXTENT[1] - EXTENT[0], EXTENT[3] - EXTENT[2]) / 2
TOWN_RADIUS = COURSE.get('town_radius', REACH + 800)

CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / ID; CACHE.mkdir(exist_ok=True, parents=True)
OUT = ROOT / 'public/assets'
EPSG = COURSE['epsg']
UTM = Transformer.from_crs(4326, EPSG, always_xy=True)
MERC = Transformer.from_crs(EPSG, 3857, always_xy=True)
LL = Transformer.from_crs(EPSG, 4326, always_xy=True)

tee, green = np.array(COURSE['origin']), np.array(COURSE['toward'])
fwd = (green - tee) / np.linalg.norm(green - tee)
right = np.array([fwd[1], -fwd[0]])
def to_hole(e, n): return (e - tee[0]) * right[0] + (n - tee[1]) * right[1], -((e - tee[0]) * fwd[0] + (n - tee[1]) * fwd[1])
def to_utm(x, z): return tee[0] + x * right[0] - z * fwd[0], tee[1] + x * right[1] - z * fwd[1]

def cached(name, make):
    f = CACHE / f'{name}.npy'
    if not f.exists(): np.save(f, make(), allow_pickle=True)
    return np.load(f, allow_pickle=True)

def fetch(url):
    import time
    for attempt in range(4):
        try: return urllib.request.urlopen(url, timeout=90).read()
        except (OSError, TimeoutError):
            if attempt==3: raise
            time.sleep(1.5*(attempt+1))

# ---------------------------------------------------------------- elevation
corners = np.array([to_utm(x, z) for x in EXTENT[:2] for z in EXTENT[2:]])
W, S = np.floor(corners.min(0)) - 5; E, N = np.ceil(corners.max(0)) + 5
def dem():
    if hasattr(config, 'dem'): return config.dem(W, S, E, N)  # a course may build its own ground, as rows from the north
    out = np.full((int(N - S), int(E - W)), np.nan, np.float32); at = from_origin(W, N, 1, 1)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
        for name in COURSE['dem']:
            part = np.full(out.shape, np.nan, np.float32)
            with rasterio.open(name if '/' in name[:1] or '://' in name else USGS % name) as d:
                reproject(rasterio.band(d, 1), part, dst_transform=at, dst_crs=EPSG, dst_nodata=np.nan, resampling=Resampling.bilinear)
            out[np.isnan(out)] = part[np.isnan(out)]
    gaps = np.isnan(out)
    if gaps.any():
        print('ground has gaps over', round(gaps.mean() * 100, 2), '% of the window, filled from the nearest measured spot')
        out = out[tuple(nd.distance_transform_edt(gaps, return_distances=False, return_indices=True))]
    return out
D = cached(f'dem-{W:.0f}-{S:.0f}-{E:.0f}-{N:.0f}', dem)
def ground(e, n, order=1): return nd.map_coordinates(D, [N - n - .5, e - W - .5], order=order, mode='nearest')

base = float(ground(*[np.array([v]) for v in green])[0])
CELL_ = COURSE.get('cell', 1)  # a very large course can use 1.5 or 2 to stay small
xs, zs = np.arange(EXTENT[0], EXTENT[1] + CELL_, CELL_), np.arange(EXTENT[2], EXTENT[3] + CELL_, CELL_)
gx, gz = np.meshgrid(xs, zs)
heights = ground(*to_utm(gx, gz)) - base

# ---------------------------------------------------------------- outlines
px = os.environ.get('HTTPS_PROXY')
ca = os.environ.get('SSL_CERT_FILE') or os.path.expanduser('~/.ccr/ca-bundle.crt')
s3 = pafs.S3FileSystem(anonymous=True, region='us-west-2', **(dict(proxy_options=px, tls_ca_file_path=ca) if px else {}))
lon, lat = LL.transform(*to_utm(CX, CZ))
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

def settle(x, z):
    """A course whose map sits off the surveyed ground says how to move it, in eastings and northings."""
    return to_hole(*config.settle(*to_utm(np.asarray(x), np.asarray(z)))) if hasattr(config, 'settle') else (x, z)
PLAYED = ('green', 'fairway', 'bunker', 'tee', 'driving_range')
def rings(row):
    g = shapely.from_wkb(row['geometry'])
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type == 'Polygon':
            x, z = to_hole(*UTM.transform(*np.array(p.exterior.coords)[:-1, :2].T))
            yield shapely.Polygon(np.array(settle(x, z) if row.get('class') in PLAYED else (x, z)).T)
def points(poly): return [[round(a, 2), round(b, 2)] for a, b in list(poly.exterior.coords)[:-1]]

def lines(row):
    g = shapely.from_wkb(row['geometry'])
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type == 'LineString': yield shapely.LineString(np.array(settle(*to_hole(*UTM.transform(*np.array(p.coords)[:, :2].T))) if row['class'] in ('path', 'footway', 'service', 'track', 'cycleway') else to_hole(*UTM.transform(*np.array(p.coords)[:, :2].T))).T)
def table(name, theme, kind, columns, radius): return cached(name, lambda: np.array(overture(theme, kind, columns, radius) or [None], dtype=object))
def some(rows): return [r for r in rows if r is not None]

land = some(table('land', 'base', 'land_use', ['class', 'geometry', 'source_tags'], REACH + 100))
water = some(table('water', 'base', 'water', ['class', 'geometry', 'source_tags'], REACH + 100))
houses = some(table('houses', 'buildings', 'building', ['geometry', 'height', 'num_floors'], TOWN_RADIUS))
ways = some(table('ways', 'transportation', 'segment', ['class', 'subclass', 'subtype', 'geometry', 'road_flags'], REACH + 100))
if COURSE.get('mapped') is False: land, water, ways = [], [], []  # a course traced by hand says it all itself; only buildings come from the map
extent = shapely.box(EXTENT[0], EXTENT[2], EXTENT[1], EXTENT[3]); window = extent.buffer(-4, join_style='mitre')

# Hand-drawn outlines and corrections. Points are in the frame, or in degrees with lonlat=True.
def place(points): return [tuple(p) for p in np.c_[to_hole(*UTM.transform(*np.array(points, float).T))]] if COURSE.get('lonlat') else [tuple(p) for p in (np.array(settle(*np.array(points, float).T)).T.tolist() if hasattr(config, 'settle') else points)]
added = {k: [shapely.Polygon(place(o)).buffer(0) for o in v] for k, v in COURSE.get('add', {}).items()}
dropped = {k: [shapely.Point(place([p])[0]) for p in v] for k, v in COURSE.get('drop', {}).items()}
def keep(kind, p): return not any(p.contains(q) for q in dropped.get(kind, []))

shapes = {k: [dict(poly=p, hole=None, colour=None) for p in added.get(k, [])] for k in ('green', 'fairway', 'bunker', 'tee')}
for r in land:
    if r['class'] not in shapes: continue
    tags = dict(r['source_tags'] or [])
    for p in rings(r):
        if not p.intersects(window) or not keep(r['class'], p): continue
        if any(p.intersection(q['poly']).area > .5 * p.area for q in shapes[r['class']]): continue  # mapped twice
        shapes[r['class']].append(dict(poly=p, hole=tags.get('hole'), colour=tags.get('tee')))
if hasattr(config, 'clay'):  # how orange the sand of each bunker is
    for b in shapes['bunker']: p = b['poly'].representative_point(); b['clay'] = config.clay(p.x, p.y)
ponds = []
timber = [shapely.Polygon(place(o)).buffer(0) for o in COURSE.get('walled', [])]  # ponds with upright timber for banks
WET = COURSE.get('water_classes', ())  # other mapped water to fill, such as ('river', 'pond', 'lake')
wet = added.get('water', []) + [p for r in water if dict(r['source_tags'] or []).get('golf') in ('water_hazard', 'lateral_water_hazard') or r['class'] in WET for p in rings(r)]
if (gap := COURSE.get('join_water', 0) / 2):  # a stream mapped in pieces, broken at its bridges
    one = shapely.union_all([p for p in wet if p.intersects(window)]).buffer(gap, join_style='mitre').buffer(-gap, join_style='mitre'); wet = list(getattr(one, 'geoms', [one]))
for p in wet:
    if not p.intersects(window) or not keep('water', p): continue
    p = p.intersection(extent)
    for q in getattr(p, 'geoms', [p]):
        if q.geom_type != 'Polygon' or q.area < 15 or any(q.intersection(shapely.Polygon(o['outline'])).area > .5 * q.area for o in ponds): continue
        inside = shapely.contains_xy(q.buffer(-2), gx, gz)
        if not inside.any(): inside = shapely.contains_xy(q.buffer(.7), gx, gz)
        ponds.append(dict(outline=points(q), level=round(float(np.percentile(heights[inside], 30)) if inside.any() else 0, 2), **({'walled': True} if any(q.intersection(t).area > .5 * q.area for t in timber) else {})))
# The open sea is a penalty area too. It is drawn by a sheet of its own, and the course file gives the ground beneath it.
for p in added.get('sea', []):
    for q in getattr(p.intersection(extent), 'geoms', [p.intersection(extent)]):
        if q.geom_type == 'Polygon' and q.area > 0: ponds.append(dict(outline=points(q), level=round(COURSE['sea'] - base, 2), sea=True))
if COURSE.get('level_ponds'):  # water cut into pieces that meet or overlap is one sheet
    shapes_ = [shapely.Polygon(o['outline']).buffer(.3) for o in ponds]; root = list(range(len(ponds)))
    def top(i):
        while root[i] != i: i = root[i]
        return i
    for i in range(len(ponds)):
        for j in range(i + 1, len(ponds)):
            if shapes_[i].intersects(shapes_[j]): root[top(j)] = top(i)
    for k in {top(i) for i in range(len(ponds))}:
        group = [i for i in range(len(ponds)) if top(i) == k]; level = round(float(np.median(np.repeat([ponds[i]['level'] for i in group], [max(1, int(shapes_[i].area / 100)) for i in group]))), 2)
        for i in group: ponds[i]['level'] = level
# Arroyos and storm channels are dry sand for most of the year.
washes = [points(p) for r in water if r['class'] in ('river', 'drain') and 'river' not in WET for p in rings(r) if p.intersects(window) and p.area < 2e5] + [points(p) for p in added.get('wash', [])]
if 'bounds' in COURSE: property_ = shapely.Polygon(place(COURSE['bounds'])).difference(shapely.union_all([shapely.Polygon(place(o)) for o in COURSE.get('outside', [])]))
else: property_ = shapely.union_all([p for r in land if r['class'] == 'golf_course' for p in rings(r)]).buffer(3).buffer(-1)
if 'grounds' in COURSE:  # land that belongs to the course though the map leaves it out, such as round a clubhouse
    property_ = shapely.union_all([property_, *[shapely.Polygon(place(o)) for o in COURSE['grounds']]])
property_ = property_.intersection(extent)
property_ = max(getattr(property_, 'geoms', [property_]), key=lambda p: p.area).simplify(.5)

# ---------------------------------------------------------------- paths
WIDTH = dict(path=2.4, footway=1.6, cycleway=3, track=3, service=5, residential=8.5, unclassified=8, tertiary=11, secondary=15, primary=18, motorway=24, trunk=22)
paths = []
for r in ways:
    if r['subtype'] != 'road' or r['class'] not in WIDTH or r['subclass'] in ('parking_aisle', 'crosswalk'): continue
    for l in lines(r):
        l = l.intersection(extent)
        for q in getattr(l, 'geoms', [l]):
            if q.geom_type != 'LineString' or q.length < 3 or not keep('path', q.buffer(3)): continue
            cart = r['class'] in ('path', 'footway', 'cycleway', 'track', 'service') and q.intersection(property_).length > .5 * q.length
            # Some clubs have walking paths of sand and earth, not concrete.
            kind = COURSE.get('path_kind', 'cart') if cart else 'road'
            paths.append(dict(line=[[round(a, 2), round(b, 2)] for a, b in q.simplify(.15).coords], width=2.4 if kind == 'cart' else 1.8 if cart else WIDTH[r['class']], kind=kind))
if COURSE.get('lots'):  # mapped car parks, laid as side-by-side strips of asphalt
    for r in some(table('lots', 'base', 'infrastructure', ['class', 'geometry', 'source_tags'], REACH + 100)):
        if r['class'] != 'parking' or dict(r['source_tags'] or []).get('parking') == 'multi-storey': continue
        for p in rings(r):
            lot = p.intersection(extent).buffer(-4.5); x0, z0, x1, z1 = lot.bounds if not lot.is_empty else (0, 0, 0, 0)
            for z in np.arange(z0 + .5, z1, 7.5):
                row = shapely.LineString([(x0 - 1, z), (x1 + 1, z)]).intersection(lot)
                for q in getattr(row, 'geoms', [row]):
                    if q.geom_type == 'LineString' and q.length > 2: paths.append(dict(line=[[round(a, 1), round(b, 1)] for a, b in q.coords], width=10, kind='road'))
# A road that a deck carries is not painted on the ground underneath.
carried = shapely.union_all([shapely.LineString(place(d['line'])).buffer(d['width'] / 2, cap_style='flat') for d in COURSE.get('decks', []) if d['kind'] == 'road'])
if not carried.is_empty:
    cut = [(p, shapely.LineString(p['line']).difference(carried)) if p['kind'] == 'road' else (p, shapely.LineString(p['line'])) for p in paths]
    paths = [{**p, 'line': [[round(a, 2), round(b, 2)] for a, b in q.coords]} for p, g in cut for q in getattr(g, 'geoms', [g]) if q.geom_type == 'LineString' and q.length > 1]
for p in COURSE.get('paths', []): paths.append(dict(line=[[round(a, 2), round(b, 2)] for a, b in place(p['line'])], width=p.get('width', 2.4), kind=p.get('kind', 'cart')))
if COURSE.get('paths_in'):  # a cart stops at the out-of-bounds edge, so the edge steps round any cart path that leaves the property
    verge = shapely.union_all([shapely.LineString(p['line']).buffer(10) for p in paths if p['kind'] == 'cart'])
    joined = property_.union(verge).intersection(extent); joined = max(getattr(joined, 'geoms', [joined]), key=lambda p: p.area).simplify(.5)
    edge = list(joined.exterior.coords)[:-1]
    for ring in joined.interiors:  # land the paths ring stays out: the one outline runs in to it along a slit of no width, round it and back
        if shapely.Polygon(ring).area < 2000: continue
        hole = list(ring.coords)[:-1]; i, j = min(((i, j) for i in range(len(edge)) for j in range(len(hole))), key=lambda k: math.dist(edge[k[0]], hole[k[1]]))
        edge = edge[:i + 1] + hole[j:] + hole[:j + 1] + edge[i:]
    property_ = shapely.Polygon(edge)

# ---------------------------------------------------------------- holes
def mapped(kind, at):
    i = min(range(len(shapes[kind])), key=lambda i: shapes[kind][i]['poly'].distance(shapely.Point(at)))
    assert shapes[kind][i]['poly'].contains(shapely.Point(at)), (kind, at)
    return i
holes, teeing = [], []  # and which outline each hole's tees stand on
for number, h in enumerate(HOLES, 1):
    # One long teeing ground can serve several sets of tees, so a tee on a shared outline stays where the config puts it.
    at = [mapped('tee', t) for t in place(h['tees'])]
    tees = [shapes['tee'][i]['poly'].centroid if at.count(i) == 1 and not h.get('exact') else shapely.Point(t) for i, t in zip(at, place(h['tees']))]
    assert all(property_.contains(t) for t in tees), (number, [(round(t.x, 1), round(t.y, 1)) for t in tees], property_.bounds)
    own = mapped('green', place([h['green']])[0]); teeing.append(at)
    holes.append(dict(number=number, par=h['par'], index=h['index'], green=own, tees=[[round(t.x, 2), round(t.y, 2)] for t in tees], line=[[round(a, 1), round(b, 1)] for a, b in place(h['line'])] if h['line'] else [], **{k: h[k] for k in ('name', 'flag') if k in h}))
# Two holes on one green each keep to their own part of it.
for h, given in zip(holes, HOLES):
    if sum(o['green'] == h['green'] for o in holes) > 1 and COURSE.get('lonlat') is None and any(o is not given and o['green'] != given['green'] for o, p in zip(HOLES, holes) if p['green'] == h['green']): h['at'] = [round(v, 1) for v in given['green']]

# ---------------------------------------------------------------- level tees
# Each teeing ground slides up to 4 m (`tee_slide`) onto the flat of its own pad. A metre of survey also rounds off a small pad, so
# the ground under it is then made as level as a real one: a plane that drains at no more than 1 in 80, run out into the slope around
# it over 3 m.
if COURSE.get('level_tees'):
    steep = np.hypot(*np.gradient(nd.gaussian_filter(heights, .7), CELL_)); slide = COURSE.get('tee_slide', 4)
    for i, t in enumerate(shapes['tee']):
        p = t['poly']; x0, z0, x1, z1 = p.bounds; X, Z = np.meshgrid(np.arange(x0, x1, .5), np.arange(z0, z1, .5)); k = shapely.contains_xy(p, X, Z); X, Z = X[k], Z[k]
        def slope(dx, dz): return nd.map_coordinates(steep, [(Z + dz - EXTENT[2]) / CELL_, (X + dx - EXTENT[0]) / CELL_], order=1, mode='nearest').mean() + .004 * math.hypot(dx, dz)
        dx, dz = min(((x, z) for x in np.arange(-slide, slide + .5, .5) for z in np.arange(-slide, slide + .5, .5) if math.hypot(x, z) <= slide), key=lambda d: slope(*d))
        p = t['poly'] = shapely.affinity.translate(p, dx, dz)
        for h, own in zip(holes, teeing): h['tees'] = [[round(x + float(dx), 2), round(z + float(dz), 2)] if o == i else [x, z] for (x, z), o in zip(h['tees'], own)]
        x0, z0, x1, z1 = p.bounds; k = (gx > x0 - 6) & (gx < x1 + 6) & (gz > z0 - 6) & (gz < z1 + 6)
        off = shapely.distance(p, shapely.points(gx[k], gz[k])); on = off == 0; h_ = heights[k]
        if on.sum() < 4: continue
        c = np.linalg.lstsq(np.c_[gx[k][on] - gx[k][on].mean(), gz[k][on] - gz[k][on].mean(), np.ones(on.sum())], h_[on], rcond=None)[0]; c[2] = np.median(h_[on])
        c[:2] *= min(1, 1 / 80 / max(np.hypot(*c[:2]), 1e-9)); flat = c[0] * (gx[k] - gx[k][on].mean()) + c[1] * (gz[k] - gz[k][on].mean()) + c[2]
        mix = np.clip((3.6 - off) / 3, 0, 1); mix = mix * mix * (3 - 2 * mix); heights[k] = h_ * (1 - mix) + flat * mix

# A course may specify a small, surveyed-grid grading correction without moving its tees.
if hasattr(config, 'grade_tees'): config.grade_tees(heights, gx, gz)

# ---------------------------------------------------------------- practice
def practice(plan):
    """The range, putting greens and chipping greens of a course, checked against its outlines."""
    out = {}
    if 'range' in plan:
        r = plan['range']; tee, far = (np.array(place([r[k]])[0]) for k in ('tee', 'toward')); reach = np.linalg.norm(far - tee); on = (far - tee) / reach; across = np.array([-on[1], on[0]])
        assert shapes['tee'][mapped('tee', tuple(tee))]
        # Flags stand on greens where the range has them, and otherwise at yardages along it.
        targets = [dict(x=round(c.x, 2), z=round(c.y, 2), green=i) for i in (mapped('green', p) for p in place(r['greens']))  for c in [shapes['green'][i]['poly'].representative_point()]] if r.get('greens') else []
        for yards, side in r.get('flags', []): x, z = tee + on * math.sqrt((yards * .9144) ** 2 - side ** 2) + across * side; targets.append(dict(x=round(float(x), 2), z=round(float(z), 2)))
        targets.sort(key=lambda t: math.dist(tee, (t['x'], t['z'])))
        assert targets and all(property_.contains(shapely.Point(t['x'], t['z'])) for t in targets), 'range flags must lie inside the property'
        out['range'] = dict(tee=[round(float(v), 2) for v in tee], toward=[round(float(v), 2) for v in far], width=r['width'], targets=targets)
        print('range', round(reach / .9144), 'yards, flags at', [round(math.dist(tee, (t['x'], t['z'])) / .9144) for t in targets])
    for kind in ('putting', 'chipping'):
        if plan.get(kind): out[kind] = [mapped('green', p) for p in place(plan[kind])]
    return out
assert COURSE.get('practice'), 'Every course needs its practice ground: see "The practice ground" in tools/courses/README.md'

# ---------------------------------------------------------------- prairie
# A course in tall grass says where it stands and how high, on the 1 m cells its own survey uses.
TALL, TALL_CELL = 1.6, 2.5  # metres of grass at full scale, and between samples
prairie, thickets = None, []
if hasattr(config, 'plant'):
    from rasterio.features import rasterize
    w, _, _, n = config.survey.BOX; r = config.survey.SHAPE; at_ = from_origin(w, n, 1, 1)
    def cells(polys):
        out = [shapely.transform(p, lambda a: np.c_[to_utm(a[:, 0], a[:, 1])]) for p in polys if not p.is_empty]
        return rasterize(out, r, transform=at_, all_touched=True).astype(bool) if out else np.zeros(r, bool)
    grass, thickets = config.plant(cells([s_['poly'] for k in ('green', 'fairway', 'tee') for s_ in shapes[k]] + [p for r_ in land if r_['class'] == 'driving_range' for p in rings(r_)]), cells([p for h in houses for p in rings(h)]),
                                   cells([shapely.LineString(p['line']).buffer(p['width'] / 2) for p in paths if p['kind'] == 'road'] + added.get('waste', [])), property_)
    px3, pz3 = np.meshgrid(np.arange(EXTENT[0], EXTENT[1] + TALL_CELL, TALL_CELL), np.arange(EXTENT[2], EXTENT[3] + TALL_CELL, TALL_CELL)); e, n3 = to_utm(px3, pz3)
    prairie = nd.map_coordinates(nd.gaussian_filter(grass, .6), [n - n3 - .5, e - w - .5], order=1, mode='nearest')

# ---------------------------------------------------------------- trees
def cloud(EPT):
    info = json.loads(fetch(EPT + 'ept.json')); b = info['bounds']
    mx, my = MERC.transform([W, W, E, E], [S, N, S, N]); x0, x1, y0, y1 = min(mx), max(mx), min(my), max(my)  # the two grids lie at an angle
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
if hasattr(config, 'cloud'):  # a course may bring its own survey, told which spots are under a mapped roof
    under = shapely.union_all([p for r in houses for p in rings(r) if p.intersects(extent.buffer(60))]); shapely.prepare(under)
    P = config.cloud(W, S, E, N, lambda e, n: shapely.contains_xy(under, *to_hole(e, n)))
else: P = np.concatenate([cached(f'cloud{i or ""}-{W:.0f}-{S:.0f}-{E:.0f}-{N:.0f}', lambda: cloud(u)) for i, u in enumerate(COURSE['ept'])])
above = P[:, 2] - ground(P[:, 0], P[:, 1])
px_, pz_ = to_hole(P[:, 0], P[:, 1])
ok = ~np.isin(P[:, 3], (7, 18)) & (above < COURSE.get('max_tree', 32)) & (px_ > EXTENT[0]) & (px_ < EXTENT[1]) & (pz_ > EXTENT[2]) & (pz_ < EXTENT[3])
px_, pz_, above = px_[ok], pz_[ok], above[ok]
if COURSE.get('lone_echoes'):
    # Some surveys are full of stray echoes over the trees. A real crown gives several close together.
    high = np.flatnonzero(above > 2); cloud = np.c_[px_[high], pz_[high], above[high]]
    stray = high[~np.isfinite(cKDTree(cloud).query(cloud, k=6, distance_upper_bound=COURSE['lone_echoes'], workers=-1)[0][:, -1])]
    print('stray echoes', len(stray), 'of', len(high)); above[stray] = 0
# Houses fitted to the survey by hand: their roofs are no trees, and the map's own outlines of them are not wanted.
def roof_block(b):
    t, _, u0, u1, v0, v1 = b[:6]; c, s = math.cos(t), math.sin(t); return shapely.Polygon([(u * c - v * s, u * s + v * c) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])
fitted = shapely.union_all([roof_block(b) for h in COURSE.get('homes', []) for b in h['blocks']] or [shapely.Point(1e6, 1e6)]).buffer(.5); shapely.prepare(fitted)
if COURSE.get('homes'):
    low = above < 11; low[low] = shapely.contains_xy(fitted, px_[low], pz_[low]); above[low] = 0
CELL = .5
shape = (int((EXTENT[3] - EXTENT[2]) / CELL) + 1, int((EXTENT[1] - EXTENT[0]) / CELL) + 1)
canopy = np.zeros(shape); ij = (((pz_ - EXTENT[2]) / CELL).astype(int), ((px_ - EXTENT[0]) / CELL).astype(int))
np.maximum.at(canopy, ij, np.maximum(0, above))
canopy = nd.grey_closing(canopy, size=5)
smooth = nd.gaussian_filter(canopy, 1.6)
peaks = (smooth == nd.maximum_filter(smooth, size=9)) & (smooth > min(1.8, COURSE.get('min_tree', 2.5) * .75))
labels, count = nd.label(peaks)
crowns = nd.distance_transform_edt(labels == 0, return_indices=True, return_distances=False)
owner = labels[tuple(crowns)] * (smooth > 1.2)
roofs = shapely.union_all([p.buffer(1.5) for r in houses for p in rings(r) if p.intersects(window)] + [fitted])
shapely.prepare(roofs)
def clear_of_drives(x, z, r):
    """Moves a crown that leans over an opening drive back from it, and trims what is left."""
    for number, room in COURSE.get('clear', {}).items():
        h = holes[number - 1]; to = np.array(h['line'][0] if h['line'] else shapes['green'][h['green']]['poly'].centroid.coords[0])
        for t in h['tees']:
            a = np.array(t); l = np.linalg.norm(to - a); f = (to - a) / l; d = np.array([x, z]) - a
            on, off = d @ f, d @ np.array([-f[1], f[0]])
            if not -r < on < min(l, 110): continue
            short = room + r - abs(off)
            if short > 0:
                move = min(short, 3.0) * (1 if off > 0 else -1); x -= f[1] * move; z += f[0] * move; r = max(1.6, r - max(0, short - 3))
    return x, z, r
# Nothing grows through the carpets of a mini golf course.
carpets = shapely.union_all([shapely.Polygon(h['outline']).buffer(.35) for h in COURSE['mini']['holes']]) if 'mini' in COURSE else None
trees = []
# A crown can hang over a cart path, but its trunk does not stand on it.
sealed = shapely.union_all([shapely.LineString(p['line']).buffer(p['width'] / 2 + .5) for p in paths if p['width'] != 10]) if COURSE.get('clear_paths') else None
if sealed is not None: shapely.prepare(sealed)
ids = range(1, count + 1)
spots = np.array(nd.center_of_mass(peaks, labels, ids)).reshape(-1, 2) * CELL + (EXTENT[2], EXTENT[0])
tall, sizes = nd.maximum(canopy, owner, ids), np.sqrt(np.bincount(owner.ravel(), minlength=count + 1)[1:] * CELL ** 2 / math.pi)
echoes = cKDTree(np.c_[pz_, px_])
for (z, x), h, radius in zip(spots, tall, sizes):
    h, radius = float(h), float(radius)
    if h < COURSE.get('min_tree', 2.5) or radius < .8 or shapely.contains_xy(roofs, x, z): continue
    near = echoes.query_ball_point((z, x), radius * .7)
    # Surveyed in March: bare broadleaf crowns let most pulses through to the grass.
    solid = (above[near] > 1.5).mean() if near else 0
    x, z, r = clear_of_drives(x, z, min(radius, 7))
    if carpets is not None and carpets.contains(shapely.Point(x, z)): continue
    if sealed is not None and sealed.contains(shapely.Point(x, z)): continue
    kind = config.species(x, z, h, r, solid) if hasattr(config, 'species') else int(solid > .62)
    # An evergreen's low branches stop short of the carpets, as they would where people putt.
    if carpets is not None and kind == 1: r = max(1.6, min(r, carpets.distance(shapely.Point(x, z)) - .4))
    if kind is not None: trees.append([round(x, 1), round(z, 1), round(h, 1), round(r, 1), kind])
# Trees a course lists itself may come from a photograph, so keep them off the grass, the paths and the roofs.
taken = shapely.union_all([s_['poly'].buffer(1) for k in ('green', 'tee', 'bunker') for s_ in shapes[k]] + [shapely.Polygon(p['outline']) for p in ponds] + [shapely.LineString(p['line']).buffer(p['width'] / 2 + .6) for p in paths if p['width'] != 10]
                          + [shapely.LineString(place(d['line'])).buffer(d['width'] / 2 + 1, cap_style='flat') for d in COURSE.get('decks', [])] + [shapely.Polygon(place(b['outline'])).buffer(1.5) for b in COURSE.get('buildings', [])] + [roofs])
shapely.prepare(taken)
for x, z, h, r, kind, *turn in COURSE.get('trees', []):
    # A direction to lean in marks a trunk that was found in the survey, so it stays where it is.
    if turn: trees.append([round(x, 1), round(z, 1), h, round(r, 1), kind, round(turn[0], 2)]); continue
    if not window.contains(shapely.Point(x, z)) or shapely.contains_xy(taken, x, z): continue
    x, z, r = clear_of_drives(x, z, r); trees.append([round(x, 1), round(z, 1), h, round(r, 1), kind])

# No trunk stands in the mown turf of a tee, and `felled` takes out others that a look from each tee shows to be in the way.
mown, felled = shapely.union_all([s_['poly'].buffer(-.3) for s_ in shapes['tee']]), COURSE.get('felled', [])
shapely.prepare(mown)
trees = [t for t in trees if not shapely.contains_xy(mown, t[0], t[1]) and not any(math.hypot(t[0] - x, t[1] - z) < 1.5 for x, z in felled)]

shrubs = [list(t) for t in [*COURSE.get('shrubs', []), *thickets] if window.contains(shapely.Point(t[:2])) and not shapely.contains_xy(taken, *t[:2])]

# ---------------------------------------------------------------- horizon
RINGS, SPOKES, R0, R1 = COURSE.get('rings', 96), 360, round(min(EXTENT[1] - EXTENT[0], EXTENT[3] - EXTENT[2]) * .4), 45000
def tile(z, x, y):
    def load(): return np.array(Image.open(io.BytesIO(fetch(TILES % (z, x, y)))).convert('RGB')).astype(np.float32)
    # Terrain tiles are global; reuse adjacent course downloads.
    import fcntl
    shared = CACHE.parent / '_terrain'; shared.mkdir(exist_ok=True)
    name = f't{z}-{x}-{y}.npy'; dest=shared/name
    with open(shared/(name+'.lock'),'a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        if not dest.exists():
            found=next((p for p in CACHE.parent.glob('*/'+name) if p!=dest),None)
            if found is not None:
                try: a=np.load(found,allow_pickle=False)
                except (ValueError,OSError,EOFError): a=load()
            else: a=load()
            temp=dest.with_suffix('.tmp.npy'); np.save(temp,a); temp.replace(dest)
        a=np.load(dest,allow_pickle=False)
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
cx, cz = CX, CZ
hx, hz = cx + rad[:, None] * np.sin(ang), cz - rad[:, None] * np.cos(ang)
he, hn = to_utm(hx, hz)
far = np.zeros_like(hx)
for lo_, hi_, zoom in ((0, 2500, 14), (2500, 12000, 12), (12000, 1e9, 10)):
    m = (rad >= lo_) & (rad < hi_)
    far[m] = terrain(he[m], hn[m], zoom)
if hasattr(config, 'around'): near_ = config.around(he, hn); far = np.where(np.isnan(near_), far, near_)
if 'floor' in COURSE: far = np.maximum(far, COURSE['floor'] - base)  # the tiles hold the sea bed too
lie = ''
if 'sea' in COURSE:
    # What each spot of the horizon is: 0 grass, 1 beach, 2 wood, 3 farmland, 4 town. The sea is drawn over whatever lies below it.
    from rasterio.features import rasterize
    cover_ = some(table('cover', 'base', 'land', ['class', 'geometry', 'source_tags'], 3000)); at_ = from_origin(CX - 3000, CZ - 3000, 10, -10)
    def spread(polys): return rasterize([p for p in polys if not p.is_empty] or [shapely.Point(1e7, 1e7).buffer(1)], (600, 600), transform=at_, all_touched=True).astype(bool)
    built_ = nd.gaussian_filter(spread([p for r in houses for p in rings(r)]).astype(np.float32), 3) > .16
    kinds = np.full((600, 600), 3); kinds[spread([p.buffer(30) for r in land if r['class'] == 'golf_course' for p in rings(r)])] = 0; kinds[built_] = 4
    kinds[spread([p for r in cover_ if r['class'] in ('wood', 'forest') for p in rings(r)])] = 2; kinds[spread([p for r in cover_ if r['class'] == 'beach' for p in rings(r)])] = 1
    i, j = ((hz - CZ) / 10 + 300).astype(int), ((hx - CX) / 10 + 300).astype(int); known_ = (i >= 0) & (i < 600) & (j >= 0) & (j < 600)
    spot = np.full(hx.shape, 3); spot[known_] = kinds[i[known_], j[known_]]; spot[(far < COURSE['sea'] + 1.6) & (spot != 1) & (rad[:, None] < 5000)] = 1
    if hasattr(config, 'lie_of'): spot = config.lie_of(he, hn, far, spot)  # land that no map knows
    lie = ''.join(map(str, spot.ravel())); far = np.where(far < COURSE['sea'] + .15, COURSE['sea'] - 4, far)
far -= base + rad[:, None] ** 2 / (2 * 6371000 * 1.16)  # curvature less refraction

# ---------------------------------------------------------------- turf
def turf():
    """Median summer greenness (NDVI) on a 10 m grid: watered turf is above about 0.6, bare desert below 0.3."""
    w, h = int((E - W) / 10) + 4, int((N - S) / 10) + 4; at = from_origin(W - 20, N + 20, 10, 10)
    def band(scene, b):
        out = np.zeros((h, w), np.float32)
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'), rasterio.open(f'/vsicurl/{SENTINEL}{scene}{b}.tif') as d:
            reproject(rasterio.band(d, 1), out, dst_transform=at, dst_crs=EPSG, resampling=Resampling.bilinear)
        return out
    scenes = []
    for month in ('2025/6', '2025/7', '2026/6', '2026/7'):
        page = fetch(f"{SENTINEL}?list-type=2&delimiter=/&prefix=sentinel-s2-l2a-cogs/{COURSE['sentinel']}/{month}/").decode()
        scenes += re.findall(r'<Prefix>([^<]*L2A/)</Prefix>', page)[::3]
    def red(s):
        try: r = band(s, 'B04')
        except Exception: return None
        return r if (r > 0).mean() > .99 else None
    with ThreadPoolExecutor(12) as ex: reds = [(s, r) for s, r in zip(scenes, ex.map(red, scenes)) if r is not None]
    reds = sorted(reds, key=lambda q: float(np.median(q[1])))[:7]  # clouds are bright, so the darkest scenes are clear
    with ThreadPoolExecutor(8) as ex: nirs = list(ex.map(lambda q: band(q[0], 'B08'), reds))
    return np.median([(n - r) / (n + r + 1) for (_, r), n in zip(reds, nirs)], 0)
def photo():
    """The USGS map's own aerial photograph of the window, half a metre to the pixel, north up."""
    out = CACHE / 'aerial.png'
    subprocess.run([sys.executable, '-I', str(ROOT / 'tools/fetch_aerial.py'), COURSE['aerial'], str(EPSG), *(str(int(v)) for v in (W, S, E, N)), str(out)], check=True)
    return np.asarray(Image.open(out).convert('RGB'))
def ramp(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
COVER = 2
kx, kz = np.meshgrid(np.arange(EXTENT[0], EXTENT[1] + COVER, COVER), np.arange(EXTENT[2], EXTENT[3] + COVER, COVER))
if 'sentinel' in COURSE:
    V = cached('turf', turf); e, n = to_utm(kx, kz)
    cover = nd.map_coordinates(V, [(N + 20 - n) / 10 - .5, (e - W + 20) / 10 - .5], order=1, mode='nearest')
    cover = ramp(.3, .62, cover)
else: cover = np.ones(kx.shape)
if hasattr(config, 'cover'): cover = config.cover(*to_utm(kx, kz))  # a course may read its own photograph: 1 turf, 0 bare
if 'aerial' in COURSE:
    # The photograph is far sharper, but says nothing in the shade of trees: there the satellite's answer stands.
    A = nd.gaussian_filter(cached('photo', photo).astype(np.float32), (1.6, 1.6, 0)); e, n = to_utm(kx, kz)
    red, grn, blu = (nd.map_coordinates(A[..., k], [(N - n) * 2 - .5, (e - W) * 2 - .5], order=1, mode='nearest') for k in range(3))
    light = red + grn + blu; lawn = ramp(-.035, .025, (grn - red) / (light + 1)); sure = ramp(130, 200, light)
    cover = cover * (1 - sure) + lawn * sure

if 'turf' in added:  # hand-drawn turf wins over the satellite
    lawn = shapely.union_all(added['turf']); cover = np.where(shapely.contains_xy(lawn, kx, kz), np.maximum(cover, .9), np.minimum(cover, .1))

if 'grass' in added:
    cover = np.where(shapely.contains_xy(shapely.union_all(added['grass']), kx, kz), np.maximum(cover, .9), cover)

# ---------------------------------------------------------------- buildings
def outline(p): return [[round(a, 2), round(b, 2)] for a, b in list(shapely.geometry.polygon.orient(p.simplify(.4)).exterior.coords)[:-1]]

all_x, all_z = to_hole(P[:, 0], P[:, 1]); all_up = P[:, 2] - ground(P[:, 0], P[:, 1]); roof_hit = (P[:, 3] == 6)
up_there = (all_up > 1.6) & (all_up < 25); roof_x, roof_z, roof_up = all_x[up_there], all_z[up_there], all_up[up_there]; roof_near = roof_hit[up_there]
def measure(p):
    """Eaves and ridge above the ground, from the lidar returns inside a footprint."""
    x0, z0, x1, z1 = p.bounds; m = (roof_x > x0) & (roof_x < x1) & (roof_z > z0) & (roof_z < z1)
    if (m & roof_near).sum() >= 60: m &= roof_near  # leaves out trees that lean over a house
    if m.sum() < 25: return None
    q = shapely.points(roof_x[m], roof_z[m]); up = roof_up[m]; inside = shapely.contains(p.buffer(-.4), q)
    if inside.sum() < 20: return None
    rim = shapely.distance(p.exterior, q); edge = inside & (rim < 1.8)
    even = level(roof_x[m][inside], roof_z[m][inside], up[inside])
    return float(np.percentile(up[edge] if edge.sum() > 6 else up[inside], 35)), float(np.percentile(up[inside], 60 if even else 94)), even
def level(x, z, up):
    """True when most of a roof is level, however many heights it steps between."""
    i, j = ((z - z.min()) / 1.5).astype(int), ((x - x.min()) / 1.5).astype(int); top = np.full((i.max() + 1, j.max() + 1), np.nan)
    order = np.argsort(up); top[i[order], j[order]] = up[order]
    steps = np.concatenate([np.abs(np.diff(top, axis=0)).ravel(), np.abs(np.diff(top, axis=1)).ravel()]); steps = steps[np.isfinite(steps)]
    return steps.size > 8 and float(np.median(steps)) < .16  # under about 6 degrees from one 1.5 m square to the next
def roof_colour(p):
    """The roof as the aerial photograph shows it, past the shade and trees at its edges."""
    if 'aerial' not in COURSE or not COURSE.get('roof_tint', True) or not extent.contains(p): return None
    x0, z0, x1, z1 = p.bounds; x, z = np.meshgrid(np.arange(x0, x1, .7), np.arange(z0, z1, .7)); q = shapely.contains_xy(p.buffer(-1), x, z)
    if q.sum() < 12: return None
    e, n = to_utm(x[q], z[q]); c = np.array([nd.map_coordinates(PHOTO[..., k], [(N - n) * 2 - .5, (e - W) * 2 - .5], order=1, mode='nearest') for k in range(3)], float)
    c = c[:, (c.sum(0) > np.percentile(c.sum(0), 35)) & (c[1] <= c[0] + 12)]
    return None if c.shape[1] < 8 else '#%02x%02x%02x' % tuple(int(v) for v in np.median(c, axis=1).clip(40, 225))
PHOTO = cached('photo', photo) if 'aerial' in COURSE else None
buildings, town, known = [], [], []
def mapped_house(r):
    for p in rings(r):
        if p.area >= 12: yield p, r['height'] or (r['num_floors'] or 1) * 3.2 + 1
found = [(p, h, True) for r in houses for p, h in mapped_house(r) if not fitted.intersects(p)]
# Buildings the map lacks: clusters of returns that the survey classed as roof, clear of every mapped footprint.
m = roof_hit & (all_x > EXTENT[0]) & (all_x < EXTENT[1]) & (all_z > EXTENT[2]) & (all_z < EXTENT[3])
hits = np.zeros((int(EXTENT[3] - EXTENT[2]) + 2, int(EXTENT[1] - EXTENT[0]) + 2), int); np.add.at(hits, ((all_z[m] - EXTENT[2]).astype(int), (all_x[m] - EXTENT[0]).astype(int)), 1)
blobs, count = nd.label(nd.binary_closing(hits > 0))
have = shapely.union_all([p.buffer(4) for p, _, _ in found if p.distance(extent) < 1] or [shapely.Point(1e6, 1e6)])
for i in range(1, count + 1):
    r, c = np.nonzero(blobs == i)
    if r.size < 25: continue
    spots = shapely.MultiPoint(np.c_[c + EXTENT[0] + .5, r + EXTENT[2] + .5]); box = spots.minimum_rotated_rectangle
    if box.geom_type == 'Polygon' and box.area < 2.2 * r.size and not have.contains(spots.centroid): found.append((box.buffer(.3, join_style='mitre'), 4, False))
for p, h, was_mapped in found:
    if not keep('building', p.convex_hull): continue
    c = p.centroid; near = p.distance(property_) < COURSE['detail'] if 'detail' in COURSE else p.distance(extent) < 40
    box = p.minimum_rotated_rectangle
    if box.geom_type != 'Polygon': continue
    q = np.array(box.exterior.coords)[:4]; a, b = q[1] - q[0], q[2] - q[1]; la, lb = np.hypot(*a), np.hypot(*b)
    e, n = to_utm(c.x, c.y)
    if near:
        size = measure(p); eaves, ridge, even = size or (min(h, 3.2) if h < 6 else h - 1.5, h + .6, p.area > 500); tint = roof_colour(p)
        on = extent.contains(c); foot = np.array(p.exterior.coords); base_ = float(ground(*to_utm(*foot.T)).min()) - base if on else float(terrain(np.array([e]), np.array([n]), 14)[0]) - base
        if (size or COURSE.get('strict')) and (not size or ridge < 2.2): continue  # not there when the survey was flown
        ridge = min(ridge, eaves + .55 * shapely.maximum_inscribed_circle(p).length)  # a tree over the roof can read as a tall ridge
        flat = even or ridge - eaves < .9
        buildings.append(dict(outline=outline(p), base=round(base_, 2), eaves=round(ridge if flat else eaves, 2), roof='flat' if flat else 'hip', ridge=round(ridge, 2), kind='house' if was_mapped else 'shed', **({'roofColour': tint} if tint else {})))
    elif box.area >= 40:
        on = extent.contains(c); y = (float(ground(np.array([e]), np.array([n]))[0]) if on else terrain(np.array([e]), np.array([n]), 14)[0]) - base
        if on: h = (measure(p) or (0, 0))[1]
        if on and h < 2.2: continue
        town.append([round(float(c.x), 1), round(float(c.y), 1), round(float(y), 1), round(float(la), 1), round(float(lb), 1), round(math.atan2(a[1], a[0]), 3), round(float(h), 1)])
for spot_, coat in COURSE.get('paint', {}).items():
    near_, hit = min((shapely.Polygon(b['outline']).distance(shapely.Point(spot_)), i) for i, b in enumerate(buildings)); assert near_ < 15, ('no building at', spot_)
    buildings[hit].update(coat)
buildings = [b for b in buildings if not b.pop('drop', False)]
# A floodlight pole stands as solid as a wall to a ball or a cart; src/render/lamps.ts draws it.
# `lamp_post` is half the width of something broader, such as a tower, which then faces where its lamps are aimed.
def post(x, z, ax, az):
    r, l = COURSE.get('lamp_post', .18), math.hypot(ax - x, az - z); c, k = ((az - z) / l, (ax - x) / l) if 'lamp_post' in COURSE and l else (1, 0)
    return [(x + r * (u * c + v * k), z + r * (v * c - u * k)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
POLES = [dict(outline=post(x, z, ax, az), above=h, kind='wall', hidden=True) for x, z, h, ax, az in COURSE.get('lights', [])]
for b in [*COURSE.get('buildings', []), *POLES]:
    b = {**b, 'outline': [[round(x, 2), round(z, 2)] for x, z in place(b['outline'])]}
    if 'above' in b:  # a flat top this far over the highest ground it stands on
        foot = ground(*to_utm(*np.array(b['outline']).T)) - base; b |= dict(base=round(float(foot.min()), 2), roof='flat', kind=b.get('kind', 'house')); b['eaves'] = b['ridge'] = round(float(foot.max() - foot.min()) + b.pop('above'), 2)
    buildings.append(b)
def mini(plan):
    """The mini golf: its concrete as one outline with holes in it, and heights in the frame."""
    slab = shapely.union_all([shapely.Polygon(o) for o in plan['concrete']]).simplify(.02)
    assert all(slab.contains(shapely.Polygon(h['outline'])) for h in plan['holes']), 'every carpet must lie inside the concrete'
    assert all(shapely.Polygon(h['outline']).is_valid and shapely.Polygon(h['outline']).contains(shapely.MultiPoint([h['tee'], h['cup']]).buffer(.15)) for h in plan['holes'])
    rings_ = [[[round(x, 2), round(z, 2)] for x, z in list(r.coords)[:-1]] for q in getattr(slab, 'geoms', [slab]) for r in (q.exterior, *q.interiors)]
    return dict(concrete=rings_, holes=[{**h, 'level': [round(v + plan['datum'] - base, 3) for v in h['level']]} for h in plan['holes']])
def line(points): return [[round(x, 2), round(z, 2)] for x, z in place(points)]
decks = [{**d, 'line': line(d['line']), **({'passage': {**d['passage'], 'line': line(d['passage']['line'])}} if 'passage' in d else {})} for d in COURSE.get('decks', [])]

# ---------------------------------------------------------------- write
def rounded(ring):
    """A closed run of points with its corners cut twice, as the game rounds the outlines that it is given in few points."""
    q = np.array(ring.coords)[:-1]
    for _ in range(2): n = np.roll(q, -1, 0); q = np.stack([q * .75 + n * .25, q * .25 + n * .75], 1).reshape(-1, 2)
    return [(round(a, 2), round(b, 2)) for a, b in q]
def slit(poly):
    """The outline of sand with islands of grass in it. A cut of no width runs in to each island, round it, and back; the game looks past the cut."""
    if not poly.interiors: return points(poly)
    edge = rounded(poly.exterior)
    for ring in sorted(poly.interiors, key=lambda r: shapely.LineString(edge).distance(shapely.Polygon(r))):
        hole = rounded(ring); d = np.hypot(*(np.array(edge)[:, None] - np.array(hole)[None]).transpose(2, 0, 1)); i, j = np.unravel_index(d.argmin(), d.shape)
        edge = edge[:i + 1] + hole[j:] + hole[:j + 1] + edge[i:]
    assert len(edge) > 200, 'the game rounds shorter outlines, which would bend the cuts'
    return [list(p) for p in edge]
SOFT = shapely.union_all([shapely.Polygon(place(o)) for o in COURSE.get('soft', [])])  # where a course of revetted bunkers has ordinary ones
def out_shapes(kind): return [{k: v for k, v in dict(outline=(slit if kind == 'bunker' else points)(s['poly']), hole=s['hole'], colour=s['colour'], clay=s.get('clay'), soft=kind == 'bunker' and SOFT.contains(s['poly'].representative_point())).items() if v} for s in shapes[kind]]
HEIGHT = .002 if np.abs(heights).max() < 65 else .004  # metres to a step, so 16 bits always reach
heading = math.degrees(math.atan2(fwd[0], fwd[1])) % 360
def loops(kind): return [points(p) for p in added.get(kind, [])]
data = dict(
    id=ID, name=COURSE['name'], place=COURSE['place'], holes=holes, bounds=points(property_), elevation=round(base, 1), heading=round(heading, 2),
    latitude=round(lat, 4), longitude=round(lon, 4),
    grid=dict(x=EXTENT[0], z=EXTENT[2], nx=len(xs), nz=len(zs), cell=CELL_, scale=HEIGHT),
    horizon=dict(rings=RINGS, spokes=SPOKES, r0=R0, r1=R1, x=cx, z=cz, scale=.1),
    cover=dict(x=EXTENT[0], z=EXTENT[2], nx=kx.shape[1], nz=kx.shape[0], cell=COVER),
     **({'dryRough': loops('dryRough')} if 'dryRough' in added else {}),
    greens=out_shapes('green'), fairways=out_shapes('fairway'), bunkers=out_shapes('bunker'), tees=out_shapes('tee'),
    practice=practice(COURSE['practice']), water=ponds, washes=washes, straw=loops('straw'), waste=loops('waste'), paths=paths, buildings=buildings, decks=decks, trees=trees, town=town, **({'shrubs': shrubs} if shrubs else {}),
    **({'homes': [{**h, 'base': round(h['base'] - base, 2)} for h in COURSE['homes']]} if 'homes' in COURSE else {}), **{k: COURSE[k] for k in ('fences', 'pools', 'paving', 'sleepers') if k in COURSE},
    **({'mini': mini(COURSE['mini'])} if 'mini' in COURSE else {}), **({'beach': loops('beach')} if 'beach' in added else {}),
    **({'prairie': dict(x=EXTENT[0], z=EXTENT[2], nx=prairie.shape[1], nz=prairie.shape[0], cell=TALL_CELL, scale=round(TALL / 255, 5))} if prairie is not None else {}),
    **({'lights': [[round(float(v), 2) for v in (*place([l[:2]])[0], l[2], *place([l[3:]])[0])] for l in COURSE['lights']]} if COURSE.get('lights') else {}),
    **{k: COURSE[k] for k in ('teeNames', 'species', 'treeSets', 'look', 'stimp', 'opening', 'windFrom', 'stadium') if k in COURSE},
    **({'lie': lie, 'sea': round(COURSE['sea'] - base, 2)} if lie else {}),
    credits=COURSE.get('credits', 'Elevation and trees: USGS 3DEP. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Turf: contains modified Copernicus Sentinel data 2025-2026. Horizon: Terrain Tiles, AWS.'),
)
OUT.mkdir(parents=True, exist_ok=True)
(OUT / f"{ID}.json").write_text(json.dumps(data, separators=(',', ':')))
(OUT / f"{ID}.b64.txt").write_text(base64.b64encode(
    np.round(heights / HEIGHT).clip(-32767, 32767).astype('<i2').tobytes() + np.round(far / .1).clip(-32767, 32767).astype('<i2').tobytes()
    + np.round(np.clip(cover, 0, 1) * 255).astype(np.uint8).tobytes()
    + (b'' if prairie is None else np.round(np.clip(prairie / TALL, 0, 1) * 255).astype(np.uint8).tobytes())).decode())
lengths = []
for h in holes:
    way = shapely.LineString([h['tees'][0], *h['line'], h.get('at') or shapes['green'][h['green']]['poly'].centroid]); lengths.append(way.length / .9144)
    print('hole', h['number'], 'measures', round(lengths[-1]), 'yards, card says', HOLES[h['number'] - 1]['card'][0])
card = dict(id=ID, name=COURSE['name'], place=COURSE['place'], blurb=COURSE['blurb'], holes=len(holes), par=sum(h['par'] for h in holes), yards=round(sum(lengths) / 10) * 10, order=COURSE.get('order', 50))
(ROOT / f'src/courses/{ID}.json').write_text(json.dumps(card, indent=2) + '\n')
print('base', base, 'heading', heading, {k: len(v) for k, v in shapes.items()}, 'ponds', [p['level'] for p in ponds])
print('trees', len(trees), 'by kind', np.unique([t[4] for t in trees], return_counts=True), 'heights', np.percentile([t[2] for t in trees], [5, 50, 95]))
print('buildings', len(buildings), {k: sum(b['roof'] == k for b in buildings) for k in ('flat', 'hip')}, 'unmapped', [(b['outline'][0], b['ridge']) for b in buildings if b['kind'] == 'shed'], 'town', len(town), 'paths', len(paths), 'decks', len(decks))
print('heights', heights.min(), heights.max(), 'horizon', far.min(), far.max(), 'cover', np.percentile(cover, [5, 50, 95]))
if COURSE.get('grade_greens'):
    sys.path.insert(0, str(ROOT / 'tools')); import grade_greens; grade_greens.apply(ID)
