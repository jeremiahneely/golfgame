"""Jubilee Course, St Andrews Links (1897; championship redesign 1988).

The mapped double green (4/14) is retained, together with the raised tees
around the Eden Estuary and the real sand of West Sands. See the companion
map and notes for source and marker precision.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import st_andrews_resort_survey as terrain

M = json.loads((HERE / 'st-andrews-jubilee-map.json').read_text())
X0, Y0 = 350150., 717350.
def frame(e, n): return (e-X0, Y0-n)

survey = terrain.Survey((348600, 716600, 351200, 719900))
dem, cloud, around = survey.dem, survey.cloud, survey.around

def plant(turf, built, hard, edge):
    return survey.plant(turf, built, hard, edge, frame)

def species(x, z, height, radius, solid):
    # The Jubilee is deliberately exposed: tall trees belong to the outer town,
    # not the long coastal dunes. The shorter survey returns are gorse.
    return 0 if height >= 4 and radius >= 1.25 else None

HOLES = M['holes']

COURSE = dict(
    name='Jubilee Course', place='St Andrews, Scotland', order=7.2, opening=8,
    blurb='Raised tees above the Eden Estuary, deep revetted bunkers and gorse-lined fairways, between the New Course and West Sands.',
    epsg=27700, origin=(X0,Y0), toward=(X0,Y0+1),
    extent=(-1350, 750, -2430, 550), cell=1.4, rings=150, sea=terrain.SEA,
    min_tree=4, max_tree=28, lots=True, path_kind='dirt', level_tees=True, clear_paths=True,
    bounds=M['bounds'], practice=M['practice'], add={**M['add'], 'sea':survey.sea_polygons(frame)},
    species=[['elm-a','elm-b']], treeSets=['trees'],
    look=dict(region='links', sand='#d9caa6', fescue=True, reeds=False, birds=True, farTrees=['elm-a','elm-b'], revetted=True),
    teeNames=['Black','Blue','Green'], stimp=10, windFrom=245,
    water_classes=('pond','lake','reservoir'),
    paint={frame(350114,717322):dict(wall='#cfc1a5',roofColour='#5e666c')}, # Links Clubhouse: sandstone and slate
    credits='Elevation, canopy and roof heights: © Crown copyright Scottish Government and Fugro, Open Government Licence v3.0, phase 5 2020–21 lidar. Golf routes, greens, fairways, teeing grounds, bunkers, beach, paths and buildings: © OpenStreetMap contributors (ODbL). Card: St Andrews Links and the R&A. Horizon: Terrain Tiles, AWS.',
)
