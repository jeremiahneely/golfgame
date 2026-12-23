"""TPC Scottsdale, Stadium Course, Arizona: Tom Weiskopf and Jay Morrish, 1986. Home of the Phoenix Open, and of the par-3 16th
that the tournament walls in with three storeys of skyboxes and seats.

Points are given as `at(e, n)`, metres east and north of UTM 12N (413000, 3720000).

The elevation and trees come from a lidar survey flown late in November 2020, when the 16th's stadium stood half built. Its outline
here is that survey's, finished from satellite photographs of tournament week; src/course/coliseum.ts builds it on every day of the year.
Saguaros are the narrow things over 3.4 m in the survey.
"""
import shapely

X0, Y0 = 415060.0, 3722640.0  # the frame's zero, in the middle of the course; north is straight ahead
def at(e, n): return (round(e + 413000 - X0, 1), round(Y0 - 3720000 - n, 1))
def run(*p): return [at(*q) for q in p]

# ---------------------------------------------------------------- the stadium round the 16th
# Each stand is drawn by its front edge. It climbs away from the middle of the hole; `depth` is front to back.
STADIUM = dict(hole=16, middle=at(2238, 2327), stands=[
    dict(kind='suites', line=run((2168, 2335), (2225, 2348), (2281, 2360), (2318, 2365), (2338, 2355), (2343, 2336)), depth=15, levels=3),  # the north side, golfer's left, and round behind the green
    dict(kind='suites', line=run((2146, 2310), (2178, 2299), (2210, 2295), (2252, 2288), (2276, 2291)), depth=14, levels=3),  # the south side
    dict(kind='tower', line=run((2143, 2307), (2143, 2325)), depth=22, levels=3),  # behind the tees
    dict(kind='open', line=run((2342, 2332), (2332, 2319), (2318, 2309), (2298, 2300)), depth=12, levels=1),  # the public bleachers, right of the green
], tunnel=run((2150.4, 2332), (2156.6, 2335.2)), gate=run((2276, 2291), (2298, 2300)))
# Nothing grows in the stadium, and what the survey saw there was scaffolding.
ARENA = shapely.Polygon(run((2108, 2262), (2395, 2262), (2395, 2392), (2108, 2392)))

SAGUAROS = [  # (east, north, height), as surveyed, less those on the grass or under a crown
    (1952, 3034, 3.5), (1785, 3000, 3.8), (2434, 2973, 3.7), (1864, 2929, 5.4), (1475, 2902, 3.9), (2436, 2851, 4.4), (2434, 2842, 5.0), (2504, 2842, 3.7), (1608, 2799, 3.4), (1454, 2745, 3.5),
    (1810, 2735, 3.4), (1430, 2727, 3.6), (2569, 2710, 4.7), (2652, 2554, 3.4), (1914, 2365, 4.0)
]

# The survey finds few in the desert beside the tees and greens, where photographs show them standing: these are planted there by eye.
PLANTED = [
    (1953, 2793, 6.5), (1539, 2886, 7.7), (1544, 2879, 7.6), (1740, 2898, 3.8), (1762, 2905, 6.6), (1823, 2932, 6.9), (2640, 2573, 7.1), (2645, 2589, 4.1), (2625, 2561, 7.3), (1305, 2804, 7.9),
    (1322, 2850, 4.3), (1314, 2783, 5.5), (1622, 2448, 4.7), (1638, 2435, 5.7), (1656, 2424, 3.6), (2329, 2248, 5.8), (2301, 2253, 6.7), (2292, 2254, 7.4), (2626, 2166, 7.7), (2677, 2160, 7.7),
    (2650, 2163, 5.0), (2043, 2805, 3.9), (2045, 2798, 4.6), (1714, 2841, 7.1), (1814, 2855, 7.9), (1754, 2892, 6.4), (1658, 2533, 5.6), (1670, 2548, 4.1)
]

