"""Ring terrain: native Swiss survey near town, global public Terrarium terrain beyond.
Distant peaks are radius-compressed beyond 50 km preserving angular elevation
to keep mountains visible within the renderer's 60-km camera plane."""
from pathlib import Path
import numpy as np, rasterio
from PIL import Image
from scipy import ndimage as nd
from pyproj import Transformer
from concurrent.futures import ThreadPoolExecutor
import urllib.request,io,zipfile,os
from rasterio.transform import from_origin
from rasterio.warp import reproject,Resampling
P=Path(os.getenv('CRANS_SOURCE','/tmp/world-crans'))
CACHE=Path(os.getenv('CRANS_CACHE', 'crans-source-cache'));CACHE.mkdir(parents=True,exist_ok=True)
X0,Y0=2602000,1128000
CX,CZ=-210.,200.
RINGS,SPOKES,R0,R1=160,720,465,57000
rad=R0*(R1/R0)**(np.arange(RINGS)/(RINGS-1)); dist=np.where(rad<50000,rad,50000+(rad-50000)*6)
ang=np.arange(SPOKES)/SPOKES*2*np.pi
he=X0+CX+dist[:,None]*np.sin(ang);hn=Y0-CZ+dist[:,None]*np.cos(ang)
LL=Transformer.from_crs(2056,4326,always_xy=True)
terrain=np.full(he.shape,np.nan,np.float32)
def tile(z,tx,ty):
 fn=CACHE/f't{z}-{tx}-{ty}.png'; url=f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{tx}/{ty}.png'
 if not fn.exists():
  try:
   with urllib.request.urlopen(url,timeout=25) as r: raw=r.read()
   Image.open(io.BytesIO(raw)).verify();fn.write_bytes(raw)
  except Exception as exc: print('tile unavailable',z,tx,ty,str(exc)[:80]);return None
 a=np.array(Image.open(fn).convert('RGB')).astype(np.float32);return a[:,:,0]*256+a[:,:,1]+a[:,:,2]/256-32768
# Distant sample for actual Alps relief (zoom 10 beyond 20 km and 12 valley)
for lo,hi,z in ((0,2500,14),(2500,12000,12),(12000,25000,11),(25000,1e9,10)):
 m=(dist>=lo)&(dist<hi); e,n=he[m],hn[m];x,y=LL.transform(e,n); k=2**z
 u=(x+180)/360*k;v=(1-np.arcsinh(np.tan(np.radians(y)))/np.pi)/2*k
 uu=np.floor(u).astype(int);vv=np.floor(v).astype(int);both=set(zip(uu.ravel(),vv.ravel()));out=np.full(u.shape,np.nan,np.float32)
 def load(t):return t,tile(z,*t)
 with ThreadPoolExecutor(4) as pool:
  for (tx,ty),a in pool.map(load,both):
   if a is not None:
    q=(uu==tx)&(vv==ty);out[q]=nd.map_coordinates(a,[(v[q]-ty)*256-.5,(u[q]-tx)*256-.5],order=1,mode='nearest')
 terrain[m]=out
 print('global tiles',z,len(both),'finite',np.isfinite(out).mean(),flush=True)
# Replace native pixels wherever we have them: 2m Swiss ALTI3D and 10m ALTIRegio
for path in P.glob('terrain/*_2_*.tif'):
 with rasterio.open(path) as f:
  left,bottom,right,top=f.bounds;q=(he>=left)&(he<right)&(hn>=bottom)&(hn<top)
  if q.any():
   a=f.read(1);co=nd.map_coordinates(a,[(top-hn[q])/2-.5,(he[q]-left)/2-.5],order=1,mode='nearest');terrain[q]=co
for path in [*P.glob('panorama/*.xyz.zip'),*CACHE.glob('swissaltiregio_*.xyz.zip')]:
 try:
  key=path.name.split('_')[1];e,n=map(int,key.split('-'));e*=1000;n*=1000
  q=(he>=e)&(he<e+10000)&(hn>=n)&(hn<n+10000)
  if not q.any():continue
  with zipfile.ZipFile(path) as f:
   name=next(i for i in f.namelist() if i.endswith('.xyz'))
   with f.open(name) as s:xyz=np.loadtxt(s,dtype=np.float32,skiprows=1)
   # coordinates read from first column, use index directly so source row order is immaterial
   i=np.floor((xyz[:,1]-n)/10).astype(int);j=np.floor((xyz[:,0]-e)/10).astype(int)
   a=np.full((1000,1000),np.nan,np.float32);v=(i>=0)&(j>=0)&(i<1000)&(j<1000)
   a[i[v],j[v]]=xyz[v,2]
   # Max-sampling of distant terrain: a 500m angular/radial footprint
   # avoids losing summit silhouettes between kilometre-scale ring samples.
   if path.parent==CACHE:
    a=nd.maximum_filter(np.nan_to_num(a,nan=-9999),size=51)
   coords=nd.map_coordinates(a,[(hn[q]-n)/10-.5,(he[q]-e)/10-.5],order=1,mode='nearest')
   col=terrain[q];terrain[q]=np.where(np.isfinite(coords),coords,col)
  print('Swiss ring',key,int(q.sum()),flush=True)
 except Exception as exc:print('Swiss ring parse error',path,exc)
# Local survey overwrites native coarse region once again to ensure accurate seam.
for path in P.glob('terrain/*_2_*.tif'):
 with rasterio.open(path) as f:
  l,b,r,t=f.bounds;q=(he>=l)&(he<r)&(hn>=b)&(hn<t)
  if q.any():terrain[q]=nd.map_coordinates(f.read(1),[(t-hn[q])/2-.5,(he[q]-l)/2-.5],order=1,mode='nearest')
missing=~np.isfinite(terrain);print('missing frac',missing.mean())
if missing.any():
 if missing.mean()>.07:raise RuntimeError('Too many missing horizon samples')
 terrain[missing]=terrain[tuple(nd.distance_transform_edt(missing,return_distances=False,return_indices=True))][missing]
np.savez_compressed(CACHE/'horizon.npz',absolute=terrain,rad=rad,dist=dist)
print('Horizon',terrain.min(),terrain.max(),flush=True)
