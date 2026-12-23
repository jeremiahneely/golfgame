"""Export DOGAMI elevation and surface mosaics for the resort."""
import os, pathlib,requests,concurrent.futures as cf, numpy as np,rasterio
from rasterio.transform import from_origin
p=pathlib.Path(os.environ.get('BANDON_SURVEY','/tmp/bandon-ground')); p.mkdir(parents=True,exist_ok=True)
# x west 385000 through 389500, north 4780000..4787500. Tiles 1 metre.
W,S,E,N=385000,4780000,389500,4787500
def tile(j):
 model,w,s,e,n=j
 base='https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/DIGITAL_'+model+'_MODEL_MOSAIC/ImageServer/exportImage'
 path=p/f'{model}-{w}-{s}.tif'
 if path.exists():return path
 r=requests.get(base,params={'bbox':f'{w},{s},{e},{n}','bboxSR':26910,'imageSR':26910,'size':f'{e-w},{n-s}','format':'tiff','pixelType':'F32','interpolation':'RSP_BilinearInterpolation','f':'image'},timeout=120);r.raise_for_status()
 with rasterio.MemoryFile(r.content) as f:
  with f.open() as d:
   a=d.read(1); assert a.shape==(n-s,e-w),a.shape
   print(path.name, np.nanmin(a),np.nanmax(a),flush=True)
 path.write_bytes(r.content); return path
jobs=[(m,w,s,min(w+1500,E),min(s+1500,N)) for m in ['TERRAIN','SURFACE'] for w in range(W,E,1500) for s in range(S,N,1500)]
with cf.ThreadPoolExecutor(6) as ex:
 for f in cf.as_completed([ex.submit(tile,j) for j in jobs]):
  f.result()
for m in ['TERRAIN','SURFACE']:
 a=np.full((N-S,E-W),np.nan,np.float32)
 for _,w,s,e,n in [j for j in jobs if j[0]==m]:
  path=p/f'{m}-{w}-{s}.tif'
  if not path.exists(): raise FileNotFoundError(path)
  with rasterio.open(path) as d:
   v=d.read(1).astype(np.float32); v[(v < -100)|(v>3000)]=np.nan
   a[N-n:N-s,w-W:e-W]=v*.3048
 with rasterio.open(p/f'{m.lower()}-utm.tif','w',driver='GTiff',height=N-S,width=E-W,count=1,dtype='float32',crs=26910,transform=from_origin(W,N,1,1),nodata=np.nan,compress='deflate',predictor=3) as out:out.write(a,1)
 print('DONE',m,np.isfinite(a).mean(),flush=True)
