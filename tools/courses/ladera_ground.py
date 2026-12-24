"""What Ladera's two courses share: the ground, the practice area, the clubhouse and the Executive Nine's outlines.

The map has the 18 but nothing of the Executive Nine, which lies inside its loop. ladera-outlines.json holds what was traced for it
from the 2023 aerial photograph (greens, by colour) and the 2018 lidar (mown grass is bright, dirt and the walking tracks are dark):
greens and fairways, then a teeing ground for each tee as (x, z) and the point it faces. `pads18` are the tees of the 18 that the
map lacks. `short_fairways` belong to the 2nd, 4th, 5th, 6th and 7th. `grass` is all
the watered ground the lidar shows, where the photograph is not plain sand: brown rough would otherwise pass for desert. Each pad sits on the flattest grass near its card yardage. The tracks between holes give the order of play.
A golfer who plays the Executive Nine often confirmed the order, drew those five fairways, and says its four mapped bunkers are gone.
"""
import json, math
from pathlib import Path

TRACED = json.loads(Path(__file__).with_name('ladera-outlines.json').read_text())
PUTTING, CHIPPING = (375, -107), (296, -136.6)


def pad(x, z, to_x, to_z, length=9, width=7):
    """A teeing ground round (x, z), square to a shot at (to_x, to_z)."""
    a = math.atan2(to_z - z, to_x - x); c, s = math.cos(a), math.sin(a)
    return [(x + u * length / 2 * c - v * width / 2 * s, z + u * length / 2 * s + v * width / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


RANGE_TEE = [(285, -100), (380, -75), (376, -53), (279, -78)]
# Bunkers of the Executive Nine that are on the map and in the photograph, but have been taken out.
GONE = [(219.6, 215.8), (-123.6, 469.6), (70.4, 236.4), (81.3, 262.8)]
# The range as mapped, up to its tee.
RANGE = [(273, -76), (155.6, 141.8), (252.9, 168.8), (285.6, 171.7), (304.8, 162.8), (309.2, 124), (349.7, -13.8), (374.1, -48)]

ADD = dict(tee=[RANGE_TEE] + [pad(*p) for p in TRACED['tees']], fairway=[RANGE] + TRACED['fairways'] + TRACED['short_fairways'],
           green=TRACED['greens'] + [TRACED['chipping']])
ADD['grass'] = TRACED['grass'] + [[(x + 6 * math.cos(a), z + 6 * math.sin(a)) for a in (i * math.pi / 6 for i in range(12))] for x, z in GONE]

# The clubhouse is salmon stucco with flat parapets, from the city's own photograph of it across the pond.
STUCCO = dict(kind='clubhouse', roof='flat', wall='#d99c8a', trim='#6f4238', roofColour='#6c6a66')
CANOPY = dict(kind='shed', roof='flat', eaves=3.3, ridge=3.3, wall='#4a4d50', trim='#3a3c3e', roofColour='#2b3340')  # solar panels over the car park

SHARED = dict(
    place='Ladera Golf Course, Albuquerque',
    epsg=26913, origin=(343800.0, 3887700.0), toward=(343800.0, 3887800.0),  # UTM zone 13N; north up, so x is east and z is south
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x34y389_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    sentinel='13/S/CU', aerial='NM_Albuquerque_West_20230714',
    lots=True, level_tees=True, clear_paths=True,
    look=dict(stars=3, flag='#c4202b'), drop=dict(bunker=GONE),
    paint={(373.6, -206.3): STUCCO, (386.6, -163.5): STUCCO, (425.9, -227.8): CANOPY, (432.8, -208.9): CANOPY, (440.5, -190.9): CANOPY},
    # The taller entrance block between the two wings.
    buildings=[dict(outline=[(366, -168), (369, -179), (381, -176), (378, -165)], base=1.82, eaves=5.6, ridge=5.6, **STUCCO)],
    practice=dict(range=dict(tee=(329, -76), toward=(243, 160), width=66, flags=[(75, -10), (100, 14), (150, -18), (200, 12), (240, -6)]),
                  putting=[PUTTING], chipping=[CHIPPING]),
)
