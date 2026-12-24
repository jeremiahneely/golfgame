"""Augusta National, Augusta, Georgia: the 18 holes of the main course.

tools/courses/augusta_survey.py prepares the trees, azaleas, creeks and landmarks. On a fresh machine run fetch_course.py once to
download the survey, then augusta_survey.py, then fetch_course.py again.
"""
import json
from pathlib import Path

# Footbridges, on their mapped spots. `n` is north of the origin and `dir` counter-clockwise from east. Rise, arches and kerbs are estimates.
# src/courses/augusta.ts draws them from the same numbers.
BRIDGES = [
    dict(name='Hogan', x=2.5, n=-692.5, length=24.7, width=3.4, dir=-82.7, rise=.85, kerb=.16),
    dict(name='Nelson', x=-98.5, n=-707.1, length=20, width=2.8, dir=-66.2, rise=.75, kerb=.5),
    dict(name='Sarazen', x=-259, n=-269.4, length=15.3, width=2.4, dir=144.4, rise=.28, kerb=.1),
    dict(name='13th, near', x=-238.5, n=-461.3, length=7, width=2.6, dir=35.8, rise=.35, kerb=.18),
    dict(name='13th, far', x=-274.8, n=-404.4, length=7.4, width=2.6, dir=57.9, rise=.35, kerb=.18),
]
# Tall tree crowns that the lidar files under buildings.
NOT_BUILDINGS = [(-210.7, -482.0), (-233.4, -459.0), (-348.1, -238.1), (374.3, 105.2), (68.2, 138.7), (241.0, 272.0), (402.7, 321.2), (-544.8, 396.4), (-553.0, 516.2), (-603.3, 547.7), (-562.8, 557.7), (459.1, 583.7), (462.3, 597.4), (2.5, 693.0), (-97.3, 709.6)]
_file = Path(__file__).with_name('augusta-survey.json')
_s = json.loads(_file.read_text()) if _file.exists() else dict(trees=[], creeks=[], creek_spots=[], buildings=[], gone=[], walks=[], decks=[])

