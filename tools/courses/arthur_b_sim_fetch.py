import io, json, urllib.request as u, urllib.parse, numpy as np, laspy, sys, time, os
from pathlib import Path
from pyproj import Transformer
from concurrent.futures import ThreadPoolExecutor
import rasterio
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
from scipy import ndimage
W,S,E,N=643360,4173070,644580,4174610
SHAPE=N-S,E-W
root=Path(os.environ.get('SIM_SURVEY','/tmp/arthur-b-sim-survey')); root.mkdir(exist_ok=True,parents=True); os.chdir(root); endpoint='https://usgs-lidar-public.s3.amazonaws.com/KS_Statewide_B5_2018/'
merc=Transformer.from_crs(32614,3857,always_xy=True)
utm=Transformer.from_crs(3857,32614,always_xy=True)
def fetch(url):
 for n in range(3):
  try: return u.urlopen(url,timeout=90).read()
  except Exception:
   if n==2: raise
def dem():
 if Path('dem.tif').exists():
  with rasterio.open('dem.tif') as k:
   out=np.full(SHAPE,np.nan,np.float32); reproject(rasterio.band(k,1),out,dst_crs='EPSG:32614',dst_transform=from_origin(W,N,1,1),dst_nodata=np.nan,resampling=Resampling.bilinear)
   print('dem export', np.nanmin(out),np.nanmax(out),flush=True); return out
 url='https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/KS_Statewide_2018_A18/TIFF/USGS_1M_14_x64y418_KS_Statewide_2018_A18.tif'
 with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif'):
  with rasterio.open('/vsicurl/'+url) as k:
   out=np.full(SHAPE,np.nan,np.float32); reproject(rasterio.band(k,1),out,dst_crs='EPSG:32614',dst_transform=from_origin(W,N,1,1),dst_nodata=np.nan,resampling=Resampling.bilinear)
   print('dem published',np.nanmin(out),np.nanmax(out),flush=True); return out
def run():
 # Crop points to exact UTM rectangle and rasterize in chunks to limit memory.
 info=json.load(open('ept-b5.json')); b=info['bounds']
 mx,my=merc.transform([W,W,E,E],[S,N,S,N]); x0,x1,y0,y1=min(mx),max(mx),min(my),max(my)
 tree={}; stack=['0-0-0-0']; keys=[]
 def load(k):
  p=fetch(endpoint+'ept-hierarchy/'+k+'.json');tree.update({a:c for a,c in json.loads(p).items() if a not in tree or c!=-1})
 load('0-0-0-0')
 while stack:
  k=stack.pop()
  if k not in tree: continue
  d,x,y,z=map(int,k.split('-')); sz=(b[3]-b[0])/2**d
  if b[0]+x*sz>x1 or b[0]+(x+1)*sz<x0 or b[1]+y*sz>y1 or b[1]+(y+1)*sz<y0 or b[2]+(z+1)*sz<150 or b[2]+z*sz>650:continue
  if tree[k]==-1:load(k)
  if tree.get(k,0)>0:keys.append(k)
  stack += [f'{d+1}-{2*x+i}-{2*y+j}-{2*z+l}' for i in (0,1) for j in (0,1) for l in(0,1)]
 print('tiles',len(keys),sum(tree[k] for k in keys),flush=True)
 top=np.full(SHAPE,-9999,np.float32); roof=np.full(SHAPE,-9999,np.float32); total=np.zeros(SHAPE,np.float32);count=np.zeros(SHAPE,np.uint16)
 def read(k):
  path=root/'cache'/f'{k}.laz';path.parent.mkdir(exist_ok=True)
  if not path.exists():path.write_bytes(fetch(endpoint+'ept-data/'+k+'.laz'))
  p=laspy.read(path); x,y,z,c=np.asarray(p.x),np.asarray(p.y),np.asarray(p.z),np.asarray(p.classification)
  m=(x>=x0)&(x<=x1)&(y>=y0)&(y<=y1)&~np.isin(c,[7,18])
  x,y=utm.transform(x[m],y[m]);z=z[m];c=c[m]
  m=(x>=W)&(x<E)&(y>S)&(y<=N)&(z>300)&(z<550)
  return np.floor(N-y[m]).astype(np.int32).clip(0,SHAPE[0]-1),np.floor(x[m]-W).astype(np.int32),z[m].astype(np.float32),c[m]
 with ThreadPoolExecutor(6) as ex:
  for i,(rr,cc,z,c) in enumerate(ex.map(read,keys)):
   g=c==2
   np.add.at(total,(rr[g],cc[g]),z[g]);np.add.at(count,(rr[g],cc[g]),1)
   vis=np.isin(c,[1,3,4,5,6,13,17])
   np.maximum.at(top,(rr[vis],cc[vis]),z[vis])
   vis=c==6
   np.maximum.at(roof,(rr[vis],cc[vis]),z[vis])
   if i%15==0: print(i,len(keys),flush=True)
 print('ground points',count.sum(),'canopy',int((top>0).sum()),'roof',int((roof>0).sum()),flush=True)
 np.savez_compressed('point-maps.npz',top=top,roof=roof,total=total,count=count)

