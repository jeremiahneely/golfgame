"""DAERA 2021 coastal lidar and OSNI 2010 bare ground in the Irish Grid."""
import math
import os
import urllib.error
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import lerc
import numpy as np
from pyproj import Transformer
from scipy import ndimage as nd

ORIGIN = (287500, 440400)
EXTENT = (-740, 890, -640, 590)
WEST, SOUTH, EAST, NORTH = 286755, 439805, 288395, 441045
SEA = -.6
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'royal-portrush'
SHARED = CACHE  # downloads that both courses of the club use
ARC = 'https://tiles-eu1.arcgis.com/kswen6BYexuc1SUk/arcgis/rest/services'
REGIONAL = 'https://opendatani.blob.core.windows.net/lpslidar/Coleraine-Portstewart-Portrush_15_03_2010.zip'
HALF = 20037508.3427892
RES = 2 * HALF / 256 / 2**18
MERC = Transformer.from_crs(29902, 3857, always_xy=True)


def tile(row, col):
    path = SHARED / 'tiles' / f'dtm-{row}-{col}.tile'
    if not path.exists():
        url = f'{ARC}/Full_NI_Elevation/ImageServer/tile/18/{row}/{col}'
        for attempt in range(3):
            try:
                with urllib.request.urlopen(url, timeout=25) as response:
                    path.write_bytes(response.read())
                break
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    return row, col, None
                if attempt == 2:
                    raise
            except OSError:
                if attempt == 2:
                    raise
    status, values, mask = lerc.decode(path.read_bytes())[:3]
    if status:
        raise ValueError(f'Cannot decode {path}')
    values = np.array(values, dtype=np.float32)[:256, :256]
    if mask is not None:
        values[~np.asarray(mask, dtype=bool)[:256, :256]] = np.nan
    return row, col, values


def coastal():
    x, y = MERC.transform([WEST, WEST, EAST, EAST], [SOUTH, NORTH, SOUTH, NORTH])
    x = (np.array(x) + HALF) / RES
    y = (HALF - np.array(y)) / RES
    c0, c1 = int(min(x)) // 256, int(max(x)) // 256
    r0, r1 = int(min(y)) // 256, int(max(y)) // 256
    sheet = np.full(((r1 - r0 + 1) * 256, (c1 - c0 + 1) * 256), np.nan, dtype=np.float32)
    request = [(row, col) for row in range(r0, r1 + 1) for col in range(c0, c1 + 1)]
    with ThreadPoolExecutor(16) as pool:
        for row, col, values in pool.map(lambda key: tile(*key), request):
            if values is not None:
                i, j = (row - r0) * 256, (col - c0) * 256
                sheet[i:i+256, j:j+256] = values
    ee, nn = np.meshgrid(np.arange(WEST, EAST) + .5, NORTH - np.arange(NORTH - SOUTH) - .5)
    xx, yy = MERC.transform(ee, nn)
    indices = [(HALF - yy) / RES - r0 * 256 - .5, (xx + HALF) / RES - c0 * 256 - .5]
    return nd.map_coordinates(sheet, indices, order=1, mode='constant', cval=np.nan)


def regional():
    result = np.full((NORTH - SOUTH, EAST - WEST), np.nan, dtype=np.float32)
    path = SHARED / 'regional.zip'
    if not path.exists():
        part = path.with_suffix('.part')
        urllib.request.urlretrieve(REGIONAL, part)
        part.replace(path)
    with zipfile.ZipFile(path) as source:
        for filename in source.namelist():
            if '/DTM_1M/' not in filename or not filename.endswith('.asc'):
                continue
            with source.open(filename) as grid:
                fields = dict(line.decode().lower().split()[:2] for line in (grid.readline() for _ in range(6)))
                header = {key: float(value) for key, value in fields.items()}
                west = round(header.get('xllcorner', header.get('xllcenter', .5) - .5))
                south = round(header.get('yllcorner', header.get('yllcenter', .5) - .5))
                east, north = west + int(header['ncols']), south + int(header['nrows'])
                w, s, e, n = max(WEST, west), max(SOUTH, south), min(EAST, east), min(NORTH, north)
                if w >= e or s >= n:
                    continue
                values = np.loadtxt(grid, dtype=np.float32)[north-n:north-s, w-west:e-west]
                dest = result[NORTH-n:NORTH-s, w-WEST:e-WEST]
                valid = values != header['nodata_value']
                dest[valid] = values[valid]
    return result


