"""The ground of Pebble Beach from the 2018 coast survey: the sea bed it lacks, and where cliff, rock and beach begin.

The survey stops at the water, which it shows as flat. The bed is therefore invented: it falls away from the shore as the cliffs
above it do, with ledges and gullies, and only ever shows as the colour of the shallows. Heights are metres above NAVD 88.
"""
import json, os
from pathlib import Path

import numpy as np
import rasterio, shapely
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

TILE = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/CA_AZ_FEMA_R9_Lidar_2017_D18/TIFF/USGS_1M_10_{0}_CA_AZ_FEMA_R9_Lidar_2017_D18.tif'
BOX = (593100, 4045500, 597100, 4049300)  # UTM zone 10: west, south, east, north
SEA = 1.2  # the level the survey found the bay at, near half tide
# The sea wall along the 18th, which the survey rounds off into a slope: the ground behind it, in the game's frame, and the
# height of the fairway there above the water.
WALL = ((-118, -225), (-105, -380), (-158, -555), (-215, -628), (-305, -600), (-235, -470), (-205, -360), (-200, -225))
WALL_HIGH = 5.0
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'pebble-beach'


def survey():
    """Bare ground over the whole box, rows from the north at 1 m."""
    f = CACHE / 'survey.npy'
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True); w, s, e, n = BOX; out = np.full((n - s, e - w), np.nan, np.float32)
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
            for tile in ('x59y405', 'x59y404', 'x60y405', 'x60y404'):
                part = np.full(out.shape, np.nan, np.float32)
                with rasterio.open(TILE.format(tile)) as d: reproject(rasterio.band(d, 1), part, dst_transform=from_origin(w, n, 1, 1), dst_crs=26910, dst_nodata=np.nan, resampling=Resampling.bilinear)
                out[np.isnan(out)] = part[np.isnan(out)]
        np.save(f, out)
    return np.load(f)


def noise(shape, size, seed):
    v = nd.gaussian_filter(np.random.default_rng(seed).normal(size=shape).astype(np.float32), size); return v / v.std()


_ready = {}
def grids():
    if not _ready:
        g = survey(); low = np.isnan(g) | (g < SEA + .02); lab, _ = nd.label(low); size = np.bincount(lab.ravel()); size[0] = 0
        wet = lab == size.argmax(); out = nd.distance_transform_edt(wet).astype(np.float32); ground = np.where(np.isnan(g), SEA, g)
        # Under a cliff the water is deep at once; off a beach it stays shallow a long way.
        rise = nd.maximum_filter(np.where(wet, SEA, ground), 25) - SEA; near = tuple(nd.distance_transform_edt(wet, return_distances=False, return_indices=True))
        steep = np.clip(nd.gaussian_filter(rise[near], 12) / 9, .12, 1)
        deep = .15 + 5.2 * steep * (1 - np.exp(-out / 22)) + .02 * np.minimum(out, 120)
        deep *= 1 + .4 * np.clip(noise(g.shape, 5, 1), -1.6, 1.6) * steep; bed = SEA - np.clip(deep, .12, 7)
        # Behind the wall the ground is made up level to the water's edge.
        f = (np.cos(np.radians(140)), np.sin(np.radians(140))); w0, _, _, n0 = BOX
        strip = shapely.Polygon([(594600 + x * f[1] - z * f[0], 4047200 - x * f[0] - z * f[1]) for x, z in WALL])
        near_wall = rasterize([strip], g.shape, transform=from_origin(w0, n0, 1, 1)).astype(bool) & ~wet
        coast = nd.distance_transform_edt(~wet); behind = near_wall & (coast < 14)
        level = np.minimum(nd.maximum_filter(np.where(wet, 0, ground), 25), SEA + WALL_HIGH)
        ground = np.where(behind, np.maximum(ground, level), ground)
        _ready['wall'] = behind & (coast > 1.6)
        _ready.update(ground=np.where(wet, bed, ground).astype(np.float32), wet=wet, out=out)
    return _ready


def dem(W, S, E, N):
    w, s, e, n = BOX; g = grids()['ground']; return g[int(n - N):int(n - S), int(W - w):int(E - w)]


def outlines(mask, slack, least):
    """A mask on the survey's cells as polygons in UTM, without holes."""
    w, _, _, n = BOX; out = []
    for s, v in shapes(mask.astype(np.uint8), mask=mask, transform=from_origin(w, n, 1, 1)):
        p = shapely.Polygon(shapely.geometry.shape(s).exterior).buffer(1).buffer(-1).simplify(slack)
        for q in getattr(p, 'geoms', [p]):
            if q.geom_type == 'Polygon' and q.area > least: out.append(q)
    return out


def sea(window):
    """The water of the bay inside a window, up to the tide line."""
    m = rasterize([window], grids()['wet'].shape, transform=from_origin(BOX[0], BOX[3], 1, 1)).astype(bool)
    return outlines(grids()['wet'] & m, .5, 400)


def shore(beaches, turf, window):
    """Cliff faces, rock and beach between the turf and the water: ground that is steep, or low, and close to the sea."""
    a = grids(); g = nd.gaussian_filter(np.where(a['wet'], SEA, a['ground']), 1); slope = np.hypot(*np.gradient(g)); land = ~a['wet']; at = from_origin(BOX[0], BOX[3], 1, 1)
    far = nd.distance_transform_edt(land); sand = rasterize(beaches, land.shape, transform=at).astype(bool); mown = rasterize(turf, land.shape, transform=at).astype(bool)
    bare = land & (((slope > .62) & (far < 45)) | ((g < SEA + 2.2) & (far < 40)) | sand)
    bare = nd.binary_closing(bare | ((far < 6) & land), iterations=3) & land & ~nd.binary_dilation(mown, iterations=2)
    bare &= ~a['wall']
    # Only what joins the water: a bank on the course is not a cliff.
    lab, _ = nd.label(bare | a['wet']); keep = np.unique(lab[a['wet']]); bare &= np.isin(lab, keep[keep > 0])
    return outlines(nd.binary_opening(bare, iterations=1) & rasterize([window], land.shape, transform=at).astype(bool), .5, 25)
