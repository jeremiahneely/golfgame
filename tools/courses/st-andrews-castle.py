"""The Castle Course, St Andrews Links: cliff-top links by David McLay Kidd.

Named routes, measured golf outlines and the coastline from OpenStreetMap;
the 2025 Links Trust scorecard determines the four visitor tee sets. Pin
points on the double green and marker positions on each surveyed pad are
inferred, not live daily pins. See st-andrews-castle.md.
"""
import json, os, sys
from pathlib import Path
import numpy as np
import shapely
from pyproj import Transformer
from scipy import ndimage as nd
from rasterio.features import shapes, rasterize
from rasterio.transform import from_origin

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import st_andrews_resort_survey as terrain

MAP=json.loads((HERE/'st-andrews-castle-map.json').read_text())
X0,Y0=MAP['frame']
EXTENT=tuple(MAP['extent'])
BOX=(352100,714300,355000,716400)
W,S,E,N=BOX
SHAPE=(N-S,E-W)
AT=from_origin(W,N,1,1)
survey=terrain.Survey(BOX)
dem,cloud,around=survey.dem,survey.cloud,survey.around
HOLES=MAP['holes']
ROWS=MAP['elements']
LL=Transformer.from_crs(27700,4326,always_xy=True)
def frame(e,n): return (e-X0,Y0-n)
def poly(r): return shapely.Polygon(r['points']).buffer(0)
def wkb(r):
    g=shapely.LineString(r['points']) if r['kind']=='path' else poly(r)
    return shapely.to_wkb(shapely.transform(g,lambda xy:np.c_[LL.transform(X0+xy[:,0],Y0-xy[:,1])]))
def row(r,k):
    return dict(geometry=wkb(r),**{'class':k},source_tags=list(r['tags'].items()))
def number(v):
    try: return float(v.split()[0].strip("'m"))
    except (TypeError,AttributeError,ValueError): return None
def seed(name,rows):
    cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'st-andrews-castle'
    cache.mkdir(parents=True,exist_ok=True)
    np.save(cache/f'{name}.npy',np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[row(r,'golf_course' if r['kind']=='boundary' else r['kind']) for r in ROWS if r['kind'] in ('boundary','green','fairway','bunker','tee','rough','driving_range')])
seed('water',[row(r,r['tags'].get('water','pond')) for r in ROWS if r['kind']=='water'])
seed('houses',[dict(geometry=wkb(r),height=number(r['tags'].get('height')),num_floors=number(r['tags'].get('building:levels'))) for r in ROWS if r['kind']=='building'])
seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=r['tags'].get('service') or r['tags'].get('footway'),subtype='road',road_flags=[]) for r in ROWS if r['kind']=='path'])
seed('lots',[row(r,'parking') for r in ROWS if r['kind']=='parking'])
seed('cover',[row(r,r['tags'].get('natural') or r['tags'].get('landuse')) for r in ROWS if r['kind']=='cover'])

def mask(polys):
    p=[shapely.transform(q,lambda a:np.c_[a[:,0]+X0,Y0-a[:,1]])for q in polys if not q.is_empty]
    return rasterize(p,SHAPE,transform=AT,all_touched=True).astype(bool) if p else np.zeros(SHAPE,bool)
def rings(a,area=12,slack=1):
    out=[]
    for g,_ in shapes(a.astype(np.uint8),mask=a,transform=AT):
        p=shapely.geometry.shape(g).buffer(0).simplify(slack)
        for q in getattr(p,'geoms',[p]):
            if q.geom_type=='Polygon' and q.area>=area:out.append([[round(x-X0,1),round(Y0-y,1)] for x,y in list(q.exterior.coords)[:-1]])
    return out

home=shapely.Polygon(MAP['bounds']); coast=shapely.LineString(MAP['coast'])
# Real sandstone cliff faces are irregular and interspersed with grassy slopes.
# Only the steep lower slopes become bare stone; high headlands stay fescue.
g=dem(W,S,E,N)
r,c=np.gradient(nd.gaussian_filter(g,.7))
slope=np.hypot(r,c)
near=mask([coast.buffer(95)])
water=mask([shapely.Polygon(p) for p in MAP['sea']])
beach=mask([shapely.Polygon(p) for p in MAP['beach']])
play=mask([poly(r) for r in ROWS if r['kind'] in ('fairway','green','tee','driving_range','bunker')])
bare=near & ~beach & ~play & ((slope>.56) | (g<terrain.SEA+2.4)) & (g>terrain.SEA-.3) & ~water
bare=nd.binary_closing(bare,iterations=2)
bare &= ~play & ~beach
rock=rings(bare)+MAP['beach']
def plant(turf,built,hard,edge):
    thick,shrubs=survey.plant(turf,built,hard,edge,frame,kind='castle')
    thick[bare|beach]=0
    return thick,[s for s in shrubs if not bare[int(np.clip(N-(Y0-s[1]),0,SHAPE[0]-1)),int(np.clip(s[0]+X0-W,0,SHAPE[1]-1))]]
def species(x,z,h,r,solid):
    # Trees few around the sculpted, windswept headland; surrounding farms have
    # principally sycamore, other broadleaf shelterbelts and occasional conifer.
    if h<4.2 or r<1:return None
    p=shapely.Point(x,z)
    if p.distance(coast)<35 or (home.contains(p) and h<7):return None
    return 0 if h>11 or r>3.5 else 1

# Building footprint is hidden only visually: collisions remain. Its circular
# copper-and-glass architecture is drawn by the course's landmark mesh.
COURSE=dict(
    name='The Castle Course',place='St Andrews, Fife, Scotland',order=7.6,opening=17,
    blurb='David McLay Kidd’s modern clifftop links: volatile greens, windswept banks, North Sea cliffs and the 17th across a ravine.',
    epsg=27700,origin=(X0,Y0),toward=(X0,Y0+1),extent=EXTENT,cell=2,rings=150,sea=terrain.SEA,
    level_tees=True,lots=True,path_kind='dirt',roof_tint=False,min_tree=4,max_tree=28,
    bounds=MAP['bounds'],species=[['elm-a','elm-b'],['pine-a']],treeSets=['trees'],clear_paths=True,
    look=dict(region='links',fescue=True,shore=True,revetted=False,sand='#c9b99d',native=False,reeds=False,birds=True,farTrees=['elm-a','elm-b']),
    teeNames=['Black','Blue','Grey','Green'],stimp=10,windFrom=255,
    add=dict(sea=survey.sea_polygons(frame),waste=rock,beach=MAP['beach']),
    practice=MAP['practice'],
    paint={(-29.5,-100.2):dict(hidden=True,kind='clubhouse'),(-58.1,-91.1):dict(wall='#bbac91',roofColour='#6b7472')},
    credits='Elevation and vegetation: © Crown copyright Scottish Government and Fugro, Scotland lidar, OGL 3.0. Course outlines and coast: © OpenStreetMap contributors (ODbL). Scorecard: St Andrews Links Trust 2025. Horizon: Terrain Tiles, AWS.',
)
