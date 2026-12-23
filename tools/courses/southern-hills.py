"""Southern Hills Country Club, Tulsa, Oklahoma: Perry Maxwell, 1936, restored by Gil Hanse and Jim Wagner in 2018 and 2019.
The championship eighteen. The club's West Nine lies beside it and is there to look at.

Points are given as `at(e, n)`, metres east and north of UTM 15N (230000, 3990000).

OpenStreetMap was redrawn after the restoration, with every green, fairway, bunker and creek, but numbers no holes. The numbers come from
the scorecard's lengths and the published descriptions of each hole, and all eighteen fit: see the README.
"""
import json, math, sys
from pathlib import Path
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import southern_hills_survey as survey

X0, Y0 = survey.X0, survey.Y0  # the frame's zero, in the middle of the course; north is straight ahead
def at(e, n): return (round(e + 230000 - X0, 1), round(Y0 - 3990000 - n, 1))
FOUND = json.loads(survey.OUT.read_text()) if survey.OUT.exists() else dict(creek=[], decks=[])
dem = survey.ground
BASE = 205.802  # the ground at the frame's zero, above sea level

def pad(e, n, long, wide, turn):
    """A teeing ground the map lacks. `turn` is the compass bearing of its long side."""
    a = math.radians(turn); return [at(e + u * math.sin(a) + v * math.cos(a), n + u * math.cos(a) - v * math.sin(a)) for u, v in ((-long / 2, -wide / 2), (-long / 2, wide / 2), (long / 2, wide / 2), (long / 2, -wide / 2))]
PADS = [
    (4631, 5836, 8, 6, 340),  # 1st
    (4464, 6200, 9, 7, 270), (4436, 6202, 9, 7, 270), (4372, 6207, 8, 7, 270), (4350, 6207, 8, 7, 270),  # 2nd
    (4022, 6176, 8, 6, 105),  # 3rd
    (4445, 6157, 7, 6, 160), (4452, 6138, 8, 6, 160), (4458, 6122, 8, 6, 160), (4473, 6085, 8, 6, 160),  # 4th
    (4437, 5915, 8, 6, 315), (4424, 5921, 8, 6, 315),  # 5th
    (4070, 6293, 9, 7, 100), (4094, 6289, 9, 7, 100), (4113, 6289, 7, 7, 100), (4131, 6289, 7, 7, 100),  # 7th
    (4461, 6312, 8, 6, 135), (4475, 6299, 8, 6, 135), (4492, 6279, 9, 8, 135),  # 8th
    (4567, 6160, 8, 7, 160), (4575, 6151, 7, 7, 160), (4581, 6138, 7, 7, 160), (4587, 6128, 7, 6, 160), (4600, 6098, 7, 6, 160),  # 9th
    (4801, 5986, 9, 7, 340), (4801, 6006, 9, 7, 340), (4783, 6043, 7, 6, 340), (4773, 6090, 7, 6, 340),  # 13th
    (4560, 6498.3, 17, 7, 95), (4585, 6498.6, 15, 7, 95), (4605.8, 6498.1, 16, 7, 95), (4633, 6496.2, 8, 8, 95), (4659, 6493.5, 7, 6, 95),  # 14th
    (4817, 6484, 9, 6, 160), (4822, 6466, 8, 6, 160), (4832, 6440, 8, 6, 155), (4847, 6390, 8, 6, 155),  # 15th
    (5010, 6111, 10, 7, 312),  # 16th
    (4574, 6239, 9, 8, 140), (4616, 6209, 10, 7, 140), (4645, 6149, 7, 6, 150), (4661, 6121, 7, 6, 150)]  # 18th

PROPERTY = None
def _open():
    """Where nothing can stand: everything mown, raked or teed from. The trees were surveyed before the fairways were widened."""
    global PROPERTY
    frame = lambda p: shapely.transform(p, lambda a: a * (1, -1) + (230000 - X0, Y0 - 3990000)); PROPERTY = frame(shapely.union_all(survey.turf('golf_course')))
    own = shapely.union_all([frame(p).buffer(room) for kinds, room in ((('green',), 5), (('bunker',), 3), (('tee',), 2.5), (('fairway', 'driving_range'), 1.5)) for p in survey.turf(*kinds)] + [shapely.Polygon(pad(*p)).buffer(2.5) for p in PADS] + [shapely.Polygon([at(*q) for q in r['outline']]).buffer(1) for r in FOUND['creek']])
    shapely.prepare(own); shapely.prepare(PROPERTY); return own
