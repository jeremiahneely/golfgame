"""What the air survey, the map and the aerial photograph say about Tobacco Road: its ground, sand, broomsedge and woods.

`tobacco-road.py` calls this; nothing here needs running by hand. Downloads are kept in the course cache.

Elevation: North Carolina's 2015 lidar at two feet, in the state's own grid and in US survey feet. The course opened in 1998 and its shape
has not changed since, so every mound, pit and green is as surveyed.
Photograph: USDA NAIP, as the US Geological Survey prints it on the map of Sanford of 25 August 2022, in colour.
Points are metres from UTM 17N (661000, 3917000).
"""
import os, subprocess, sys
from functools import cache
from pathlib import Path

import numpy as np, rasterio, shapely
from PIL import Image
from pyproj import Transformer
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

E0, N0 = 661000, 3917000
X0, Y0 = E0 + 1200.0, N0 + 1600.0  # the frame's zero; north is straight ahead
WEST, SOUTH, EAST, NORTH = 560, 880, 1830, 2530  # the ground this file looks at
BOX = (WEST + E0, SOUTH + N0, EAST + E0, NORTH + N0); SHAPE = (NORTH - SOUTH, EAST - WEST)
FOOT = 1200 / 3937
DEM = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/OPR/Projects/NC_2015Phase3_ContributedProcessing_D25/NC_2015Phase3CP_3_D25/NC_2015Phase3CP_3_D25.vrt'
SHEET = 'NC_Sanford_20220825'
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'tobacco-road'; CACHE.mkdir(parents=True, exist_ok=True)
UTM = Transformer.from_crs(4326, 26917, always_xy=True)


@cache
def turf(*kinds):
    """Outlines of the map, once `fetch_course.py` has fetched it, in metres from (E0, N0)."""
    f = CACHE / 'land.npy'; rows = [r for r in np.load(f, allow_pickle=True) if r is not None and r['class'] in kinds] if f.exists() else []
    return [shapely.transform(p, lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])] - (E0, N0)) for r in rows for g in [shapely.from_wkb(r['geometry'])] for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']


