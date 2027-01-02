"""Lost Marsh, Hammond, Indiana: Charles Howard, 2003, on a hill of steelworks slag and out into George Lake.

Points are given as `at(e, n)`, metres east and north of UTM 16N (457000, 4612000).

OpenStreetMap has every green, fairway, tee and path but numbers no holes. The numbers come from the scorecard's lengths and published
accounts of the round, and all eighteen fit: see `lost-marsh.md`. Everything read from the survey is in `lost_marsh_survey.py`.
"""
import math, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lost_marsh_survey as survey

X0, Y0 = survey.X0, survey.Y0
def at(e, n): return (round(e + survey.E0 - X0, 2), round(Y0 - survey.N0 - n, 2))
def back(x, z): return x + X0 - survey.E0, Y0 - survey.N0 - z
def local(p): return shapely.transform(p, lambda a: a - (survey.E0, survey.N0))
def dem(W, S, E, N): return survey.ground()[int(survey.N - N):int(survey.N - S), int(W - survey.W):int(E - survey.W)]
plant = survey.plant

# par, stroke index, lengths of the four tees, green, corners, and a point on each teeing ground that belongs to the hole.
CARD = [
    (4, 13, (340, 330, 312, 245), (950, 842), [(965, 705)], [(948, 543), (960, 537), (967, 559), (959, 563), (969, 558), (979, 572), (992, 585), (1005, 604), (968, 626)]),
    (3, 15, (189, 177, 150, 125), (821, 664), [], [(892, 815), (882, 787), (869, 764)]),
    (4, 1, (474, 430, 430, 292), (728, 1031), [(817, 814), (809, 940)], [(718, 657), (693, 663), (726, 684), (760, 674), (786, 676), (821, 787)]),
    (5, 3, (510, 476, 454, 345), (1167, 1024), [(930, 1040), (1045, 1040)], [(710, 1059), (729, 1059), (745, 1059), (757, 1059), (857, 1042)]),
    (4, 11, (266, 266, 240, 200), (1397, 1041), [(1323, 1046)], [(1154, 1059), (1173, 1060), (1227, 1061), (1274, 1062)]),
    (4, 7, (402, 397, 295, 275), (1881, 990), [(1723, 976)], [(1543, 1062), (1629, 988), (1646, 981), (1707, 951)]),
    (5, 9, (497, 460, 437, 420), (1535, 764), [(1748, 850)], [(1905, 950), (1888, 943), (1875, 935), (1860, 928)]),
    (3, 17, (180, 150, 127, 108), (1483, 624), [], [(1496, 782), (1489, 770), (1493, 749), (1488, 722)]),
    (4, 5, (445, 420, 400, 380), (1043, 570), [(1238, 624)], [(1433, 614), (1407, 618), (1386, 619)]),
    (5, 2, (554, 527, 498, 467), (1401, 693), [(1023, 672)], [(948, 543), (960, 537), (967, 559), (959, 563), (969, 558), (979, 572), (992, 585), (1005, 604)]),
    (3, 18, (171, 161, 150, 134), (1455, 761), [], [(1319, 796)]),
    (4, 12, (386, 369, 357, 331), (1869, 735), [(1707, 731)], [(1524, 697), (1545, 697), (1575, 696)]),
    (4, 10, (393, 383, 365, 277), (1535, 613), [(1675, 644)], [(1884, 691), (1861, 690), (1838, 692), (1778, 688)]),
    (5, 8, (507, 445, 417, 360), (1818, 328), [(1703, 539), (1738, 405)], [(1424, 556), (1447, 558), (1470, 556), (1468, 570), (1489, 551), (1512, 557), (1539, 552), (1571, 541), (1603, 539)]),
    (4, 6, (404, 398, 357, 311), (1383, 328), [(1578, 349)], [(1744, 328), (1716, 360), (1700, 360), (1684, 360), (1663, 358)]),
    (4, 16, (404, 330, 325, 269), (1661, 430), [(1545, 420)], [(1367, 393), (1370, 415), (1401, 420), (1421, 421)]),
    (3, 14, (212, 202, 138, 111), (1378, 490), [], [(1565, 510), (1499, 492), (1480, 523)]),
    (4, 4, (469, 449, 407, 322), (1066, 506), [(1262, 531)], [(1512, 557), (1489, 551), (1470, 556), (1468, 570), (1447, 558), (1424, 556), (1357, 533)]),
]

# A forward tee of the 14th at the card's distance, which the map lacks.
PADS = [[(1492.5, 777.5), (1499, 777.5), (1499, 787), (1492.5, 787)], [(1567, 538), (1575, 537.5), (1575.5, 544), (1567.5, 544.5)]]