OPEN = None
THINNED = shapely.Polygon([at(*p) for p in ((4690, 6420), (4760, 6400), (4930, 6200), (4900, 6170), (4760, 6250), (4700, 6340))])  # between the 13th and 16th, where hundreds of trees came out
def species(x, z, height, radius, solid):
    """Oaks, elms and pecans, bare when the survey was flown, and pines where a crown stopped the lidar even so."""
    global OPEN
    if OPEN is None: OPEN = _open()
    p = shapely.Point(x, z); far = PROPERTY.distance(p)
    if OPEN.contains(p) or radius < 1.5 and (far > 40 or height > 9): return None
    if far > 40 and (height < 5 or (int(x * 7) + int(z * 3)) % (3 if far > 140 else 2)): return None
    if THINNED.contains(p) and (int(x * 7) + int(z * 3)) % 3: return None
    if solid <= .6: return 3 if height > 15 else 0
    return 1 if height < 8 and radius < 2.6 else 2 if radius < 5.2 else 3 if height > 15 else 0


COURSE = dict(
    name='Southern Hills', place='Tulsa, Oklahoma',
    blurb='Maxwell’s rolling greens and winding creeks beneath the pink clubhouse, with downtown Tulsa on the horizon.',
    order=9, opening=18, epsg=26915, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-840, 805, -495, 500), cell=1.25,
    dem=[], ept=['https://usgs-lidar-public.s3.amazonaws.com/USGS_LPC_OK_Woodward_UTM15_B6_2016_LAS_2019/'], lots=True, min_tree=3, max_tree=27, lone_echoes=1.2, level_tees=True,
    species=[['elm-a', 'elm-b', 'elm-a'], ['juniper-b', 'pine-b'], ['pine-a', 'pine-b'], ['hardwood-a', 'hardwood-b', 'elm-a']], treeSets=['trees', 'trees-juniper', 'trees-georgia'],
    look=dict(region='woods', sand='#ece4d3', flag='#f4f4ee', stick='#e9e5d8', native=False, reeds=False, birds=True, farTrees=['elm-a', 'elm-b']),
    teeNames=['Championship', 'Blue', 'Green', 'Gold', 'White'], stimp=11, windFrom=195,
    # The clubhouse, the clock tower and the shelter are drawn by src/courses/southern-hills.ts; the club's other buildings share its colours.
    paint={at(4723, 5730): dict(hidden=True), at(4464, 5831): dict(hidden=True), at(4682, 5779): dict(hidden=True),
           **{at(e, n): dict(wall='#dcc3b4', roofColour='#383b42', trim='#f1e9dd', **extra) for e, n, extra in ((4600, 5795, dict(kind='clubhouse')), (4948, 5638, {}), (4858, 5613, {}), (4738, 5636, {}), (4871, 5778, {}))}},
    paths_in=True, water_classes=('reservoir', 'pond', 'water'),
    drop=dict(fairway=[at(4560, 6498), at(4585, 6498.5), at(4606, 6498), at(4633, 6496), at(4659, 6493.5)]),
    add=dict(tee=[pad(*p) for p in PADS], water=[[at(*p) for p in r['outline']] for r in FOUND['creek']] + [[at(*p) for p in ((4564, 5629), (4557, 5657), (4576, 5697), (4593, 5714), (4621, 5697), (4643, 5679), (4651, 5664), (4650, 5643), (4614, 5617))]]),
    decks=[dict(line=[at(*p) for p in d['line']], width=d['width'], top=[round(t - BASE, 2) for t in d['top']], thick=.35, kind=d['kind'], **(dict(rail=.5) if d['kind'] == 'cart' else {})) for d in FOUND['decks']],
    practice=dict(range=dict(tee=at(4424, 5814), toward=at(4190, 5940), width=34, greens=[at(4352, 5876), at(4351, 5831), at(4300, 5877), at(4292, 5909), at(4273, 5945), at(4229, 5886), at(4215, 5929)]),
                  putting=[at(4498, 5794)], chipping=[at(4079, 6026), at(4124, 5994)]),
    credits='Elevation and trees: USGS 3DEP (2016-17), brought up to the restoration by hand. Course outlines, creeks, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars, stroke indexes and yardages are from the club's scorecard as listed by GolfPass. The 7th gives the yardage of the 2022 PGA Championship
