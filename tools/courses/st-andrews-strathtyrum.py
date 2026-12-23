"""Strathtyrum Course, St Andrews Links (1993, Donald Steel).

Scottish National Grid survey and OpenStreetMap provide the terrain and layout;
the first and seventeenth, second and fifth, and fourth and eleventh share greens.
See st-andrews-strathtyrum.md for sources and uncertainty.
"""
import json,sys,math
from pathlib import Path

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import st_andrews_resort_survey as terrain

MAP=json.loads((HERE/'st-andrews-strathtyrum-map.json').read_text())
X0,Y0=349500.,717750.
# West along the course is forwards; east-west terrain coordinates remain undistorted.
def frame(e,n):
    return (n-Y0,e-X0)
EXTENT=(-550,1000,-1600,850)
survey=terrain.Survey((347895,717195,350355,718755))
dem,cloud,around=survey.dem,survey.cloud,survey.around

def plant(turf,built,hard,edge):
    return survey.plant(turf,built,hard,edge,frame)

def species(x,z,height,radius,solid):
    # The Strath is inland of the coastal dunes: mature broadleaves and occasional
    # conifers frame the access road and estate; low links gorse stays in plant().
    if height<4 or radius<1.35:
        return None
    return 1 if height>15 and radius<height*.24 else 0

def stonewalls(lines):
    # Low Scottish rubble walls along the old approach road and near the clubhouse.
    for line in lines:
        for a,b in zip(line,line[1:]):
            length=math.dist(a,b)
            if length<.1: continue
            dx,dz=(b[1]-a[1])*.32/length,(a[0]-b[0])*.32/length
            yield dict(outline=[(a[0]+dx,a[1]+dz),(b[0]+dx,b[1]+dz),(b[0]-dx,b[1]-dz),(a[0]-dx,a[1]-dz)],above=.95,kind='wall',wall='#a8a397',roofColour='#979084')

_add={**MAP['add'],'sea':survey.sea_polygons(frame)}
HOLES=MAP['holes']
COURSE=dict(
    name='Strathtyrum Course', place='St Andrews, Scotland', order=7.4, opening=1,
    blurb='A friendly inland links of gently rolling turf, large shared greens, deep revetted pots and flowering gorse, with views of the Eden estuary and Fife countryside.',
    epsg=27700,origin=(X0,Y0),toward=(X0-1,Y0),extent=EXTENT,cell=1.75,rings=150,
    sea=terrain.SEA,strict=True,level_tees=False,min_tree=4,lots=True,path_kind='dirt',roof_tint=False,
    bounds=MAP['bounds'],drop=MAP['drop'],add=_add,practice=MAP['practice'],
    buildings=list(stonewalls(MAP['walls'])),
    paint={frame(349573.8,717779.3):dict(wall='#d4c7ad',roofColour='#555b60',trim='#703e31'),frame(349510,717723):dict(wall='#d4c7ad',roofColour='#555b60',trim='#703e31')},
    water_classes=('pond','lake','reservoir','river'),
    species=[['elm-a','elm-b'],['pine-a']],treeSets=['trees'],
    look=dict(region='links',sand='#d9caa6',reeds=False,birds=True,farTrees=['elm-a','elm-b','pine-a'],revetted=True),
    teeNames=['Black','Blue','Green'],stimp=9.5,windFrom=245,
    credits='Elevation and vegetation: © Crown copyright Scottish Government (Open Government Licence v3.0). Course outlines, paths and buildings: © OpenStreetMap contributors (ODbL). Horizon: Terrain Tiles, AWS.',
)
