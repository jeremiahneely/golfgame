"""The watered turf and the out-of-bounds edge of Paako Ridge, from the map. Writes paako-ridge-survey.json.

    python tools/courses/paako_ridge_survey.py

It reads the map that `fetch_course.py paako-ridge` leaves in the course cache, so run that once first, and again afterwards.
OpenStreetMap draws the edge of the watered grass round every fairway, tee and green as `rough`, and it lies on the grass in the 2023
aerial photograph. Everything outside it is juniper and pinon desert. The mapped property runs through the brush close beside some
holes, so the edge used here stands 18 m further out, and keeps 14 m away from the houses.
"""
import json, os
from pathlib import Path

import numpy as np, shapely
from pyproj import Transformer

HERE = Path(__file__).resolve().parent
X0, Y0 = 379200.0, 3896500.0  # the frame's zero; north is straight ahead
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'paako-ridge'
OUT = HERE / 'paako-ridge-survey.json'
WINDOW = shapely.box(-990, -760, 1135, 660)

def outlines(rows, *kinds):
    utm = Transformer.from_crs(4326, 26913, always_xy=True)
    for r in rows:
        if r is None or (kinds and r['class'] not in kinds): continue
        g = shapely.from_wkb(r['geometry'])
        for p in getattr(g, 'geoms', [g]):
            if p.geom_type == 'Polygon':
                x, y = utm.transform(*np.array(p.exterior.coords)[:, :2].T); yield shapely.Polygon(np.c_[x - X0, Y0 - y]).buffer(0)
def points(p): return [(round(x, 1), round(y, 1)) for x, y in p.exterior.coords[:-1]]

if __name__ == '__main__':
    land, houses = (list(np.load(CACHE / f'{k}.npy', allow_pickle=True)) for k in ('land', 'houses'))
    grass = shapely.union_all([p for p in outlines(land, 'rough', 'fairway', 'green')] + [p.buffer(2.5) for p in outlines(land, 'tee')]).buffer(.8).intersection(WINDOW)
    turf = [points(p.simplify(.4)) for p in grass.geoms if p.area > 30]
    club = shapely.box(780, -385, 1010, -240)  # the clubhouse, its sheds and the car park are part of the course
    homes = shapely.union_all([p for p in outlines(houses) if p.intersects(WINDOW) and not p.intersects(club)])
    # A round close joins the narrow gaps between holes, where nobody would call a ball out of bounds.
    edge = shapely.union_all(list(outlines(land, 'golf_course'))).buffer(30).buffer(-12).difference(homes.buffer(14)).buffer(-4).buffer(4).intersection(WINDOW.buffer(-6))
    edge = max(getattr(edge, 'geoms', [edge]), key=lambda p: p.area).simplify(1)
    OUT.write_text(json.dumps(dict(turf=turf, bounds=points(edge)), separators=(',', ':')) + '\n')
    print('turf', len(turf), round(grass.area), 'm2; bounds', len(points(edge)), round(edge.area), 'm2')
