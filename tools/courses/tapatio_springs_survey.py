"""Tapatio Springs: measured Texas Hill Country terrain and canopy.
3DEP TX Hurricane B2 (2018–19) public-domain LAS tiles and USGS 3DEP DTM
export. NAIP public orthophotos are used for tracing terrain/land cover only.
Run the recipe in tapatio-springs.md to fetch the local survey rasters.
"""
from pathlib import Path
import os, numpy as np, rasterio, laspy, shapely
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling
from scipy import ndimage as nd

ROOT=Path(os.environ.get('TAPATIO_SURVEY','/tmp/tapatio-course'))
EPSG=32614
X0,Y0=517000,3295500
EXTENT=(0,1870,600,1800)
W,S,E,N=X0+EXTENT[0]-5,Y0-EXTENT[3]-5,X0+EXTENT[1]+5,Y0-EXTENT[2]+5
SHAPE=(N-S,E-W); TRANS=from_origin(W,N,1,1)
def ras(path,band,shape=SHAPE,transform=TRANS,resample=Resampling.bilinear):
    out=np.full(shape,np.nan,np.float32)
    with rasterio.open(path) as ds:
        reproject(rasterio.band(ds,band),out,dst_transform=transform,dst_crs=EPSG,dst_nodata=np.nan,resampling=resample)
    return out
def arrays():
    cache=ROOT/'tapatio-survey.npz'
    if cache.exists():
        f=np.load(cache); return f['dem'],f['top'],f['roof']
    # The USGS 3DEP export is a continuous bare-earth elevation surface at
    # approximately one metre. Preserve it wherever no classified ground point exists.
    dem=ras(ROOT/'dem_service.tif',1)
    assert np.isfinite(dem).all() and 450<dem.min()<dem.max()<650
    top=np.full(dem.shape,-9999,np.float32); roof=np.full(dem.shape,-9999,np.float32)
    total=np.zeros(dem.shape,np.float32); count=np.zeros(dem.shape,np.uint16)
    files=[ROOT/f'USGS_LPC_TX_Hurricane_2018_D18_SUPPLEMENTAL_DRRA_14RNT{k}.laz' for k in ['160925','160940','175925','175940']]
    for path in files:
        print('reading',path.name,flush=True)
        with laspy.open(path) as f:
            for pts in f.chunk_iterator(350_000):
                x,y,z=np.asarray(pts.x),np.asarray(pts.y),np.asarray(pts.z)
                cls=np.asarray(pts.classification)
                m=(x>=W)&(x<E)&(y>S)&(y<=N)
                cc=np.floor(x[m]-W).astype(np.int32); rr=np.floor(N-y[m]).astype(np.int32)
                cc=np.clip(cc,0,SHAPE[1]-1);rr=np.clip(rr,0,SHAPE[0]-1)
                zz=z[m].astype(np.float32); c=cls[m]
                height=zz-dem[rr,cc]; good=(height>-1)&(height<32)
                g=(c==2)&(np.abs(height)<1.3)
                np.add.at(total,(rr[g],cc[g]),zz[g]);np.add.at(count,(rr[g],cc[g]),1)
                vis=good & np.isin(c,[1,3,4,5,6,13,17]) & (height>1.25)
                np.maximum.at(top,(rr[vis],cc[vis]),zz[vis])
                m=good & (c==6)
                np.maximum.at(roof,(rr[m],cc[m]),zz[m])
    # Use actual classified ground returns to retain fine green undulations.
    # A robust sub-metre correction makes the 3DEP and classified returns agree;
    # fill no-data cells with the published bare-earth DTM.
    raw=np.divide(total,count,out=dem.copy(),where=count>0)
    correction=np.clip(raw-dem,-.45,.45)
    weight=nd.gaussian_filter((count>0).astype(np.float32),.7)
    corr=nd.gaussian_filter(correction*(count>0),.7)/np.maximum(weight,1e-5)
    dem+=(np.clip(weight*2,0,1)*corr).astype(np.float32)
    print('ground classified cells',int((count>0).sum()),'canopy',int((top>0).sum()),'roof',int((roof>0).sum()),flush=True)
    np.savez_compressed(cache,dem=dem,top=top,roof=roof)
    return dem,top,roof

def dem(w,s,e,n):
    d,t,r=arrays(); assert (w,s,e,n)==(W,S,E,N)
    return d.copy()

def cloud(w,s,e,n,roofs):
    d,t,r=arrays(); assert (w,s,e,n)==(W,S,E,N)
    # One highest observed return per one-metre cell, with classified building
    # returns retained separately so the ordinary course generator can measure roofs.
    rr,cc=np.nonzero((t-d>1.3)&(t-d<30))
    z=t[rr,cc]; x=w+cc+.5;y=n-rr-.5
    classes=np.where(roofs(x,y) | ((r[rr,cc]>0)&(np.abs(r[rr,cc]-z)<1.4)),6,5)
    return np.c_[x,y,z,classes]

def around(e,n):
    d,_,_=arrays()
    result=np.full(np.shape(e),np.nan); take=(e>=W)&(e<E)&(n>S)&(n<=N)
    result[take]=nd.map_coordinates(d,[N-n[take]-.5,e[take]-W-.5],order=1,mode='nearest')
    return result

def photo():
    # NAIP image service exports at 0.5m; use those exact pixels for cover.
    shape=(SHAPE[0]*2,SHAPE[1]*2);dst=from_origin(W,N,.5,.5)
    result=np.zeros((*shape,3),np.uint8); cover=np.zeros(shape,bool)
    for f in sorted(ROOT.glob('naip-*-*.tif')):
        with rasterio.open(f) as ds:
            if ds.bounds.right<W or ds.bounds.left>E or ds.bounds.top<S or ds.bounds.bottom>N: continue
            for k in range(3):
                a=np.full(shape,np.nan,np.float32)
                reproject(rasterio.band(ds,k+1),a,dst_transform=dst,dst_crs=EPSG,dst_nodata=np.nan,resampling=Resampling.bilinear)
                m=np.isfinite(a);result[:,:,k][m]=a[m].astype(np.uint8);cover|=m
    assert cover.mean()>.99,cover.mean()
    return result
