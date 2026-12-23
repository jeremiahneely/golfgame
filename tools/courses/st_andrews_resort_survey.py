"""Scottish 50 cm phase-five lidar for the St Andrews Links courses.

Data: Scottish Government + Fugro, Phase 5 (2020–2021), OGL v3.
https://registry.opendata.aws/scottish-lidar/
DTM is averaged to 1m, DSM max-pooled to preserve roof/canopy returns.
Sea below high water is visually connected to the surveyed coastline; absent
offshore DTM cells receive an estimated shallow bed. No terrain from a game map.
"""
import collections, concurrent.futures, io, math, os, sys
from pathlib import Path
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from rasterio.features import shapes
from rasterio.transform import from_origin
from scipy import ndimage as nd
import shapely
import requests

SEA = 2.2
REGIONS = {'links': (347500,716600,351200,720000),
           'castle': (352100,714300,355000,716400),
           'craigtoun': (346400,713300,349500,715500)}
ROOT = Path(os.environ.get('COURSE_CACHE','/tmp/course-cache')) / 'st-andrews-resort-survey'
URL = 'https://srsp-open-data.s3.eu-west-2.amazonaws.com/lidar/phase-5/{0}/27700/gridded/{1}_50CM_{2}_PHASE5.tif'

class HttpRange(io.RawIOBase):
    """Seekable signed-public-object reader; HTTPS validated by requests.
    Uses bounded range reads and an LRU cache, rather than downloading 400 MB
    TIFFs each time GDAL opens a small course window."""
    def __init__(self, url):
        self.url=url; self.s=requests.Session()
        r=self.s.head(url,timeout=45); r.raise_for_status(); self.size=int(r.headers['content-length'])
        self.pos=0; self.blocks=collections.OrderedDict(); self.block=4*1024*1024
    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos
    def seek(self,n,w=0):
        self.pos=n if w==0 else self.pos+n if w==1 else self.size+n
        return self.pos
    def read(self,n=-1):
        n=max(0,min(self.size-self.pos,n if n>=0 else self.size)); out=bytearray()
        while n:
            k=self.pos//self.block
            if k not in self.blocks:
                a=k*self.block; b=min(self.size,(k+1)*self.block)-1
                for attempt in range(3):
                    try:
                        r=self.s.get(self.url,headers={'Range':f'bytes={a}-{b}'},timeout=90)
                        r.raise_for_status()
                        if r.status_code!=206 or len(r.content)!=b-a+1: raise IOError(f'Invalid range {a}:{b} status {r.status_code}, bytes {len(r.content)}')
                        self.blocks[k]=r.content; break
                    except Exception:
                        if attempt==2: raise
                if len(self.blocks)>20:self.blocks.popitem(last=False)
            data=self.blocks[k];self.blocks.move_to_end(k);i=self.pos%self.block;l=min(n,len(data)-i)
            out+=data[i:i+l];self.pos+=l;n-=l
        return bytes(out)

def tilename(x,y):
    # All our squares lie in OS grid square NO (300,000 E, 700,000 N).
    x=int(x)-300000;y=int(y)-700000
    return f'NO{x//10000}{y//10000}'+('N' if y%10000>=5000 else 'S')+('E' if x%10000>=5000 else 'W')

def _read_tile(job):
    kind, x,y,w,s,e,n=job; tile=tilename(x,y); url=URL.format(kind,tile,kind.upper())
    cached=ROOT/f'{kind}-{tile}-{w}-{s}-{e}-{n}.npy'
    if cached.exists(): return kind,w,s,e,n,np.load(cached)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
        with rasterio.open(f'{tile}_{kind}.tif',opener=lambda fp,mode='rb':HttpRange(url)) as d:
            window=from_bounds(w,s,e,n,d.transform)
            if kind=='dtm':
                data=d.read(1,window=window,out_shape=(n-s,e-w),resampling=Resampling.average,masked=True)
                a=np.array(data.filled(np.nan),dtype=np.float32)
            else:
                data=d.read(1,window=window,masked=True)
                native=np.array(data.filled(-np.inf),dtype=np.float32)
                a=native.reshape(n-s,2,e-w,2).max((1,3))
                a[~np.isfinite(a)]=np.nan
            a[(a<-50)|(a>500)]=np.nan
    np.save(cached,a)
    print('survey',kind,tile,(w,s,e,n), 'valid',round(float(np.isfinite(a).mean()),3),flush=True)
    return kind,w,s,e,n,a

