"""Wichita's Arthur B. Sim Golf Course: public parkland along the Arkansas River.
Actual route, tee pads and surveyed topographic relief; see arthur-b-sim.md.
"""
import os,sys,json
from pathlib import Path
import numpy as np,shapely
from pyproj import Transformer
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import arthur_b_sim_survey as survey
M=json.loads((HERE/'arthur-b-sim-map.json').read_text())
X0,Y0=M['frame']; ROWS=M['rows']; HOLES=M['holes']
LL=Transformer.from_crs(32614,4326,always_xy=True)
def poly(r):return shapely.Polygon(r['points']).buffer(0)
def geom(r):return shapely.LineString(r['points']) if r['kind']=='path' else poly(r)
def wkb(r):
 return shapely.to_wkb(shapely.transform(geom(r),lambda p:np.column_stack(LL.transform(X0+p[:,0],Y0-p[:,1]))))
cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'arthur-b-sim'
cache.mkdir(exist_ok=True,parents=True)
def seed(name,rows):np.save(cache/f'{name}.npy',np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[dict(geometry=wkb(r),**{'class':r['kind']},source_tags=list(r['tags'].items())) for r in ROWS if r['kind'] in ('green','fairway','tee','bunker','driving_range') ])
# Actual floodplain riverbank and visible shallow sandbars. Treatment ponds to the east remain outside play.
seed('water',[dict(geometry=wkb(r),**{'class':r['tags'].get('water','pond')},source_tags=list(r['tags'].items())) for r in ROWS if r['kind']=='water'])
club=shapely.Polygon(M['club'])
def num(t):
 try:return float(t)
 except:return None
seed('houses',[dict(geometry=wkb(r),height=num(r['tags'].get('height')),num_floors=num(r['tags'].get('building:levels'))) for r in ROWS if r['kind']=='building' and not poly(r).intersects(club.buffer(2))])
seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=None,subtype='road',road_flags=[]) for r in ROWS if r['kind']=='path'])
seed('lots',[dict(geometry=wkb(r),**{'class':'parking'},source_tags=[]) for r in ROWS if r['kind']=='parking'])
# Pre-cache NAIP pixels in exact UTM alignment; fetch_course's shared terrain
# material uses their greenness and roof hue, never copying pixels into the assets.
if not (cache/'photo.npy').exists():np.save(cache/'photo.npy',survey.photo())
dem,cloud,around=survey.dem,survey.cloud,survey.around
bounds=next(r['points'] for r in ROWS if r['kind']=='bounds')
property_=shapely.Polygon(bounds)
no_trees=shapely.union_all([poly(r).buffer(2.0 if r['kind']=='fairway' else 1.7) for r in ROWS if r['kind'] in ('tee','green','fairway','bunker','water','parking')]+[club.buffer(2)])
shapely.prepare(no_trees)
# Short tee launch corridors prevent a surveyed crown proxy being planted in
# a mown line of play. Keep the natural elm/cottonwood flanks, especially the
# fourth's genuine large elm just left of the landing area.
corridors=[]
for h in HOLES:
 target=h['line'][0] if h['line'] else h['green']
 for t in h['tees']:
  a=np.array(t);f=np.array(target)-a; l=np.linalg.norm(f)
  corridors.append(shapely.LineString([a,a+f/l*min(43,l)]))
gate=shapely.union_all(corridors);shapely.prepare(gate)
def species(x,z,h,r,solid):
 p=shapely.Point(x,z)
 if no_trees.contains(p) or h<3.0 or r<1.2:return None
 if gate.distance(p)<min(5,r)+1.5:return None
 far=property_.distance(p)
 if far>120 and (int(x*7)+int(z*3))%3:return None
 if far>60 and h<4:return None
 # Native floodplain cottonwoods and elms dominate; occasional redcedar.
 if 236<x<260 and 409<z<438:return 0
 if h>16 and r>3:return 2
 if h<8 and r/h<.31 and solid>.6:return 1
 return 0
COURSE=dict(name='Arthur B. Sim', place='Wichita, Kansas',order=27,opening=4,
 blurb='A classic city parkland course with huge elms and cottonwoods, the Arkansas River bend and the Museum District at its doorstep.',
 epsg=32614,origin=(X0,Y0),toward=(X0,Y0+1),extent=survey.EXTENT,cell=1.25,
 aerial='USGS_NAIP_Kansas',roof_tint=True,bounds=bounds,practice=M['practice'],
 add=dict(waste=[r['points'] for r in ROWS if r['kind']=='waste']),
 water_classes=('river','pond','lake','wastewater'),level_ponds=True,clear_paths=True,lots=True,strict=False,level_tees=False,
 # The clubhouse's walls and hipped roof are read from the lidar. The shelters are drawn in src/courses/arthur-b-sim.ts: see the notes in arthur-b-sim.md.
 buildings=[dict(outline=[(709,884),(738.8,884),(738.8,900.5),(709,900.5)],base=-1.01,eaves=3.0,ridge=6.4,roof='hip',kind='clubhouse',wall='#a38d78',roofColour='#706554',trim='#ece4d2')]
  +[dict(outline=o,base=b,eaves=1.98,ridge=2.86,roof='hip',kind='shed',hidden=True) for o,b in (
   ([(595.49,381.81),(599.85,381.21),(600.11,383.09),(595.75,383.69)],1.77),([(443.95,435.8),(443.95,440.2),(442.05,440.2),(442.05,435.8)],0),([(401.45,783.8),(401.45,788.2),(399.55,788.2),(399.55,783.8)],-.08))],
 species=[['elm-a','elm-b','hardwood-b','hardwood-a'],['juniper-a','juniper-b'],['cottonwood','cottonwood-broad','cottonwood-vase']],
 treeSets=['trees','trees-georgia','trees-juniper','trees-cottonwood'],
 min_tree=3,max_tree=34,look=dict(stars=2, region='woods',sand='#dfd0af',flag='#e1b227',stick='#f4efe3',birds=True,farTrees=['elm-a','elm-b','cottonwood']),teeNames=['Blue','White','Gold','Red'],stimp=9,windFrom=180,
 credits='Elevation: USGS 3DEP Kansas Statewide 2018 A18 1m DEM; canopy: KS_Statewide_B5_2018 lidar. Turf/roof/shoreline tracing: USGS NAIP imagery. Routing and footprint outlines: OpenStreetMap contributors (ODbL), 23 Dec 2026. Scorecard and design checked against City of Wichita official 2026 guide. Horizon: Terrain Tiles, AWS.')
