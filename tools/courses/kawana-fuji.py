"""Build Kawana Hotel Fuji Course from the 2019 Virtual Shizuoka 0.5m DTM and registered mapping.
Usage: KAWANA_SURVEY=/path/to/survey python tools/courses/kawana-fuji.py
The explicit lightweight export avoids the standard cloud/crown allocation, since this course has aerial
derived crown proxies rather than a first-return DSM. The binary layout matches tools/fetch_course.py.
"""
from pathlib import Path
import os, json, math, base64, io, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, shapely, rasterio
from PIL import Image
from pyproj import Transformer
from rasterio.transform import from_origin, Affine
from rasterio.warp import Resampling,reproject
from rasterio.features import rasterize
from scipy.ndimage import map_coordinates,distance_transform_edt,gaussian_filter
HERE=Path(__file__).resolve().parent;ROOT=HERE.parent.parent
ID='kawana-fuji'
M=json.loads((HERE/(ID+'-map.json')).read_text())
FR=tuple(M['frame']);X0,Y0=FR
XMIN,XMAX,ZMIN,ZMAX=M['extent']
SURVEY=Path(os.environ.get('KAWANA_SURVEY','/tmp/world-kawana'))
DEM=SURVEY/'ground.tif'
if not DEM.exists():DEM=SURVEY/'LPGRD_mosaic_0.5m.tif'
CACHE=Path(os.environ.get('COURSE_CACHE',str(ROOT.parent/'terrain-cache')))/ID
CACHE.mkdir(exist_ok=True,parents=True)
LL=Transformer.from_crs(6676,4326,always_xy=True)
PR=Transformer.from_crs(4326,6676,always_xy=True)
BASE=60.;CELL=1.25;SCALE=.004;SEA=-BASE
def geo(x,z):return LL.transform(np.asarray(x)+X0,Y0-np.asarray(z))
def poly(r):return shapely.Polygon(r['points']).buffer(0)
def roundcoords(a):return [[round(float(x),2),round(float(z),2)] for x,z in a]
def gpolys(k):return [poly(r) for r in M['elements'] if r['kind']==k]
def polygons(g):return [p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>.5]
LAND=shapely.Polygon(M['land']);BOUNDS=shapely.Polygon(M['bounds'])
sea_geom=shapely.union_all([shapely.Polygon(p) for p in M['sea']])
def grid(cell):
 xs=np.arange(XMIN,XMAX+cell*.1,cell);zs=np.arange(ZMIN,ZMAX+cell*.1,cell)
 return xs,zs,np.meshgrid(xs,zs)
# Download only required public AWS elevation tiles. Sample with shared tile cache, with bounded concurrency.
def loadtile(z,x,y):
 key=CACHE/f't{z}-{x}-{y}.png'
 if not key.exists():
  url=f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'
  for retry in range(4):
   try:
    with urllib.request.urlopen(url,timeout=45) as f:raw=f.read()
    im=Image.open(io.BytesIO(raw)); im.load();key.write_bytes(raw);break
   except Exception as e:
    if retry==3:raise
 a=np.array(Image.open(key).convert('RGB'),dtype=np.float32);return a[:,:,0]*256+a[:,:,1]+a[:,:,2]/256-32768
def terrain(x,z,zoom):
 lo,la=geo(x,z);k=2**zoom;u=(lo+180)/360*k;v=(1-np.arcsinh(np.tan(np.radians(la)))/np.pi)/2*k
 U,V=np.floor(u).astype(int),np.floor(v).astype(int);keys=set(zip(U.ravel(),V.ravel()));res=np.empty_like(u,dtype=np.float32)
 with ThreadPoolExecutor(max_workers=3) as ex:
  for (tx,ty),a in zip(keys,ex.map(lambda p:loadtile(zoom,*p),keys)):
   m=(U==tx)&(V==ty);res[m]=map_coordinates(a,[(v[m]-ty)*256-.5,(u[m]-tx)*256-.5],order=1,mode='nearest')
 return res