# (489) for its back tee, which is the one on the map; the card says 443.
def hole(par, index, card, green, tees, *line): return dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line])
HOLES = [
    hole(4, 7, (472, 451, 422, 422, 384), (4491, 6157), ((4653, 5770), (4650, 5779), (4643, 5804), (4647, 5804), (4631, 5836)), (4590, 5960)),
    hole(4, 1, (500, 440, 409, 335, 306), (4070, 6197), ((4514, 6196), (4464, 6200), (4436, 6202), (4372, 6207), (4350, 6207)), (4310, 6200)),
    hole(4, 11, (444, 406, 377, 339, 279), (4421, 6108), ((4022, 6176), (4064, 6163), (4089, 6153), (4119, 6144), (4133, 6141)), (4230, 6110)),
    hole(4, 15, (377, 356, 330, 314, 265), (4549, 5853), ((4440, 6171), (4445, 6157), (4452, 6138), (4458, 6122), (4473, 6085)), (4510, 5990)),
    hole(5, 5, (656, 600, 562, 468, 435), (4044, 6120), ((4535, 5811), (4496, 5848), (4489, 5881), (4437, 5915), (4424, 5921)), (4335, 6005), (4180, 6075)),
    hole(3, 17, (226, 170, 138, 113, 113), (4028, 6302), ((3986, 6117), (3994, 6156), (3998, 6176), (4004, 6203), (4004, 6207))),
    hole(4, 3, (489, 424, 388, 366, 349), (4448, 6277), ((4014, 6319), (4070, 6293), (4094, 6289), (4113, 6289), (4131, 6289)), (4270, 6268)),
    hole(3, 13, (220, 200, 180, 150, 121), (4593, 6183), ((4434, 6339), (4461, 6312), (4475, 6299), (4491, 6280), (4494, 6277))),
    hole(4, 9, (395, 367, 347, 324, 295), (4678, 5837), ((4567, 6160), (4575, 6151), (4581, 6138), (4587, 6128), (4600, 6098)), (4650, 5985)),
    hole(4, 12, (406, 374, 350, 332, 254), (5021, 5863), ((4703, 5790), (4716, 5795), (4730, 5801), (4744, 5808), (4748, 5810)), (4870, 5905)),
    hole(3, 18, (173, 150, 150, 128, 107), (5180, 5884), ((5034, 5833), (5051, 5839), (5055, 5841), (5069, 5848), (5083, 5854))),
    hole(4, 4, (461, 436, 415, 391, 358), (4816, 5937), ((5202, 5930), (5179, 5932), (5171, 5934), (5146, 5944), (5107, 5957)), (4965, 6000)),
    hole(5, 8, (632, 529, 495, 463, 413), (4614, 6426), ((4816, 5893), (4801, 5986), (4801, 6006), (4783, 6043), (4773, 6090)), (4800, 6040), (4710, 6285)),
    hole(3, 16, (230, 192, 171, 146, 122), (4766, 6483), ((4560, 6498), (4585, 6498.5), (4606, 6498), (4633, 6496), (4659, 6493.5))),
    hole(4, 6, (417, 388, 371, 339, 280), (4994, 6181), ((4810, 6502), (4817, 6484), (4822, 6466), (4832, 6440), (4847, 6390)), (4885, 6300)),
    hole(5, 14, (567, 522, 485, 447, 424), (4651, 6457), ((5010, 6111), (4978, 6138), (4963, 6152), (4937, 6170), (4933, 6174)), (4840, 6260)),
    hole(4, 10, (371, 336, 315, 287, 262), (4657, 6191), ((4535, 6493), (4545, 6467), (4553, 6451), (4560, 6438), (4560.5, 6436)), (4615, 6290)),
    hole(4, 2, (491, 423, 401, 379, 332), (4718, 5837), ((4574, 6239), (4614, 6211), (4618, 6207), (4645, 6149), (4661, 6121)), (4712, 6040), (4740, 5950)),
]