def tees():
    """Where each set of markers stands: on the hole's own teeing grounds, at the card's distance along the line of play."""
    grounds = [*[local(p) for p in survey.turf('tee')], *map(shapely.Polygon, PADS)]; out = []
    for number, (_, _, card, green, line, spots) in enumerate(CARD, 1):
        mine = [g for g in grounds if any(g.buffer(1).contains(shapely.Point(p)) for p in spots)]; way = [*line, green]; rest = sum(math.dist(a, b) for a, b in zip(way, way[1:])); row = []
        cells = [(x, y, g.exterior.distance(shapely.Point(x, y))) for g in mine for x in np.arange(g.bounds[0], g.bounds[2], .5) for y in np.arange(g.bounds[1], g.bounds[3], .5) if g.buffer(-1).contains(shapely.Point(x, y))]
        if not cells: row = [tuple(spots[0])] * 4  # before the map is fetched
        for yards in card if cells else ():
            x, y, _ = min(cells, key=lambda c: abs(math.dist(c[:2], way[0]) + rest - yards * .9144) - .9 * min(c[2], 3) + (.15 * abs(c[1] - 790) if number == 11 else 0)); row.append((float(x), float(y)))  # on the 11th's island, in one line on the shore's side
            off = (math.dist((x, y), way[0]) + rest) / .9144 - yards
            if abs(off) > 6: print(f'hole {number}: the {yards} yard tee measures {off:+.0f}')
        out.append(row)
    return out
HOLES = [dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in row], line=[at(*p) for p in line], exact=True) for (par, index, card, green, line, _), row in zip(CARD, tees())]

# The 18th green, which the map takes for a teeing ground.
LAST = next(([at(*p) for p in list(local(g).exterior.coords)[:-1]] for g in survey.turf('tee') if local(g).contains(shapely.Point(1066, 506))), None)

# The nine par threes beside the clubhouse hill, out of play here: greens and sand from the photograph. Middle, half its length and half its width.
SHORT = [(835, 606, 9, 9.8), (742, 593, 14.3, 7.5), (713, 471, 12.4, 15.1), (872, 464, 12.8, 9.8), (817, 429, 12.8, 10.2), (960, 347, 13.6, 9.8), (878, 321, 12.8, 9.8), (722, 319, 11.3, 11.3)]
CHIPPING = (953, 389, 20.3, 11.3)  # the big green by the range building
def oval(e, n, a, b, k=18): return [at(e + a * math.cos(i / k * math.tau), n + b * math.sin(i / k * math.tau)) for i in range(k)]
# Slag as white as a beach along the south shore of the lake, beside the 10th.
BEACH = [at(*p) for p in [(1020, 729), (1065, 726), (1117, 720), (1150, 716), (1213, 722), (1273, 727), (1306, 733), (1303, 722.5), (1273, 716.5), (1240, 714), (1213, 711), (1180, 709), (1150, 706.5), (1117, 710), (1090, 713.5), (1065, 715), (1040, 719), (1020, 719.5)]]
SAND = [[at(857 + e, 483 + n) for e, n in ((-10, -5), (-7, 1), (-2, 7), (3, 7), (4, 1), (9, -1), (8, -6), (0, -8))], [at(878 + e, 493 + n) for e, n in ((-7, 7), (-2, 10), (6, 10), (4, 3), (6, -5), (4, -11), (-2, -11), (-3, -3), (-7, 2))]]

WET = [([at(x - survey.E0, y - survey.N0) for x, y in list(p.exterior.coords)[:-1]], timber) for p, timber in survey.water()]
BASE = survey.height(X0, Y0)  # the frame's zero, in metres above the sea

def species(x, z, height, radius, solid):
    """Cottonwoods make the tall walls of leaves; elms, ashes and young trees the rest. A small crown that lidar could not see through is a spruce."""
    if height > 15: return 1
    if solid > .8 and 3.5 < height < 11 and radius < 2.4: return 2
    return 0

# Oil tanks across 129th Street: middle, radius and the height of the roof above the sea, all from the lidar. src/courses/lost-marsh.ts draws them.
TANKS = [(977.6, 209.8, 22, 196.5), (1114.2, 212.1, 22, 202.2), (1387, 214, 22, 196.5), (1505, 214, 20, 197.1), (1630, 214, 19, 193.8), (1720.7, 218.6, 16.8, 199)]
# The clubhouse, from the map: two storeys on top of the slag hill.
CLUB = [(944.0, 449.3), (950.6, 446.2), (960.3, 467.0), (966.6, 464.1), (972.8, 477.3), (959.3, 483.5), (963.9, 493.3), (947.8, 500.8), (942.3, 488.9), (931.0, 494.2), (924.4, 480.1), (920.8, 481.8), (916.4, 472.5), (920.4, 470.6), (915.5, 460.2), (934.2, 451.5), (933.1, 449.0), (941.9, 444.9)]
def walk(line, rise, width=2.4): return dict(line=[at(*p) for p in line], width=width, top=[round(survey.LAKE + r - BASE, 2) for r in rise], thick=.3, kind='wood', rail=.95)
PIER = [walk([(1527, 1067), (1500, 1036), (1418, 940)], (1.2, 1.25, 1.25)), walk([(1406, 949), (1429, 927)], (1.25, 1.25), 3)]

