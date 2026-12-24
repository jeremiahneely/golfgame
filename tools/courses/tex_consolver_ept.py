import json, io, urllib.request,time,sys, pathlib
import numpy as np,laspy
from pyproj import Transformer
from concurrent.futures import ThreadPoolExecutor
from scipy.ndimage import maximum_filter
EPT='https://usgs-lidar-public.s3.amazonaws.com/KS_Statewide_B5_2018/'
W,S,E,N=636245,4167845,637555,4170105
CACHE=pathlib.Path('ept-cache'); CACHE.mkdir(exist_ok=True)
def get(name):
 f=CACHE/name.replace('/','_')
 if f.exists() and f.stat().st_size:return f.read_bytes()
 for i in range(3):
  try:
   d=urllib.request.urlopen(EPT+name,timeout=45).read();f.write_bytes(d);return d
  except Exception as e:
   if i==2: raise
   time.sleep(1)
def collect(depth=11):
 info=json.loads(get('ept.json'));b=info['bounds']; MERC=Transformer.from_crs(26914,3857,always_xy=True)
 mx,my=MERC.transform([W,W,E,E],[S,N,S,N]);x0,x1,y0,y1=min(mx),max(mx),min(my),max(my)
 tree={}
 def load(k): tree.update({a:c for a,c in json.loads(get('ept-hierarchy/'+k+'.json')).items() if a not in tree or c!=-1})
 load('0-0-0-0');stack=['0-0-0-0'];keys=[]
 while stack:
  k=stack.pop()
  if k not in tree:continue
  d,x,y,z=map(int,k.split('-'));s=(b[3]-b[0])/2**d
  if b[0]+x*s>x1 or b[0]+(x+1)*s<x0 or b[1]+y*s>y1 or b[1]+(y+1)*s<y0 or d>depth:continue
  if tree[k]==-1:load(k)
  if tree.get(k,0)>0:keys.append(k)
  if d<depth:stack += [f'{d+1}-{2*x+i}-{2*y+j}-{2*z+l}' for i in (0,1) for j in (0,1) for l in (0,1)]
 print('keys',len(keys),'points',sum(tree[k] for k in keys),'depths', {d:sum(tree[k] for k in keys if int(k.split('-')[0])==d) for d in range(depth+1)},flush=True)
 def read(k):
  p=laspy.read(io.BytesIO(get('ept-data/'+k+'.laz')))
  x,y=np.asarray(p.x),np.asarray(p.y);m=(x>x0)&(x<x1)&(y>y0)&(y<y1)
  e,n=MERC.transform(x[m],y[m],direction='INVERSE');mm=(e>W)&(e<E)&(n>S)&(n<N)
  return np.c_[e[mm],n[mm],np.asarray(p.z)[m][mm],np.asarray(p.classification)[m][mm]]
 with ThreadPoolExecutor(12) as ex:
  ps=[]
  for i,p in enumerate(ex.map(read,keys)):
   ps.append(p)
   if i%20==0:print(i,len(p),flush=True)
 return np.concatenate(ps)
if __name__=='__main__':
 P=collect(int(sys.argv[1]) if len(sys.argv)>1 else 10);print(P.shape,P.min(0),P.max(0),flush=True);np.save('pts.npy',P)
