"""2018 Kansas 3DEP measured ground and sampled canopy. Raw data kept in TEX_SURVEY."""
import os, numpy as np, rasterio
from pathlib import Path
from scipy import ndimage as nd
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling
ROOT=Path(os.environ.get('TEX_SURVEY','/tmp/tex-consolver-survey'))
W,S,E,N=636245,4167845,637555,4170105
SHAPE=(N-S,E-W)
def dem(w,s,e,n):
 assert (w,s,e,n)==(W,S,E,N)
 with rasterio.open(ROOT/'dem.tif') as ds: d=ds.read(1).astype(np.float32)
 assert d.shape==SHAPE and np.isfinite(d).all() and 385<d.min()<d.max()<420
 return d
def photo():
 target=ROOT/'photo.npy'
 if target.exists():return np.load(target,mmap_mode='r')
 a=np.zeros((3,SHAPE[0]*2,SHAPE[1]*2),np.uint8);t=from_origin(W,N,.5,.5)
 for name in ['naip-4167845.tif','naip-4168975.tif']:
  with rasterio.open(ROOT/name) as ds:
   for k in range(3):
    reproject(rasterio.band(ds,k+1),a[k],dst_transform=t,dst_crs=26914,resampling=Resampling.bilinear,src_nodata=0,dst_nodata=0,init_dest_nodata=False)
 a=np.moveaxis(a,0,-1);assert (a.sum(-1)>0).mean()>.99
 np.save(target,a);return a
def around(e,n):
 d=dem(W,S,E,N); result=np.full(np.shape(e),np.nan);take=(e>=W)&(e<E)&(n>S)&(n<=N)
 result[take]=nd.map_coordinates(d,[N-n[take]-.5,e[take]-W-.5],order=1,mode='nearest');return result
def cloud(w,s,e,n,roofs):
 assert (w,s,e,n)==(W,S,E,N)
 # The EPT 2018 B5 top-sampling is depth 9. All ground terrain comes from
 # the independent continuous 1m laser DEM; sample points only locate vegetation/roofs.
 p=np.load(ROOT/'pts.npy',mmap_mode='r')
 d=dem(w,s,e,n); ground=nd.map_coordinates(d,[n-p[:,1]-.5,p[:,0]-w-.5],order=1,mode='nearest')
 raw_up=p[:,2]-ground;offset=float(np.median(raw_up[p[:,3]==2]))
 up=raw_up-offset
 assert abs(offset)<3,offset
 take=(up>1.3)&(up<30)&~np.isin(p[:,3],[7,18,9])
 q=p[take].copy();q[:,2]-=offset
 print('usable canopy point returns',len(q),'ground offset',offset,flush=True)
 # retain maximal height per half-metre cell, plus roof samples separately.
 width=int((e-w)*2); rr=np.floor((n-q[:,1])*2).astype(np.int32);cc=np.floor((q[:,0]-w)*2).astype(np.int32)
 key=rr.astype(np.int64)*width+cc
 idx=np.lexsort((q[:,2],key))
 good=np.r_[key[idx][1:]!=key[idx][:-1],True]
 q=q[idx[good]]
 q[roofs(q[:,0],q[:,1]),3]=6
 print('half-metre sampled returns',len(q),flush=True)
 return q