def around(e, n):
    """Water beyond the surveyed ground: Wolf Lake and the rest from the elevation model, and Lake Michigan from its shoreline. Land stays above it."""
    import rasterio
    from scipy import ndimage as nd
    from rasterio.enums import Resampling
    f = survey.CACHE / 'around.npy'
    if not f.exists():
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'), rasterio.open(survey.DEM) as d: np.save(f, d.read(1, out_shape=(1001, 1001), resampling=Resampling.nearest))
    z = np.load(f); i, j = ((4620006 - n) / 10).astype(int), ((e - 449994) / 10).astype(int); known = (i >= 0) & (i < 1001) & (j >= 0) & (j < 1001)
    calm = nd.maximum_filter(np.hypot(*np.gradient(z)), 3) < .02; out = np.full(e.shape, np.nan)
    v = z[i[known], j[known]]; lake = (v < 177.6) & (calm[i[known], j[known]] | (v < 177)) | (v < -100); out[known] = np.where(lake, 168., np.maximum(v, 177.9))
    shore = shapely.Polygon([(447800, 4660000), (448900, 4636000), (451700, 4627000), (456000, 4620500), (457600, 4617000), (460800, 4615000), (464500, 4612300), (468500, 4609300), (473000, 4607800), (490000, 4609500), (510000, 4622000), (530000, 4660000)])
    out[~known & shapely.contains_xy(shore, e, n)] = 168.
    return out
def lie_of(e, n, far, spot):
    """Town nearly everywhere, and woods in the marsh between the lakes."""
    return np.where(spot == 2, 2, 4)

COURSE = dict(
    name='Lost Marsh', place='Hammond, Indiana',
    blurb='A hill of old steelworks slag turned into golf: five opening holes that hop from island to island across George Lake, then woods, ridges and a long climb home.',
    order=3, opening=1, epsg=26916, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-660, 720, -820, 730), cell=1.25,
    dem=[], ept=[survey.LIDAR], lots=True, min_tree=3, max_tree=30, lone_echoes=1.2, level_tees=True, tee_slide=0, clear_paths=True, felled=[(-533.5, 232.5)], clear={3: 6, 7: 6, 8: 6.5, 13: 8, 14: 6, 17: 6}, level_ponds=True, detail=60,
    sea=176.6, floor=160, town_radius=2200,
    species=[['elm-a', 'elm-b', 'hardwood-a'], ['cottonwood', 'hardwood-b'], ['pine-b']], treeSets=['trees', 'trees-georgia'],
    look=dict(region='woods', sand='#e9dfc8', flag='#e8c832', stick='#e9e5d8', native=False, reeds=False, birds=True, farTrees=['elm-a', 'cottonwood', 'hardwood-a'], stars=4.5),
    teeNames=['Tournament', 'Championship', 'Player', 'Regular'], stimp=10,
    # Drawn by src/courses/lost-marsh.ts.
    paint={at(1372, 441): dict(kind='shed', wall='#cfcbbf', roofColour='#e4e4df', trim='#8a8d8c'), at(943, 472): dict(drop=True), at(977.6, 209.8): dict(drop=True), at(1114.2, 212.1): dict(drop=True)},
    walled=[o for o, timber in WET if timber],
    drop=dict(tee=[at(1066, 506)], water=[at(888, 800)]),
    add=dict(tee=[[at(*q) for q in p] for p in PADS], water=[o for o, _ in WET], green=[LAST or oval(1066, 506, 12, 8), *[oval(*g) for g in SHORT], oval(*CHIPPING)], bunker=SAND, waste=[BEACH]),
    decks=[dict(line=[at(a - survey.E0, b - survey.N0) for a, b in line], width=w, top=[round(t - BASE, 2) for t in top], thick=.35, kind='wood', rail=.5) for line, top, w in survey.bridges()] + PIER,
    buildings=[dict(outline=[at(*p) for p in CLUB], above=10, hidden=True, kind='clubhouse'),
               *[dict(outline=oval(e, n, r, r, 24), above=round(top - 181, 1), hidden=True, kind='shed') for e, n, r, top in TANKS]],
    practice=dict(range=dict(tee=at(1050, 373), toward=at(1295, 378), width=62, flags=[(75, -14), (125, 12), (175, -8), (225, 10)]), putting=[at(959, 513)], chipping=[at(953, 389)]),
    credits='Elevation, trees and roofs: USGS 3DEP lidar (2017). Sand, greens of the short course and checks: USDA NAIP photograph, USGS. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
