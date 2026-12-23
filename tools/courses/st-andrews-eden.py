"""The Eden Course at St Andrews: Harry Colt's historic estuary-side links.

The route, turf, hazard, green and property outlines come from OpenStreetMap.
Three sets of tees follow the published traditional club card; mapped tee pads
take precedence over nominal yardages where the actual pads differ. See
st-andrews-eden.md for the mapping corrections and source references.
"""
import json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import st_andrews_resort_survey as terrain

MAP = json.loads((HERE / 'st-andrews-eden-map.json').read_text())
X0,Y0 = 349575.,717800.
W,S,E,N = 347900,717150,350050,719100
survey = terrain.Survey((W,S,E,N))
dem,cloud,around = survey.dem,survey.cloud,survey.around
def frame(e,n): return (e-X0,Y0-n)
def plant(turf,built,hard,edge): return survey.plant(turf,built,hard,edge,frame)

def species(x,z,height,radius,solid):
    # An open links: mature trees stand away from the estuary, chiefly around
    # the Eden Clubhouse, range, road and inland margins.
    if height < 4.5 or radius < 1.3: return None
    return 0

HOLES=MAP['holes']
COURSE=dict(
    name='Eden Course',place='St Andrews, Scotland',order=7.3,opening=4,
    blurb="Harry Colt's 1914 links along the tidal Eden. Raised greens, deep pot bunkers, gorse and the estuary's huge skies.",
    epsg=27700,origin=(X0,Y0),toward=(X0,Y0+1),extent=(W-X0,E-X0,Y0-N,Y0-S),
    cell=2.1,rings=150,sea=terrain.SEA,min_tree=4.5,max_tree=24,lots=True,
    level_tees=True,path_kind='dirt',roof_tint=False,
    bounds=MAP['bounds'],grounds=MAP['grounds'],
    add={**MAP['add'],'sea':survey.sea_polygons(frame)},drop=MAP['drop'],practice=MAP['practice'],
    species=[['elm-a','elm-b']],treeSets=['trees'],
    look=dict(region='links',fescue=True,sand='#d9caa6',reeds=False,birds=True,farTrees=['elm-a','elm-b'],revetted=True),
    teeNames=['White','Yellow','Red'],stimp=10,windFrom=245,
    water_classes=('pond','lake'),
    paint={
        frame(349574,717779):dict(wall='#d3c7ad',roofColour='#687078'),
        frame(349622,717567):dict(wall='#c1b8a3',roofColour='#66696e'),
        frame(349601,717794):dict(wall='#c7b99e',roofColour='#63676c'),
    },
    credits='Elevation and cover: © Crown copyright Scottish Government and Fugro (2020–2021), Open Government Licence v3.0. Golf features and paths: © OpenStreetMap contributors (ODbL). Horizon: Terrain Tiles, AWS.',
)
