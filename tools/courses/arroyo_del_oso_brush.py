"""Finds the desert brush at Arroyo del Oso: dark spots on bare ground in the USGS aerial photograph, clear of trees, turf and roads.

    python tools/fetch_course.py arroyo-del-oso      (once, for the photograph's map and the lidar)
    python -I tools/fetch_aerial.py NM_Alameda_20230714 26913 356240 3889440 358120 3890320 /tmp/arroyo.png
    python tools/courses/arroyo_del_oso_brush.py /tmp/arroyo.png

Writes arroyo-del-oso-brush.json, each spot as x, z and radius, in metres in the course's frame.
"""
import glob, json, os, sys
from pathlib import Path
import numpy as np, shapely
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
X0, Z0 = -760, -320  # the photograph's corner, half a metre to the pixel
cache = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'arroyo-del-oso'
course = json.loads((ROOT / 'public/assets/arroyo-del-oso.json').read_text())
photo = np.array(Image.open(sys.argv[1]).convert('RGB')).astype(np.float32)
soft = nd.gaussian_filter(photo, (1, 1, 0)); light = soft @ np.array([.3, .59, .11], np.float32)
dark = nd.uniform_filter(light, 41) - light

ground_file = glob.glob(str(cache / 'dem-*.npy'))[0]; W, S, E, N = map(float, ground_file.split('dem-')[1][:-4].split('-')); D = np.load(ground_file)
P = np.load(glob.glob(str(cache / 'cloud-*.npy'))[0]); P = P[~np.isin(P[:, 3], (7, 18))]
up = P[:, 2] - nd.map_coordinates(D, [N - P[:, 1] - .5, P[:, 0] - W - .5], order=1, mode='nearest')
col, row = ((P[:, 0] - 357000 - X0) * 2).astype(int), ((3890000 - P[:, 1] - Z0) * 2).astype(int)
ok = (col >= 0) & (col < photo.shape[1]) & (row >= 0) & (row < photo.shape[0]) & (up < 30)
canopy = np.zeros(photo.shape[:2], np.float32); np.maximum.at(canopy, (row[ok], col[ok]), up[ok])
shade = nd.maximum_filter(canopy, 15) > 2.4  # trees, and the shadow beside them

green = nd.gaussian_filter(photo[..., 1] - photo[..., 0], 3) > 2
turf = nd.binary_dilation(green & (nd.uniform_filter(green.astype(np.float32), 25) > .5), iterations=5)
spot = (dark > 11) & ~turf & ~shade
peak = (nd.maximum_filter(np.where(spot, dark, 0), 7) == dark) & spot
bounds = shapely.Polygon(course['bounds']).buffer(12)
hard = shapely.union_all([shapely.LineString(p['line']).buffer(p['width'] / 2 + .8) for p in course['paths']] + [shapely.Polygon(b['outline']).buffer(3) for b in course['buildings']])
shapely.prepare(bounds); shapely.prepare(hard)
r, c = np.nonzero(peak); x, z = c / 2 + X0, r / 2 + Z0
keep = shapely.contains_xy(bounds, x, z) & ~shapely.contains_xy(hard, x, z)
size = np.clip(.35 + dark[r, c] / 40, .45, 1.4)
out = [[round(float(a), 1), round(float(b), 1), round(float(s), 1)] for a, b, s in zip(x[keep], z[keep], size[keep])]
out = sorted(out, key=lambda t: -t[2])[:4500]
Path(__file__).with_name('arroyo-del-oso-brush.json').write_text(json.dumps(out, separators=(',', ':')))
print(len(out), 'spots of brush')
