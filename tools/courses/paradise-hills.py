"""Paradise Hills Golf Course, Albuquerque. Red Lawrence, 1962.

Bare earth and tree/roof returns: 2018 USGS MRCOG lidar. Numbered routes, greens,
fairway boundaries, bunkers and mapped tee pads: OpenStreetMap. Missing markers
are placed on flat, clear turf around the published four-tee yardages using the
May 2024 NAIP image, not claimed to be measured tee markers. The actual xeric
range, filled pond and turf edges are seen in the 2024 image. See the source notes.
"""
import json
from pathlib import Path
from pyproj import Transformer
from shapely.geometry import Point, Polygon

MAP = json.loads(Path(__file__).with_name("paradise-hills-map.json").read_text())
SURFACES = MAP["surfaces"]
utm = Transformer.from_crs(4326, 26913, always_xy=True)
PROPERTY = Polygon([(e - 346300, 3896100 - n) for e, n in (utm.transform(*p) for p in next(r["xy"] for r in MAP["land"] if r["kind"] == "golf_course"))])

def species(x, z, height, radius, solid):
    # Keep every measured course and adjacent tree. Thin only residential scenery farther away.
    distance = PROPERTY.distance(Point(x, z))
    if distance > 45 and (int(x * 37) + int(z * 29)) % (3 if distance < 120 else 6):
        return None
    return int(solid > .62)


PADS = [
    [[432.08, -15.2], [436.08, -19.67], [430.12, -25.0], [426.12, -20.53]],
    [[602.66, 224.6], [607.94, 227.44], [611.74, 220.4], [606.46, 217.56]],
    [[364.46, 573.15], [358.46, 573.05], [358.34, 581.05], [364.34, 581.15]],
    [[360.28, 383.64], [358.08, 389.22], [365.52, 392.16], [367.72, 386.58]],
    [[56.19, 389.68], [54.67, 395.48], [62.41, 397.52], [63.93, 391.72]],
    [[-0.69, 375.67], [-2.24, 381.46], [5.49, 383.53], [7.04, 377.74]],
    [[-49.47, 359.64], [-50.9, 365.46], [-43.13, 367.36], [-41.7, 361.54]],
    [[-296.87, 151.32], [-297.14, 145.32], [-305.13, 145.68], [-304.86, 151.68]],
    [[-227.53, 141.24], [-227.47, 135.24], [-235.47, 135.16], [-235.53, 141.16]],
    [[26.1, 153.09], [27.84, 158.83], [35.5, 156.51], [33.76, 150.77]],
    [[-39.19, 173.86], [-37.49, 179.61], [-29.81, 177.34], [-31.51, 171.59]],
    [[-168.65, 260.82], [-168.0, 254.85], [-175.95, 253.98], [-176.6, 259.95]],
    [[-100.06, 273.72], [-99.57, 267.74], [-107.54, 267.08], [-108.03, 273.06]],
    [[-44.22, 275.49], [-43.62, 269.52], [-51.58, 268.71], [-52.18, 274.68]],
    [[364.37, 170.9], [359.67, 174.62], [364.63, 180.9], [369.33, 177.18]],
    [[304.56, -226.27], [301.88, -220.9], [309.04, -217.33], [311.72, -222.7]],
    [[296.68, -248.02], [294.35, -242.48], [301.72, -239.38], [304.05, -244.92]],
    [[188.11, -289.39], [185.61, -283.94], [192.89, -280.61], [195.39, -286.06]],
    [[-129.26, -392.93], [-126.29, -387.71], [-119.34, -391.67], [-122.31, -396.89]],
    [[-459.76, -305.8], [-462.77, -300.61], [-455.84, -296.6], [-452.83, -301.79]],
    [[-506.34, -346.62], [-508.9, -341.19], [-501.66, -337.78], [-499.1, -343.21]],
    [[-826.9, -469.32], [-830.43, -474.18], [-836.9, -469.48], [-833.37, -464.62]],
    [[-379.61, -446.61], [-385.61, -446.59], [-385.59, -438.59], [-379.59, -438.61]],
    [[-387.48, -494.92], [-393.47, -495.26], [-393.92, -487.28], [-387.93, -486.94]],
    [[-215.43, -639.59], [-210.7, -635.9], [-205.77, -642.21], [-210.5, -645.9]],
    [[-239.11, -594.53], [-234.64, -590.52], [-229.29, -596.47], [-233.76, -600.48]],
    [[-247.61, -585.03], [-243.15, -581.02], [-237.79, -586.97], [-242.25, -590.98]],
    [[-281.6, -455.62], [-282.48, -461.56], [-290.4, -460.38], [-289.52, -454.44]],
    [[-234.61, -462.81], [-235.48, -468.75], [-243.39, -467.59], [-242.52, -461.65]],
    [[160.19, -441.85], [162.81, -447.25], [155.61, -450.75], [152.99, -445.35]],
    [[247.67, -415.56], [250.78, -420.69], [243.93, -424.84], [240.82, -419.71]],
]
RANGE_TEE = [(281, -26), (296, -44), (322, -58), (345, -56), (356, -43), (362, -29), (350, -23), (320, -10), (296, 0), (288, -7)]
PUTTING = [(286, -126), (291, -133), (300, -136), (309, -134), (316, -128), (318, -117), (312, -108), (304, -105), (294, -111), (288, -118)]
CHIPPING = [(289, -86), (296, -94), (306, -97), (316, -95), (319, -87), (316, -80), (308, -75), (303, -68), (294, -65), (288, -72)]

