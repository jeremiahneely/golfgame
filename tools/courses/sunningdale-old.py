"""Sunningdale Old, Willie Park Jr. (1901), refined by Harry Colt.
18 real heathland holes, 1 m survey, real fairway and tee outlines.
"""
import os,sys,json
from pathlib import Path
import numpy as np,shapely
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_origin
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
from sunningdale_old_survey import Survey
MAP=json.loads((HERE/'sunningdale-old-map.json').read_text());rows=MAP['elements'];X0,Y0=MAP['frame'];HOLES=MAP['holes'];survey=Survey();dem,around,cloud=survey.dem,survey.around,survey.cloud
LL=Transformer.from_crs(27700,4326,always_xy=True)
def poly(r):return shapely.Polygon(r['points']).buffer(0)
def geom(r):return shapely.LineString(r['points']) if r['kind']=='path' else poly(r)
def wkb(r):return shapely.to_wkb(shapely.transform(geom(r),lambda a:np.c_[LL.transform(X0+a[:,0],Y0-a[:,1])]))
cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'sunningdale-old';cache.mkdir(parents=True,exist_ok=True)
def seed(k,v):np.save(cache/f'{k}.npy',np.array(v or [None],dtype=object),allow_pickle=True)
seed('land',[dict(geometry=wkb(r),**{'class':r['kind']},source_tags=list(r['tags'].items())) for r in rows if r['kind'] in ('green','tee','fairway','bunker')]);seed('water',[dict(geometry=wkb(r),**{'class':'pond'},source_tags=list(r['tags'].items())) for r in rows if r['kind']=='water']);seed('houses',[dict(geometry=wkb(r),height=None,num_floors=None) for r in rows if r['kind']=='building']);seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=None,subtype='road',road_flags=[]) for r in rows if r['kind']=='path']);seed('lots',[dict(geometry=wkb(r),**{'class':'parking'},source_tags=list(r['tags'].items())) for r in rows if r['kind']=='parking'])
no_tree=shapely.union_all([poly(r).buffer(.8) for r in rows if r['kind'] in ('green','tee','bunker','water','fairway')]);shapely.prepare(no_tree)
bounds=shapely.Polygon(MAP['bounds']); near_play=no_tree.buffer(45);shapely.prepare(near_play)
def species(x,z,h,r,solid):
    if h<4 or r<1.0 or no_tree.contains(shapely.Point(x,z)):return None
    # Trees at the signature oak are represented once by the measured feature below.
    if (x-359.5)**2+(z+364.5)**2<12**2:return None
    # Adaptive stand density: complete treelines within 45m of golf surfaces;
    # sample distant woodland interior for visual and physics cost.
    if not near_play.contains(shapely.Point(round(x,1),round(z,1))) and (int(round(x,1)*3)+int(round(z,1)*5))%4:return None
    off=bounds.distance(shapely.Point(x,z))
    if off>125 and (int(x*3)+int(z*5))%5:return None
    if off>65 and (int(x*3)+int(z*5))%2:return None
    # The region's narrow Scots/Corsican pine crowns are high limbed; broader ones represent birch/oak.
    return 1 if h>8.5 and r/h<.25 else 0

def plant(turf,built,hard,edge):
    w,s,e,n=survey.BOX
    mask=rasterize([shapely.transform(poly(r),lambda p:np.c_[X0+p[:,0],Y0-p[:,1]]) for r in rows if r['kind'] in ('bunker','water')],survey.SHAPE,transform=from_origin(w,n,1,1),all_touched=True).astype(bool)
    return survey.plant(turf,built,hard,edge,mask)
# A grand 18th-green English oak is the actual specimen by the clubhouse, located from lidar.
# Its crown may extend across the path, but the trunk is north of the green.
COURSE=dict(name='Sunningdale Old',place='Sunningdale, England',order=44,opening=10,
    blurb='Willie Park Jr.’s historic heathland masterpiece, framed by Scots pine, purple heather, steep sandy bunkers and the famous clubhouse oak.',
    epsg=27700,origin=(X0,Y0),toward=(X0,Y0+1),extent=MAP['extent'],cell=1.7,rings=120,bounds=MAP['bounds'],practice=MAP['practice'],
    strict=False,path_kind='dirt',clear_paths=True,lots=True,water_classes=('pond',),level_tees=False,
    species=[['elm-a','elm-b','hardwood-b','hardwood-a'],['loblolly-a','loblolly-b','loblolly-c'],['live-oak']],treeSets=['trees','trees-georgia'],
    trees=[[359.5,-364.5,21.6,9.7,2,0.15]],min_tree=4,max_tree=32,
    paint={(330.2,-413.58):dict(kind='clubhouse',wall='#9e6549',roofColour='#754b3c',trim='#f0f0e6'),(-295.9,693.1):dict(kind='house',wall='#aa7251',roofColour='#735144',trim='#efe9d8')},
    look=dict(heather=True,region='woods',forest='pine',fescue=True,sand='#cfbb95',revetted=False,birds=True,farTrees=['loblolly-a','elm-b','hardwood-a']),
    teeNames=['White','Yellow','Red'],stimp=11,windFrom=245,
    credits='Elevation and canopy: © Environment Agency copyright and/or database right 2022. All rights reserved; Open Government Licence v3.0. Course map © OpenStreetMap contributors (ODbL); actual club-printed card. 2026 visitor guide and 2021 Senior Open public routing for reference. Horizon: Terrain Tiles, AWS.')
