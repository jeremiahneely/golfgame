"""Auburn Hills, Wichita, Kansas: Perry Dye's municipal wetland/residential layout.
Source and reproducible survey recipe: auburn-hills.md.
"""
import json,os,sys,math
from pathlib import Path
import numpy as np, shapely, rasterio
from pyproj import Transformer
from scipy import ndimage as nd
HERE=Path(__file__).resolve().parent
MAP=json.loads((HERE/'auburn-hills-map.json').read_text())
X0,Y0=MAP['frame']; ROWS=MAP['elements']+json.loads((HERE/'auburn-hills-roofs.json').read_text()); HOLES=MAP['holes']
SURVEY=Path(os.environ.get('AUBURN_HILLS_SURVEY','/tmp/wichita-auburn'))
LL=Transformer.from_crs(26914,4326,always_xy=True)
EXTENT=(-160,3100,780,2230)
W,S,E,N=630835,4169765,634105,4171225
cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'auburn-hills'
cache.mkdir(parents=True,exist_ok=True)
def poly(r):return shapely.Polygon(r['points']).buffer(0)
def geom(r):return shapely.LineString(r['points']) if r['kind'] in ('path','way') else poly(r)
def wkb(r):return shapely.to_wkb(shapely.transform(geom(r),lambda p:np.column_stack(LL.transform(X0+p[:,0],Y0-p[:,1]))))
def seed(name,rows):np.save(cache/f'{name}.npy',np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[dict(geometry=wkb(r),**{'class':r['kind']},source_tags=list(r['tags'].items())) for r in ROWS if r['kind'] in ('green','fairway','tee','bunker','driving_range')])
seed('water',[dict(geometry=wkb(r),**{'class':'pond'},source_tags=list(r['tags'].items())) for r in ROWS if r['kind']=='lateral_water_hazard'])
seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=None,subtype='road',road_flags=[]) for r in ROWS if r['kind']=='way'])
seed('houses',[dict(geometry=wkb(r),height=None,num_floors=None) for r in ROWS if r['kind']=='building'])
seed('lots',[dict(geometry=wkb(r),**{'class':'parking'},source_tags=list(r['tags'].items())) for r in ROWS if r['kind']=='parking'])
def _dem():
    with rasterio.open(SURVEY/'dem.tif') as ds:
        assert tuple(ds.bounds)==(W,S,E,N)
        d=ds.read(1)
    assert np.isfinite(d).all() and 390<d.min()<d.max()<450
    return d
def dem(w,s,e,n):
    assert (w,s,e,n)==(W,S,E,N)
    d=_dem()
    # The underpass is named in OSM and visible from its sloping mouths. The
    # ground must carry the cart UNDER the surveyed road deck. Preserve the
    # actual DTM right outside its entrance corridor.
    a,b=np.array(MAP['tunnel']['line'])
    z,x=np.mgrid[0:d.shape[0],0:d.shape[1]]; x=x+W-X0+.5; z=z+Y0-N+.5
    v=b-a;l=np.linalg.norm(v);f=v/l
    on=(x-a[0])*f[0]+(z-a[1])*f[1]
    off=np.abs((x-a[0])*(-f[1])+(z-a[1])*f[0])
    blend=np.clip((4.8-off)/2,0,1)*np.clip((on+3)/3,0,1)*np.clip((l+3-on)/3,0,1)
    h0,h1=MAP['tunnel']['elevation'];floor=h0+(h1-h0)*np.clip(on/l,0,1)
    d=(d*(1-blend)+np.minimum(d,floor)*blend).astype(np.float32)
    return d
def cloud(w,s,e,n,roofs):
    assert (w,s,e,n)==(W,S,E,N)
    d=_dem()
    # Highest recorded return per 1m pixel of a depth-limited public EPT point cloud.
    # Retain laser building classifications to recover unmapped roofs.
    f=np.load(SURVEY/'lidar-grid-9.npz')
    top,r=f['top'],f['roof']
    rr,cc=np.nonzero((top-d>1.3)&(top-d<32))
    z=top[rr,cc];x=w+cc+.5;y=n-rr-.5
    classes=np.where(roofs(x,y)|((r[rr,cc]>0)&(np.abs(r[rr,cc]-z)<1.4)),6,5)
    return np.c_[x,y,z,classes]
def around(e,n):
    d=_dem();out=np.full(np.shape(e),np.nan);take=(e>=W)&(e<E)&(n>S)&(n<=N)
    out[take]=nd.map_coordinates(d,[N-n[take]-.5,e[take]-W-.5],order=1,mode='nearest')
    return out
