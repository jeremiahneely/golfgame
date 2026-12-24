"""Bandon Trails. Bill Coore/Ben Crenshaw's inland links, opened 2005.

Golf outlines and numbered routes are from OpenStreetMap's 2026-12 extract.
HOLES (pars, five tee sets and men's SI) match the resort's 2026 scorecard.
Map corrections use the USGS Bullards 2024 public aerial photo, not a copy
of the club's illustrations. See bandon-trails.md for the uncertainty.
"""
import json, os, sys, subprocess
from pathlib import Path
from types import SimpleNamespace
import numpy as np
import shapely
from scipy import ndimage as nd
from PIL import Image
from rasterio.features import shapes, rasterize
from rasterio.transform import from_origin

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import bandon_resort_survey as terrain

MAP=json.loads((HERE/'bandon-trails-map.json').read_text())
dem, cloud, around=terrain.dem, terrain.cloud, terrain.around
X0,Y0=386600.,4782800.
W,S,E,N=386250,4780700,388200,4783700
SHAPE=(N-S,E-W)
survey=SimpleNamespace(BOX=(W,S,E,N),SHAPE=SHAPE)
CACHE=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'bandon-trails';CACHE.mkdir(parents=True,exist_ok=True)
AT=from_origin(W,N,1,1)
_home=shapely.Polygon(MAP['bounds']); shapely.prepare(_home)
_ready={}

def frame(x,y): return (x-X0,Y0-y)
def frame_poly(p): return shapely.transform(p,lambda q:np.c_[q[:,0]-X0,Y0-q[:,1]])
def pixels(polys): return rasterize([p for p in polys if not p.is_empty],SHAPE,transform=AT,all_touched=True).astype(bool)
def cover():
    if _ready: return _ready
    p=CACHE/'photo.npy'
    if not p.exists():
        png=CACHE/'aerial.png'
        subprocess.run([sys.executable,'-I',str(HERE.parent/'fetch_aerial.py'),'OR_Bullards_20240515','26910',*map(str,(W,S,E,N)),str(png)],check=True)
        np.save(p,np.asarray(Image.open(png).convert('RGB')))
    photo=Image.fromarray(np.load(p,mmap_mode='r')).resize(SHAPE[::-1],Image.Resampling.BOX)
    rgb=nd.gaussian_filter(np.asarray(photo,dtype=np.float32),(.8,.8,0))
    ground=terrain.dem(W,S,E,N); top=terrain._read('surface',W,S,E,N); up=np.maximum(np.nan_to_num(top-ground),0)
    red,green,blue=rgb[...,0],rgb[...,1],rgb[...,2]; light=rgb.sum(-1)
    pale=(light>430)&(red-blue<74)&(green-red<8)
    dark=(light<285)&(green>red-4)
    # Forest: survey canopy or recent densely treed dark patches. Bare low vegetation and exposed dunes remain grass.
    wood=nd.uniform_filter((up>4.8).astype(np.float32),9)>.18
    wood&=nd.binary_dilation(dark,iterations=4)|(up>9)
    wet=ground<terrain.SEA+.08
    _ready.update(ground=ground,up=up,pale=pale&~wet,dark=dark&~wet,wood=wood&~wet,wet=wet)
    return _ready

def polygons(mask,slack,least):
    out=[]
    for geo,_ in shapes(mask.astype(np.uint8),mask=mask,transform=AT):
        p=shapely.geometry.shape(geo).buffer(0).simplify(slack)
        for q in getattr(p,'geoms',[p]):
            if q.geom_type=='Polygon' and q.area>=least:
                z=frame_poly(q)
                out.append([[round(x,1),round(y,1)] for x,y in list(z.exterior.coords)[:-1]])
    return out

