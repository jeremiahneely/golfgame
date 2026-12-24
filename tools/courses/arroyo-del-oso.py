"""The championship 18 at Arroyo del Oso, Albuquerque, beside the Dam 9 (dam9.py).

OpenStreetMap has every hole mapped with its tees, so little is drawn by hand. The practice ground is the one dam9.py traced,
moved into this frame. Each tee stands on a mapped pad where its length matches the card; the card's Gold tees are not mapped
and share the pad of a neighbouring set. The Blue tee of the 8th measures 29 yards short of the card, and the Red tee of the
14th, mapped beside the others, 55 yards long.
arroyo_del_oso_brush.py finds the desert brush.
"""


import json
from pathlib import Path


def species(x, z, height, radius, solid):
    """Pines keep their needles in the March survey. The tallest of the bare trees are the spreading cottonwoods seen in photographs."""
    if solid > .62: return 1
    return 2 if height > 11 and radius > 3.5 else 0


def slab(line, width):
    return dict(line=line, width=width, kind='cart')


# Bare concrete: the lined channel below the dam, the spillway, and four sills across the arroyo. The second carries the path to the 8th fairway.
CONCRETE = [slab([(122, 203), (84, 188), (34, 169), (-459, -24), (-545, -61), (-729, -166)], 9),
            *[slab([(133, z), (179, z + 4)], 9) for z in range(180, 229, 8)],
            slab([(527, 330), (520, 366)], 10), slab([(672, 362), (666, 400)], 14), slab([(796, 390), (790, 424)], 14), slab([(921, 414), (913, 446)], 14)]

COURSE = dict(
    name='Arroyo del Oso', place='Albuquerque, New Mexico',
    blurb='The city\'s long par 72 beside the Dam 9: broad fairways among old trees, split by a sandy arroyo under the Sandias.',
    order=1.1, opening=4, epsg=26913,                             # UTM zone 13N, metres
    origin=(357000.0, 3890000.0), toward=(357000.0, 3890100.0),   # north up, so x is east and z is south
    extent=(-760, 1115, -310, 540), cell=1.25,
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y390_NM_MRCOG_2018_C20',
         '1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y389_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    sentinel='13/S/CU', aerial='NM_Alameda_20230714',
    lots=True, teeNames=['Blue', 'White', 'Gold', 'Red'],
    clear={n: 3 for n in range(1, 19)}, clear_paths=True, paths_in=True,
    species=[['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b'], ['cottonwood-broad', 'cottonwood-vase']], treeSets=['trees', 'trees-cottonwood'],
    paths=CONCRETE, shrubs=json.loads(Path(__file__).with_name('arroyo-del-oso-brush.json').read_text()),
    # Dark brick and blue trim, from a photograph taken on the range tee.
    paint={(92, 367): dict(kind='clubhouse', wall='#8a604c', roofColour='#8d8478', trim='#2f4c7d'), (-36, 386): dict(kind='shed', wall='#35568c', roofColour='#dcdcd8', trim='#2c4672')},
    # The practice ground by the clubhouse.
    add=dict(
        tee=[[(1.8, 320.3), (5.0, 324.7), (8.3, 325.5), (25.3, 321.5), (42.4, 315.6), (47.8, 312.1), (60.2, 296.7), (66.2, 285.6), (70.6, 270.4), (78.5, 219.9), (73.7, 212.8), (60.7, 209.0),
              (52.9, 211.0), (47.6, 235.1), (34.6, 269.8), (10.9, 310.0)]],
        fairway=[[(-7.0, 191.9), (-150.0, 143.0), (-161.8, 140.9), (-172.2, 142.9), (-183.4, 150.9), (-209.8, 208.1), (-210.8, 217.3), (-209.0, 226.2), (-202.9, 238.1), (-195.4, 248.8),
                  (-184.8, 260.5), (-173.6, 269.2), (-134.8, 287.0), (-125.0, 293.8), (-113.1, 299.9), (-101.0, 303.7), (-89.7, 306.1), (-67.5, 307.1), (-29.5, 316.9), (-17.9, 316.8),
                  (0.5, 312.0), (16.9, 292.2), (34.8, 254.1), (43.5, 224.7), (43.7, 214.3), (37.3, 205.8)]],
        green=[[(14.4, 396.4), (7.7, 393.8), (5.0, 384.0), (5.7, 372.9), (11.5, 368.5), (20.4, 367.9), (27.2, 371.4), (29.8, 380.3), (29.0, 390.4), (23.3, 395.3)],
               [(94.3, 259.6), (86.0, 256.2), (81.9, 247.4), (83.7, 237.3), (91.2, 229.3), (99.5, 226.2), (106.3, 229.7), (109.4, 239.6), (107.7, 250.7), (102.1, 257.6)],
               [(87, 281), (88, 273), (93, 267), (99, 264), (104, 267), (106, 274), (104, 282), (99, 286), (91, 286)]]),
    practice=dict(range=dict(tee=(49.4, 263.7), toward=(-195.1, 220.2), width=70, flags=[(75, -14), (100, 12), (150, -20), (200, 14), (250, -6)]), putting=[(17.3, 381.1)], chipping=[(96.1, 242.5), (97, 276)]),
    drop=dict(building=[(144.9, 194.0)]),                         # mapped on the dam's bare concrete spillway
    look=dict(stars=3.5),
    credits='Elevation and trees: USGS 3DEP. Course outlines, buildings and roads: © OpenStreetMap contributors, Overture Maps Foundation. Turf: Copernicus Sentinel-2 and a USGS aerial photograph. Horizon: Terrain Tiles, AWS.',
)

