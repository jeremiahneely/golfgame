"""Retrieve public 3DEP DTM, NAIP imagery and Meta/WRI 1m canopy estimates.
Only outputs local derived raster arrays used by macdonald_survey.py; no
aerial imagery is shipped to players. Run with MACDONALD_SURVEY=/path/to/data.
"""
import os,sys,urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np,rasterio
from PIL import Image
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
ROOT=Path(os.environ.get('MACDONALD_SURVEY','/tmp/macdonald-survey'));ROOT.mkdir(parents=True,exist_ok=True)
W,S,E,N=649995,4172995,651705,4175005
DTM='https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=649995,4172995,651705,4175005&bboxSR=26914&imageSR=26914&size=1710,2010&format=tiff&pixelType=F32&f=image'
NAIP='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage'
META='https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/0231103211.tif'
def fetch(url,path):
    if path.exists():return
    with urllib.request.urlopen(url,timeout=120) as res:path.write_bytes(res.read())
def aerial_tile(p):
    x,y=p;f=ROOT/f'aerial-{x}-{y}.tif'
    fetch(f'{NAIP}?bbox={x},{y},{x+1000},{y+1000}&bboxSR=26914&imageSR=26914&size=2000,2000&format=tiff&pixelType=U8&f=image',f)
    return f
fetch(DTM,ROOT/'dem.tif')
if not (ROOT/'aerial-mosaic.png').exists():
    out=np.zeros((3,(N-S)*2,(E-W)*2),np.uint8)
    with ThreadPoolExecutor(4) as ex:files=list(ex.map(aerial_tile,[(x,y) for x in (649995,650995) for y in (4172995,4173995)]))
    for f in files:
        with rasterio.open(f) as ds:
            for k in range(3):
                reproject(ds.read(k+1),out[k],src_transform=ds.transform,src_crs=ds.crs,dst_transform=from_origin(W,N,.5,.5),dst_crs=26914,resampling=Resampling.nearest,init_dest_nodata=False)
    Image.fromarray(np.moveaxis(out,0,-1)).save(ROOT/'aerial-mosaic.png')
if not (ROOT/'canopy-meta.npz').exists():
    with rasterio.open(ROOT/'dem.tif') as ds:dem=ds.read(1).astype(np.float32)
    assert dem.shape==(N-S,E-W)
    top=np.zeros(dem.shape,np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_TIMEOUT='120'),rasterio.open('/vsicurl/'+META) as ds:
        reproject(rasterio.band(ds,1),top,dst_crs=26914,dst_transform=from_origin(W,N,1,1),dst_nodata=0,resampling=Resampling.bilinear)
    top=np.where((top>1)&(top<40),top,0).astype(np.float32)
    np.savez_compressed(ROOT/'canopy-meta.npz',dem=dem,top=top,roof=np.zeros_like(top),count=(top>0).astype(np.int32))
print('MacDonald raw survey complete:',ROOT)
