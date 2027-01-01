"""The Wynn's ground cover, read from the NAIP photograph (USDA, public domain; 60 cm, flown 2022).

Watered grass is green; the beds between the holes are a red mulch, which the game lays as pine straw. Nothing of the
photograph ships with the game: only which spot is which.
"""
import io, os, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer
from scipy import ndimage as nd

EPSG = 26911
BOX = (665128, 3999030, 666068, 3999940)  # west, south, east, north: a little over the course's ground
PIXEL = .6
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'wynn'

def photo():
    """North up, as rows from the north."""
    path = CACHE / 'naip.png'
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        w, h = round((BOX[2] - BOX[0]) / PIXEL), round((BOX[3] - BOX[1]) / PIXEL)
        url = ('https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage'
               f'?bbox={BOX[0]},{BOX[1]},{BOX[2]},{BOX[3]}&bboxSR={EPSG}&imageSR={EPSG}&size={w},{h}&format=png&f=image')
        Image.open(io.BytesIO(urllib.request.urlopen(url, timeout=120).read())).convert('RGB').save(path)
    return np.asarray(Image.open(path), np.float32)

def _at(image, e, n):
    return nd.map_coordinates(image, [(BOX[3] - n) / PIXEL - .5, (e - BOX[0]) / PIXEL - .5], order=1, mode='nearest')

_kept = []
def _mulch():
    if not _kept: _kept.append(_mask())
    return _kept[0]

def _mask():
    a = nd.gaussian_filter(photo(), (2, 2, 0)); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return nd.binary_opening((r > g - 4) & (r > b - 12) & (r < 150) & (r > 45), iterations=2)

def cover(e, n):
    """1 where grass grows, 0 where the ground is bare."""
    a = nd.gaussian_filter(photo(), (1.5, 1.5, 0)); r, g = a[..., 0], a[..., 1]
    # The mulch beds count as covered ground: bare ground is drawn as sand, and they are not sand.
    return np.where(_at(_mulch().astype(np.float32), e, n) > .5, .95, np.clip((_at(g - r, e, n) + 4) / 14, 0, 1))

def mulch(inside):
    """The mulch beds as outlines in longitude and latitude. `inside(lon, lat)` says which ground is the course's own."""
    from rasterio.features import shapes
    from rasterio.transform import from_origin
    import shapely
    mask = _mulch(); out = []
    back = Transformer.from_crs(EPSG, 4326, always_xy=True)
    for geom, value in shapes(mask.astype(np.uint8), mask, transform=from_origin(BOX[0], BOX[3], PIXEL, PIXEL)):
        poly = shapely.Polygon(geom['coordinates'][0], geom['coordinates'][1:]).simplify(1.5)
        if poly.area < 90: continue
        # An outline cannot have a hole, so a ring of mulch round a green is cut into strips first.
        x0, y0, x1, y1 = poly.bounds
        for y in np.arange(y0, y1, 12):
            cut = poly.intersection(shapely.box(x0, y, x1, y + 12.05))
            for q in getattr(cut, 'geoms', [cut]):
                if q.geom_type != 'Polygon' or q.area < 25: continue
                lon, lat = back.transform(*np.array(q.exterior.coords)[:-1].T)
                ring = [(round(float(a), 6), round(float(b), 6)) for a, b in zip(lon, lat)]
                if inside(float(np.mean(lon)), float(np.mean(lat))) and shapely.Polygon(ring).is_valid: out.append(ring)
    return out
