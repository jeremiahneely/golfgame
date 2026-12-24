"""Sheep Ranch, Bandon, Oregon. Coore and Crenshaw, 2020.

OpenStreetMap's eighteen route ways and seventeen green complexes, checked against
the club's aerial and the 2024 public USGS aerial. Five tee yardages match the
club's published 2026 scorecard; most marker positions are inferred from the
measured route and the photographs. No sand bunkers: three OSM sand tags on the
property actually describe grass hollows, which remain rough.
"""
import json, os, sys
from pathlib import Path
from types import SimpleNamespace
import numpy as np
import shapely
from scipy import ndimage as nd
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_origin

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bandon_resort_survey as ground_survey
MAP=json.loads(Path(__file__).with_name('sheep-ranch-map.json').read_text())
X0,Y0=MAP['frame']
EXTENT=(-860,860,-880,880)
BOX=(X0+EXTENT[0]-20,Y0-EXTENT[3]-20,X0+EXTENT[1]+20,Y0-EXTENT[2]+20)
W,S,E,N=BOX
SHAPE=(N-S,E-W)
survey=SimpleNamespace(BOX=BOX,SHAPE=SHAPE)
dem, cloud, around=ground_survey.dem,ground_survey.cloud,ground_survey.around
HOLES=MAP['holes']
ROWS=MAP['elements']
LL=Transformer.from_crs(26910,4326,always_xy=True)

def poly(r):
    return shapely.Polygon(r['points']).buffer(0)
def wkb(r):
    g=shapely.LineString(r['points']) if r['kind']=='path' else poly(r)
    return shapely.to_wkb(shapely.transform(g,lambda xy:np.c_[LL.transform(X0+xy[:,0],Y0-xy[:,1])]))
def row(r,k):
    return dict(geometry=wkb(r),**{'class':k},source_tags=list(r['tags'].items()))
def seed(name,rows):
    cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'sheep-ranch'
    cache.mkdir(parents=True,exist_ok=True)
    np.save(cache/f'{name}.npy', np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[row(r,'golf_course' if r['kind']=='boundary' else r['kind']) for r in ROWS if r['kind'] in ('boundary','green','fairway','tee','rough','driving_range')])
seed('water',[row(r,r['tags'].get('water','pond')) for r in ROWS if r['kind']=='water'])
seed('houses',[dict(geometry=wkb(r),height=None,num_floors=None) for r in ROWS if r['kind']=='building'])
seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=None,subtype='road',road_flags=[]) for r in ROWS if r['kind']=='path'])
seed('lots',[row(r,'parking')for r in ROWS if r['kind']=='parking'])
seed('cover',[row(r,r['tags'].get('natural') or r['tags'].get('landuse'))for r in ROWS if r['kind']=='cover'])

def points(p):
    return [list(map(float,a)) for a in p.exterior.coords[:-1]]
ob=shapely.Polygon(MAP['bounds']).buffer(0)
played=shapely.union_all([poly(r) for r in ROWS if r['kind'] in ('green','fairway','tee','driving_range')] + [shapely.Polygon(p)for p in MAP['addTee']])
gorse=shapely.union_all([shapely.Polygon(p).buffer(0) for p in MAP['gorse']])
played=played.buffer(1.5); shapely.prepare(played); gorse=gorse.buffer(.3); shapely.prepare(gorse); shapely.prepare(ob)
SEA=shapely.union_all([shapely.Polygon(p)for p in MAP['sea']])
BEACH=shapely.union_all([shapely.Polygon(p)for p in MAP['beach']])
def species(x,z,h,r,solid):
    # Sheep Ranch is much barer than the other resort courses. Keep trees only
    # where there is a dark aerial crown and the surface model found height.
    if h<4.2 or r<1 or played.contains(shapely.Point(x,z)):return None
    if not gorse.contains(shapely.Point(x,z)):return None
    if ob.distance(shapely.Point(x,z))>150:
        if np.random.default_rng(int(abs(x)*7919+abs(z)*104729)).random()>.35:return None
    return 0 if h<11 or x<-260 else 1

def mask(p):
    parts=[g for g in getattr(p,'geoms',[p]) if g.geom_type=='Polygon' and not g.is_empty]
    return rasterize([shapely.transform(g,lambda a: np.c_[a[:,0]+X0,Y0-a[:,1]])for g in parts],SHAPE,transform=from_origin(W,N,1,1),all_touched=True).astype(bool) if parts else np.zeros(SHAPE,bool)