COURSE = dict(
    name='Augusta National', place='Augusta, Georgia',
    blurb='Eighteen holes through tall pines and azaleas, with Amen Corner at the bottom of the hill.',
    order=5, opening=12, epsg=26917,                                               # UTM zone 17N, metres
    origin=(405000.0, 3707300.0), toward=(405000.0, 3707400.0), extent=(-650, 470, -765, 830),  # north to the end of the tournament range
    dem=['1m/Projects/GA_Statewide_2018_B18_DRRA/TIFF/USGS_1M_17_x40y371_GA_Statewide_2018_B18_DRRA',
         '1m/Projects/GA_Statewide_2018_B18_DRRA/TIFF/USGS_1M_17_x40y370_GA_Statewide_2018_B18_DRRA'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/GA_Statewide_B8_2018/'],
    add=dict(water=_s['creeks']),
    drop=dict(water=_s['creek_spots'], building=_s['gone'] + NOT_BUILDINGS, path=_s['walks']),
    buildings=_s['buildings'], decks=_s['decks'], trees=_s['trees'],   # every tree comes from the survey file; see species() below
    paths=[dict(line=[(452, -503), (440, -481), (382, -375), (324, -268)], width=5.6, kind='road')],   # Magnolia Lane
    # The tournament practice ground of 2010, which the map outlines in full.
    practice=dict(range=dict(tee=(243, -512), toward=(75, -643), width=60, greens=[(196, -541), (134, -567), (102, -619), (148, -633)]), putting=[(210, -455)], chipping=[(162, -490), (111, -518)]),
    teeNames=['Masters', 'Members'], stimp=12.5,
    # The survey (2018) is older than the back tees on 11, 13 and 15, so their pads are still slope in it. Tees stay where mapped.
    level_tees=True, tee_slide=0,
    species=[['loblolly-a', 'loblolly-b'], ['loblolly-c'], ['magnolia'], ['hardwood-a', 'hardwood-b'], ['live-oak'], ['dogwood'], ['azalea-pink'], ['azalea-magenta'], ['azalea-white']],
    treeSets=['trees-georgia'],
    look=dict(region='woods', sand='#f4f1ea', native=False, reeds=False, flag='#f2c81a', stick='#f0cf3a', stillWater=True, farTrees=['loblolly-a', 'loblolly-b', 'hardwood-a', 'loblolly-c']),
    credits='Elevation and trees: USGS 3DEP. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars and yardages are the 2026 card as published by PGA Tour; members' yardages and stroke indexes are listed by GolfPass.
# `line` is drawn by hand. `pad` holes keep the exact spot given, because one long tee serves both sets.
HOLES = [
    dict(name='Tea Olive', par=4, index=9, card=(445, 365), green=(-66, -383), tees=((256, -154), (203, -186)), line=((60, -290),)),
    dict(name='Pink Dogwood', par=5, index=1, card=(585, 515), green=(-70, 73), tees=((-131, -414), (-145, -358)), line=((-175, -215), (-140, -40))),
    dict(name='Flowering Peach', par=4, index=13, card=(350, 340), green=(-300, -78), tees=((-67, 131), (-67, 131)), line=((-215, 10),)),
    dict(name='Flowering Crab Apple', par=3, index=15, card=(240, 170), green=(-482, -96), tees=((-267, -112), (-325, -99)), line=[]),
    dict(name='Magnolia', par=4, index=5, card=(495, 400), green=(-437, 291), tees=((-534, -135), (-529, -52)), line=((-540, 60), (-490, 190))),
    dict(name='Juniper', par=3, index=17, card=(180, 165), green=(-380, 73), tees=((-424, 237), (-418, 222)), pad=True, line=[]),
    dict(name='Pampas', par=4, index=11, card=(450, 330), green=(-55, 169), tees=((-425, 10), (-324, 47)), line=((-240, 85),)),
    dict(name='Yellow Jasmine', par=5, index=3, card=(570, 480), green=(-86, -301), tees=((34, 196), (-15, 116)), line=((0, -60), (-55, -200))),
    dict(name='Carolina Cherry', par=4, index=7, card=(460, 395), green=(198, -139), tees=((-119, -385), (-75, -337)), line=((60, -240),)),
    dict(name='Camellia', par=4, index=6, card=(495, 450), green=(213, 331), tees=((285, -105), (258, -68)), line=((200, 100), (205, 200))),
    dict(name='White Dogwood', par=4, index=8, card=(520, 400), green=(48, 647), tees=((346, 272), (287, 362)), line=((180, 520),)),
    dict(name='Golden Bell', par=3, index=16, card=(155, 145), green=(-45, 720), tees=((24, 602), (31, 608)), line=[]),
    dict(name='Azalea', par=5, index=4, card=(545, 455), green=(-264, 434), tees=((-78, 800), (-77, 727)), line=((-52, 590), (-60, 535), (-105, 482))),
    dict(name='Chinese Fir', par=4, index=12, card=(440, 380), green=(128, 398), tees=((-264, 384), (-217, 397)), line=((-80, 410),)),
    dict(name='Firethorn', par=5, index=2, card=(550, 475), green=(-266, 233), tees=((207, 379), (146, 348)), line=((-20, 310),)),
    dict(name='Redbud', par=3, index=18, card=(170, 145), green=(-348, 157), tees=((-282.5, 301), (-296, 274)), pad=True, line=[]),
    dict(name='Nandina', par=4, index=14, card=(440, 370), green=(53, 249), tees=((-333, 127), (-269, 158)), line=((-110, 200),)),
    dict(name='Holly', par=4, index=10, card=(465, 385), green=(210, -93), tees=((98, 301), (101, 230)), line=((120, 40),)),
]


def species(x, z, h, r, solid):
    """The survey file already holds every tree, so the lidar search in fetch_course.py plants none."""