def plant(turf,built,hard,edge):
    """Long fescue in the opening/closing dunes, gorse in brush pockets, and a bare forest floor."""
    a=cover();clear=nd.distance_transform_edt(~turf)
    forbidden=nd.binary_dilation(built|hard,iterations=2)|a['wet']|a['wood']
    rng=np.random.default_rng(108)
    noise=nd.gaussian_filter(rng.normal(0,1,SHAPE).astype(np.float32),6);noise/=max(.01,noise.std())
    depth=np.clip(.21+.065*noise,.08,.48)*np.clip((clear-1.2)/6,0,1)
    dune=nd.distance_transform_edt(~a['pale'])<9
    depth[dune]=np.maximum(depth[dune],np.clip(.45+.11*noise[dune],.2,.73)*np.clip((clear[dune]-1.5)/5,0,1))
    depth[a['pale']|forbidden]=0
    scrub=nd.binary_opening(a['dark']&~forbidden&~a['pale']&(clear>3.0),iterations=2)
    depth[scrub]=np.clip(.64+.15*noise[scrub],.42,1.15)
    home=shapely.transform(edge,lambda q:np.c_[q[:,0]+X0,Y0-q[:,1]])
    usable=scrub&pixels([home])
    shrubs=[]
    # A sampled shrub sits within its mapped/aerial dark thicket, not within a tee or mown fairway.
    for r in range(3,SHAPE[0],5):
        for c in np.flatnonzero(usable[r,3::5]):
            c=int(c)*5+3
            if rng.random()>.65:continue
            x,z=frame(W+c+.5,N-r-.5);shrubs.append((round(x,1),round(z,1),round(float(rng.uniform(1.0,1.7)),2)))
    return nd.gaussian_filter(depth.astype(np.float32),.6),shrubs

def species(x,z,height,radius,solid):
    """Wind-pruned coastal conifers where low, dense mature pine/spruce corridors inland."""
    c,r=int(x+X0-W),int(N-(Y0-z))
    if r<0 or r>=SHAPE[0] or c<0 or c>=SHAPE[1]:return None
    a=cover()
    if height<4 or radius<1 or (not a['wood'][r,c] and not a['dark'][r,c]):return None
    # Keep cleared ground visibly clear when the survey predates later landscaping.
    if a['pale'][r,c] or (not a['dark'][r,c] and height<7):return None
    distance=_home.distance(shapely.Point(x,z))
    if distance>18 and np.random.default_rng(int(abs(x)*7919+abs(z)*104729)).random()>(.66 if distance<80 else .24):return None
    return 0 if height<9 else 1

# Feature outlines from the actual photo. Do not ship the aerial pixels.
a=cover()
# The inside of each measured tree stand gets pine-needle duff, not dry sand.
floor=nd.binary_opening(a['wood'],iterations=3)
straw=polygons(floor,3,145)
# Natural blowouts are light and bare, but sand must not swallow road/clubhouse hardscape or mown greens.
pale=nd.binary_opening(a['pale']&~a['wood'],iterations=2)
pale&=nd.distance_transform_edt(~a['wet'])>5
waste=polygons(pale,2,95)
# Only the western ocean connection; small inland ponds are handled by mapped water polygons.
lab,count=nd.label(a['wet'])
ocean=np.zeros(SHAPE,bool)
for labid in np.unique(lab[:,0]):
    if labid: ocean|=lab==labid
sea=polygons(ocean,2,100)
_add={**MAP['add'],'straw':straw,'waste':waste,'sea':sea}
HOLES=MAP['holes']
COURSE=dict(felled=[(547.5, 879.0), (283.5, 1111.5), (542.0, 872.5)],
    name='Bandon Trails',place='Bandon, Oregon',order=19,opening=14,
    blurb='From open coastal dunes through secluded evergreen corridors, then down the spectacular fourteenth from the ridge.',
    epsg=26910,origin=(X0,Y0),toward=(X0,Y0+1),
    extent=(-345,1595,-895,2095),cell=2.5,rings=150,sea=terrain.SEA,
    level_tees=True,min_tree=4,max_tree=40,lots=True,path_kind='dirt',roof_tint=False,
    aerial='OR_Bullards_20240515',bounds=MAP['bounds'],
    species=[['cypress-c', 'pine-b'], ['pine-a', 'pine-b', 'pine-a', 'monterey-b']],treeSets=['trees','trees-cypress'],
    look=dict(region='dunes',fescue=True, tint=dict(mown=[.8, .97, .78], rough=[.95, .98, .95]), leaf=[.66, .72, .66],forest='pine',sand='#dfd0b4',native=False,reeds=False,birds=True,farTrees=['pine-a', 'pine-b', 'monterey-b']),
    teeNames=['Black','Green','Gold','Orange','Royal Blue'],stimp=10,windFrom=340,
    water_classes=('pond','lake','reservoir'),add=_add,practice=MAP['practice'],
    credits='Elevation and canopy: Oregon Department of Geology and Mineral Industries, state bare-earth and highest-return lidar mosaics. Golf features and paths: © OpenStreetMap contributors (ODbL). Reference aerial: USGS Bullards 2024. Horizon: Terrain Tiles, AWS.',
)
