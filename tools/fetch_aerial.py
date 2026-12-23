"""Cuts an aerial photograph of a course out of a USGS topographic map, to check outlines, trees and turf against.

    pip install numpy scipy pyproj pillow pymupdf
    python -I tools/fetch_aerial.py NM_Albuquerque_East_20230714 26913 351827 3884288 352762 3885715 out.png

Arguments: map name, UTM zone as an EPSG code, then west, south, east and north in metres, then the picture to write
(half a metre to the pixel, north up). List a state's maps, newest last, with
    curl 'https://prd-tnm.s3.amazonaws.com/?list-type=2&prefix=StagedProducts/Maps/USTopo/PDF/NM/NM_Albuquerque'
The maps since about 2017 carry a photograph of 1.5 m detail, in strips. It is public domain and used for checking only:
nothing from it ships with the game.
"""
import io, os, re, sys, urllib.request
from pathlib import Path

import numpy as np, pymupdf
from PIL import Image
from pyproj import Transformer
from scipy import ndimage as nd

name, zone, *box, out = sys.argv[1:]
W, S, E, N = map(float, box)
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')); CACHE.mkdir(exist_ok=True)
pdf = CACHE / f'{name}.pdf'
if not pdf.exists():
    urllib.request.urlretrieve(f'https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/USTopo/PDF/{name[:2]}/{name}_TM_geo.pdf', pdf)
pymupdf.TOOLS.mupdf_display_errors(False)
doc = pymupdf.open(pdf); page = doc[0]
images = page.get_images(full=True); WIDE = max(i[2] for i in images if i[3] < 200)  # 9600 on most maps
strips = [i for i in images if i[2] == WIDE and i[3] < 200]
scale = WIDE / page.get_image_rects(strips[0][0])[0].width
photo = np.zeros((int(page.rect.height * scale) + 60, WIDE, 3), np.uint8)
for i in strips:
    strip = np.array(Image.open(io.BytesIO(doc.extract_image(i[0])['image'])).convert('RGB'))[::-1]  # stored upside down
    for r in page.get_image_rects(i[0]):
        top = round(r.y0 * scale); part = photo[top:top + len(strip)]; part[:] = strip[:len(part)]

# The page's largest viewport ties four spots on it to latitudes and longitudes.
views = []
for bbox, ref in re.findall(r'/BBox\s*\[([^\]]+)\]/Measure (\d+) 0 R', doc.xref_get_key(page.xref, 'VP')[1]):
    x0, y0, x1, y1 = map(float, bbox.split()); views.append((abs((x1 - x0) * (y1 - y0)), x0, y0, x1, y1, int(ref)))
_, x0, y0, x1, y1, ref = max(views)
def numbers(key): return np.array(doc.xref_get_key(ref, key)[1].strip('[] ').split(), float).reshape(-1, 2)
at, place = numbers('LPTS'), numbers('GPTS')
e, n = Transformer.from_crs(4326, int(zone), always_xy=True).transform(place[:, 1], place[:, 0])
px = (x0 + at[:, 0] * (x1 - x0) - page.get_image_rects(strips[0][0])[0].x0) * scale  # some photographs stop short of the page's edge
py = (page.rect.height - (y0 + at[:, 1] * (y1 - y0))) * scale
em, nm = e.mean(), n.mean(); A = np.c_[e - em, n - nm, np.ones(len(e))]
cx, cy = np.linalg.lstsq(A, px, rcond=None)[0], np.linalg.lstsq(A, py, rcond=None)[0]
ge, gn = np.meshgrid(np.arange(W, E, .5) + .25 - em, N - np.arange(0, N - S, .5) - .25 - nm)
where = [cy[0] * ge + cy[1] * gn + cy[2], cx[0] * ge + cx[1] * gn + cx[2]]
Image.fromarray(np.stack([nd.map_coordinates(photo[..., k], where, order=1) for k in range(3)], -1)).save(out)