def surveys():
    (SHARED / 'tiles').mkdir(parents=True, exist_ok=True)
    path = CACHE / 'surveys.npz'
    if not path.exists():
        np.savez_compressed(path, coastal=coastal(), regional=regional())
    with np.load(path) as data:
        return data['coastal'], data['regional']


if __name__ == '__main__':
    new, old = surveys()
    print(f'Usable cells in terrain window: 2021 {np.isfinite(new).sum()}, 2010 {np.isfinite(old).sum()}')


def hills():
    """Terrain Tiles (AWS) over the window, some 30 m fine. Good enough for a hillside nobody plays on."""
    import io
    from PIL import Image

    path = CACHE / 'hills.npy'
    if path.exists():
        return np.load(path)
    ee, nn = np.meshgrid(np.arange(WEST, EAST) + .5, NORTH - np.arange(NORTH - SOUTH) - .5)
    x, y = MERC.transform(ee, nn)
    res = 2 * HALF / 256 / 2**14
    u, v = (x + HALF) / res, (HALF - y) / res
    r0, c0 = int(v.min()) // 256, int(u.min()) // 256
    sheet = np.zeros(((int(v.max()) // 256 - r0 + 1) * 256, (int(u.max()) // 256 - c0 + 1) * 256), np.float32)
    for i in range(sheet.shape[0] // 256):
        for j in range(sheet.shape[1] // 256):
            with urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/{c0 + j}/{r0 + i}.png', timeout=30) as response:
                a = np.asarray(Image.open(io.BytesIO(response.read())).convert('RGB'), np.float32)
            sheet[i*256:(i+1)*256, j*256:(j+1)*256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    out = nd.map_coordinates(sheet, [v - r0 * 256 - .5, u - c0 * 256 - .5], order=1, mode='nearest')
    np.save(path, out)
    return out


def surfaces():
    """Keep measured heights on land and limit offshore filling to the sea."""
    from scipy.ndimage import binary_propagation

    new, old = surveys()
    measured = np.where(np.isfinite(new), new, old)
    if not np.isfinite(measured).any():
        raise ValueError('The survey contains no usable heights')
    eligible = np.isnan(measured) | (measured < SEA)
    seed = np.zeros_like(eligible)
    seed[0, :] = eligible[0, :]
    wet = binary_propagation(seed, mask=eligible)
    # NoData away from the sea occurs past the course, outside the surveyed strip: the caravan park, and the hill beside the
    # 3rd and 4th. The nearest measured height leads over into the coarse national tiles, which know the shape of that hill.
    missing = ~np.isfinite(measured)
    away, nearest = nd.distance_transform_edt(missing, return_indices=True)
    ground = measured[tuple(nearest)]
    land = missing & ~wet
    coarse = nd.gaussian_filter(hills(), 9)
    coarse += np.median((measured - coarse)[~missing & (measured > 5)])
    share = np.clip(away / 110, 0, 1)
    share = share * share * (3 - 2 * share)
    calm = nd.gaussian_filter(ground, 6)
    ease = np.clip(away / 12, 0, 1)
    ground = np.where(land, (ground * (1 - ease) + calm * ease) * (1 - share) + coarse * share, ground)
    ground = np.where(wet & missing, SEA - 3, ground)
    return ground, wet, missing


def sea_polygons(wet):
    from rasterio.features import shapes
    from rasterio.transform import from_origin
    from shapely.geometry import shape

    for geom, _ in shapes(wet.astype(np.uint8), mask=wet, transform=from_origin(WEST, NORTH, 1, 1)):
        polygon = shape(geom).simplify(1)
        if polygon.area > 300:
            yield [(round(x - ORIGIN[0], 2), round(ORIGIN[1] - y, 2)) for x, y in polygon.exterior.coords[:-1]]


BOX = WEST, SOUTH, EAST, NORTH
SHAPE = NORTH - SOUTH, EAST - WEST


def window(name, box, extent):
    """Another course on the same links: its own piece of the survey, in the same frame."""
    global CACHE, BOX, SHAPE, WEST, SOUTH, EAST, NORTH, EXTENT
    CACHE = SHARED.parent / name
    CACHE.mkdir(parents=True, exist_ok=True)
    BOX = WEST, SOUTH, EAST, NORTH = box
    SHAPE, EXTENT = (NORTH - SOUTH, EAST - WEST), extent


# The clubhouse, the lodge by the 1st tee of the Dunluce Links and the greenkeepers' sheds, and the stands and tents of a
# championship that the map still has. None of the stands is in the photograph of 2021.
CLUBHOUSE, LODGE, BARN, SHED = (-559.2, 376.5), (-538, 257), (-5, -41), (-361, 148)
STANDS = [(-446, 376), (-372, 274), (-257, 288), (-248, 60), (-269, 83), (-284, 96), (-127, 51), (-138, 388), (-67, 174), (-288, -146)]
PAINT = {CLUBHOUSE: dict(kind='clubhouse', hidden=True, roof='hip', eaves=6.4, ridge=12), LODGE: dict(hidden=True, eaves=2.9, ridge=5.4),
         BARN: dict(kind='shed', wall='#7f8d84', roofColour='#8b988f'), SHED: dict(kind='shed', wall='#8a9189', roofColour='#c3c8c2'),
         **{at: dict(drop=True) for at in STANDS}}
# How the land looks, and who is to be thanked for it, on both courses.
LOOK = dict(region='dunes', fescue=True, moor=True, tint=dict(mown=[.72, .98, .70], rough=[.88, .98, .78]), leaf=[.6, .68, .6], farTrees=['pine-b', 'elm-a'],
            sand='#cfb18c', native=False, reeds=False, birds=True)
CREDITS = 'Lidar and aerial photography: DAERA and Bluesky (2021), and OSNI (2010). Contains public sector information licensed under the Open Government Licence v3.0. Course outlines: © OpenStreetMap contributors, ODbL. Buildings and roads: Overture Maps. Horizon: Terrain Tiles, AWS.'


def strand(ground):
    """The first rise above the upper strand, following the curve of East Strand to Whiterocks."""
    from shapely import LineString

    toe = nd.median_filter(np.argmax(ground > 3.15, axis=0), 5)
    line = LineString([(WEST + i - ORIGIN[0], ORIGIN[1] - NORTH + int(r)) for i, r in enumerate(toe)])
    return [(WEST - ORIGIN[0], ORIGIN[1] - NORTH), *line.simplify(.85).coords, (EAST - ORIGIN[0], ORIGIN[1] - NORTH)]


def offshore(e, n):
    """Terrarium interpolates high land across the bay. Clip only open water beyond the detailed survey."""
    import shapely

    lon, lat = Transformer.from_crs(29902, 4326, always_xy=True).transform(e, n)
    ocean = np.zeros(e.shape, bool)
    for row in np.load(CACHE / 'water.npy', allow_pickle=True):
        if row is not None and row['class'] == 'ocean':
            p = shapely.from_wkb(row['geometry'])
            shapely.prepare(p)
            ocean |= shapely.contains_xy(p, lon, lat)
    outside = (n > NORTH) | (e < WEST) | (e > EAST)
    return np.where(ocean & outside, SEA - 4, np.nan)


# What grows, from the 2021 photographs in plain colour and in infrared, and the coast beyond the course from the same survey.
COLOUR, INFRARED = 'Lot1_Ortho_NI/MapServer', 'Topographic_LiDAR_4_Band_Orthophotgraphy/MapServer'
COAST = Path(__file__).resolve().parents[2] / 'src/courses/planting/royal-portrush.json'
GORSE, MARRAM = 1.1, .85  # how deep a ball or a leg sinks in them


def mosaic(service, level, box, step):
    """A layer of the coastal survey on cells of `step` metres over `box`, rows running north to south. Heights come back as one band, with nan where there are none."""
    import io
    from PIL import Image

    name = SHARED / f'{service.split("/")[0]}-{level}-{"-".join(map(str, box))}-{step}.npy'
    if name.exists():
        return np.load(name)
    west, south, east, north = box
    high, res = 'Elevation' in service, 2 * HALF / 256 / 2**level
    ee, nn = np.meshgrid(np.arange(west, east, step) + step / 2, north - np.arange(0, north - south, step) - step / 2)
    x, y = MERC.transform(ee, nn)
    u, v = (x + HALF) / res, (HALF - y) / res
    r0, c0 = int(v.min()) // 256, int(u.min()) // 256
    rows, cols = int(v.max()) // 256 - r0 + 1, int(u.max()) // 256 - c0 + 1
    sheet = np.full((rows * 256, cols * 256, 1), np.nan, np.float32) if high else np.zeros((rows * 256, cols * 256, 3), np.float32)

    def read(key):
        for attempt in range(3):
            try:
                with urllib.request.urlopen(f'{ARC}/{service}/tile/{level}/{r0 + key[0]}/{c0 + key[1]}', timeout=30) as response:
                    data = response.read()
                break
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    return
                if attempt == 2:
                    raise
            except OSError:
                if attempt == 2:
                    raise
        if high:
            _, values, mask = lerc.decode(data)[:3]
            values = np.array(values, np.float32)[:256, :256]
            if mask is not None:
                values[~np.asarray(mask, bool)[:256, :256]] = np.nan
            values = values[..., None]
        else:
            with Image.open(io.BytesIO(data)) as image:
                values = np.asarray(image.convert('RGB'), np.float32)
        i, j = key[0] * 256, key[1] * 256
        sheet[i:i+256, j:j+256] = values

    with ThreadPoolExecutor(16) as pool:
        list(pool.map(read, [(i, j) for i in range(rows) for j in range(cols)]))
    if not high:  # the mean of the pixels a cell covers
        sheet = nd.uniform_filter(sheet, (max(1, round(step / res * .55)),) * 2 + (1,))
    out = sheet[v.astype(int) - r0 * 256, u.astype(int) - c0 * 256].squeeze()
    np.save(name, out)
    return out


def noise(size, seed):
    v = nd.gaussian_filter(np.random.default_rng(seed).normal(size=SHAPE).astype(np.float32), size)
    return v / v.std()


def spread(mask, metres):
    return nd.distance_transform_edt(~mask) <= metres


def plant(turf, built, hard, edge, sand, paths, greens, ground, wet):
    """Depth of the long grass on 1 m cells, and the thickets as x, z and radius in the frame.

    The dunes along the strand and every crest carry marram; tawny fescue has the slopes. Thickets are what is dark in plain
    colour and brightest in infrared: gorse, bramble and buckthorn, which the photograph can't tell apart.
    """
    smooth = lambda a: nd.gaussian_filter(a, (1.2, 1.2, 0))
    colour, infrared = smooth(mosaic(COLOUR, 18, BOX, 1)), smooth(mosaic(INFRARED, 18, BOX, 1))
    light = colour.sum(-1) + 1
    seen = light > 30
    leaf = (infrared[..., 0] - infrared[..., 1]) / (infrared[..., 0] + infrared[..., 1] + 1)
    green = (colour[..., 1] - colour[..., 0]) / light
    clear, lip = nd.distance_transform_edt(~turf), nd.distance_transform_edt(~sand)
    land = ~wet & ~hard & seen
    house = spread(built, 3)
    bush = nd.binary_opening(land & (light < 238) & (green > .05) & (leaf > .465))
    bush = nd.binary_closing(bush)
    label, _ = nd.label(bush)
    bush &= np.bincount(label.ravel())[label] > 16
    x, z = np.meshgrid(np.arange(SHAPE[1]) + WEST - ORIGIN[0] + .5, np.arange(SHAPE[0]) + ORIGIN[1] - NORTH + .5)
    by = np.min([np.hypot(x - gx, z - gz) for gx, gz in greens], axis=0)
    # Everybody walks round the greens and along the edges of the fairways, so the thickets stop short of both.
    bush &= ~house & ~spread(paths, 1.5) & (clear > 4) & (lip > 4) & ((by > 40) | (clear > 9))
    worn = seen & (light > 400) & (leaf < .22)
    drift, fine = noise(7, 3), noise(2.5, 9)
    hump = np.clip((ground - nd.gaussian_filter(ground, 9)) / .8, -.6, 1.6)
    fescue = np.clip(.27 + .13 * hump + .08 * drift + .05 * fine, .13, .55) * np.clip((clear - 2.5) / 4, 0, 1)
    fescue[fescue < .12] = 0
    marram = MARRAM * np.clip(.62 + .2 * hump + .25 * drift, .28, 1) * np.clip((clear - 2.5) / 4, 0, 1)
    crest = nd.gaussian_filter(np.clip((ground - nd.gaussian_filter(ground, 22)) / 2.4, 0, 1), 3)
    strand = nd.distance_transform_edt(~hard)  # the beach is `waste`, so it comes with the hard ground
    share = np.clip(np.maximum(crest * 1.1 - .2, np.clip((130 - strand) / 70, 0, 1) * (z < -100)), 0, 1)
    depth = fescue * (1 - share) + np.maximum(marram, fescue) * share
    depth[worn] *= .2
    depth = np.minimum(depth, .18 + 2 * np.clip((by - 36) / 14, 0, 1))  # the run-offs round the greens
    # Grass hangs over the lips of the bunkers that no mower reaches.
    beard = (lip > 0) & (lip < 2.4) & (clear > 1)
    depth = np.where(beard, np.maximum(depth, .42 + .1 * fine.clip(-1.2, 1.2)), depth)
    depth[~seen] = 0  # lawns round the clubhouse, the caravan park and the fields on the hill
    depth[bush] = GORSE
    depth[sand | house | hard | wet | spread(paths, .8)] = 0
    # Deep inside a thicket only its top is ever seen, so bushes stand further apart there.
    rng = np.random.default_rng(149)
    deep = nd.distance_transform_edt(bush)
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    near = spread(rasterize([edge], SHAPE, transform=from_origin(WEST - ORIGIN[0], ORIGIN[1] - NORTH, 1, -1)).astype(bool), 6)
    tall = np.where(bush & near, np.clip(1.5 + .45 * noise(4, 5), 1, 2.4), 0)
    taken, spots = np.zeros(SHAPE, bool), []
    for k in np.argsort(-tall, axis=None)[:int((tall > 0).sum())]:
        r, c = divmod(int(k), SHAPE[1])
        if taken[r, c]:
            continue
        inside = deep[r, c] >= 4
        wide = max(.8, float(tall[r, c]) * .74)
        q = int(np.ceil(wide * (2.9 if inside else 1.8)))
        taken[max(0, r-q):r+q+1, max(0, c-q):c+q+1] = True
        spots.append((round(float(x[r, c]) + rng.uniform(-.5, .5), 1), round(float(z[r, c]) + rng.uniform(-.5, .5), 1), round(wide * (1.5 if inside else 1), 2)))
    print('thickets', len(spots), 'bush share', round(float(bush[near].mean()), 3))
    return nd.gaussian_filter(depth, .6).astype(np.float32), spots


# The White Rocks and the cliffs toward Dunluce, and the Skerries: west, south, east, north, metres a cell, and the finest and the
# coarsest step in height that the shape may miss, near the course and a mile and a half away.
PIECES = dict(whiterocks=(288388, 440480, 291298, 442380, 2, .26, 2.2), skerries=(286200, 442520, 288240, 443080, 2, .8, .8))
PICTURES = Path(__file__).resolve().parents[2] / 'public/assets'


def shape(high, land, tolerance):
    """The fewest points that keep every edge of a cliff: starts with a coarse net and adds the worst miss in each block until none is left."""
    from scipy.interpolate import LinearNDInterpolator
    from scipy.spatial import Delaunay

    ny, nx = high.shape
    want = nd.binary_dilation(land, np.ones((3, 3)))
    rows, cols = np.mgrid[:ny, :nx]
    keep = np.zeros((ny, nx), bool)
    keep[::24, ::24] = True
    keep[[0, 0, -1, -1], [0, -1, 0, -1]] = True
    for size in (24, 12, 8, 6, 5, 4, 4, 3, 3, 3):
        points = np.argwhere(keep)
        net = Delaunay(points)
        miss = np.abs(LinearNDInterpolator(net, high[keep])(rows, cols) - high)
        miss = np.where(want & ~keep, miss / tolerance, 0)
        block = nd.maximum_filter(miss, size)
        add = (miss == block) & (miss > 1)
        if not add.any():
            break
        keep |= add
    points = np.argwhere(keep)
    faces = Delaunay(points).simplices
    middle = points[faces].mean(1).astype(int)
    faces = faces[want[middle[:, 0], middle[:, 1]]]
    # All turn the same way, seen from above.
    a, b, c = (points[faces[:, i]] for i in range(3))
    turn = (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) - (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1])
    faces[turn > 0] = faces[turn > 0][:, ::-1]
    return points, faces[turn != 0]


def short(numbers):
    """Whole numbers from 0 up as bytes, seven bits in each, so that small ones take a single byte."""
    out = bytearray()
    for n in map(int, numbers):
        while n > 127:
            out.append(n & 127 | 128)
            n >>= 7
        out.append(n)
    return bytes(out)


def signed(a):
    return np.where(a < 0, -2 * a - 1, 2 * a)


def coast():
    """Writes the shape of the cliffs and the islands, and the photograph that lies on the cliffs' grass, for src/courses/royal-portrush.ts to draw beyond the course."""
    import base64
    import json

    out = {}
    for name, (west, south, east, north, cell, fine, rough) in PIECES.items():
        box = west, south, east, north
        high, paint = mosaic('Full_NI_Elevation/ImageServer', 17, box, cell), mosaic(COLOUR, 17, box, cell)
        land = np.isfinite(high) & (high > SEA + .2) & (paint.sum(-1) > 12)
        label, _ = nd.label(land, np.ones((3, 3)))
        land &= np.bincount(label.ravel())[label] > 12
        # Round the land the shape goes down into the sea, or into the hill where the survey ends.
        high = np.where(land, high, SEA - 3.5)
        rows, cols = np.mgrid[:high.shape[0], :high.shape[1]]
        far = np.hypot(west + cols * cell - EAST, north - rows * cell - ORIGIN[1] - 400)
        points, faces = shape(high, land, fine + (rough - fine) * np.clip(far / 2500, 0, 1))
        spot = np.c_[points[:, 1] * cell, high[points[:, 0], points[:, 1]], points[:, 0] * cell]
        a, b, c = (spot[faces[:, i]] for i in range(3))
        flat = np.cross(b - a, c - a)
        steep = np.abs(flat[:, 1]) / np.linalg.norm(flat, axis=1)
        dry = spot[faces][..., 1].max(1) > SEA + 1.2
        rock = (steep < .68) & dry
        # Neighbours stand together, bare rock first. A corner is named by how long ago it was new, which is nearly always a small number.
        middle = points[faces].mean(1) // 40
        order = np.lexsort((points[faces][..., 1].mean(1), middle[:, 0], middle[:, 1], ~rock))
        faces = faces[order]
        name_of, corners, marks = {}, [], []
        for v in faces.ravel().tolist():
            if v not in name_of:
                name_of[v] = len(corners)
                corners.append(v)
                marks.append(0)
            else:
                marks.append(len(corners) - name_of[v])
        used = points[corners]
        level = np.round((high[used[:, 0], used[:, 1]] - (SEA - 3.5)) * 10).astype(int)
        step = lambda v: signed(np.diff(v, prepend=0))
        pack = lambda v: base64.b64encode(short(v)).decode()
        out[name] = dict(x=west - ORIGIN[0], z=ORIGIN[1] - north, cell=cell, low=round(SEA - 3.5, 2), nx=high.shape[1], nz=high.shape[0], count=len(used), rock=int(rock.sum()),
                         cols=pack(step(used[:, 1])), rows=pack(step(used[:, 0])), high=pack(step(level)), faces=pack(marks))
        if name == 'skerries':  # low rock and thin turf: a colour a corner is enough
            five = np.clip(np.round(nd.uniform_filter(paint, (3, 3, 1))[used[:, 0], used[:, 1]] / 8), 0, 31).astype(np.uint16)
            out[name]['paint'] = base64.b64encode((five[:, 0] << 10 | five[:, 1] << 5 | five[:, 2]).astype('<u2').tobytes()).decode()
        else:
            drape(paint, land, far)
        print(name, 'corners', len(used), 'faces', len(faces), 'rock', int(rock.sum()), 'top', round(float(high.max()), 1))
    COAST.write_text(json.dumps(out, separators=(',', ':')) + '\n')


def drape(paint, land, far):
    """The photograph for the grass above the cliffs. The low sun of that day left black shadows behind every edge, which are lifted, as the game throws its own."""
    from PIL import Image

    lin = (np.clip(paint, 0, 255) / 255) ** 2.2
    near = nd.distance_transform_edt(~land, return_distances=False, return_indices=True)
    lin = lin[tuple(near)]
    light = lin @ [.3, .59, .11] + 1e-4
    wide = np.exp(nd.gaussian_filter(np.log(light), 5))
    even = .15 * (light / wide) ** 1.2 * (np.maximum(wide, .02) / .118) ** .33
    hue = lin / light[..., None]
    dark = np.clip((.035 - light) / .03, 0, 1)[..., None]  # what a shadow says about colour is mostly blue sky
    turf = np.array([1.27, 1.0, .36])
    hue = hue * (.4 - .35 * dark) + turf * (.6 + .35 * dark)
    out = even[..., None] * hue * [1.08, 1.02, .82]
    sand = nd.gaussian_filter(((wide > .2) & (hue[..., 0] > 1.1 * hue[..., 2])).astype(float), 1.5)[..., None]  # as pale as the strand in front of it
    out = out * (1 - sand) + light[..., None] ** .5 * np.array([.62, .53, .41]) * sand
    haze = (.17 * (1 - np.exp(-far / 2600)))[..., None]
    out = out * (1 - haze) + np.array([.397, .503, .597]) * haze
    image = (np.clip(out, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)
    Image.fromarray(image).save(PICTURES / 'royal-portrush-coast.webp', quality=78, method=6)


def cliff_face(size=512, seed=5):
    """A tile of weathered rock, drawn by rule: upright joints, broken ledges and stains. Grey, as the game gives it the colour of chalk or basalt."""
    from PIL import Image

    rng = np.random.default_rng(seed)
    soft = lambda sy, sx: (lambda v: v / v.std())(nd.gaussian_filter(rng.normal(size=(size, size)), (sy, sx), mode='wrap'))
    yy, xx = np.mgrid[:size, :size]
    warp = 9 * soft(40, 12) + 3 * soft(9, 5)
    tone = .8 + .05 * soft(1.2, 1) + .06 * soft(26, 5) + .05 * soft(5, 30)
    edges = np.sort(rng.choice(np.arange(0, size, 13), 17, replace=False)) + rng.uniform(-4, 4, 17)
    away = np.min([np.abs((xx + warp - e + size / 2) % size - size / 2) for e in edges], axis=0)
    owner = np.argmin([(xx + warp - e) % size for e in edges], axis=0)
    tone *= rng.uniform(.86, 1.08, 17)[owner]  # every pillar has its own light
    tone *= 1 - .5 * np.exp(-(away / 1.7) ** 2) * np.clip(.6 + .5 * soft(20, 6), 0, 1)
    for ledge in np.sort(rng.choice(np.arange(0, size, 24), 11, replace=False)):
        off = (yy - ledge + 7 * soft(3, 45) + size / 2) % size - size / 2
        strength = np.clip(.45 + .5 * soft(4, 22), 0, 1)
        tone *= 1 - .42 * np.exp(-(off / 1.6) ** 2) * strength
        tone *= 1 + .12 * np.exp(-((off + 4) / 2.4) ** 2) * strength
    grey = np.clip(tone, .16, 1)
    rgb = np.stack([grey, grey * .985, grey * .955], -1)
    Image.fromarray((rgb ** (1 / 2.2) * 255).round().astype(np.uint8)).save(PICTURES / 'cliff.webp', quality=74, method=6)


def pines(woods, seed=11):
    """The mapped woods on the hill beside the 3rd and 4th, planted on a loose grid. Heights are judged from photographs."""
    import shapely

    rng, out = np.random.default_rng(seed), []
    for wood in map(shapely.Polygon, woods):
        x0, z0, x1, z1 = wood.bounds
        for x in np.arange(x0, x1, 5.2):
            for z in np.arange(z0, z1, 5.2):
                a, b = x + rng.uniform(-1.9, 1.9), z + rng.uniform(-1.9, 1.9)
                p = shapely.Point(a, b)
                if not wood.contains(p) or rng.random() < .1:
                    continue
                high = rng.uniform(8.5, 13.5) * (.8 if wood.exterior.distance(p) < 5 else 1)
                out.append((round(a, 1), round(b, 1), round(high, 1), round(high * rng.uniform(.24, .32), 1), int(rng.random() < .05)))
    return out


def around(e, n, ground):
    """Heights beyond the detailed ground, or nan where the national tiles do as well. Under the cliffs and islands that
    src/courses/royal-portrush.ts draws, the coarse horizon lies low, or it would cut across the foot of every cliff."""
    from scipy.ndimage import map_coordinates

    inside = (e >= WEST) & (e <= EAST) & (n >= SOUTH) & (n <= NORTH)
    out = np.where(inside, map_coordinates(ground, [NORTH - n - .5, e - WEST - .5], order=1, mode='nearest'), offshore(e, n))
    for west, south, east, north, *_ in PIECES.values():
        high, step = mosaic('Full_NI_Elevation/ImageServer', 15, (west, south, east, north), 6), 6
        rows, cols = np.mgrid[:high.shape[0], :high.shape[1]]
        sea = np.isfinite(offshore(west + (cols + .5) * step, north - (rows + .5) * step))
        low = np.where(np.isfinite(high), high, np.where(sea, SEA - 4, 999))
        low = nd.minimum_filter(np.where(sea & (np.nan_to_num(high, nan=-9) < 2), SEA - 4, low), 15) - 5
        box = (e > west) & (e < east) & (n > south) & (n < north) & ~inside
        edge = box & (e > EAST) & (e <= EAST + 45)
        here = box & ~edge
        at = [((north - n[here]) / step).astype(int).clip(0, high.shape[0] - 1), ((e[here] - west) / step).astype(int).clip(0, high.shape[1] - 1)]
        # Beside the detailed ground it keeps the surveyed height, a hand below the scenery, so that no gap opens there.
        spot = [((north - n[edge]) / step).astype(int).clip(0, high.shape[0] - 1), ((e[edge] - west) / step).astype(int).clip(0, high.shape[1] - 1)]
        out[edge] = np.where(np.isfinite(high[tuple(spot)]), high[tuple(spot)] - .4, out[edge])
        out[here] = np.where(low[tuple(at)] < 900, np.maximum(low[tuple(at)], SEA - 4), out[here])
    return out


def caravans(bounds):
    """The holiday park across the road: every long, narrow plan there is a white caravan."""
    import shapely

    links, out = shapely.Polygon(bounds), {}
    for row in np.load(CACHE / 'houses.npy', allow_pickle=True):
        if row is None:
            continue
        plan = shapely.transform(shapely.from_wkb(row['geometry']), lambda v: np.c_[Transformer.from_crs(4326, 29902, always_xy=True).transform(v[:, 0], v[:, 1])] - ORIGIN)
        plan = shapely.transform(plan, lambda v: v * [1, -1])
        c = plan.centroid
        if not (EXTENT[0] < c.x < EXTENT[1] and 425 < c.y < EXTENT[3] and 20 < plan.area < 66) or links.contains(c):
            continue
        q = np.array(plan.minimum_rotated_rectangle.exterior.coords)
        a, b = np.hypot(*(q[1] - q[0])), np.hypot(*(q[2] - q[1]))
        if max(a, b) > 1.9 * min(a, b):
            out[round(c.x, 1), round(c.y, 1)] = dict(wall='#f2f2ee', roofColour='#dfe1e1', eaves=2.75, ridge=3.25, trim='#c9ccca')
    print('caravans', len(out))
    return out
