"""What the two courses at Los Altos share: the frame, the survey and the look.

Points are written as pixels of the half-metre aerial photograph the holes were traced on, whose corner is at
UTM 13N 358600 east, 3883880 north:
    python -I tools/fetch_aerial.py NM_Albuquerque_East_20230714 26913 358600 3882940 360350 3883880 air.png
"""
import math


def at(x, y):
    """A pixel of that photograph as metres east and south of the frame's zero."""
    return (round(x / 2 - 900, 1), round(y / 2 - 480, 1))


def oval(c, a, b, turn=0, n=14):
    t = math.radians(turn)
    return [(c[0] + a * math.cos(i / n * 2 * math.pi) * math.cos(t) - b * math.sin(i / n * 2 * math.pi) * math.sin(t),
             c[1] + a * math.cos(i / n * 2 * math.pi) * math.sin(t) + b * math.sin(i / n * 2 * math.pi) * math.cos(t)) for i in range(n)]


def strip(a, b, width):
    """A rectangle from a to b."""
    dx, dz = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dz) or 1; nx, nz = -dz / l * width / 2, dx / l * width / 2
    return [(a[0] + nx, a[1] + nz), (b[0] + nx, b[1] + nz), (b[0] - nx, b[1] - nz), (a[0] - nx, a[1] - nz)]


def mown(points, half):
    """A fairway as one smooth outline down the middle line `points`, `half` metres to each side."""
    import shapely
    for _ in range(3):  # round the corners
        points = [points[0], *[q for a, b in zip(points, points[1:]) for q in ((a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75))], points[-1]]
    return list(shapely.LineString(points).buffer(half).simplify(.3).exterior.coords)[:-1]


def along(pad, turn, yards, reach=40):
    """A tee on the line from `turn` back through `pad`, `yards` less the rest of the hole from `turn`, but no more than `reach` metres off the pad."""
    dx, dz = pad[0] - turn[0], pad[1] - turn[1]; l = math.hypot(dx, dz)
    d = max(l - reach, min(l + reach, yards * .9144))
    return (round(turn[0] + dx / l * d, 1), round(turn[1] + dz / l * d, 1))


FRAME = dict(
    place='Los Altos Golf Course, Albuquerque', epsg=26913,                 # UTM zone 13N, metres
    origin=(359500.0, 3883400.0), toward=(359500.0, 3883500.0),            # north up, so x is east and z is south
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y389_NM_MRCOG_2018_C20',
         '1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x36y389_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    sentinel='13/S/CU', aerial='NM_Albuquerque_East_20230714', water_classes=('pond',),
    species=[['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b']],
    look=dict(stars=3, region='desert', bareEdge=True, reeds=False, sand='#cfae95'), lots=True,
    credits='Elevation and trees: USGS 3DEP. Turf: Copernicus Sentinel-2 and a USGS aerial photograph (2023). Outlines, buildings and roads: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# The range runs south from the grass below the car park. Of the two greens beside the clubhouse both are for putting
# and the large one also for chipping, a guess: the small one lies too close to the shed for a clear chip.
PRACTICE = dict(range=dict(tee=at(2325, 948), toward=at(2385, 1420), width=60, flags=[(60, -8), (100, 10), (150, -12), (200, 8), (240, -4)]),
                putting=[at(2295, 675), at(2243, 635)], chipping=[at(2295, 675)])
PRACTICE_ADD = dict(tee=[strip(at(2258, 957), at(2392, 939), 9)], fairway=[strip(at(2340, 1010), at(2382, 1390), 60)],
                    green=[oval(at(2295, 675), 10, 14, 15), oval(at(2243, 635), 8, 7.5)])
CLUBHOUSE = {(276, -117): dict(kind='clubhouse', wall='#cdb28c', roofColour='#e8e6df', trim='#6a4a38')}
