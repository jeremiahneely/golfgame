"""The New Course, St Andrews Links. Old Tom Morris's 1895 out-and-back links.

OS National Grid frame: increasing x points east; decreasing z points north.
Map outlines and routing come from the OSM extract, with tee placement tied
to the Links Trust's public Black, Blue and Green scorecard. See the notes
for the shared green, two corrected tee outlines and source uncertainty.
"""
import json,sys
import shapely
from pathlib import Path

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import st_andrews_resort_survey as terrain

X0,Y0=350000,717300
MAP=json.loads((HERE/'st-andrews-new-map.json').read_text())
survey=terrain.Survey((348925,716930,350555,719700))
dem,cloud,around=survey.dem,survey.cloud,survey.around
def frame(e,n): return (round(e-X0,2),round(Y0-n,2))
def plant(turf,built,hard,edge): return survey.plant(turf,built,hard,edge,frame)
def species(x,z,height,radius,solid):
    # Wind-exposed links have only a few substantial trees, mainly at the
    # south end near the clubhouse and around the Academy. Low gorse is not
    # a tree: the survey's measured thickets are placed by plant().
    return 0 if height>4.2 and radius>1.35 else None

# Clip the connected survey-water shapes to the detailed terrain; water
# beyond this rectangle is drawn by the horizon renderer.
sea=[]
window=shapely.box(-1059.99,-2379.99,539.99,344.99)
for ring in survey.sea_polygons(frame):
    geom=shapely.Polygon(ring).buffer(0).intersection(window)
    for p in getattr(geom,'geoms',[geom]):
        if p.geom_type=='Polygon' and p.area>1:
            sea.append(list(p.exterior.coords)[:-1])

HOLES=MAP['holes']
# Historical New Course flag colours: blue out, yellow in (Evalu18).
for i,h in enumerate(HOLES): h['flag']='#315ca0' if i<9 else '#efc742'
COURSE=dict(
    name='New Course',place='St Andrews, Scotland',order=7.1,opening=9,
    blurb='Old Tom Morris’s 1895 links: north through rolling fescue and deep pot bunkers to the Eden Estuary, then home beside the dunes and the town of St Andrews.',
    epsg=27700,origin=(X0,Y0),toward=(X0,Y0+100),
    extent=(-1060,540,-2380,345),cell=1.35,rings=150,
    sea=terrain.SEA,strict=True,min_tree=4.2,lots=True,path_kind='dirt',clear_paths=True,
    join_water=5,water_classes=('river','stream','pond','lake'),bounds=MAP['bounds'],
    species=[['elm-a','elm-b']],treeSets=['trees'],
    look=dict(region='links',sand='#d9caa6',reeds=False,birds=True,
              farTrees=['elm-a','elm-b'],revetted=True),
    teeNames=['Black','Blue','Green'],stimp=10,windFrom=245,
    add={**MAP['add'],'sea':sea},practice=MAP['practice'],
    paint={(117.07,-24.56):dict(wall='#b9ad94',roofColour='#54645e')},
    # The white aiming post on the blind tenth, at the measured dune crest.
    buildings=[dict(outline=[(-682.37,-1939.87),(-682.23,-1939.87),(-682.23,-1939.73),(-682.37,-1939.73)],above=1.55,kind='wall',hidden=True)],
    credits='Elevation, gorse and roofs: © Crown copyright Scottish Government and Fugro, open Scottish lidar survey, Open Government Licence v3.0. Course outlines and routes: © OpenStreetMap contributors (ODbL). Scorecard: St Andrews Links Trust. Horizon: Terrain Tiles, AWS.',
)