# Pixel center matches game grid sample, not a raster corner.
xs,zs,(gx,gz)=grid(CELL)
heights=np.full(gx.shape,np.nan,np.float32)
dst=from_origin(X0+XMIN-CELL/2,Y0-ZMIN+CELL/2,CELL,CELL)
with rasterio.open(DEM) as d:reproject(rasterio.band(d,1),heights,dst_crs='EPSG:6676',dst_transform=dst,dst_nodata=np.nan,resampling=Resampling.bilinear,num_threads=1)
inside=shapely.contains_xy(LAND,gx,gz)
# Missing ocean cells below sea; limited missing inland outside the measured footprint use global SRTM,
# while no repaired cells are allowed on tees, fairways and greens.
play=shapely.union_all([p for k in ('green','tee','fairway','bunker') for p in gpolys(k)])
assert not np.any(~np.isfinite(heights)&shapely.contains_xy(play,gx,gz)), 'Missing measured game surface'
missing=~np.isfinite(heights)&inside
if missing.any():
 try:heights[missing]=terrain(gx[missing],gz[missing],14)
 except Exception:
  # Reversible offline build fallback: nearest measured land cell for outside-survey margin only.
  invalid=~np.isfinite(heights);index=distance_transform_edt(invalid,return_distances=False,return_indices=True);heights[missing]=heights[tuple(index[:,missing])]
heights[missing]=np.maximum(heights[missing],-.6)
heights[~inside]=-4
heights=heights-BASE
# The 2019 terrain is native 0.5m. Preserve green contour surfaces; only true tee pads have limited
# measured-plane grading for drainage, a playable platform not terrain flattening on the adjoining slope.
for p in gpolys('tee'):
 a,b,c,d=p.bounds;k=(gx>a-4)&(gx<c+4)&(gz>b-4)&(gz<d+4)
 x,z=gx[k],gz[k];on=shapely.contains_xy(p,x,z)
 if on.sum()<5:continue
 hx,hz=float(x[on].mean()),float(z[on].mean());h=heights[k]
 coef=np.linalg.lstsq(np.c_[x[on]-hx,z[on]-hz,np.ones(on.sum())],h[on],rcond=None)[0];coef[2]=np.median(h[on]);coef[:2]*=min(1,.0125/max(np.linalg.norm(coef[:2]),1e-9))
 level=coef[0]*(x-hx)+coef[1]*(z-hz)+coef[2]
 dist=shapely.distance(p,shapely.points(x,z));mix=np.clip((3-dist)/3,0,1);mix*=mix*(3-2*mix);heights[k]=h*(1-mix)+level*mix
print('DTM sample grid',gx.shape,'misses (only off playing surfaces)',int(missing.sum()),'relative height',float(heights.min()),float(heights.max()),flush=True)
# Aerial-derived, geographically constrained rough and coastal black rock. Course grows lush during playing
# season; intentionally don't bake its winter photograph across grass.
cx,cz,(kx,kz)=grid(2)
cover=np.full(kx.shape,255,np.uint8)
bare=shapely.union_all([shapely.Polygon(p) for p in M['rock']])
cover[shapely.contains_xy(bare,kx,kz)]=0
cover[~shapely.contains_xy(LAND,kx,kz)]=0
# Surroundings, out to 45km, from global elevation tiles: true Sagami Bay / Izu Oshima / hills.
RINGS,SPOKES,R0,R1=110,360,620,45000
hx0,hz0=(XMIN+XMAX)/2,(ZMIN+ZMAX)/2
rad=R0*(R1/R0)**(np.arange(RINGS)/(RINGS-1));ang=np.arange(SPOKES)*2*np.pi/SPOKES
hx=hx0+rad[:,None]*np.sin(ang);hz=hz0-rad[:,None]*np.cos(ang)
far=np.zeros(hx.shape,np.float32)
for low,high,zoom in ((0,2500,14),(2500,12000,12),(12000,1e9,10)):
 m=(rad>=low)&(rad<high)
 if m.any():far[m]=terrain(hx[m],hz[m],zoom)
