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
ARC = 'https://tiles-eu1.arcgis.com/kswen6BYexuc1SUk/arcgis/rest/services'
REGIONAL = 'https://opendatani.blob.core.windows.net/lpslidar/Coleraine-Portstewart-Portrush_15_03_2010.zip'
HALF = 20037508.3427892
RES = 2 * HALF / 256 / 2**18
MERC = Transformer.from_crs(29902, 3857, always_xy=True)


def tile(row, col):
    path = CACHE / 'tiles' / f'dtm-{row}-{col}.tile'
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
    path = CACHE / 'regional.zip'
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
    (CACHE / 'tiles').mkdir(parents=True, exist_ok=True)
    path = CACHE / 'surveys.npz'
    if not path.exists():
        np.savez_compressed(path, coastal=coastal(), regional=regional())
    with np.load(path) as data:
        return data['coastal'], data['regional']


if __name__ == '__main__':
    new, old = surveys()
    print(f'Usable cells in terrain window: 2021 {np.isfinite(new).sum()}, 2010 {np.isfinite(old).sum()}')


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
    # NoData away from the sea occurs past the course, outside the surveyed strip.
    # Carry the nearest measured height only to back the outer scenery.
    missing = ~np.isfinite(measured)
    nearest = nd.distance_transform_edt(missing, return_distances=False, return_indices=True)
    ground = measured[tuple(nearest)]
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


def ortho():
    """DAERA's 2021 natural colour image, level 17, sampled at the DTM cell centres."""
    from PIL import Image

    # The strip ends inland. Missing or black pixels carry no evidence of planting.
    rows, cols = np.mgrid[:SHAPE[0], :SHAPE[1]]
    x, y = MERC.transform(WEST + cols + .5, NORTH - rows - .5)
    u, v = (x + HALF) / (2 * RES), (HALF - y) / (2 * RES)
    r0, c0 = int(v.min()) // 256, int(u.min()) // 256
    nr, nc = int(v.max()) // 256 - r0 + 1, int(u.max()) // 256 - c0 + 1
    sheet = np.zeros((nr * 256, nc * 256, 3), np.uint8)

    def read(key):
        r, c = key
        path = CACHE / 'tiles' / f'ortho17-{r}-{c}.tile'
        if not path.exists():
            try:
                with urllib.request.urlopen(f'{ARC}/Lot1_Ortho_NI/MapServer/tile/17/{r}/{c}', timeout=15) as response:
                    path.write_bytes(response.read())
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    return
                raise
        i, j = (r - r0) * 256, (c - c0) * 256
        with Image.open(path) as image:
            sheet[i:i+256, j:j+256] = image.convert('RGB')

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(read, [(r0+i, c0+j) for i in range(nr) for j in range(nc)]))
    return sheet[v.astype(int) - r0 * 256, u.astype(int) - c0 * 256].astype(np.float32)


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