def download_survey():
 # Export the 1 m topographic raster and four exact half-metre NAIP windows.
 dem_url="https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
 naip_url="https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage"
 common=dict(bboxSR=32614,imageSR=32614,format='tiff',f='image')
 if not Path('ept-b5.json').exists(): Path('ept-b5.json').write_bytes(fetch(endpoint+'ept.json'))
 def get(fn,service,params):
  p=Path(fn)
  if p.exists() and p.stat().st_size>20000:return
  b=fetch(service+'?'+urllib.parse.urlencode(params))
  if len(b)<20000:raise ValueError('Raster export did not return image: '+str(b[:200]))
  p.write_bytes(b)
 if not Path('dem.tif').exists():
  try:get('dem.tif',dem_url,dict(**common,bbox=f'{W},{S},{E},{N}',size=f'{E-W},{N-S}',pixelType='F32'))
  except OSError:pass # the published USGS 1 m product is the fallback
 if not Path('photo.npy').exists():
  jobs=[]
  for w in [643000,644000]:
   for s in [4173000,4174000]:
    a,b,c,d=max(w,W),max(s,S),min(w+1000,E),min(s+1000,N)
    jobs.append((f'naip-{a}-{b}.tif',naip_url,dict(**common,bbox=f'{a},{b},{c},{d}',size=f'{2*(c-a)},{2*(d-b)}',pixelType='U8')))
  with ThreadPoolExecutor(4) as ex:list(ex.map(lambda j:get(*j),jobs))
  shape=(2*(N-S),2*(E-W)); rgb=np.zeros((*shape,3),np.uint8); covered=np.zeros(shape,bool)
  for f in sorted(Path('.').glob('naip-*.tif')):
   with rasterio.open(f) as d:
    for k in range(3):
     a=np.full(shape,np.nan,np.float32);reproject(rasterio.band(d,k+1),a,dst_crs=32614,dst_transform=from_origin(W,N,.5,.5),dst_nodata=np.nan,resampling=Resampling.bilinear)
     ok=np.isfinite(a);rgb[:,:,k][ok]=a[ok].astype(np.uint8);covered|=ok
  assert covered.mean()>.99
  np.save('photo.npy',rgb)
if __name__=='__main__':
 download_survey()
 if not Path('point-maps.npz').exists(): run()
 if not Path('survey.npz').exists():
  p=np.load('point-maps.npz'); c=p['count']; total=p['total']; d=dem()
  assert np.isfinite(d).all() and 300<d.min()<=d.max()<500
  # EPT z datum can differ from surveyed orthometric DEM; estimate robust offset in shared ground cells.
  g=c>0; raw=np.divide(total,c,out=d.copy(),where=g); off=float(np.median((raw-d)[g]));print('point cloud ground offset',off,flush=True)
  correction=np.clip(raw-off-d,-.3,.3)
  wt=ndimage.gaussian_filter(g.astype(np.float32),.7);corr=ndimage.gaussian_filter(correction*g,.7)/np.maximum(wt,1e-5)
  d+=(np.clip(wt*2,0,1)*corr).astype(np.float32)
  np.savez_compressed('survey.npz',dem=d,top=p['top']-off,roof=p['roof']-off)