def ground(W, S, E, N):
    """Heights in metres at every metre, rows from the north."""
    out = np.full((int(N - S), int(E - W)), np.nan, np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'), rasterio.open(DEM) as d:
        reproject(rasterio.band(d, 1), out, src_nodata=-999999, dst_nodata=np.nan, dst_transform=from_origin(W, N, 1, 1), dst_crs=26917, resampling=Resampling.average)
    out *= FOOT; gaps = np.isnan(out)
    return out[tuple(nd.distance_transform_edt(gaps, return_distances=False, return_indices=True))] if gaps.any() else out


@cache
def photo():
    """Red, green and blue at half a metre, rows from the north."""
    f = CACHE / 'sheet.png'
    if not f.exists(): subprocess.run([sys.executable, '-I', str(Path(__file__).resolve().parent.parent / 'fetch_aerial.py'), SHEET, '26917', *map(str, BOX), str(f)], check=True)
    return np.asarray(Image.open(f).convert('RGB')).astype(np.float32)[:SHAPE[0] * 2, :SHAPE[1] * 2]


def burn(polys, scale=1, touch=False):
    polys = [p for p in polys if not p.is_empty]
    return rasterize(polys, (SHAPE[0] * scale, SHAPE[1] * scale), transform=from_origin(WEST, NORTH, 1 / scale, 1 / scale), all_touched=touch).astype(bool) if polys else np.zeros((SHAPE[0] * scale, SHAPE[1] * scale), bool)


@cache
def wood():
    """Where the photograph shows the crowns of trees or their shade, at half a metre."""
    a = photo(); light = nd.gaussian_filter(a.mean(2), 1)
    fine = a.mean(2); rough = np.sqrt(np.maximum(nd.uniform_filter(fine ** 2, 13) - nd.uniform_filter(fine, 13) ** 2, 0))  # crowns are mottled, water and crops are not
    dark = nd.binary_opening((light < 108) & (nd.uniform_filter(rough, 9) > 9), iterations=2)
    label, _ = nd.label(dark); big = np.bincount(label.ravel()) > 50; big[0] = False
    lake = burn([shapely.Polygon(LAKE)], 2) | burn([shapely.Polygon(p) for p in (((500, 980), (740, 980), (740, 1250), (500, 1250)),)], 2)  # the lake, and the heaps of the asphalt plant
    return big[label] & ~lake

# The lake by the 14th, which the map has among its waters but not as a hazard. Its level is the survey's.
LAKE = [(818, 1203), (835, 1224), (843, 1249), (861, 1251), (883, 1237), (927, 1232), (980, 1213), (985, 1204), (983, 1193), (962, 1177), (944, 1153), (925, 1137), (913, 1133), (903, 1138), (892, 1156), (880, 1169), (866, 1180), (862, 1187), (838, 1191)]


def keyhole(p):
    """One outline for sand with islands of grass in it: a slit of no width runs in to each island, round it, and back."""
    edge = list(p.exterior.coords)[:-1]
    for ring in sorted(p.interiors, key=lambda r: shapely.LineString(edge).distance(shapely.Polygon(r))):
        hole = list(ring.coords)[:-1]; d = np.hypot(*(np.array(edge)[:, None] - np.array(hole)[None]).transpose(2, 0, 1)); i, j = np.unravel_index(d.argmin(), d.shape)
        edge = edge[:i + 1] + hole[j:] + hole[:j + 1] + edge[i:]
    return edge


# Low ridges of grass in the sand of the 17th that the photograph shows too faintly for a rule: their lines and half their widths.
RIDGES = [([(988, 1402), (994, 1398), (1001, 1397), (1008, 1394), (1010, 1390)], 1.2), ([(984, 1388), (990, 1391), (997, 1390.5)], 1), ([(990, 1379), (996, 1376), (1003, 1379), (1007, 1384)], 1.3), ([(1012, 1402), (1018, 1400), (1022, 1396)], 1), ([(1027, 1390), (1033, 1389), (1037, 1392)], .9), ([(984, 1371), (991, 1369), (998, 1370)], 1)]
# The quarry's walls under the 18th fairway, which the map leaves out of the sand: everything steep inside this line.
QUARRY = shapely.Polygon([(962, 1284), (975, 1270), (990, 1257), (1008, 1249), (1022, 1241), (1042, 1238), (1053, 1246), (1057, 1262), (1053, 1285), (1049, 1303), (1036, 1306), (1026, 1302)])

# The west wall of the pit beside the 11th green, which the map leaves out as well.
WALL = shapely.Polygon([(1465, 1404), (1467, 1378), (1475, 1368), (1493, 1366.5), (1493, 1377), (1484, 1405)])
def stained():
    """Parts of one great sand, drawn over it again because the clay there is another colour than in the rest: the 11th's pit, and the way down from it."""
    pit = max((p for p in sands() if p.intersects(shapely.Point(1492, 1385))), key=lambda p: p.area); out = []
    for e0, e1, n0, n1 in [(1462, 1549, 1345, 1418), (1546, 1560, 1400, 1450)]:
        part = pit.intersection(shapely.box(e0, n0, e1, n1)); out.append(max(getattr(part, 'geoms', [part]), key=lambda q: q.area))
    return out

@cache
def cliffs():
    z = nd.gaussian_filter(ground(*BOX), .8); steep = np.hypot(*np.gradient(z)) > .42; steep &= burn([QUARRY, WALL])
    return [p for p in outlines(nd.binary_closing(steep, iterations=2), 40, 1, 1)]

@cache
def sands():
    """Every bunker of the map, less the islands of grass in it: those the map has, and those the photograph shows in the great ones."""
    mapped = turf('bunker'); light = nd.gaussian_filter(photo().mean(2), 1.1); great = [p for p in mapped if p.area > 500]
    inside = nd.binary_erosion(burn(great, 2), iterations=3); isle = nd.binary_opening(inside & (light < 166), iterations=2)
    isles = [q.buffer(.9).buffer(-.9).simplify(.3) for q in outlines(isle, 9, .5, 2)] + [shapely.LineString(l).buffer(w + .5) for l, w in RIDGES]; out = []
    for p in mapped:
        if (p.intersects(QUARRY) or p.intersects(WALL)) and p in great: p = shapely.union_all([p, *(c for c in cliffs() if c.distance(p) < 3)]).buffer(.8).buffer(-.8); p = max(getattr(p, 'geoms', [p]), key=lambda q: q.area); great.append(p)
        mine = [q for q in isles if p in great and q.intersects(p)]
        if not mine and not p.interiors: out.append(p); continue
        cut = p.difference(shapely.union_all([q.intersection(p.buffer(-1)) for q in mine])) if mine else p
        cut = cut.buffer(-.5).buffer(.5).simplify(.25)
        for q in getattr(cut, 'geoms', [cut]):
            if q.area > 12: out.append(shapely.Polygon(q.exterior, [r for r in q.interiors if shapely.Polygon(r).area > 7]))
    return out


@cache
def cuts():
    """Everything mown or raked, by the map."""
    return burn(turf('green', 'fairway', 'tee', 'bunker', 'driving_range'), 1)


@cache
def bare():
    """Open sand that the map has no outline for: as bright as the bunkers."""
    a = nd.gaussian_filter(photo(), (1.4, 1.4, 0))[::2, ::2]; light = a.mean(2)
    return nd.binary_opening((light > 176) & (a[..., 0] >= a[..., 1] - 1) & ~wood()[::2, ::2], iterations=1)


@cache
def sedge():
    """Broomsedge, lovegrass and weeds: the tawny ground that nobody mows, as its height in metres."""
    a = nd.gaussian_filter(photo(), (2.4, 2.4, 0))[::2, ::2]; tan = np.clip((a[..., 0] - a[..., 1] + 11) / 16, 0, 1)
    y, x = np.mgrid[:SHAPE[0], :SHAPE[1]]; rng = np.random.default_rng(1998)
    drift = nd.zoom(rng.random((SHAPE[0] // 9 + 2, SHAPE[1] // 9 + 2)), 9, order=3)[:SHAPE[0], :SHAPE[1]].clip(0, 1)
    tall = np.where(tan > .22, .38 + .34 * tan + .30 * (drift - .5), 0)
    for spot, deep in BOGS: tall = np.where(burn([shapely.Polygon(spot)]), np.maximum(tall, deep + .25 * (drift - .5)), tall)
    tall = np.where(burn([shapely.LineString(l).buffer(w + .5) for l, w in RIDGES], touch=True), np.maximum(tall, .5), tall)
    tall[nd.binary_erosion(wood()[::2, ::2], iterations=3)] = 0
    return tall.astype(np.float32).clip(0, 1.1)

# Wet hollows that are carried over and never mown, each with the depth of what grows there.
BOGS = [
    ([(1030, 2092), (1100, 2070), (1105, 2040), (1070, 2030), (1030, 2048)], .75),                # before the 7th green
    ([(1105, 1905), (1150, 1915), (1150, 1835), (1112, 1835)], .8),                                 # below the 9th tees
    ([(1325, 1812), (1385, 1810), (1375, 1745), (1345, 1745), (1332, 1775)], .7),                  # from the 2nd tees
    ([(1545, 1648), (1600, 1634), (1630, 1600), (1600, 1595), (1560, 1615)], .75),                # from the 11th tees
    ([(985, 1040), (1045, 1040), (1045, 1120), (985, 1100)], .7),                                   # from the 13th tees
    ([(1516, 1885), (1580, 1870), (1572, 1820), (1535, 1820)], .7),                                 # from the 4th tees
    ([(1222, 1425), (1262, 1470), (1330, 1530), (1338, 1510), (1262, 1430), (1235, 1400)], .6),    # inside the 10th
]


def outlines(mask, least, smooth=1.0, scale=1):
    at = from_origin(WEST, NORTH, 1 / scale, 1 / scale); out = []
    for g, v in shapes(mask.astype(np.uint8), mask=mask, transform=at):
        p = shapely.Polygon(g['coordinates'][0]).simplify(smooth).buffer(0)
        out += [q for q in getattr(p, 'geoms', [p]) if q.area >= least]
    return out


def straw():
    """The floor of the woods, needles and leaves, cut into squares so that no outline has to go round a clearing."""
    w = wood()[::2, ::2]; floor = nd.binary_dilation(nd.binary_opening(nd.binary_closing(w, iterations=3), iterations=3), iterations=2) & ~nd.binary_dilation(cuts(), iterations=1)
    y, x = np.ogrid[:floor.shape[0], :floor.shape[1]]; out = []
    for k in range(2):
        for j in range(2): out += outlines(floor & ((y // 70) % 2 == k) & ((x // 70) % 2 == j), 60, 1.6)
    return out


# Bare ground across the road and behind the 16th: the heaps and yard of an asphalt plant, and a haulier's yard.
YARDS = [[(560, 1000), (640, 985), (715, 1040), (722, 1100), (690, 1160), (690, 1215), (655, 1290), (560, 1330)], [(700, 1290), (745, 1262), (835, 1300), (850, 1335), (790, 1420), (712, 1425), (690, 1360)]]

def cover(e, n):
    """1 where grass of any kind grows, 0 on open sand and under the trees."""
    m = np.ones(SHAPE, np.float32); m[bare() & ~cuts()] = 0; m[nd.binary_opening(wood()[::2, ::2], iterations=2) & ~nd.binary_dilation(cuts(), iterations=1)] = 0
    m[burn([shapely.Polygon(q.exterior) for q in sands()])] = 1  # the islands
    for q in YARDS: m[burn([shapely.Polygon(q)])] = 0
    return nd.map_coordinates(nd.gaussian_filter(m, .8), [NORTH + N0 - n - .5, e - E0 - WEST - .5], order=1, mode='nearest')


def crowns():
    """Each tree the photograph shows: easting, northing, height, radius and whether it is a broadleaf. This photograph has no third
    dimension, so heights follow from the width of the crown and from how deep in the wood it stands."""
    a = photo(); light = nd.gaussian_filter(a.mean(2), 1.1); w = wood(); deep = nd.distance_transform_edt(w) / 2
    top = (light == nd.maximum_filter(light, size=11)) & w
    # A lone tree is a dark spot on pale ground, so its middle stands in for its brightest point.
    label, count = nd.label(w); size = np.bincount(label.ravel()); small = [i for i in range(1, count + 1) if size[i] < 340]
    top[np.isin(label, small)] = False
    i, j = np.nonzero(top); lone = nd.center_of_mass(w, label, small) if small else []
    i = np.r_[i, [p[0] for p in lone]].astype(int); j = np.r_[j, [p[1] for p in lone]].astype(int)
    far, _ = __import__('scipy.spatial', fromlist=['cKDTree']).cKDTree(np.c_[i, j]).query(np.c_[i, j], k=2)
    alone = np.r_[np.zeros(top.sum(), bool), np.ones(len(lone), bool)]
    r = np.where(alone, np.sqrt(np.r_[np.zeros(top.sum()), [size[k] for k in small]] * .25 / np.pi), far[:, 1] / 2 * .62).clip(1.1, 5.6)
    hue = nd.gaussian_filter(a[..., 1] - .5 * (a[..., 0] + a[..., 2]), 4)[i, j]
    rng = np.random.default_rng(1998); tall = np.where(alone, 3 + 3.1 * r, 13.5 + 2.2 * r + np.minimum(deep[i, j], 6) * .55) * rng.uniform(.9, 1.1, len(i))
    return np.c_[WEST + (j + .5) / 2, NORTH - (i + .5) / 2, tall, r, hue, alone]


@cache
def _orange():
    a = nd.gaussian_filter(photo(), (1, 1, 0)); return (a[..., 0] - a[..., 2]) / a.sum(2), a.mean(2) > 150


def orange(point):
    """How much more red than blue the sand round a point is, as a share of its light: .02 for pale sand, .1 and up for stained."""
    at_ = [p for p in sands() if p.distance(point) < 1.5]; o, lit = _orange(); m = burn(at_[:1], 2) & lit
    return float(np.median(o[m])) if m.sum() > 12 else .05


def plant(turf_, built, hard, edge):
    """Height of the tall grass in metres on BOX's cells, 0 where mown: broomsedge on the dunes, lovegrass on the islands in the sand."""
    def near(m, d): return nd.distance_transform_edt(~m) <= d
    pits = burn([q for q in sands()], 2)[::2, ::2]; whole = burn([shapely.Polygon(q.exterior) for q in sands()]); isles = whole & ~pits
    inside = burn([to_photo(edge)]); tall = sedge().copy(); rng = np.random.default_rng(18); patch = nd.gaussian_filter(rng.standard_normal(SHAPE), 2); patch /= patch.std()
    tall = np.where(isles, .74 + .16 * patch.clip(-1.6, 1.6), tall)
    mown = near(turf_, 1.6) | near(built, 3) | near(hard, .8) | (bare() & ~isles) | ~inside
    ridge = burn([shapely.LineString(l).buffer(w + .5) for l, w in RIDGES]); mown &= ~ridge; tall = np.where(ridge, .8, tall)
    tall = np.where(pits, nd.maximum_filter(np.where(isles, tall, 0), 3) * .5, tall)  # right up to the edge of the sand
    return nd.gaussian_filter(np.where(mown, 0, tall), .5).astype(np.float32).clip(0, 1.15), []


to_photo = None  # set by the course file: its frame to the metres above