# Pars, men's stroke indexes and yardages (Blue, White, Gold, Red) are from the club's scorecard as listed by GolfPass.
HOLES = [
    dict(par=5, index=9, card=(501, 470, 452, 440), green=(-52, -229), tees=((122.5, 168.4), (119.5, 140.3), (119.5, 123.8), (123.5, 109.1)), line=[(112, 20), (75, -110)], exact=True),
    dict(par=4, index=3, card=(407, 384, 370, 324), green=(345, -219), tees=((-24.1, -264.7), (-3.4, -261.7), (9.1, -258.7), (51.0, -253.9)), line=[(200, -231)], exact=True),
    dict(par=4, index=1, card=(423, 411, 401, 391), green=(730, -202), tees=((347.3, -253.2), (359.7, -250.0), (367.2, -249.5), (376.2, -249.5)), line=[(590, -232)], exact=True),
    dict(par=3, index=13, card=(205, 177, 166, 157), green=(571, -141), tees=((758.0, -154.7), (732.8, -139.2), (722.8, -140.7), (714.5, -138.2)), line=[], exact=True),
    dict(par=5, index=5, card=(538, 526, 515, 466), green=(770, 240), tees=((514.2, -164.1), (514.4, -150.4), (517.9, -142.9), (528.8, -97.5)), line=[(562, -40), (610, 90), (690, 180)], exact=True),
    dict(par=4, index=17, card=(308, 287, 279, 269), green=(1047, 218), tees=((768.4, 178.5), (787.8, 178.1), (795.3, 177.1), (804.0, 181.1)), line=[(930, 195)], exact=True),
    dict(par=4, index=15, card=(401, 389, 368, 359), green=(702, 300), tees=((1064.1, 258.8), (1048.7, 266.4), (1034.7, 265.4), (1027.5, 271.3)), line=[(880, 300)], exact=True),
    dict(par=4, index=7, card=(465, 401, 348, 298), green=(372, 465), tees=((743.8, 344.9), (706.2, 345.4), (653.6, 402.5), (636.6, 406.0)), line=[(580, 435), (480, 463)], exact=True),
    dict(par=3, index=11, card=(207, 192, 187, 180), green=(151, 420), tees=((333.7, 469.5), (319.6, 469.2), (317.4, 459.4), (309.9, 462.9)), line=[], exact=True),
    dict(par=4, index=16, card=(365, 346, 336, 329), green=(-268, 252), tees=((50.2, 345.1), (26.7, 355.8), (17.5, 354.9), (11.0, 354.4)), line=[(-170, 312)], exact=True),
    dict(par=5, index=12, card=(515, 501, 492, 481), green=(-680, -41), tees=((-306.2, 226.2), (-317.2, 218.4), (-323.8, 212.9), (-327.3, 203.4)), line=[(-395, 110), (-480, 45)], exact=True),
    dict(par=3, index=14, card=(198, 173, 143, 132), green=(-689, -221), tees=((-719.5, -42.5), (-716.0, -65.1), (-698.6, -90.6), (-706.6, -101.6)), line=[], exact=True),
    dict(par=4, index=6, card=(411, 382, 367, 322), green=(-329, -225), tees=((-702.2, -269.5), (-676.1, -264.5), (-662.1, -265.0), (-620.6, -256.1)), line=[(-500, -245)], exact=True),
    dict(par=4, index=2, card=(411, 393, 378, 313), green=(13, -85), tees=((-311.4, -261.8), (-296.9, -253.0), (-281.5, -251.3), (-274.0, -248.8)), line=[(-150, -212), (-50, -140)], exact=True),
    dict(par=5, index=10, card=(539, 524, 512, 426), green=(-411, -159), tees=((54.9, -5.3), (41.8, -9.8), (33.8, -18.8), (-31.7, -43.9)), line=[(-150, -95), (-300, -140)], exact=True),
    dict(par=3, index=18, card=(187, 172, 152, 146), green=(-618, -205), tees=((-448.5, -185.4), (-465.0, -168.2), (-483.0, -172.4), (-488.0, -174.9)), line=[], exact=True),
    dict(par=4, index=4, card=(404, 381, 284, 276), green=(-287, -67), tees=((-643.1, -165.3), (-622.6, -160.5), (-535.5, -141.2), (-529.0, -138.2)), line=[(-470, -118)], exact=True),
    dict(par=4, index=8, card=(431, 400, 375, 358), green=(66, 99), tees=((-296.9, -36.5), (-269.6, -27.5), (-242.0, -46.3), (-225.5, -46.3)), line=[(-130, -10), (-20, 40)], exact=True),
]
