"""Public Kartverket 1m terrain/DOM and 10m surrounding ground. See lofoten-links.md."""
import os
from pathlib import Path
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from scipy import ndimage as nd
SEA=.55
ROOT=Path(os.environ.get('LOFOTEN_SURVEY',Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'lofoten-survey'))
class Survey:
    def __init__(self,box):
        self.BOX=tuple(map(int,box));w,s,e,n=self.BOX;self.SHAPE=(n-s,e-w)
        self.raw=self.read('dtm-core.vrt',*self.BOX)
        top=self.read('dom-core.vrt',*self.BOX)
        self.up=np.clip(np.nan_to_num(top-self.raw),0,25)
        low=(self.raw<SEA+.06)|~np.isfinite(self.raw)
        label,_=nd.label(low)
        border=np.unique(np.r_[label[0],label[-1],label[:,0],label[:,-1]])
        self.wet=(label>0)&np.isin(label,border[border>0])
        self.g=np.where(self.wet & (self.raw<.15),SEA-2.3,np.where(np.isfinite(self.raw),self.raw,SEA-2.3)).astype(np.float32)
    def read(self,f,w,s,e,n):
        with rasterio.open(ROOT/f) as d:
            a=d.read(1,window=from_bounds(w,s,e,n,d.transform),boundless=False,masked=True).filled(np.nan).astype(np.float32)
            a[(a<-100)|(a>1300)]=np.nan
            return a
    def dem(self,w,s,e,n):
        assert tuple(map(int,(w,s,e,n)))==self.BOX
        return self.g
    def cloud(self,w,s,e,n,roofs):
        r,c=np.nonzero((self.up>1.25)&~self.wet)
        x=w+c+.5;y=n-r-.5
        return np.c_[x,y,self.g[r,c]+self.up[r,c],np.where(roofs(x,y),6,5)]
    def around(self,e,n):
        with rasterio.open(ROOT/'dtm-regional-10m.tif') as d:
            a=d.read(1,masked=True).filled(np.nan);w,s,E,N=d.bounds
        v=nd.map_coordinates(np.nan_to_num(a,nan=SEA-3),[(N-n)/10-.5,(e-w)/10-.5],order=1,mode='nearest')
        return np.where((e>w)&(e<E)&(n>s)&(n<N),v,np.nan)
