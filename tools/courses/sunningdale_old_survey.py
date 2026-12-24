"""England Environment Agency 2022 ground / surface tiles, native 1m for all
playing surfaces; SE scenery-only gap covered by 2m Environment Agency DTM/DSM.
Set SUNNINGDALE_SURVEY to directory containing survey.npz (see docs)."""
import os
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
from rasterio.features import rasterize
import rasterio, shapely
BOX=(493950,164650,496100,166750)
SHAPE=(BOX[3]-BOX[1],BOX[2]-BOX[0])
def make_mosaic(source, destination):
    """Build from original or cropped official survey GeoTIFFs; no fabricated cells."""
    source=Path(source); w,s,e,n=BOX; shape=(n-s,e-w)
    result={}
    for kind in ('dtm','dsm'):
        a=np.full(shape,np.nan,np.float32)
        # Read southeast scenery first (upsample 2m), then native 1m always wins.
        paths=[source/('SU96se_DTM_2m.tif' if kind=='dtm' else 'SU96se_FZ_DSM_2m.tif'), *sorted(source.glob(kind+'-*.tif'))]
        for path in paths:
            if not path.exists():continue
            with rasterio.open(path) as d:
                u=np.full(shape,np.nan,np.float32)
                reproject(rasterio.band(d,1),u,dst_transform=from_origin(w,n,1,1),dst_crs=27700,dst_nodata=np.nan,resampling=Resampling.bilinear)
                mask=np.isfinite(u);a[mask]=u[mask]
        if not np.isfinite(a).all():raise ValueError(f'Survey gaps in {kind}')
        result['ground' if kind=='dtm' else 'top']=a
    np.savez_compressed(destination,**result,box=BOX)

class Survey:
    def __init__(self):
        # Crop has an extra 50m margin, needed by terrain/export and the native-survey blend.
        self.BOX=BOX;self.SHAPE=SHAPE;self._data=None
    def load(self):
        if self._data is None:
            path=Path(os.environ.get('SUNNINGDALE_SURVEY',Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'sunningdale-old-survey'))/'survey.npz'
            if not path.exists():make_mosaic(path.parent,path)
            with np.load(path) as a:
                ground,top=a['ground'],a['top'];assert tuple(a['box'])==BOX
            if not (np.isfinite(ground).all() and np.isfinite(top).all()):raise ValueError('Incomplete native survey mosaic')
            above=np.maximum(0,top-ground);self._data=(ground,above)
        return self._data
    def _crop(self,a,W,S,E,N):
        W,S,E,N=map(int,(W,S,E,N));w,s,e,n=BOX
        assert w<=W<E<=e and s<=S<N<=n, (W,S,E,N)
        return a[n-N:n-S,W-w:E-w]
    def dem(self,W,S,E,N):return self._crop(self.load()[0],W,S,E,N)
    def around(self,e,n):
        g,_=self.load();w,s,E,N=BOX
        v=nd.map_coordinates(g[::2,::2],[(N-n)/2-.25,(e-w)/2-.25],order=1,mode='nearest')
        return np.where((e>w)&(e<E)&(n>s)&(n<N),v,np.nan)
    def cloud(self,W,S,E,N,roof):
        ground=self.dem(W,S,E,N);up=self._crop(self.load()[1],W,S,E,N)
        r,c=np.nonzero(up>2.3);x=W+c+.5;y=N-r-.5
        # 1m canopy/roof surface cells provide the true measured crown heights, not a fabricated woodland.
        return np.c_[x,y,ground[r,c]+up[r,c],np.where(roof(x,y),6,5)].astype(np.float32)
    def plant(self,turf,built,hard,edge,mask):
        w,s,e,n=BOX;g,up=self.load();rng=np.random.default_rng(1231)
        planted_distance=nd.distance_transform_edt(~turf).astype(np.float32)
        woods=nd.uniform_filter((up>3.5).astype(np.float32),9)>.18
        scrub=(up>=.28)&(up<1.85)&~woods&~built&~hard&~mask&(planted_distance>1.2)&(planted_distance<28)
        scrub&=nd.uniform_filter(scrub.astype(np.float32),5)>.19
        # Heather on actual low canopy, mingled with sandy golden rough, as photographed in late summer.
        grass=np.zeros(self.SHAPE,np.float32); band=(planted_distance>1.3)&(planted_distance<27)&~woods&~built&~hard&~mask
        grass[band]=.12+np.minimum(.18,.1*up[band]);grass[scrub]=np.minimum(.75,.30+.4*up[scrub]);
        # One roughly 1m to 2m mat per selected measured low-canopy cell cluster, then custom local scenery draws the blooms.
        shrubs=[];near=edge.buffer(8);shapely.prepare(near)
        for r in range(3,self.SHAPE[0]-2,3):
            for c in np.flatnonzero(scrub[r,3::3])*3+3:
                if rng.random()>.58:continue
                x,z=w+c+.5-495000,166000-(n-r-.5)
                if near.contains(shapely.Point(x,z)):shrubs.append((round(x,2),round(z,2),round(float(np.clip(.55+up[r,c]*.47,.62,1.42)),2)))
        return grass,shrubs