# Fill near-survey horizon samples from the actual detailed grid while keeping measured coastline and
# no bogus underwater plateaus between the lower shoreline and ocean plane.
known=(hx>XMIN)&(hx<XMAX)&(hz>ZMIN)&(hz<ZMAX)
far[known]=map_coordinates(heights+BASE,[(hz[known]-ZMIN)/CELL,(hx[known]-XMIN)/CELL],order=1,mode='nearest')
woods=shapely.union_all(gpolys('wood'))
kind=np.full(hx.shape,2,np.uint8)
kind[shapely.contains_xy(BOUNDS.buffer(25),hx,hz)]=0
kind[far<1.2]=1
kind[shapely.contains_xy(woods,hx,hz)]=2
far=np.where(far<.15,-4,far)
far-=BASE+rad[:,None]**2/(2*6371000*1.16)
# Game outlines and 18 active greens from OSM route endpoints. Alternate greens remain visible terrain.
greensp=gpolys('green')
def surface(k):return [{'outline':roundcoords(p.exterior.coords[:-1])} for g in gpolys(k) for p in polygons(g)]
def mapped(point):
 return min(range(len(greensp)),key=lambda i:greensp[i].distance(shapely.Point(point)))
holes=[]
for i,h in enumerate(M['holes']):
 holes.append(dict(number=i+1,par=h['par'],index=h['index'],green=mapped(h['green']),tees=h['tees'],line=h['line']))
for h in holes:
 assert len(h['tees'])==4
 for t in h['tees']:assert BOUNDS.contains(shapely.Point(t)),(h['number'],t,'oob')
def elevation(x,z):return float(map_coordinates(heights,[[(z-ZMIN)/CELL],[(x-XMIN)/CELL]],order=1,mode='nearest')[0])
paths=[]
for r in M['elements']:
 if r['kind']!='path':continue
 cl=r['tags'].get('highway','path'); line=shapely.LineString(r['points']).intersection(shapely.box(XMIN,ZMIN,XMAX,ZMAX))
 for q in getattr(line,'geoms',[line]):
  if q.geom_type=='LineString' and q.length>2:
   cart=cl in ('path','footway','cycleway','track','service') and q.intersection(BOUNDS).length>.5*q.length
   paths.append(dict(line=roundcoords(q.simplify(.3).coords),width=2.3 if cart else 5.5 if cl in ('residential','service') else 7.2,kind='cart' if cart else 'road'))
# Actual mapped resort buildings, reference colors from registered imagery and official photos. A custom lighthouse
# and facade are course-specific landmarks, not a renderer patch.
buildings=[]
for r in M['elements']:
 if r['kind']!='building':continue
 p=poly(r);q=p.centroid
 if p.area<12 or not (XMIN<q.x<XMAX and ZMIN<q.y<ZMAX):continue
 # Hotel roof/facade is represented by original mapped outline with an approximate 4-storey profile.
 hotel=r['id']=='204624714';club=r['id']=='231676490'
 e=13.5 if hotel else (5.0 if club else 4.0);ridge=e+1.8
 wall='#eee0c9' if hotel or club else '#c3b6a1'
 roof='#a66242' if hotel or club else '#69615d'
 outline=roundcoords(p.exterior.coords[:-1]);y=min(elevation(x,z) for x,z in outline)
 buildings.append(dict(outline=outline,base=round(y,2),eaves=e,ridge=ridge,roof='hip',kind='hotel' if hotel else 'clubhouse' if club else 'house',wall=wall,roofColour=roof,trim='#8d6f55'))
