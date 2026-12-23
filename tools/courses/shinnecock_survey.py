"""Where the fescue stands at Shinnecock Hills.

The club keeps some 125 acres of native grass. Here it is everything inside the property that is not mown, built, paved or
under trees. A USGS aerial photograph of 2023 thins it where the ground is pale with sand and clears it where crowns are dark.
The engine itself keeps it off greens, tees, fairways, bunkers, paths and water.

Everything works on 1 m cells over BOX, UTM 18N, rows running north to south.
"""
import os, subprocess, sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

EPT = 'https://usgs-lidar-public.s3.amazonaws.com/USGS_LPC_NY_LongIsland_Z18_2014_LAS_2015/'
BOX = W, S, E, N = 715050, 4529850, 716260, 4531060
SHAPE = (N - S, E - W)
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'shinnecock'; CACHE.mkdir(parents=True, exist_ok=True)

def photo():
    """The aerial photograph, one pixel a metre."""
    f = CACHE / 'photo1m.npy'
    if not f.exists():
        out = CACHE / 'photo.png'; tool = Path(__file__).resolve().parent.parent / 'fetch_aerial.py'
        subprocess.run([sys.executable, '-I', str(tool), 'NY_Southampton_20230511', '26918', *map(str, BOX), str(out)], check=True)
        np.save(f, np.asarray(Image.open(out).convert('RGB').resize(SHAPE[::-1], Image.BOX)))
    return np.load(f)

def spread(m, d): return nd.distance_transform_edt(~m) <= d

def plant(turf, built, hard, edge):
    """Returns the grass height in metres on BOX's cells, 0 where mown, and no thickets."""
    import shapely
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    # `edge` is in the frame: x east of 715600, z south of 4530400.
    mine = shapely.transform(edge, lambda a: np.c_[a[:, 0] + 715600, 4530400 - a[:, 1]])
    inside = rasterize([mine], SHAPE, transform=from_origin(W, N, 1, 1)).astype(bool)
    a = photo().astype(np.float32); light = nd.gaussian_filter(a.sum(-1), 2)
    woods = nd.binary_opening(light < 285, iterations=2); woods = nd.binary_dilation(woods, iterations=3)
    pale = np.clip((light - 470) / 110, 0, 1)
    rng = np.random.default_rng(18)
    def noise(s): n = nd.gaussian_filter(rng.standard_normal(SHAPE), s); return n / n.std()
    tall = np.clip(.6 + .11 * noise(9) + .08 * noise(2.5) - .3 * pale, .3, .85)
    mown = spread(turf, 4.5) | spread(built, 9) | spread(hard, 1.5) | woods | ~inside
    return nd.gaussian_filter(np.where(mown, 0, tall), .7).astype(np.float32), []
