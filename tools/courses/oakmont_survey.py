"""Traces Oakmont as Gil Hanse and Jim Wagner left it in 2023, and writes `oakmont-map.json`. Run `python3 tools/courses/oakmont_survey.py` by hand.

The map (OpenStreetMap, through Overture) and the newest open photograph (USDA NAIP, 9 May 2022) both show the course before that work. The USGS survey flown
from April 2024 to April 2025 shows it after, at 1 m, and every bunker and ditch stands out in it as a hollow. So a bunker the work left alone keeps the map's
outline, and one that moved, grew or is new takes the edge of its hollow. Bunkers that are gone from the ground are dropped.

Run `fetch_course.py oakmont` once first: it leaves the map's outlines in the course cache. Points are metres east and south of UTM 17N (599600, 4487200).
"""
import io, json, os, time, urllib.parse, urllib.request
from functools import cache
from pathlib import Path

import numpy as np, rasterio, shapely
from PIL import Image
from pyproj import Transformer
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from rasterio.warp import reproject
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
E0, N0 = 599600, 4487200
BOX = W, S, E, N = E0 - 580, N0 - 540, E0 + 780, N0 + 500
SHAPE = (N - S, E - W)
PROJECT = 'PA_17County_D24'
LIDAR = 'https://usgs-lidar-public.s3.amazonaws.com/PA_WesternPA_1_2019/'
NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?'
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'oakmont'; CACHE.mkdir(parents=True, exist_ok=True)
UTM = Transformer.from_crs(4326, 26917, always_xy=True)
HALF = from_origin(W - E0, N0 - N, .5, -.5)  # half-metre cells, in x and y


def kept(name, make):
    f = CACHE / f'{name}.npy'
    if not f.exists(): np.save(f, make())
    return np.load(f)


@cache
def relief(project=PROJECT):
    """The survey over BOX at 1 m, rows from the north."""
    def read():
        out = np.full(SHAPE, np.nan, np.float32)
        for x in (59, 60):
            part = np.full(SHAPE, np.nan, np.float32)
            with rasterio.open(f'/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/{project}/TIFF/USGS_1M_17_x{x}y449_{project}.tif') as d: reproject(rasterio.band(d, 1), part, dst_transform=from_origin(W, N, 1, 1), dst_crs=26917, dst_nodata=np.nan)
            out[np.isnan(out)] = part[np.isnan(out)]
        return out
    return kept('relief-' + project, read)


# In 2024 the range was a building site, all banks and heaps, so there the ground is that of the survey of 2019, when it was in use.
RANGE = [(-500, -130), (-440, -118), (-425, -95), (-335, -58), (-300, -48), (-292, 0), (-302, 50), (-310, 90), (-320, 140), (-360, 175), (-420, 180), (-470, 140), (-455, 90), (-480, 40), (-500, -60)]
def dem(w, s, e, n):
    """The ground as it is played, for `fetch_course.py`."""
    new = relief(); mix = np.clip(1 - nd.distance_transform_edt(~burn([shapely.Polygon(RANGE)])) / 6, 0, 1); out = new * (1 - mix) + relief('PA_WesternPA_2019_D20') * mix
    i, j = int(N - n), int(w - W); return out[i:i + int(n - s), j:j + int(e - w)]


@cache
def hollow():
    """How far the ground lies below the rim round it, within 6.5 m, on half-metre cells."""
    def work():
        d = nd.gaussian_filter(nd.zoom(relief(), 2, order=3), .8); y, x = np.ogrid[-13:14, -13:14]
        return (nd.grey_closing(d, footprint=x * x + y * y <= 169) - d).astype(np.float32)
    return kept('hollow', work)


@cache
def photo():
    """Red, green, blue and near infrared at half a metre over BOX."""
    def read():
        out = np.zeros((SHAPE[0] * 2, SHAPE[1] * 2, 4), np.uint8); half = (E - W) // 2
        for bands in ('0,1,2', '3,0,1'):
            for a in (W, W + half):
                q = dict(bbox=f'{a},{S},{a + half},{N}', bboxSR=26917, imageSR=26917, size=f'{half * 2},{(N - S) * 2}', format='png', f='image', interpolation='RSP_BilinearInterpolation', bandIds=bands)
                for attempt in range(6):
                    try: im = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(NAIP + urllib.parse.urlencode(q), timeout=100).read())).convert('RGB')); break
                    except OSError:
                        if attempt == 5: raise
                        time.sleep(3 * (attempt + 1))
                j = (a - W) * 2
                if bands[0] == '0': out[:, j:j + half * 2, :3] = im
                else: out[:, j:j + half * 2, 3] = im[..., 0]
        return out
    return kept('naip', read)