COURSE = dict(
    name='Paradise Hills', place='Albuquerque, New Mexico',
    blurb='Red Lawrence’s Westside course: tree-lined turf corridors, sandy xeriscape and the Sandias above the pond at the last.',
    order=2.2, opening=18, epsg=26913, origin=(346300, 3896100), toward=(346300, 3896200),
    extent=(-960, 730, -790, 780), cell=1.25, teeNames=['Blue', 'White', 'Silver', 'Red'],
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x34y390_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    aerial='NM_Los_Griegos_20230724', lots=True, level_tees=True, tee_slide=1.0, clear_paths=True, paths_in=True, detail=55,
    look=dict(stars=3.5, flag='#e2c72a', sand='#d7be96', bareEdge=True), stimp=10,
    paint={(261.8, -142.4): dict(kind='clubhouse', wall='#c3ae91', trim='#83654a'),
           (355.9, -114.4): dict(kind='clubhouse', wall='#c8ad88', trim='#775c45')},
    add=dict(tee=PADS + [RANGE_TEE], green=[PUTTING, CHIPPING], turf=SURFACES['turf'], water=SURFACES['water']),
    drop=dict(water=[(295, -300)]),
    practice=dict(range=dict(tee=(322, -28), toward=(485, 181), width=62, flags=[(76.4, 17.3), (111.6, -34.0), (144.8, 15.1), (203.9, -9.5), (280.3, -1.8)]),
                  putting=[(302, -121)], chipping=[(302, -82)]),
    credits='Elevation and tree/roof returns: USGS 3DEP MRCOG (2018). Turf and pond: USDA NAIP public-domain May 2024 orthophoto. Course routes and outlines: © OpenStreetMap contributors (ODbL). Horizon: Terrain Tiles, AWS.',
)

