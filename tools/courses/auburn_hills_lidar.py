"""Fetch USGS 3DEP KS Statewide B5 2018 actual lidar canopy to a 1m grid."""
import urllib.request,json,io,time,numpy as np
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import laspy,rasterio
from scipy.ndimage import map_coordinates
from pyproj import Transformer
URL='https://usgs-lidar-public.s3.amazonaws.com/KS_Statewide_B5_2018/'
W,S,E,N=630835,4169765,634105,4171225
MERC=Transformer.from_crs(26914,3857,always_xy=True)
def fetch(key):
 for i in range(4):
  try:return urllib.request.urlopen(URL+key,timeout=90).read()
  except Exception as e:
   if i==3:raise
   print('retry',key,e,flush=True);time.sleep(i+1)
b=json.loads(fetch('ept.json'))['bounds']; mx,my=MERC.transform([W,W,E,E],[S,N,S,N]);x0,x1,y0,y1=min(mx),max(mx),min(my),max(my)
tree={}
def load(k):
 p=Path('hierarchy.json') if k=='0-0-0-0' else Path('hierarchies')/(k+'.json')
 p.parent.mkdir(exist_ok=True)
 if not p.exists():p.write_bytes(fetch(f'ept-hierarchy/{k}.json'))
 tree.update({a:c for a,c in json.loads(p.read_bytes()).items() if a not in tree or c!=-1})
load('0-0-0-0');stack,keys=['0-0-0-0'],[]
while stack:
 k=stack.pop()
 if k not in tree:continue
 d,x,y,z=map(int,k.split('-'));s=(b[3]-b[0])/2**d
 if b[0]+x*s>x1 or b[0]+(x+1)*s<x0 or b[1]+y*s>y1 or b[1]+(y+1)*s<y0:continue
 if tree[k]==-1:load(k)
 if tree.get(k,0)>0 and d<=9:keys.append(k)
 if d>=9:continue
 stack += [f'{d+1}-{2*x+i}-{2*y+j}-{2*z+l}' for i in (0,1) for j in (0,1) for l in (0,1)]
print('keys',len(keys),'points',sum(tree[k] for k in keys),flush=True)
with rasterio.open('dem.tif') as d:
 ground=d.read(1);print('DEM',d.bounds,d.shape,d.transform,flush=True)
top=np.full(ground.shape,-9999,np.float32);roof=top.copy()
def read(k):
 p=laspy.read(io.BytesIO(fetch(f'ept-data/{k}.laz')))
 x,y,z,c=np.asarray(p.x),np.asarray(p.y),np.asarray(p.z),np.asarray(p.classification)
 keep=(x>x0)&(x<x1)&(y>y0)&(y<y1)&~np.isin(c,[2,7,9,18])
 x,y=MERC.transform(x[keep],y[keep],direction='INVERSE');zz=z[keep];cls=c[keep]
 keep=(x>=W)&(x<E)&(y>S)&(y<=N);x,y,zz,cls=x[keep],y[keep],zz[keep],cls[keep]
 cc=np.floor(x-W).astype(int);rr=np.floor(N-y).astype(int)
 good=(rr>=0)&(rr<ground.shape[0])&(cc>=0)&(cc<ground.shape[1]);rr,cc,zz,cls=rr[good],cc[good],zz[good],cls[good]
 h=zz-ground[rr,cc];good=(h>1.3)&(h<32)
 return rr[good],cc[good],zz[good],cls[good]
with ThreadPoolExecutor(12) as ex:
 for i,(r,c,z,cls) in enumerate(ex.map(read,keys)):
  np.maximum.at(top,(r,c),z)
  g=cls==6;np.maximum.at(roof,(r[g],c[g]),z[g])
  if i%10==0:print(i,len(keys),'top cells',int((top>0).sum()),flush=True)
np.savez_compressed('lidar-grid-9.npz',top=top,roof=roof)
print('canopy',int((top>0).sum()),'roof',int((roof>0).sum()),flush=True)
