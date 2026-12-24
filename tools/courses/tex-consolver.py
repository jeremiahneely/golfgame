"""Tex Consolver Golf Course, Wichita. Bob Dunning 1970; municipal par 72.
See tex-consolver.md for survey provenance and course limitations.
"""
import json,os,sys
from pathlib import Path
from pyproj import Transformer
import numpy as np,shapely
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import tex_consolver_survey as survey
MAP=json.loads((HERE/'tex-consolver-map.json').read_text());ROWS=MAP['elements'];HOLES=MAP['holes'];X0,Y0=MAP['frame']
LL=Transformer.from_crs(26914,4326,always_xy=True)
def geom(r): return shapely.LineString(r['points']) if r['kind']=='path' else shapely.Polygon(r['points']).buffer(0)
def wkb(r):return shapely.to_wkb(shapely.transform(geom(r),lambda p: np.column_stack(LL.transform(X0+p[:,0],Y0-p[:,1]))))
cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'tex-consolver';cache.mkdir(exist_ok=True,parents=True)
def seed(name,rows):np.save(cache/f'{name}.npy',np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[dict(geometry=wkb(r),**{'class':r['kind']},source_tags=list(r['tags'].items())) for r in ROWS if r['kind'] in ('green','fairway','tee','bunker')])
seed('water',[dict(geometry=wkb(r),**{'class':'pond'},source_tags=list(r['tags'].items())) for r in ROWS if r['kind']=='water'])
# Clubhouse uses a real aerial/OSM footprint and measured roof surface; the
# known hospitality building gets its own entry in the game rather than a random house.
club=next(r for r in ROWS if r['tags'].get('golf')=='clubhouse')
seed('houses',[dict(geometry=wkb(r),height=None,num_floors=None) for r in ROWS if r['kind']=='building' and r is not club])
seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=None,subtype='road',road_flags=[]) for r in ROWS if r['kind']=='path'])
seed('lots',[])
if not (cache/'photo.npy').exists():np.save(cache/'photo.npy',survey.photo())
dem,cloud,around=survey.dem,survey.cloud,survey.around
property_=shapely.Polygon(MAP['bounds'])
no_tree=shapely.union_all([geom(r).buffer(1.65) for r in ROWS if r['kind'] in ('green','tee','fairway','bunker','water','building')]);shapely.prepare(no_tree)
r=MAP['practice']['range']; range_clear=shapely.LineString([r['tee'],r['toward']]).buffer(r['width']/2+1);shapely.prepare(range_clear)
# Keep tree crowns in the measured groves, along the lakes and Pawnee Prairie
# park edge. Open fairway and tee corridor, plus utility/roof exclusions,
# are checked against the registered 0.5m ortho.
def species(x,z,h,radius,solid):
 p=shapely.Point(x,z)
 if no_tree.contains(p) or range_clear.contains(p) or h<3.5 or radius<1.25:return None
 d=property_.distance(p)
 if d>90 and (int(x*3)+int(z*5))%3:return None
 # Tight cedar crowns, larger cottonwood/hackberry/elm canopies.
 if radius<1.75 and d>40:return None
 if h>17 and radius>3.2:return 2
 if h<9 and radius/h<.37:return 1
 return 0
# A walking route around the ponds; the survey retains actual bridges and pond edges.
# The marked practice landing strip has no fairways in OSM; it is a grass range,
# partly dry in the NAIP frame, not a fairway for scoring.
COURSE=dict(name='Tex Consolver',place='Wichita, Kansas',order=38,opening=9,
 blurb='Long Kansas prairie holes beside Pawnee Prairie Park, with windswept fairways, six water holes and a tree-lined back nine.',
 epsg=26914,origin=(X0,Y0),toward=(X0,Y0+1),extent=MAP['extent'],cell=1.25,
 bounds=MAP['bounds'],practice=MAP['practice'],aerial='USGS NAIP',roof_tint=True,
 water_classes=('pond',),clear_paths=True,level_tees=False,strict=False,
 # The surveyed clubhouse roof is broad and low. The traced footprint is real;
 # exterior colours and exact roof profile are approximations.
 buildings=[dict(outline=club['points'],base=5.47,eaves=3.3,ridge=7.0,roof='hip',kind='clubhouse',wall='#bdad98',roofColour='#797b79',trim='#59564e'),
  dict(outline=[(889.5,973),(895.5,973),(895.5,979),(889.5,979)],base=5.47,eaves=7.4,ridge=9.5,roof='hip',kind='shed',wall='#bdad98',roofColour='#797b79',trim='#59564e')],
 species=[['elm-a','elm-b','cottonwood'],['juniper-a','juniper-b'],['cottonwood','cottonwood-broad','cottonwood-vase']],
 treeSets=['trees','trees-juniper','trees-cottonwood'],min_tree=3.5,max_tree=30,
 look=dict(stars=2, region='prairie',sand='#dbd0b0',native=False,reeds=True,birds=True,farTrees=['elm-a','elm-b','cottonwood'],flag='#f3eee6',stick='#fff5dc'),
 teeNames=['Blue','White','Gold','Red'],stimp=9.5,windFrom=180,
 credits='Elevation: USGS 3DEP Kansas Statewide 2018 A18, sampled canopy: KS Statewide B5 2018 Entwine Point Tile data. NAIP aerial and OpenStreetMap contributors (ODbL, snapshot 23 Dec 2026). Yardage and pars checked against the City of Wichita scorecard. Horizon: Terrain Tiles, AWS. No photographs incorporated.')
