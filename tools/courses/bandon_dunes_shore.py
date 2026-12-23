"""The frame of the Bandon Dunes course, and the sand its map leaves out: the beach below the bluff and the blowouts among the dunes.

    python tools/courses/bandon_dunes_shore.py

reads the map that `fetch_course.py bandon-dunes` leaves in the course cache and writes bandon-dunes-sand.json, so run that once
first and again afterwards.
"""
import json, sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
OUT = HERE / 'bandon-dunes-sand.json'
X0, Y0 = 386600.0, 4782800.0  # UTM zone 10; north is straight ahead
def frame(e, n): return e - X0, Y0 - n
def utm(x, z): return x + X0, Y0 - z
def rings(): return json.loads(OUT.read_text()) if OUT.exists() else []


def main():
    import shapely
    from pyproj import Transformer
    from scipy import ndimage as nd
    import bandon_dunes_survey as survey
    T = Transformer.from_crs(4326, 26910, always_xy=True)
    def table(name): return [r for r in np.load(survey.CACHE / f'{name}.npy', allow_pickle=True) if r is not None]
    def shapes(rows, room): return [shapely.transform(shapely.from_wkb(r['geometry']), lambda a: np.c_[T.transform(a[:, 0], a[:, 1])]).buffer(room) for r in rows]
    a = survey.grids(); g = a['ground']; pale, dark = survey.cover()
    turf = survey.onto(shapes([r for r in table('land') if r['class'] in ('green', 'fairway', 'tee', 'bunker', 'driving_range')], 3))
    made = survey.onto(shapes(table('houses'), 6) + shapes([r for r in table('lots') if r['class'] == 'parking'], 8) + shapes([r for r in table('ways') if r['class'] in ('service', 'residential', 'unclassified')], 9) + shapes([r for r in table('ways') if r['class'] in ('path', 'footway', 'track', 'cycleway')], 1.6))
    beach = ~a['wet'] & (a['inland'] < 170) & (g < 7) & ~(dark & (g > 4.2)); beach = nd.binary_opening(beach, iterations=4)
    lab, _ = nd.label(beach); size = np.bincount(lab.ravel()); size[0] = 0; beach = nd.binary_dilation(lab == size.argmax(), iterations=2)
    blown = nd.binary_opening(pale & ~turf & ~made & ~nd.binary_dilation(beach, iterations=6), iterations=1)
    sand = survey.outlines(beach, 1.2, 5000) + survey.outlines(nd.gaussian_filter(blown.astype(np.float32), 1) > .5, .5, 45)
    window = shapely.box(X0 - 706, Y0 - 666, X0 + 500, Y0 + 776); out = []
    for p in sand:
        p = p.buffer(0).intersection(window)
        for q in getattr(p, 'geoms', [p]):
            if q.geom_type != 'Polygon': continue
            # Rounding can make an outline touch itself, which would split it.
            q = shapely.Polygon([[round(v, 1) for v in frame(*c)] for c in q.exterior.coords]).buffer(0); q = max(getattr(q, 'geoms', [q]), key=lambda g: g.area)
            q = shapely.set_precision(shapely.Polygon(q.exterior), .1); q = max(getattr(q, 'geoms', [q]), key=lambda g: g.area)
            if q.area > 45: out.append([[round(v, 1) for v in c] for c in list(q.exterior.coords)[:-1]])
    OUT.write_text(json.dumps(out, separators=(',', ':')) + '\n'); print(len(out), 'patches of sand,', sum(map(len, out)), 'points')


if __name__ == '__main__': main()
