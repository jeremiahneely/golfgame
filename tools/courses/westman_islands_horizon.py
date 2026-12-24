from pathlib import Path
import numpy as np
from pyproj import Transformer
from scipy import ndimage as nd
from PIL import Image
import io,urllib.request,sys
from concurrent.futures import ThreadPoolExecutor
RINGS,SPOKES,R0,R1=160,360,590,45000;cx,cz=600,620
rad=R0*(R1/R0)**(np.arange(RINGS)/(RINGS-1));ang=np.arange(SPOKES)*2*np.pi/SPOKES
he=434500+cx+rad[:,None]*np.sin(ang); hn=327200-cz+rad[:,None]*np.cos(ang)
lo,la=Transformer.from_crs(3057,4326,always_xy=True).transform(he,hn)
res=np.zeros_like(he)
# Distant terrain (outside 5m Iceland data) only: actual regional tiles at 10/12.
jobs=[]
for z,m in [(12,(rad[:,None]>=6000)&(rad[:,None]<12000)),(10,rad[:,None]>=12000)]:
 k=2**z;u=(lo+180)/360*k;v=(1-np.arcsinh(np.tan(np.radians(la)))/np.pi)*.5*k
 m=np.broadcast_to(m,he.shape); xx=u.astype(int);yy=v.astype(int)
 for i,j in sorted(set(zip(xx[m],yy[m]))):
  mask=m&(xx==i)&(yy==j);jobs.append((z,int(i),int(j),mask,u[mask],v[mask]))
def get(job):
 z,x,y,m,u,v=job
 try:
  url=f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'
  with urllib.request.urlopen(url,timeout=20) as r:p=r.read()
  a=np.asarray(Image.open(io.BytesIO(p)).convert('RGB')).astype(np.float32)
  h=a[:,:,0]*256+a[:,:,1]+a[:,:,2]/256-32768
  return m,nd.map_coordinates(h,[(v-y)*256-.5,(u-x)*256-.5],order=1,mode='nearest')
 except Exception as e:print(z,x,y,e,flush=True);return m,np.zeros_like(u)
print('jobs',len(jobs),flush=True)
with ThreadPoolExecutor(4) as ex:
 for m,v in ex.map(get,jobs):res[m]=v
np.save(Path(sys.argv[1])/'westman-horizon-terrarium.npy',res)
print('max',res.max(),flush=True)
