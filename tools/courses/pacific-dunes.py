"""Tom Doak's Pacific Dunes, Oregon (2001). Eighteen holes and the real resort
practice ground. Tees and greens are mapped from OSM; missing forward tee pads
are inferred at their published scorecard lengths. See pacific-dunes.md.
"""
import json, sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import numpy as np
import shapely
from scipy import ndimage as nd
import bandon_resort_survey as elevation
import pacific_dunes_vegetation as survey
dem,cloud,around,plant=elevation.dem,elevation.cloud,elevation.around,survey.plant

DATA=json.loads((HERE/'pacific-dunes-map.json').read_text())
HOLES=DATA['holes']
SAND=json.loads((HERE/'pacific-dunes-sand.json').read_text())
DATA['add']['waste'] += SAND
if SAND: DATA['add']['beach'] += SAND[:1]

_home=shapely.Polygon(DATA['bounds'])
_dark=None

def species(x,z,height,radius,solid):
    # Low wind-shaped shore pines and cypress, with taller evergreens inland.
    # The aerial removes crowns since cleared and uncertain high returns on
    # open fairways; trees in distant dense woodland are thinned for rendering.
    global _dark
    if _dark is None: _dark=nd.binary_dilation(survey.cover()[1],iterations=3)
    e,n=x+survey.X0,survey.Y0-z
    i,j=int(survey.N-n),int(e-survey.W)
    if height<3.8 or radius<1 or not (0<=i<survey.SHAPE[0] and 0<=j<survey.SHAPE[1] and _dark[i,j]): return None
    away=_home.distance(shapely.Point(x,z))
    if away>20 and np.random.default_rng(int(abs(x)*7919+abs(z)*104729)).random()>(.65 if away<100 else .35):return None
    return 0 if height<9.5 or e<386720 else 1

COURSE=dict(felled=[(8.5, 640.5)],
    name='Pacific Dunes',place='Bandon, Oregon',
    blurb='Tom Doak’s coastal links: rolling duneland, natural sand blowouts and four back-nine par threes, with the Pacific just beyond the fescue.',
    order=18,grade_greens=True,opening=4,epsg=26910,
    origin=(386900,4784000),toward=(386900,4784001),
    extent=(-1150,1000,-850,900),cell=1.7,rings=120,sea=elevation.SEA,
    level_tees=True,min_tree=3.8,max_tree=34,roof_tint=False,lots=True,
    aerial=survey.AERIAL,
    path_kind='dirt',clear_paths=True,
    bounds=DATA['bounds'],add=DATA['add'],practice=DATA['practice'],
    species=[['cypress-c', 'pine-b'], ['pine-a', 'pine-b', 'pine-a', 'monterey-b']],
    treeSets=['trees','trees-cypress'],
    look=dict(region='dunes',fescue=True, tint=dict(mown=[.8, .97, .78], rough=[.95, .98, .95]), leaf=[.66, .72, .66],surf=(-657,900,-398,-850),sand='#dfd0b4',native=False,reeds=False,birds=True,
              farTrees=['pine-a', 'pine-b', 'monterey-b']),
    teeNames=['Black','Green','Gold','Orange','Royal Blue'],windFrom=340,stimp=10,
    credits='Elevation and surface heights: Oregon DOGAMI lidar mosaics (2020/2009). Aerial: USGS Bullards 2024. Course outlines and route ways: © OpenStreetMap contributors (ODbL). Scorecard and layout reference: Bandon Dunes Golf Resort. Horizon: Terrain Tiles, AWS.',
)