# Measured coordinates of 13m white lighthouse; physical footprint stays solid when custom landmark draws it.
lighthouse=(1256.45,79.16);x,z=lighthouse
buildings.append(dict(outline=[[x-2.2,z-2.2],[x+2.2,z-2.2],[x+2.2,z+2.2],[x-2.2,z+2.2]],base=round(elevation(x,z),2),eaves=13,ridge=13,roof='flat',kind='lighthouse',hidden=True))
lat,lon=geo(hx0,hz0)[1],geo(hx0,hz0)[0]
data=dict(id=ID,name='Kawana — Fuji Course',place='Itō, Shizuoka, Japan',opening=15,holes=holes,bounds=M['bounds'],elevation=BASE,heading=0,latitude=round(lat,4),longitude=round(lon,4),
 grid=dict(x=XMIN,z=ZMIN,nx=len(xs),nz=len(zs),cell=CELL,scale=SCALE),horizon=dict(rings=RINGS,spokes=SPOKES,r0=R0,r1=R1,x=hx0,z=hz0,scale=.1),cover=dict(x=XMIN,z=ZMIN,nx=len(cx),nz=len(cz),cell=2),
 greens=surface('green'),fairways=surface('fairway'),bunkers=surface('bunker'),tees=surface('tee'),practice=dict(putting=[mapped(p) for p in M['practice']['putting']]),
 water=[dict(outline=p,level=SEA,sea=True) for p in M['sea']],washes=[],straw=[],waste=M['rock'],paths=paths,buildings=buildings,decks=[],trees=M['trees'],town=[],sea=SEA,lie=''.join(map(str,kind.ravel())),
 teeNames=['Black','Blue','White','Brown'],species=[['elm-a','elm-b','hardwood-b','magnolia'],['monterey-a','monterey-b','cypress-b','pine-a'],['palm-a'],['palm-b'],['palm-c']],treeSets=['trees','trees-georgia','trees-cypress','trees-florida'],
 look=dict(region='woods',shore=True,sand='#e1d5bc',reeds=False,birds=True,farTrees=['monterey-a','monterey-b','elm-b'],forest='pine'),
 stimp=10,windFrom=90,credits='Terrain: Virtual Shizuoka, Shizuoka Prefecture, 2019 aerial-laser ground grid (0.5m), CC BY 4.0, cropped and resampled. Orthophotos: Virtual Shizuoka CC BY 4.0, canopy cover interpreted (individual tree heights and species estimated). Course and coastline: © OpenStreetMap contributors (ODbL). Scorecard: Prince Hotels; stroke indexes: Rakuten GORA. Horizon: Terrain Tiles, AWS. 21 individual palms digitized from 20cm Virtual Shizuoka orthophotography along holes 11/12; height/crown estimated.')
assert np.max(np.abs(heights))<32767*SCALE,'Detailed elevation exceeds signed int16; adjust scale'
out=ROOT/'public/assets';(out/f'{ID}.json').write_text(json.dumps(data,separators=(',',':')))
(out/f'{ID}.b64.txt').write_text(base64.b64encode(np.round(heights/SCALE).astype('<i2').tobytes()+np.round(far/.1).clip(-32767,32767).astype('<i2').tobytes()+cover.tobytes()).decode())
lengths=[shapely.LineString([h['tees'][0],*h['line'],g.centroid.coords[0]]).length/.9144 for h,g in zip(holes,[greensp[h['green']] for h in holes])]
card=dict(id=ID,name=data['name'],place=data['place'],blurb='C.H. Alison’s volcanic seaside masterpiece: steep emerald cliffs over Sagami Bay, the lighthouse on 11, tiered fairways and deep sculpted bunkers.',holes=18,par=72,yards=round(sum(lengths)/10)*10,order=42)
(ROOT/'src/courses'/f'{ID}.json').write_text(json.dumps(card,indent=2)+'\n')
print('Kawana ready',card,'tees',len(data['tees']),'trees',len(data['trees']),'greens',len(data['greens']),'bunkers',len(data['bunkers']), 'buildings',len(buildings))
for h,l in zip(M['holes'],lengths):print('card', h['card'][0],round(l,1))
