"""Wynn Golf Club, Las Vegas: Tom Fazio, 2005, redone with Logan Fazio and reopened in 2019. Points are (longitude, latitude).

The map has every green, tee, fairway and bunker but numbers no holes. The order was worked out from the card's lengths, the doglegs and
the water; see wynn.md, which also lists every guess.
"""
import json, sys
from pathlib import Path
from pyproj import Transformer

sys.path.insert(0, str(Path(__file__).resolve().parent))
import wynn_survey as survey

X0, Y0 = 665598, 3999481  # the frame's zero, in the middle of the course, UTM 11N; north is straight ahead
_LL = Transformer.from_crs(26911, 4326, always_xy=True)
def near(lon, lat, metres):
    """A ring of eight points round a spot."""
    import math
    return [(round(lon + metres * math.cos(k * math.pi / 4) / 89900, 6), round(lat + metres * math.sin(k * math.pi / 4) / 110950, 6)) for k in range(8)]
cover = survey.cover
def box(x0, z0, x1, z1):
    """A rectangle given in the frame (metres east, metres south of its zero)."""
    return [tuple(round(v, 6) for v in _LL.transform(X0 + x, Y0 - z)) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]

# Teeing grounds the map lacks, laid on the line of play at the card's length (1b: the back of the 1st; 18b: the back of the 18th).
PADS = [
    [(-115.162878, 36.126868), (-115.162778, 36.126868), (-115.162778, 36.126931), (-115.162878, 36.126931)],  # 1b
    [(-115.163709, 36.124512), (-115.163576, 36.124512), (-115.163576, 36.124593), (-115.163709, 36.124593)],  # 18b
    [(-115.160426, 36.127304), (-115.160348, 36.127304), (-115.160348, 36.127367), (-115.160426, 36.127367)],  # 3y387
    [(-115.158642, 36.128331), (-115.158564, 36.128331), (-115.158564, 36.128394), (-115.158642, 36.128394)],  # 6y221
    [(-115.156594, 36.127430), (-115.156516, 36.127430), (-115.156516, 36.127493), (-115.156594, 36.127493)],  # 10y130
    [(-115.161323, 36.124449), (-115.161245, 36.124449), (-115.161245, 36.124512), (-115.161323, 36.124512)],  # 16y417
    [(-115.161462, 36.125390), (-115.161384, 36.125390), (-115.161384, 36.125453), (-115.161462, 36.125453)],  # 16y302
    [(-115.161805, 36.126427), (-115.161727, 36.126427), (-115.161727, 36.126490), (-115.161805, 36.126490)],  # 17y272
]
BOUNDS = [-115.16445, 36.12228, -115.15512, 36.12945]
def _mulch(): return survey.mulch(lambda lon, lat: BOUNDS[0] < lon < BOUNDS[2] and BOUNDS[1] < lat < BOUNDS[3])