def _saguaro(i, e, n, h):
    """A short one is a single column; a tall one has arms. The radius keeps the model in proportion."""
    short = h < 5.2
    return (*at(e, n), h, round(.3 * h / 4.5 if short else 1.1 * h / 7, 2), 3 if short else 2)

def species(x, z, height, radius, solid):
    """Palo verde for the small crowns, mesquite for the big ones."""
    if ARENA.contains(shapely.Point(x, z)): return None
    return 1 if height > 6 else 0

COURSE = dict(
    name='TPC Scottsdale', place='Scottsdale, Arizona',
    blurb='Sonoran desert and saguaros under the McDowell Mountains, and the loudest par 3 in golf.',
    order=12, opening=16, epsg=26912, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-800, 810, -490, 520), cell=1.25,
    dem=['1m/Projects/AZ_MaricopaPinal_2020_B20/TIFF/USGS_1M_12_x41y373_AZ_MaricopaPinal_2020_B20', '1m/Projects/AZ_MaricopaPinal_2020_B20/TIFF/USGS_1M_12_x41y372_AZ_MaricopaPinal_2020_B20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/AZ_MaricopaPinal_1_2020/'],
    sentinel='12/S/VC', aerial='AZ_Currys_Corner_20210823', lots=True, paths_in=True, water_classes=('canal',),
    min_tree=2.5, max_tree=13,
    species=[['paloverde-a', 'paloverde-b', 'paloverde-a'], ['mesquite-a', 'mesquite-b', 'paloverde-a'], ['saguaro-a', 'saguaro-c'], ['saguaro-b'], ['ocotillo']], treeSets=['trees-sonoran'],
    trees=[_saguaro(i, *p) for i, p in enumerate(SAGUAROS + PLANTED)],
    look=dict(region='desert', plants='sonoran', bareEdge=True, native=False, reeds=False, birds=True, sand='#efe9dc', flag='#c4242b', farTrees=['paloverde-a', 'paloverde-b', 'mesquite-a', 'saguaro-a']),
    teeNames=['Championship', 'Players', 'Resort', 'Forward'], stimp=11, windFrom=250,
    stadium=STADIUM,
    grounds=[run((2615, 2610), (2760, 2610), (2760, 2720), (2615, 2720)), run((2425, 2680), (2482, 2680), (2482, 2722), (2425, 2722))],  # the clubhouse stands just outside the mapped course, and the edge nicks the rough by the 1st
    # The stone footbridge out to the 15th's island.
    decks=[dict(line=[at(2182, 2370), at(2182, 2380), at(2182, 2390)], width=2.6, top=[-.66, -.2, -.28], thick=.35, kind='stone', rail=.7)],
    paint={at(2713, 2672): dict(kind='clubhouse', wall='#d9c29c', roofColour='#a8825c', trim='#f1ebdf'),  # the clubhouse, then the Fairmont Princess
           **{at(*p): dict(kind='house', wall='#d3a781', roofColour='#a4573c', trim='#efe2cd') for p in ((1995, 2876), (1981, 3010), (1976, 2931), (2058, 2982), (2033, 3040), (2055, 3122), (1693, 3112))}},
    # The one cart path that runs through the stadium goes round it instead.
    drop=dict(path=[at(2357, 2362)]),
    paths=[dict(line=run((2099, 2360), (2123, 2356), (2148, 2355), (2169, 2358), (2197, 2365), (2215, 2374), (2255, 2388), (2290, 2386), (2320, 2380), (2345, 2378), (2362, 2372), (2370, 2355), (2371, 2320), (2380, 2303), (2403, 2295), (2410, 2287), (2414, 2258), (2416, 2248), (2417, 2232))),
           dict(line=run((2148, 2355), (2150, 2340), (2157, 2327), (2160, 2316), (2168, 2305), (2190, 2303), (2225, 2302), (2256, 2298), (2278, 2292), (2287, 2284), (2294, 2275)), width=2)],
    practice=dict(range=dict(tee=at(2457, 2452), toward=at(2186, 2600), width=60, flags=[(100, -12), (150, 14), (200, -16), (250, 12), (300, -4)]),
                  putting=[at(2563, 2500), at(2628, 2692)], chipping=[at(2498, 2516), at(2529, 2469)]),
    credits='Elevation and trees: USGS 3DEP lidar (2020). Turf: USGS aerial photograph (2021) and modified Copernicus Sentinel data. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars, yardages and stroke indexes are from the club's scorecard.
