"""Measured Kansas 2018 3DEP bare earth, UTM NAD83 zone 14, plus satellite canopy-height estimates.
Raw survey inputs and exact georeferencing are described in macdonald.md.
"""
import os
from pathlib import Path
import numpy as np, rasterio
from PIL import Image
from scipy import ndimage as nd
ROOT=Path(os.environ.get('MACDONALD_SURVEY','/tmp/macdonald-survey'))
W0,S0,E0,N0=649995,4172995,651705,4175005
X0,Y0=650000,4175000
EXTENT=(250,1370,100,1530)
W,S,E,N=X0+EXTENT[0]-5,Y0-EXTENT[3]-5,X0+EXTENT[1]+5,Y0-EXTENT[2]+5
r0,c0=N0-N,W-W0
r1,c1=r0+N-S,c0+E-W
def crop(a):return a[r0:r1,c0:c1]
def dem(w,s,e,n):
    assert (w,s,e,n)==(W,S,E,N)
    with rasterio.open(ROOT/'dem.tif') as ds: return crop(ds.read(1)).astype(np.float32)
def arrays():
    d=np.load(ROOT/'canopy-meta.npz')
    return crop(d['dem']),crop(d['top']),crop(d['roof']),crop(d['count'])

def cloud(w,s,e,n,roofs):
    d,t,r,_=arrays()
    assert (w,s,e,n)==(W,S,E,N)
    # The ordinary generator accepts point clouds. Convert the continuous CHM
    # raster to one representative canopy-height point per 1m cell; these are
    # satellite model estimates, not individual laser returns.
    rr,cc=np.nonzero((t>1.1)&(t<36))
    z=t[rr,cc]+d[rr,cc];x=w+cc+.5;y=n-rr-.5
    cls=np.full(len(rr),5)
    print('canopy/roof cells',len(rr),'roof-class cells',(cls==6).sum(),flush=True)
    return np.c_[x,y,z,cls]
def photo():
    a=np.asarray(Image.open(ROOT/'aerial-mosaic.png').convert('RGB'))
    return a[2*r0:2*r1,2*c0:2*c1].copy()
def around(e,n):
    d=dem(W,S,E,N);out=np.full(np.shape(e),np.nan);m=(e>=W)&(e<E)&(n>S)&(n<=N)
    out[m]=nd.map_coordinates(d,[N-n[m]-.5,e[m]-W-.5],order=1,mode='nearest')
    return out