COURSE = dict(
    name='Wynn Golf Club', place='Las Vegas, Nevada', lonlat=True,
    blurb='Fazio’s green park behind the Wynn’s bronze towers, with the Strip all round, a waterfall on the last and a Sphere that has opinions.',
    order=9, opening=18, epsg=26911, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-455, 455, -430, 430), cell=1.25,
    dem=['1m/Projects/NV_ClarkCounty_B22/TIFF/USGS_1M_11_x66y400_NV_ClarkCounty_B22'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NV_ClarkCo_2_B22/'], min_tree=2.5, max_tree=24, lone_echoes=1.2, level_tees=True,
    species=[['elm-a', 'elm-b'], ['pine-a', 'pine-b']], treeSets=['trees'],
    look=dict(region='woods', sand='#efe8d8', flag='#f2d21b', tint=dict(mown=[.82, .95, .88], rough=[.82, .93, .85]), native=False, reeds=True, birds=True, bareEdge=True, farTrees=['pine-a', 'elm-a']),
    teeNames=['Black', 'Gold', 'Platinum', 'Bronze'], stimp=11,
    # Small bridges where a cart path crosses the streams. The map has none, and a cart would sink: their looks are a guess.
    decks=[
        {'line': [[-295.49, 115.25], [-289.37, 108.44]], 'width': 3.4, 'thick': 0.35, 'kind': 'cart', 'rail': 0.5, 'top': [1.89, 1.7]},
        {'line': [[-60.03, 242.62], [-57.93, 235.4]], 'width': 3.4, 'thick': 0.35, 'kind': 'cart', 'rail': 0.5, 'top': [-1.42, -1.61]},
        {'line': [[22.61, 216], [32.03, 211.8]], 'width': 3.4, 'thick': 0.35, 'kind': 'cart', 'rail': 0.5, 'top': [-1.86, -1.96]},
        {'line': [[-115.26, 108.3], [-112.1, 115.43]], 'width': 3.4, 'thick': 0.35, 'kind': 'cart', 'rail': 0.5, 'top': [-0.84, -1.23]},
        {'line': [[-245.31, 49.28], [-246.25, 57.92]], 'width': 3.4, 'thick': 0.35, 'kind': 'cart', 'rail': 0.5, 'top': [-0.86, 0.06]},
        {'line': [[251.67, -210.4], [248.52, -200.81]], 'width': 3.4, 'thick': 0.35, 'kind': 'cart', 'rail': 0.5, 'top': [-5.79, -5.22]},
    ],
    paths_in=True, water_classes=('lagoon', 'water', 'pond'),
    add=dict(tee=PADS, straw=_mulch()),
    # Every building is drawn by src/courses/wynn.ts, from Blender's models.
    drop=dict(building=json.loads(Path(__file__).with_name('wynn-buildings.json').read_text())),
    # What src/courses/wynn.ts draws and a ball can hit: the event pavilion, the clubhouse front and the Tee House.
    buildings=[dict(outline=near(-115.161560, 36.124710, 23), above=7, kind='house', hidden=True),
               dict(outline=box(-334, -66, -324, -34), above=8.5, kind='clubhouse', hidden=True),
               dict(outline=box(276, -105, 288, -99), above=3.2, kind='clubhouse', hidden=True)],
    # The club's three chipping targets are not on any map: the practice green serves for chipping too.
    practice=dict(putting=[(-115.162759, 36.127344)], chipping=[(-115.162759, 36.127344)]),
    # The stand of pines and broadleaves on the shelf to the right of the waterfall, as photographs show it: (x, z, height, radius, kind).
    trees=[(x, z, h, r, k) for x, z, h, r, k in (
        (-228, -99, 8.5, 2.8, 1), (-224, -91, 7.0, 2.6, 0), (-227, -86, 6.0, 2.4, 0), (-221, -97, 9.5, 3.0, 1), (-219, -87, 8.0, 3.0, 0),
        (-225, -79, 5.5, 2.4, 0), (-217, -79, 8.5, 2.8, 1), (-221, -74, 6.0, 2.4, 0), (-213, -92, 9.0, 3.0, 1), (-255, -108, 7.5, 2.6, 1),
        (-246, -110, 8.0, 2.8, 1),
        (-231, -84, 5.5, 2.2, 0), (-229, -90, 7.5, 2.6, 1), (-233, -95, 6.5, 2.4, 0), (-228, -76, 4.5, 2.0, 0), (-237, -109, 7.0, 2.6, 0), (-230, -106, 9.0, 3.0, 1), (-264, -109, 8.0, 3.0, 0))],
    # Trees that stand square in front of the 4th's Black tee and the 7th's Gold.
    felled=[(-57.5, 278), (343.5, -317), (344, -326.5), (345.5, -322), (347.5, -335),
            # and those that hid the waterfall from the 18th.
            (-239, -75), (-231.5, -73), (-228.5, -78.5), (-234.5, -88.5), (-252.5, -95), (-247.5, -92), (-262.5, -91)],
    credits='Elevation and trees: USGS 3DEP (2022). Turf and mulch: USDA NAIP. Course outlines, buildings and monorail: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars, stroke indexes and yardages are from the card as listed by GolfPass.
def hole(par, index, card, green, tees, *line): return dict(par=par, index=index, card=card, green=green, tees=list(tees), line=list(line), exact=True)
HOLES = [
    hole(4, 11, (431, 394, 370, 343), (-115.159554, 36.128997), ((-115.162856, 36.126886), (-115.162537, 36.127166), (-115.162457, 36.127252), (-115.162259, 36.127374)), (-115.161640, 36.127944), (-115.160839, 36.128728)),
    hole(3, 9, (192, 180, 173, 145), (-115.159832, 36.128033), ((-115.158482, 36.129195), (-115.158592, 36.129123), (-115.158619, 36.129065), (-115.158843, 36.128921))),
    hole(5, 5, (515, 493, 473, 387), (-115.160769, 36.124252), ((-115.160343, 36.128420), (-115.160313, 36.128207), (-115.160341, 36.128043), (-115.160387, 36.127335)), (-115.160405, 36.126889), (-115.160639, 36.125645), (-115.160439, 36.124672)),
    hole(4, 7, (420, 384, 335, 250), (-115.159446, 36.126631), ((-115.160548, 36.123304), (-115.160277, 36.123545), (-115.160054, 36.123865), (-115.159607, 36.124587)), (-115.159671, 36.125321)),
    hole(3, 17, (147, 130, 116, 98), (-115.158539, 36.127862), ((-115.159512, 36.126942), (-115.159434, 36.127074), (-115.159329, 36.127156), (-115.159179, 36.127246))),
    hole(4, 13, (375, 350, 323, 221), (-115.156577, 36.129006), ((-115.159688, 36.127447), (-115.159470, 36.127565), (-115.159302, 36.127741), (-115.158603, 36.128363)), (-115.158203, 36.128701)),
    hole(3, 15, (157, 150, 126, 101), (-115.156062, 36.127739), ((-115.155913, 36.129026), (-115.155913, 36.128969), (-115.155972, 36.128773), (-115.155709, 36.128513))),
    hole(5, 3, (536, 525, 503, 430), (-115.155860, 36.123069), ((-115.155785, 36.127479), (-115.155838, 36.127377), (-115.155855, 36.127197), (-115.155876, 36.126614)), (-115.156000, 36.126078), (-115.156087, 36.124563)),
    hole(4, 1, (464, 443, 435, 366), (-115.156612, 36.126301), ((-115.156587, 36.122500), (-115.156575, 36.122676), (-115.156593, 36.122740), (-115.156563, 36.123329)), (-115.156834, 36.124023), (-115.156768, 36.125375)),
    hole(3, 10, (233, 213, 207, 130), (-115.156932, 36.128488), ((-115.156255, 36.126648), (-115.156266, 36.126818), (-115.156302, 36.126861), (-115.156555, 36.127462))),
    hole(5, 6, (591, 573, 533, 495), (-115.159020, 36.123996), ((-115.157487, 36.128616), (-115.157553, 36.128479), (-115.157786, 36.128203), (-115.158091, 36.127962)), (-115.158370, 36.127159), (-115.158803, 36.126186), (-115.158823, 36.124563)),
    hole(3, 16, (209, 175, 145, 120), (-115.158565, 36.123510), ((-115.160664, 36.123268), (-115.160349, 36.123257), (-115.160038, 36.123569), (-115.159762, 36.123636))),
    hole(5, 12, (520, 494, 486, 352), (-115.157421, 36.127930), ((-115.158247, 36.123704), (-115.158284, 36.123923), (-115.158275, 36.123988), (-115.157937, 36.125123)), (-115.158069, 36.125158), (-115.157902, 36.126186)),
    hole(4, 4, (442, 418, 410, 342), (-115.157585, 36.123537), ((-115.156868, 36.127106), (-115.156956, 36.126905), (-115.156983, 36.126847), (-115.157369, 36.126344)), (-115.157368, 36.125970), (-115.157622, 36.124834)),
    hole(4, 18, (360, 340, 306, 285), (-115.160551, 36.122970), ((-115.156910, 36.122933), (-115.157091, 36.122969), (-115.157439, 36.122960), (-115.157652, 36.122967))),
    hole(4, 2, (486, 440, 417, 302), (-115.160873, 36.127859), ((-115.161200, 36.123916), (-115.161257, 36.124292), (-115.161284, 36.124480), (-115.161423, 36.125421)), (-115.161440, 36.125537), (-115.161273, 36.126619)),
    hole(4, 14, (395, 370, 350, 272), (-115.162933, 36.124521), ((-115.161607, 36.127429), (-115.161668, 36.127245), (-115.161693, 36.127082), (-115.161766, 36.126458)), (-115.161920, 36.125510)),
    hole(3, 8, (249, 200, 160, 140), (-115.162629, 36.126430), ((-115.163607, 36.124537), (-115.163468, 36.124929), (-115.162877, 36.125127), (-115.162827, 36.125288))),
]
