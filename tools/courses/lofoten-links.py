"""Lofoten Links, permanent 2025 routing. Surveyed Arctic coastal golf; see accompanying source notes."""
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
import lofoten_links_survey as terrain
MAP=json.loads((HERE/'lofoten-links-map.json').read_text())
EXPOSED=json.loads((HERE/'lofoten-links-rock.json').read_text())
X0,Y0=MAP['frame']
EXTENT=tuple(MAP['extent'])
BOX=(X0+EXTENT[0]-5,Y0-EXTENT[3]-5,X0+EXTENT[1]+5,Y0-EXTENT[2]+5)
W,S,E,N=BOX; SHAPE=(N-S,E-W); AT=from_origin(W,N,1,1)
survey=terrain.Survey(BOX)
dem,cloud,around=survey.dem,survey.cloud,survey.around
HOLES=MAP['holes']; ROWS=MAP['elements']; LL=Transformer.from_crs(25833,4326,always_xy=True)
def frame(e,n):return (e-X0,Y0-n)
def poly(r):return shapely.Polygon(r['points']).buffer(0)
def wkb(r):
    g=shapely.LineString(r['points']) if r['kind']=='path' else poly(r)
    return shapely.to_wkb(shapely.transform(g,lambda xy:np.c_[LL.transform(X0+xy[:,0],Y0-xy[:,1])]))
def row(r,k):return dict(geometry=wkb(r),**{'class':k},source_tags=list(r['tags'].items()))
def number(v):
    try:return float(v.split()[0].strip("'m"))
    except (TypeError,AttributeError,ValueError):return None
def seed(name,rows):
    cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'lofoten-links'
    cache.mkdir(parents=True,exist_ok=True)
    np.save(cache/f'{name}.npy',np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[row(r,r['kind']) for r in ROWS if r['kind'] in ('green','fairway','bunker','tee','rough','driving_range')]+[row(dict(kind='boundary',points=MAP['bounds'],tags={}), 'golf_course')])
seed('water',[row(r,r['tags'].get('water','pond')) for r in ROWS if r['kind']=='water'])
seed('houses',[dict(geometry=wkb(r),height=number(r['tags'].get('height')),num_floors=number(r['tags'].get('building:levels'))) for r in ROWS if r['kind']=='building'])
seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=r['tags'].get('service') or r['tags'].get('footway'),subtype='road',road_flags=[]) for r in ROWS if r['kind']=='path'])
seed('lots',[row(r,'parking') for r in ROWS if r['kind']=='parking'])
seed('cover',[row(r,r['tags'].get('natural') or r['tags'].get('landuse')) for r in ROWS if r['kind']=='cover']+[row(dict(kind='beach',points=p,tags={}), 'beach') for p in MAP['beach']])
def mask(polys):
    p=[shapely.transform(q,lambda a:np.c_[a[:,0]+X0,Y0-a[:,1]]) for q in polys if not q.is_empty]
    return rasterize(p,SHAPE,transform=AT,all_touched=True).astype(bool) if p else np.zeros(SHAPE,bool)
def pieces(q):
    # The game accepts simple outer rings; divide polygons with holes along a line
    # crossing the first interior, without filling islands or inland dry land.
    if q.geom_type!='Polygon':
        for a in getattr(q,'geoms',[]):yield from pieces(a)
    elif q.interiors:
        x,_,_,_=q.interiors[0].bounds
        _,y,_,_=q.interiors[0].bounds; _,_,_,d=q.interiors[0].bounds
        z=(y+d)/2
        a,b,c,d=q.bounds
        for p in (q.intersection(shapely.box(a-1,b-1,c+1,z)),q.intersection(shapely.box(a-1,z,c+1,d+1))):
            if p.area>0:yield from pieces(p)
    else:yield q
def rings(a,area=8,slack=.9,small_holes=0):
    out=[]
    for g,_ in shapes(a.astype(np.uint8),mask=a,transform=AT):
        shape=shapely.geometry.shape(g).buffer(0).simplify(slack)
        if small_holes and shape.geom_type=='Polygon':
            shape=shapely.Polygon(shape.exterior,[h for h in shape.interiors if shapely.Polygon(h).area>=small_holes])
        for q in pieces(shape):
            if q.area>=area:out.append([[round(x-X0,1),round(Y0-y,1)] for x,y in list(q.exterior.coords)[:-1]])
    return out