# No Lidar maximum belongs on an actual mown fairway, tee, green, sand, or in
# water. Reject those returns, which are usually neighboring crowns overlapping
# the raster. The real rough trees remain, including wooded wetland corridors.
cut=shapely.union_all([poly(r).buffer(1.4 if r['kind'] in ('tee','green') else .4) for r in ROWS if r['kind'] in ('green','tee','fairway','bunker','lateral_water_hazard','driving_range')])
shapely.prepare(cut)
edge=shapely.Polygon(MAP['bounds'])
shapely.prepare(edge)
drive=[]
for h in HOLES:
    g=np.array(h['line'][0] if h['line'] else h['green'])
    for q in h['tees']:
        p=np.array(q);d=g-p;l=np.linalg.norm(d)
        if l<1:continue
        drive.append(shapely.LineString([p,p+d/l*min(l,55)]).buffer(2.5))
corridor=shapely.union_all(drive)
shapely.prepare(corridor)
def photo():
    # Aerial imagery is used only for corroboration, not pasted into the game.
    fn=SURVEY/'naip-1m.npy'
    if not fn.exists():
        a=np.zeros((N-S,E-W,4),np.uint8)
        for f in sorted(SURVEY.glob('naip-*.tif')):
            with rasterio.open(f) as ds:
                b=ds.read([1,2,3,4])[:,::2,::2].transpose(1,2,0)
                x=int(ds.bounds.left-W); z=int(N-ds.bounds.top)
                a[z:z+b.shape[0],x:x+b.shape[1]]=b
        assert (a[...,3]>0).mean()>.98
        np.save(fn,a)
    return np.load(fn,mmap_mode='r')
PHOTO=photo()
def species(x,z,h,r,solid):
    p=shapely.Point(x,z)
    if cut.contains(p) or h<3.5 or r<1.35 or corridor.contains(p):return None
    # A bright, non-vegetated NAIP spot can be a flat roof (class 1 lidar), or
    # a tree removed since the survey. Retain genuinely vegetated and shaded crowns.
    i=int(z+N-Y0);j=int(x+X0-W)
    a=PHOTO[max(0,i-2):i+3,max(0,j-2):j+3].astype(np.float32)
    if a.size:
        ndvi=(a[...,3]-a[...,0])/(a[...,3]+a[...,0]+1)
        if np.median(ndvi)<.09 and np.median(a[...,:3])>85:return None
    far=edge.distance(p)
    if far>125 and (int(x*7)+int(z*3))%3:return None
    if far>65 and h<5:return None
    if h>17:return 2
    if h<9 and r/h<.4 and solid>.62:return 1
    return 0
paths=[dict(line=r['points'],width=2.6,kind='cart') for r in ROWS if r['kind']=='path']
COURSE=dict(name='Auburn Hills',place='Wichita, Kansas',order=40,opening=16,
    blurb='Perry Dye winds through Kansas wetlands, rolling prairie and the wooded corridors of Wichita’s west side.',
    epsg=26914,origin=(X0,Y0),toward=(X0,Y0+1),extent=EXTENT,cell=1.5,
    bounds=MAP['bounds'],outside=MAP['outside'],practice=MAP['practice'],
    # Clubhouse apron and cart staging are beyond the OSM playing-ground boundary.
    grounds=[[(1315,1244),(1355,1240),(1377,1255),(1391,1280),(1403,1315),(1383,1340),(1352,1327),(1337,1306),(1319,1297)]],
    paths=paths,paths_in=True,clear_paths=True,level_tees=False,water_classes=('pond',),lots=True,
    decks=MAP['decks'],
    species=[['elm-a','elm-b','hardwood-a','hardwood-b'],['juniper-a','juniper-b'],['cottonwood','elm-a']],
    treeSets=['trees','trees-georgia','trees-juniper'],
    min_tree=3.5,max_tree=29,
    look=dict(stars=2, region='woods',native=True,birds=True,sand='#e9d7b7',stillWater=True,farTrees=['elm-a','elm-b','cottonwood']),
    paint={(1376,1302):dict(kind='clubhouse',wall='#d4c3ac',roofColour='#8f8f87',trim='#55483e')},
    teeNames=['Black','Blue','White','Gold','Red'],stimp=10,windFrom=180,
    credits='Ground: USGS National Map 3DEP 1m lidar-derived elevation; canopy and roofs: USGS 3DEP KS Statewide B5 2018 EPT. Hole geometry, paths and surveyed buildings: © OpenStreetMap contributors (ODbL). Layout checked against USGS NAIP aerial imagery and City of Wichita official scorecard. Horizon: Terrain Tiles, AWS. See auburn-hills.md for tee and crossing limitations.')