def build(region):
    ROOT.mkdir(exist_ok=True,parents=True); w,s,e,n=REGIONS[region]
    files={kind:ROOT/f'{region}-{kind}.npy' for kind in ('dtm','dsm')}
    if all(p.exists() for p in files.values()): return
    work={k:np.full((n-s,e-w),np.nan,np.float32) for k in files}
    jobs=[(kind,x,y,max(x,w),max(y,s),min(x+5000,e),min(y+5000,n))
          for kind in work for x in range(w//5000*5000,e,5000) for y in range(s//5000*5000,n,5000)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for f in concurrent.futures.as_completed([pool.submit(_read_tile,j) for j in jobs]):
            k,a,b,c,d,v=f.result(); work[k][n-d:n-b,a-w:c-w]=v
    for k,arr in work.items():
        if not np.isfinite(arr).any(): raise RuntimeError(f'No measured {region} {k}')
        temp=files[k].with_suffix('.tmp.npy');np.save(temp,arr);temp.replace(files[k])
    print('READY',region,flush=True)

class Survey:
    def __init__(self,box):
        self.BOX=tuple(map(int,box));w,s,e,n=self.BOX;self.SHAPE=(n-s,e-w)
        self.region=max(REGIONS,key=lambda r:max(0,min(e,REGIONS[r][2])-max(w,REGIONS[r][0]))*max(0,min(n,REGIONS[r][3])-max(s,REGIONS[r][1])))
        self._data=None
    def _region_data(self):
        if self._data is None:
            build(self.region)
            w,s,e,n=REGIONS[self.region]
            ground=np.asarray(np.load(ROOT/f'{self.region}-dtm.npy',mmap_mode='r'))
            top=np.asarray(np.load(ROOT/f'{self.region}-dsm.npy',mmap_mode='r'))
            miss=~np.isfinite(ground)
            if self.region=='craigtoun':
                if miss.any(): ground=ground[tuple(nd.distance_transform_edt(miss,return_distances=False,return_indices=True))]
            else:
                ground=np.where(miss,SEA-2.5,ground)
            above=np.where(miss,0,np.maximum(0,np.nan_to_num(top-ground))).astype(np.float32)
            if self.region=="links":
                from st_andrews_outhead import recharge
                ground=recharge(ground,REGIONS[self.region])
            self._data=ground,above,miss
        return self._data
    def _window(self,arr,W,S,E,N,fill=np.nan):
        W,S,E,N=(int(v) for v in (W,S,E,N)); w,s,e,n=REGIONS[self.region]
        if w<=W<=E<=e and s<=S<=N<=n: return arr[n-N:n-S,W-w:E-w]
        out=np.full((N-S,E-W),fill,np.float32)
        a,b,c,d=max(w,W),max(s,S),min(e,E),min(n,N)
        if a<c and b<d:out[N-d:N-b,a-W:c-W]=arr[n-d:n-b,a-w:c-w]
        return out
    def dem(self,W,S,E,N):
        a=self._window(self._region_data()[0],W,S,E,N)
        if not np.isfinite(a).any():raise ValueError(f'Outside surveyed region {self.region}: {(W,S,E,N)}')
        missing=~np.isfinite(a)
        if missing.any():raise ValueError(f'Detailed extent exceeds surveyed mosaic {REGIONS[self.region]}: {(W,S,E,N)}')
        return a
    def around(self,e,n):
        g,_,_=self._region_data();w,s,E,N=REGIONS[self.region]
        v=nd.map_coordinates(g[::2,::2],[(N-n)/2-.25,(e-w)/2-.25],order=1,mode='nearest')
        return np.where((e>w)&(e<E)&(n>s)&(n<N),v,np.nan)
    def cloud(self,W,S,E,N,roofs):
        g=self.dem(W,S,E,N); up=self._window(self._region_data()[1],W,S,E,N,0)
        r,c=np.nonzero(up>1); x=W+c+.5;y=N-r-.5
        return np.c_[x,y,g[r,c]+up[r,c],np.where(roofs(x,y),6,5)]
    def wet(self):
        g=self.dem(*self.BOX);w,s,e,n=self.BOX
        below=g<SEA+.06; labels,num=nd.label(below,structure=np.ones((3,3)))
        perimeter=np.unique(np.r_[labels[0],labels[-1],labels[:,0],labels[:,-1]])
        return (labels>0)&np.isin(labels,perimeter[perimeter>0])
    def sea_polygons(self,frame):
        wet=self.wet();w,s,e,n=self.BOX;out=[]
        for geom,_ in shapes(wet.astype(np.uint8),mask=wet,transform=from_origin(w,n,1,1)):
            p=shapely.geometry.shape(geom).buffer(0).simplify(1.5)
            for q in getattr(p,'geoms',[p]):
                if q.geom_type=='Polygon' and q.area>140:
                    out.append([frame(x,y) for x,y in list(q.exterior.coords)[:-1]])
        return out
    def plant(self,turf,built,hard,edge,frame,kind='links'):
        w,s,e,n=self.BOX; shape=self.SHAPE; g=self.dem(w,s,e,n)
        up=self._window(self._region_data()[1],w,s,e,n,0)
        wet=np.zeros(shape,bool) if kind=='heath' else self.wet()
        clear=nd.distance_transform_edt(~turf); housing=nd.binary_dilation(built,iterations=2)
        forest=nd.uniform_filter((up>4.5).astype(np.float32),7)>.25
        bush=(up>.55)&(up<3.6)&~housing&~hard&(clear>2.0)&~forest
        bush &= nd.uniform_filter(bush.astype(np.float32),5)>.32
        rng=np.random.default_rng(1998); drift=nd.gaussian_filter(rng.normal(size=shape).astype(np.float32),7); drift/=max(.001,drift.std())
        hump=g-nd.gaussian_filter(g,9)
        grass=np.clip(.17+.12*hump+.065*drift,.05,.42)*np.clip((clear-1.7)/5,0,1)
        if kind!='heath':
            dune=(g>SEA+.8)&(g<SEA+7)&(nd.distance_transform_edt(~wet)<42)&(up<1.2)
            grass[dune]=np.maximum(grass[dune],np.clip(.45+.10*drift[dune],.22,.72)*np.clip((clear[dune]-2)/5,0,1))
        if kind=='castle':
            slope=np.hypot(*np.gradient(g)); grass[slope>.68]*=.15; bush&=slope<.68
        if kind=='heath':grass*=.85
        grass[bush]=1.15; grass[housing|hard|wet|forest]=0;grass[grass<.10]=0
        near=edge.buffer(55);shapely.prepare(near)
        # Sparse centres from real low canopy clusters; avoid nearby tee and fairway edges.
        shrubs=[]
        for r in range(2,shape[0],3):
            for cc in np.flatnonzero(bush[r,2::3]):
                c=int(cc)*3+2
                if rng.random()>.57:continue
                x,z=frame(w+c+.5,n-r-.5)
                if near.contains(shapely.Point(x,z)):
                    radius=float(np.clip(up[r,c]*.62,.8,1.8))
                    shrubs.append((round(x,2),round(z,2),round(radius,2)))
        return grass.astype(np.float32),shrubs

if __name__=='__main__':
    for k in sys.argv[1:] or REGIONS: build(k)