def plant(turf,built,hard,edge):
    # Fescue and grass hollows follow the mapped mown edges. Dark low vegetation
    # is interpreted as gorse; tall DSM returns are instead given to the trees.
    near=mask(edge.buffer(20)); gone=mask(SEA.union(BEACH)); dark=mask(gorse)
    top=ground_survey._read('surface',W,S,E,N)
    ground=dem(W,S,E,N)
    wood=(top-ground)>4
    drift=nd.gaussian_filter(np.random.default_rng(17).normal(size=SHAPE).astype(np.float32),6)
    drift/=max(float(drift.std()),1e-6)
    d=nd.distance_transform_edt(~turf)
    depth=np.clip(.25+.07*drift,.13,.52)*np.clip((d-1)/4,0,1)
    bush=dark&~nd.binary_dilation(wood,iterations=2)&(d>2.2)&near
    depth[bush]=.94
    depth[~near|turf|built|hard|gone|wood]=0
    rng=np.random.default_rng(88); thickets=[]
    # Sparse rounded gorse clumps are drawn only where the photograph and
    # the low surface contrast indicate brush, not across the playing turf.
    for r,c in np.argwhere(bush[2::4,2::4]):
        r=int(r*4+2);c=int(c*4+2)
        if depth[r,c]<=0 or rng.random()>.65:continue
        thickets.append((round(W+c+.5-X0,1),round(Y0-N+r+.5,1),round(float(rng.uniform(.9,1.8)),2)))
    return np.asarray(nd.gaussian_filter(depth,.6),np.float32),thickets

# Practice greens beside the tee and beside the clubhouse; the larger northern
# one gives a chipping area too. Range points are estimated within mapped turf.
practice=dict(range=dict(tee=MAP['rangeTee'],toward=MAP['rangeToward'],width=50,flags=[(75,-12),(125,11),(175,-11),(225,10),(270,0)]),
              putting=[(188.1,-426.5),(162.7,-340.7)],chipping=[(188.1,-426.5)])
range_outline=next(r['points'] for r in ROWS if r['kind']=='driving_range')
# The visual coastal sand is beach/waste, not a playable sand bunker.
COURSE=dict(felled=[(144.0, 453.5), (113.5, 466.5)],name='Sheep Ranch',place='Bandon, Oregon',
    blurb='Coore and Crenshaw’s windswept, bunkerless cliff-top links: broad fairways, grass hollows and a green shared on Five Mile Point.',
    order=21,grade_greens=True,opening=16,epsg=26910,origin=(X0,Y0),toward=(X0,Y0+1),extent=EXTENT,cell=1.45,rings=150,
    sea=ground_survey.SEA,level_tees=True,min_tree=4.2,max_tree=34,path_kind='dirt',lots=True,clear_paths=True,
    bounds=MAP['bounds'],species=[['cypress-c', 'pine-b'], ['pine-a', 'pine-b', 'pine-a', 'monterey-b']],treeSets=['trees','trees-cypress'],
    look=dict(region='dunes',fescue=True, tint=dict(mown=[.8, .97, .78], rough=[.95, .98, .95]), leaf=[.66, .72, .66],surf=(-465,880,-323,-880),sand='#ddd1b7',native=False,reeds=False,birds=True,flag='#eed63b',farTrees=['pine-a', 'pine-b', 'monterey-b']),
    stimp=10,windFrom=340,teeNames=['Black','Green','Gold','Orange','Royal Blue'],practice=practice,
    add=dict(tee=MAP['addTee'],fairway=[range_outline],sea=MAP['sea'],beach=MAP['beach']),
    water_classes=('reservoir',), roof_tint=False,
    paint={(200.1,-328.7): dict(kind='clubhouse',wall='#a5a29a',roofColour='#4d5356',trim='#686b64'),
           (-139.34,192.44):dict(kind='shed',wall='#99968b',roofColour='#52595d')},
    credits='Terrain and surface: Oregon DOGAMI lidar mosaics. Course outlines and routes: © OpenStreetMap contributors (ODbL). Turf and vegetation checked using public USGS Bullards 2024 aerial. Card and design details checked against Bandon Dunes Golf Resort. Horizon: Terrain Tiles, AWS.')
