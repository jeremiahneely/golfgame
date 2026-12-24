import numpy as np,rasterio,math
from scipy import ndimage as nd
from pyproj import Transformer
from pathlib import Path
from PIL import Image
import urllib.request,io,concurrent.futures
# Grid is north up, frame is the NW corner of the detail extent.
X0,Z0=1945800,5604300
CX,CZ=1350,1450
R0,R1,RINGS,SPOKES=1080,45000,112,360
rad=R0*(R1/R0)**(np.arange(RINGS)/(RINGS-1))
ang=np.arange(SPOKES)*2*np.pi/SPOKES
x=CX+rad[:,None]*np.sin(ang);z=CZ-rad[:,None]*np.cos(ang)
e,n=X0+x,Z0-z
ll=Transformer.from_crs(2193,4326,always_xy=True); lo,la=ll.transform(e,n)
cache=Path('terrarium');cache.mkdir(exist_ok=True)
def get(q):
 zoom,tx,ty=q; p=cache/f'{zoom}-{tx}-{ty}.png'
 if not p.exists():
  try:
   data=urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{zoom}/{tx}/{ty}.png',timeout=14).read()
   # verify before storing
   with Image.open(io.BytesIO(data)) as im: im.verify()
   p.write_bytes(data)
  except Exception as exc:
   print('tile failed',q,exc,flush=True);return None
 a=np.asarray(Image.open(p).convert('RGB'),dtype='float32')
 return a[:,:,0]*256+a[:,:,1]+a[:,:,2]/256-32768
out=np.full(x.shape,np.nan,dtype='float32')
# Coarse regional terrain first; higher resolution near the cape in addition to native DEM.
for zoom,m in [(10,np.ones(rad.shape,bool)),(12,rad<12000),(14,rad<4000)]:
 k=2**zoom;u=(lo+180)/360*k;v=(1-np.arcsinh(np.tan(np.deg2rad(la)))/np.pi)/2*k
 tx,ty=np.floor(u).astype(int),np.floor(v).astype(int);mask=np.broadcast_to(m[:,None],u.shape)
 keys=list({(zoom,int(a),int(b)) for a,b in zip(tx[mask],ty[mask])})
 print('zoom',zoom,len(keys),flush=True)
 with concurrent.futures.ThreadPoolExecutor(4) as ex:
  for key,tile in zip(keys,ex.map(get,keys)):
   if tile is None:continue
   _,xx,yy=key; sel=(tx==xx)&(ty==yy)&mask
   out[sel]=nd.map_coordinates(tile,[(v[sel]-yy)*256-.5,(u[sel]-xx)*256-.5],order=1,mode='nearest')
with rasterio.open('cape-dem-1m.tif') as d:
 a=d.read(1);a[a< -9000]=np.nan
 xx=(e-d.transform.c)/d.transform.a-.5;yy=(n-d.transform.f)/d.transform.e-.5
 measured=nd.map_coordinates(a,[yy,xx],order=1,mode='constant',cval=np.nan)
 out=np.where(np.isfinite(measured),measured,out)
 # NoData of actual LINZ rectangle is sea, not a land elevation; this corrects bathymetry to sea bed.
 inside=(xx>=0)&(xx<a.shape[1]-1)&(yy>=0)&(yy<a.shape[0]-1)
 out=np.where(inside&~np.isfinite(measured),-4,out)
print('coverage',np.isfinite(out).mean(),'height range',np.nanmin(out),np.nanmax(out),flush=True)
# missing pixels only occur if remote requests fail; use nearest successful azimuth/region.
if np.isnan(out).any():
 out=out[tuple(nd.distance_transform_edt(np.isnan(out),return_distances=False,return_indices=True))]
out=np.maximum(out,-4);out[(out<.15)]=-4
np.savez_compressed('horizon.npz',absolute=out,radius=rad,cx=CX,cz=CZ)