home=shapely.Polygon(MAP['bounds'])
playpolys=[poly(r) for r in ROWS if r['kind'] in ('fairway','green','tee','driving_range','bunker')]
play=mask(playpolys); mown=shapely.union_all(playpolys); shapely.prepare(mown)
beach=mask([shapely.Polygon(p) for p in EXPOSED['beach']])
pond=mask([poly(r) for r in ROWS if r['kind']=='water'])
wet=survey.wet & ~play & ~pond
sea=rings(wet,area=60,slack=1,small_holes=12)
g=survey.raw; slope=np.hypot(*np.gradient(nd.gaussian_filter(np.nan_to_num(g),.7)))
near=nd.distance_transform_edt(~wet)
bare=(near<85)&~beach & ~play & ~pond & ~wet & (g>terrain.SEA-.2)&((slope>.46)|(g<terrain.SEA+1.8))
bare=mask([shapely.Polygon(p) for p in EXPOSED['rock']])&~play&~beach&~pond&~wet
rock=EXPOSED['rock']+EXPOSED['beach']
def plant(turf,built,hard,edge):
    clear=nd.distance_transform_edt(~turf)
    forest=nd.uniform_filter((survey.up>3.6).astype(np.float32),7)>.3
    rng=np.random.default_rng(1988); noise=nd.gaussian_filter(rng.normal(size=SHAPE).astype(np.float32),5);noise/=max(.001,noise.std())
    grass=np.clip(.24+.04*noise+.11*np.clip(survey.up,0,.7),.11,.49)*np.clip((clear-1.3)/4,0,1)
    grass[nd.binary_dilation(built,iterations=2)|hard|wet|pond|bare|beach|forest]=0
    return grass,[]
def species(x,z,h,r,solid):
    if h<3.5 or r<1.2 or shapely.contains_xy(mown,x,z):return None
    p=shapely.Point(x,z)
    if home.contains(p) and mown.distance(p)<max(1.5,r*.65):return None
    i=int(np.clip(N-(Y0-z),0,SHAPE[0]-1)); j=int(np.clip(x+X0-W,0,SHAPE[1]-1))
    if wet[i,j] or pond[i,j] or bare[i,j]:return None
    return 0
# Two pedestrian links have explicit surveyed bridge tags. Preserve their access
# across the little streams and ponds; deck elevations are endpoint-derived.
def height(x,z):
    return float(nd.map_coordinates(survey.g,[[N-Y0+z-.5],[X0+x-W-.5]],order=1,mode='nearest')[0])
base=height(0,-1)
decks=[]
for r in ROWS:
    if r['kind']=='path' and r['tags'].get('bridge')=='yes':
        a,b=map(np.asarray,(r['points'][0],r['points'][-1]));mid=(a+b)/2
        y0,y1=height(*a),height(*b)
        decks.append(dict(line=[a.tolist(),mid.tolist(),b.tolist()],width=2,top=[round(y0-base+.1,2),round((y0+y1)/2-base+.22,2),round(y1-base+.1,2)],thick=.22,kind='wood',rail=.6))
COURSE=dict(name='Lofoten Links',place='Gimsøya, Lofoten, Norway',order=40,opening=2,
    blurb='Arctic links beneath Hoven and the midnight sun, with pale beaches, Atlantic rock, island greens and freshwater carries.',
    epsg=25833,origin=(X0,Y0),toward=(X0,Y0+1),extent=EXTENT,cell=1.5,rings=150,sea=terrain.SEA,
    level_tees=False,lots=True,path_kind='dirt',roof_tint=False,min_tree=3.5,max_tree=15,clear_paths=True,
    bounds=MAP['bounds'],decks=decks,species=[['elm-b']],treeSets=['trees'],
    look=dict(tint=dict(mown=[0.6,0.92,0.75],rough=[0.68,0.9,0.75]),region='links',softTurf=True,fescue=True,shore=True,bareCoast=True,revetted=False,sand='#e2d5b6',native=False,reeds=False,birds=True,farTrees=['elm-b']),
    teeNames=['61','55','48','42'],stimp=9.5,windFrom=320,water_classes=('pond','lake','water','reservoir'),
    add=dict(sea=sea,waste=rock,beach=EXPOSED['beach']),practice=MAP['practice'],
    paint={(-284,76):dict(wall='#837867',roofColour='#555655',kind='clubhouse')},
    credits='Terrain: © Kartverket, modified for Veeter Golf+, CC BY 4.0 (https://www.kartverket.no/en/api-and-data/terms-of-use). Mapped geometry: © OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright). 2025 Lofoten Links scorecard. Horizon: Terrain Tiles, AWS.')