def hole(par, index, card, green, tees, *line): return dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line], exact=True)
HOLES = [
    hole(4, 14, (403, 355, 339, 314), (2449, 3010), ((2603, 2681), (2590, 2728), (2584, 2759), (2581, 2764)), (2540, 2900)),
    hole(4, 8, (442, 410, 386, 357), (2551, 2656), ((2402, 3026), (2404, 2983), (2413, 2948), (2415, 2945)), (2475, 2800)),
    hole(5, 4, (558, 530, 510, 470), (1997, 2812), ((2487, 2690), (2462, 2693), (2440, 2697), (2409, 2709)), (2250, 2725), (2070, 2768)),
    hole(3, 18, (183, 157, 141, 114), (1909, 2993), ((1945, 2829), (1945, 2852), (1945, 2868), (1947, 2896))),
    hole(4, 6, (470, 417, 373, 350), (1591, 2850), ((1963, 3062), (1917, 3047), (1869, 3024), (1854, 3017)), (1730, 2945)),
    hole(4, 12, (432, 386, 348, 316), (1849, 2641), ((1532, 2852), (1559, 2823), (1582, 2798), (1603, 2778)), (1690, 2680)),
    hole(3, 16, (215, 188, 164, 138), (1764, 2846), ((1884, 2685), (1860, 2710), (1855, 2717), (1840, 2739))),
    hole(4, 2, (475, 445, 418, 322), (2112, 2624), ((1791, 2906), (1812, 2887), (1832, 2866), (1888, 2804)), (1990, 2700)),
    hole(4, 10, (453, 405, 381, 334), (2514, 2593), ((2110, 2681), (2163, 2668), (2181, 2664), (2216, 2657)), (2350, 2640)),
    hole(4, 11, (428, 402, 373, 342), (2387, 2337), ((2679, 2550), (2664, 2531), (2653, 2508), (2645, 2496)), (2560, 2385)),
    hole(4, 1, (472, 446, 416, 379), (1991, 2594), ((2363, 2385), (2341, 2392), (2317, 2409), (2287, 2422)), (2130, 2480)),
    hole(3, 15, (192, 170, 149, 122), (1813, 2497), ((1933, 2626), (1918, 2611), (1903, 2599), (1884, 2582))),
    hole(5, 5, (558, 508, 482, 454), (1421, 2878), ((1766, 2516), (1734, 2546), (1720, 2565), (1686, 2567)), (1610, 2625), (1530, 2740)),
    hole(4, 7, (490, 461, 426, 401), (1646, 2501), ((1353, 2822), (1368, 2801), (1387, 2772), (1381, 2745)), (1455, 2620)),
    hole(5, 9, (553, 498, 459, 407), (2159, 2404), ((1661, 2462), (1707, 2445), (1740, 2434), (1786, 2423)), (1930, 2412)),
    hole(3, 17, (163, 140, 119, 98), (2311, 2335), ((2164, 2319), (2185, 2318), (2204, 2314), (2226, 2310))),
    hole(4, 13, (332, 294, 255, 228), (2601, 2271), ((2304, 2282), (2340, 2276), (2375, 2272), (2400, 2270))),
    hole(4, 3, (442, 402, 371, 318), (2734, 2576), ((2674, 2183), (2727, 2221), (2735, 2235), (2753, 2285)), (2755, 2400)),
]