HOLES = [
    dict(par=4, index=5, card=(384, 372, 310, 310), green=(581.6, 204.4), tees=((380.7, -65.2), (390.2, -59.4), (431.1, -20.1), (431.1, -20.1)), line=((557.07, 92.77),), exact=True),
    dict(par=5, index=17, card=(502, 486, 451, 451), green=(435.1, 595.1), tees=((629.3, 183.7), (620.6, 193.5), (607.2, 222.5), (607.2, 222.5)), line=((467.63, 481.13),), exact=True),
    dict(par=3, index=9, card=(198, 180, 148, 148), green=(363.5, 441.8), tees=((360.7, 621.8), (362.9, 606.4), (361.4, 577.1), (361.4, 577.1)), line=(), exact=True),
    dict(par=4, index=13, card=(376, 348, 290, 290), green=(116.4, 366.1), tees=((436.0, 416.8), (413.3, 404.6), (362.9, 387.9), (362.9, 387.9)), line=((211.81, 328.16),), exact=True),
    dict(par=4, index=3, card=(445, 420, 381, 325), green=(-271.3, 198.9), tees=((59.3, 393.6), (35.2, 383.5), (2.4, 379.6), (-46.3, 363.5)), line=((-176.38, 331.67),), exact=True),
    dict(par=4, index=11, card=(374, 356, 306, 230), green=(-26.0, 111.6), tees=((-363.1, 138.9), (-346.7, 137.1), (-301.0, 148.5), (-231.5, 138.2)), line=((-103.14, 139.53),), exact=True),
    dict(par=3, index=7, card=(227, 208, 152, 152), green=(-167.8, 215.0), tees=((30.8, 154.8), (12.5, 154.3), (-34.5, 175.6), (-34.5, 175.6)), line=(), exact=True),
    dict(par=5, index=15, card=(545, 498, 469, 408), green=(324.4, 285.4), tees=((-172.3, 257.4), (-129.8, 263.7), (-103.8, 270.4), (-47.9, 272.1)), line=((108.19, 287.94),), exact=True),
    dict(par=4, index=1, card=(446, 412, 388, 350), green=(237.3, -96.6), tees=((408.2, 260.6), (411.9, 218.0), (399.0, 204.2), (364.5, 175.9)), line=((245.81, 25.76),), exact=True),
    dict(par=4, index=4, card=(408, 390, 354, 260), green=(-26.5, -387.5), tees=((306.8, -221.8), (299.2, -243.7), (276.4, -275.9), (190.5, -285.0)), line=((71.05, -339.63),), exact=True),
    dict(par=4, index=18, card=(344, 326, 269, 269), green=(-349.3, -335.7), tees=((-64.4, -425.8), (-78.8, -417.7), (-124.3, -392.3), (-124.3, -392.3)), line=((-253.69, -318.7),), exact=True),
    dict(par=5, index=12, card=(549, 493, 448, 382), green=(-838.7, -420.5), tees=((-361.9, -283.0), (-412.9, -297.4), (-457.8, -301.2), (-504.0, -342.2)), line=((-636.23, -404.58),), exact=True),
    dict(par=3, index=10, card=(197, 182, 166, 135), green=(-732.0, -542.0), tees=((-880.3, -439.8), (-869.0, -447.5), (-857.8, -455.2), (-831.9, -469.4)), line=(), exact=True),
    dict(par=4, index=6, card=(380, 365, 345, 345), green=(-393.6, -339.4), tees=((-691.0, -518.4), (-677.6, -512.6), (-664.0, -503.3), (-664.0, -503.3)), line=((-485.34, -411.11),), exact=True),
    dict(par=4, index=8, card=(421, 400, 358, 305), green=(-245.3, -665.8), tees=((-385.5, -385.0), (-383.6, -408.2), (-382.6, -442.6), (-390.7, -491.1)), line=((-383.0, -626.86),), exact=True),
    dict(par=3, index=14, card=(200, 166, 146, 132), green=(-323.5, -496.3), tees=((-210.6, -640.9), (-222.6, -609.8), (-234.2, -595.5), (-242.7, -586.0)), line=(), exact=True),
    dict(par=5, index=16, card=(585, 558, 512, 460), green=(158.3, -378.7), tees=((-346.8, -447.6), (-327.3, -450.6), (-286.0, -458.0), (-239.0, -465.2)), line=((-95.83, -486.27),), exact=True),
    dict(par=4, index=2, card=(459, 420, 392, 358), green=(367.2, -168.4), tees=((157.9, -446.3), (191.1, -433.1), (212.2, -424.7), (245.8, -420.2)), line=((383.14, -337.02),), exact=True),
]