@cache
def mapped(kind):
    def flat(a): e, n = UTM.transform(a[:, 0], a[:, 1]); return np.c_[e - E0, N0 - n]
    return [shapely.transform(p, flat) for r in np.load(CACHE / 'land.npy', allow_pickle=True) if r is not None and r['class'] == kind for g in [shapely.from_wkb(r['geometry'])] for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']


def smooth(p, r=.9):
    """The stair of the cells, rounded off."""
    p = p.simplify(.3).buffer(r).buffer(-2 * r).buffer(r).simplify(.12); return max(getattr(p, 'geoms', [p]), key=lambda q: q.area)


def pit(*seeds, share=.5, reach=17):
    """The hollow round one or more points: ground deeper than a share of its own depth. The share is the one that gives unchanged bunkers the map's area."""
    d = hollow(); at = [(int((y - (N0 - N)) * 2), int((x - (W - E0)) * 2)) for x, y in seeds]; i0, j0 = np.min(at, 0) - 2 * reach; i1, j1 = np.max(at, 0) + 2 * reach
    w = d[i0:i1, j0:j1]; own = np.zeros(w.shape, bool)
    for i, j in at:
        i, j = i - i0, j - j0; k = w[max(0, i - 3):i + 4, max(0, j - 3):j + 4]; top = k.max(); lab, _ = nd.label(w > share * top); a, b = np.unravel_index(k.argmax(), k.shape); own |= lab == lab[max(0, i - 3) + a, max(0, j - 3) + b]
    own = nd.binary_fill_holes(nd.binary_opening(nd.binary_closing(own, iterations=2), iterations=2)); at_ = from_origin(W - E0 + j0 / 2, N0 - N + i0 / 2, .5, -.5)
    return smooth(max((shapely.Polygon(g['coordinates'][0]) for g, _ in shapes(own.astype(np.uint8), mask=own, transform=at_)), key=lambda p: p.area))


# Bunkers of the map that the work filled in, moved or redrew: a point near the middle of each.
GONE = [(-350, -244), (-372, -214), (-345, -210), (-325, -211), (-193, -81), (-238, -62), (-177, 62), (-190, 71), (-182, 79), (-180, 90), (-184, 92), (-186, 99), (-179, 96), (-193, 111), (-167, 124), (-202, 139), (-179, 144), (-206, 167), (-243, 135), (-245, 144), (-238, 130),
        (-181, 192), (-237, 276), (-239, 286), (-239, 296), (-237, 306), (-272, 288), (-143, 210), (-25, 235), (-3, 217), (8, 273), (-16, 282), (-33, 294), (24, 269), (52, 301), (147, 187), (157, 217), (44, 376), (76, 364), (95, 358), (24, 376), (81, 402), (63, 408), (28, 416), (20, -82), (75, -65),
        (538, -217), (537, -232), (593, -147), (603, -122), (613, -108), (610, -97), (609, -93), (618, -103), (620, -87), (376, -100), (370, -82), (325, -88), (425, -13), (420, 2), (428, -22), (416, -255), (303, 27), (450, 133),
        (518, 233), (524, 226), (543, 226), (558, 221), (550, 234), (570, 217), (342, 253), (355, 270), (324, 227), (333, 236), (616, 144), (644, 150), (631, 178), (638, 173), (598, 188)]
# The same ground after it: where each redrawn or new bunker is deepest, a list for one that is several hollows run together.
MADE = [[(-385, -222), (-370, -214), (-350, -211), (-335, -210)], [(-184, 62), (-190, 71)], [(-181, 80)], [(-190, 94), (-182, 94)], [(-195, 111)], [(-202, 154), (-209, 167)], [(-181, 157), (-180, 180), (-184, 200), (-192, 212)], [(-242, 132), (-244, 142)],
        [(-238, 283), (-239, 296), (-237, 305)], [(-277, 278), (-272, 292)], [(-114, 50)], [(-148, 214), (-138, 208)], [(-38, 235), (-25, 236), (-14, 240)], [(-60, 253), (-45, 246)], [(42, 263)], [(24, 269)], [(146, 185), (147, 192)], [(156, 226)], [(44, 373)], [(75, 360)], [(94, 353)], [(113, 352)], [(80, 403)], [(101, 398)],
        [(2, -84), (16, -82), (27, -84)], [(75, -66)], [(-15, 20)],
        [(539, -215)], [(594, -147)], [(604, -132)], [(614, -119)], [(611, -103)], [(609, -90)], [(561, -173)],
        [(364, -132), (372, -124)], [(382, -124)], [(379, -116)], [(378, -105)], [(376, -94)], [(371, -81)], [(441, -258)],
        [(532, 37)], [(482, 57)], [(465, 76)], [(478, 78)], [(486, 67)], [(468, 85)], [(436, 127)], [(303, 27)],
        [(527, 227)], [(543, 226)], [(560, 225)], [(570, 231)], [(585, 215)], [(590, 211)], [(616, 144)], [(642, 139), (647, 150), (647, 165)], [(631, 178), (639, 173)], [(596, 186), (601, 197)], [(324, 227)], [(332, 236)]]
WIDE = [(104, 281), (116, 280), (118, 287), (124, 293), (122, 296), (112, 298), (106, 294), (104, 288)]  # too broad to be found as a hollow: right of the 9th's drive
RING = [(418, -35), (428, -43), (440, -34), (438, -22), (424, -21)]  # a bunker right round a mound, left of the 5th
KEYS = [(-91.5, -241, -231.5), (-86, -243.5, -230), (-76, -246, -230.5), (-66, -249, -231.5), (-56, -252.5, -233), (-47, -256, -235.5), (-40, -259, -238), (-33.6, -261, -245), (-32.4, -259, -249)]  # y, and the west and east edge of the Piano Keys there


def sand():
    """Outlines of all the sand, and of the grass that stands in it."""
    # The little ones out on the range are targets, long since grassed over.
    out = [p for p in mapped('bunker') if min(p.distance(shapely.Point(g)) for g in GONE) > 1.4 and not p.contains(shapely.Point(565, -60)) and not (-480 < p.centroid.x < -380 and p.centroid.y > -60) and p.centroid.x > -530]
    pews = [shapely.Polygon(p.exterior).buffer(-.15) for p in mapped('rough') if 545 < p.centroid.x < 590 and -125 < p.centroid.y < -25 and p.area < 200]
    church = next(p for p in mapped('bunker') if p.contains(shapely.Point(565, -45)))
    # The work lengthened it by one more pew, the thirteenth, at the north end.
    church = smooth(shapely.union_all([church, shapely.Polygon([(550.4, -118), (549.6, -122), (553, -125.4), (559, -127), (563, -125.8), (566.5, -121.5), (567, -118)])]), .6)
    pews.append(shapely.affinity.translate(min(pews, key=lambda p: p.centroid.y), -.9, -6.1))
    pews.sort(key=lambda p: p.centroid.y)
    keys = shapely.Polygon([(w, y) for y, w, _ in KEYS] + [(e, y) for y, _, e in KEYS[::-1]]).buffer(1.2).buffer(-1.2); bars = []
    for k in range(8):  # grass bars that run across it, stopping short of both edges
        y = -85.5 + k * 6.3; ys = [q[0] for q in KEYS]; a, b = np.interp(y, ys, [q[1] for q in KEYS]) + 2, np.interp(y, ys, [q[2] for q in KEYS]) - 2; bars.append(shapely.LineString([(a, y + .9), (b, y - .5)]).buffer(1.35))
    ring = pit(*RING, share=.42); mound = [shapely.affinity.scale(shapely.Point(428.5, -31).buffer(1), 6.6, 3.5)]
    out += [pit(*q) for q in MADE] + [smooth(shapely.Polygon(WIDE)), church, keys, ring.union(shapely.LineString([*RING, RING[0]]).buffer(3))]
    out = [q for p in getattr(shapely.union_all(out), 'geoms') for q in [p] if q.area > 7]
    return [shapely.Polygon(p.exterior) for p in out], [*pews, *bars, *mound]


# Teeing grounds the work added or lengthened: middle, length along the hole, width, and the way they face in degrees clockwise from north.
NEW_TEES = [(660.5, 161, 22, 9, -12), (500.5, -338.5, 31, 13, 176), (-45, -124, 16, 8, 212), (396.5, 232, 18, 8, 12), (-226.6, 227, 9, 7, 3), (394.5, -319, 14, 8, 194), (187, 111, 15, 9, 250), (-270.5, -147, 14, 8, 182)]


def pad(x, y, long, wide, turn):
    return shapely.affinity.translate(shapely.affinity.rotate(shapely.box(-wide / 2, -long / 2, wide / 2, long / 2), turn), x, y)


def greens(sand_):
    """The mapped greens, let out to their old edges: about 15% more ground, but never into the sand. The 9th is cut from the practice green behind it."""
    out = []
    for p in mapped('green'):
        if p.centroid.x < -400 and p.centroid.y < 0: continue  # sod plots by the maintenance yard
        grow = 0 if p.area > 1900 or p.centroid.x < -300 and p.centroid.y > 0 else .072 * p.area / (p.length / 2)
        out.append(smooth(p.buffer(grow * .98).difference(sand_.buffer(1.1)), .8))
    big = next(p for p in out if p.contains(shapely.Point(-172, 380))); out.remove(big)
    return [*out, big.intersection(shapely.box(-196, 0, 0, 900)), big.intersection(shapely.box(-900, 0, -196, 900))]


# Fairway the work gave back: right of the bunkers on the 7th, right of the 2nd's drive, left of the 17th, and the 4th past its new cross bunkers.
WIDER = [[(338, -150), (330, -120), (344, -100), (322, -72), (308, -55), (300, -28), (300, 5), (316, 12), (345, -20), (365, -100), (362, -150)], [(446, 258), (452, 268), (480, 265), (516, 240), (516, 215), (470, 230)], [(-424, -180), (-416, -188), (-398, -176), (-384, -150), (-390, -130)]]


def fairways(sand_, greens_, tees_):
    whole = shapely.union_all([*[p for p in mapped('fairway')], *[shapely.Polygon(o).buffer(4).buffer(-4) for o in WIDER]]).buffer(1.5).buffer(-1.5)
    whole = whole.difference(sand_.buffer(1.7)).difference(shapely.union_all(greens_)).difference(shapely.union_all(tees_).buffer(1)); out = []
    for p in getattr(whole, 'geoms', [whole]):
        p = p.buffer(-1.2).buffer(1.2).simplify(.2)
        out += [shapely.Polygon(q.exterior) if not q.interiors else q for q in getattr(p, 'geoms', [p]) if q.area > 60]
    return out


MAP = json.loads(p.read_text()) if (p := HERE / 'oakmont-map.json').exists() else None
def burn(polys, cell=1):
    shape = (round(SHAPE[0] / cell), round(SHAPE[1] / cell)); polys = [p for p in polys if not p.is_empty]
    return rasterize(polys, shape, transform=from_origin(W - E0, N0 - N, cell, -cell)).astype(bool) if polys else np.zeros(shape, bool)
def noise(s, seed): n = nd.gaussian_filter(np.random.default_rng(seed).standard_normal(SHAPE), s); return n / n.std()


@cache
def woods():
    """Where trees and their shade are, on 1 m cells."""
    dark = nd.gaussian_filter(photo()[..., :3].astype(np.float32).mean(2), 3) < 80
    return nd.binary_dilation(nd.binary_opening(dark, iterations=6), iterations=6)[::2, ::2]


@cache
def fescue():
    """1 where the grass is let grow. In May the fescue is still brown from the winter while everything mown is green; on the western half the map has the edge of the mown rough as well."""
    a = nd.gaussian_filter(photo()[..., :3].astype(np.float32), (2.5, 2.5, 0)); s = a.sum(2) + 1; brown = np.clip(((a[..., 0] - a[..., 1]) / s + .022) / .03, 0, 1)[::2, ::2]
    wild = nd.gaussian_filter(brown, 1.5) > .5; wild = nd.binary_opening(nd.binary_closing(wild, iterations=4), iterations=3)
    outer = burn([shapely.Polygon(o['outer']) for o in MAP['fescue']]); mown = burn([shapely.Polygon(o['outer'], o['inner']) for o in MAP['fescue']])
    y, x = np.ogrid[N0 - N:N0 - S, W - E0:E - E0]; hills = (x < 188) & (y < 225) & ~((x < -285) & (y > -150))  # outside it is wild too, but for the practice ground and round the clubhouse
    yard = (x < -190) & (y > 268) | (x < -120) & (y > 395)  # lawns and flower beds, whatever colour the photograph gives them
    return np.where(outer | hills, ~mown, wild & ~woods()) & ~yard


def ditches():
    """The long narrow hollows: Oakmont's ditches, with the ravine they run into."""
    deep = hollow() > .2; deep[burn([shapely.Polygon(o).buffer(2.5) for o in MAP['bunkers']], .5)] = False
    lab, n = nd.label(deep); size = np.bincount(lab.ravel()); keep = size > 200; keep[0] = False; return keep[lab][::2, ::2] | keep[lab][1::2, 1::2]


def plant(turf_, built, hard, edge):
    """Height of the fescue in metres on BOX's cells, 0 where the grass is mown."""
    def near(m, d): return nd.distance_transform_edt(~m) <= d
    pits = burn([shapely.Polygon(o) for o in MAP['bunkers']]); islands = burn([shapely.Polygon(o) for o in MAP['islands']], .5); isle = nd.zoom(nd.gaussian_filter(islands.astype(np.float32), .5), .5, order=1) > .3
    wild = fescue() | ditches(); wild &= ~near(turf_, 2.5) & ~near(built, 5) & ~near(hard, 1.2) & ~near(pits, 1.6) & burn([edge])
    grass = np.where(wild, np.clip(.52 + .12 * noise(9, 18) + .08 * noise(2.2, 19), .3, .85), 0)
    return np.maximum(nd.gaussian_filter(grass, .6), np.where(isle, 1.08 + .1 * noise(1.5, 20), 0)).astype(np.float32), []


def keyhole(o):
    """One outline for sand with islands of grass in it: a slit of no width runs in to each island, round it, and back."""
    sand_ = shapely.Polygon(o); edge = [tuple(p) for p in o]; holes = [shapely.Polygon(q) for q in MAP['islands']]
    for ring in sorted((h for h in holes if sand_.contains(h.representative_point())), key=lambda h: shapely.LineString(edge).distance(h)):
        hole = list(shapely.geometry.polygon.orient(ring, -1).exterior.coords)[:-1]; d = np.hypot(*(np.array(edge)[:, None] - np.array(hole)[None]).transpose(2, 0, 1)); i, j = np.unravel_index(d.argmin(), d.shape)
        edge = edge[:i + 1] + hole[j:] + hole[:j + 1] + edge[i:]
    return edge


def outline(p): return [[round(x, 2), round(y, 2)] for x, y in list(shapely.geometry.polygon.orient(p).exterior.coords)[:-1]]


if __name__ == '__main__':
    out, islands = sand(); one = shapely.union_all(out); g = greens(one); t = [p for p in mapped('tee') if 4000 > p.area > 55] + [pad(*q) for q in NEW_TEES]; t = list(shapely.union_all(t).geoms)
    f = fairways(one, g, t); rough = [p.simplify(.4) for p in mapped('rough') if p.area > 200]
    json.dump(dict(bunkers=[outline(p) for p in out], islands=[outline(p) for p in islands], greens=[outline(p) for p in g], tees=[outline(p) for p in t], fairways=[outline(p) for p in f], range=[outline(p.simplify(.4)) for p in mapped('tee') if p.area >= 4000],
                   fescue=[dict(outer=outline(p), inner=[outline(shapely.Polygon(r)) for r in p.interiors]) for p in rough], drop={k: [[round(v, 2) for v in p.representative_point().coords[0]] for p in mapped(k)] for k in ('bunker', 'green', 'tee', 'fairway')}), open(HERE / 'oakmont-map.json', 'w'), separators=(',', ':'))
    print(len(out), 'bunkers', len(islands), 'islands', len(g), 'greens', [round(p.area) for p in g], len(f), 'fairways', len(rough), 'mown roughs')
