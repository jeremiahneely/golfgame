"""LaFortune Park, Tulsa: what its championship 18 (lafortune.py) and its lighted par 3 (lafortune-par3.py) share.

Points are metres east and south of UTM 15N (237200, 3997050), about the middle of the park; north is straight ahead.

OpenStreetMap has every green, tee, fairway and bunker of both courses but numbers none of them.
- Par 3: the club's own drawing of the course as rebuilt in 2018 (Heckenkemper Golf Course Design) numbers all eighteen. Laid over the map,
  its greens fall within a few metres of mapped ones, and its blue yardages fit the card.
- Championship 18: no numbered map was found. The order was worked out from the card's men's yardages (lafortuneparkgolf.com), and it agrees
  with the few main holes the par 3 drawing shows: 14, 15, 17 and 18.
The lidar is from the winter of 2016 to 2017, before the par 3 was rebuilt, so its newer greens carry the older ground's shapes.
The photograph in the 2022 USGS map also shows the par 3 as it was before.
No survey or drawing shows the floodlight poles: their places are estimates from the club's night photographs (tall poles, two or three lamps).
"""
import json
import math
from pathlib import Path

FOUND = json.loads(Path(__file__).with_name('lafortune-ground.json').read_text())
X0, Y0 = FOUND['origin']

# Cart bridges. The club's drawing of the par 3 shows the first two; the third, between the main 4th and 8th greens, is where the mapped path crosses the creek.
# Their timber, rails and gentle rise are guesses. Each end runs on to the bank, a couple of centimetres above it.
BRIDGES = [
    dict(line=[(-282.3, -193.6), (-277.65, -205.6), (-273, -217.6)], width=3.2, top=[-10.17, -10.1, -10.58], thick=.35, kind='wood', rail=1.0),
    dict(line=[(-32.6, -767.8), (-26.2, -761.5), (-19.8, -755.2)], width=3.2, top=[-7.79, -7.66, -7.99], thick=.35, kind='wood', rail=1.0),
]
MAIN_BRIDGE = dict(line=[(-4.2, 497.5), (-1.9, 492.05), (.4, 486.6)], width=3.2, top=[-2.17, -2.05, -2.19], thick=.35, kind='wood', rail=1.0)

SHARED = dict(
    place='LaFortune Park, Tulsa', epsg=26915, origin=(X0, Y0), toward=(X0, Y0 + 1),
    dem=['1m/Projects/OK_Woodward_UTM15_B6_2016/TIFF/USGS_one_meter_x23y400_OK_Woodward_UTM15_B6_2016'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/USGS_LPC_OK_Woodward_UTM15_B6_2016_LAS_2019/'],
    lots=True, level_tees=True, clear_paths=True, min_tree=3, max_tree=27, lone_echoes=1.2, stimp=9.5,
    species=[['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b']], treeSets=['trees'], windFrom=180,
    # Echoes of the old floodlights, and the trees that the club's drawing of the new par 3 no longer has.
    felled=[*(tuple(p) for p in FOUND['felled'] + FOUND['cleared']), (-228, -192.5)],
    # The last one is for the 3rd's forward tee, which the others leave dim.
    lights=[*(tuple(l) for l in FOUND['lamps']), (-284.0, -398.0, 22, -254.0, -445.0)],
)
LOOK = dict(stars=3, region='woods', sand='#e8dcc0', native=False, reeds=False, farTrees=['elm-a', 'elm-b'])

# The range faces south-east from the clubhouse; the putting greens are beside it and the short game area is north of it.
PRACTICE = dict(range=dict(tee=(-101, 44), toward=(130, 140), width=60, flags=[(75, -8), (100, 12), (150, -14), (200, 10), (240, -4)]),
                putting=[(-161, 42), (-142, 2)], chipping=[(-87, -95), (-43, -97)])
# The map's property line cuts across a few tees along Yale Avenue.
GROUNDS = [[(x + 14 * math.cos(a * math.pi / 6), z + 14 * math.sin(a * math.pi / 6)) for a in range(12)]
           for key in ('main', 'par3') for h in FOUND[key] for x, z in h['tees']]

CREDITS = ('Elevation and trees: USGS 3DEP. Cards and the par 3 layout: LaFortune Park Golf Course. Course outlines, paths and buildings: '
           '© OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.')


SHARED['grounds'] = GROUNDS


def holes(key):
    return [dict(h, green=tuple(h['green']), tees=[tuple(t) for t in h['tees']], line=[tuple(p) for p in h['line']], exact=True) for h in FOUND[key]]
