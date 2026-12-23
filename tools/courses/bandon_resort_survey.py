"""Shared DOGAMI 3-foot bare-earth and highest-return state mosaics for Bandon resort.

Source: https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/
Native vertical feet, converted to metres; exported to UTM 10N on a 1 m grid.
The mosaic combines surveys of differing dates, not necessarily current construction.
Run export script to recreate the local data; course builds only read necessary windows.
"""
import os
from pathlib import Path
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from scipy import ndimage as nd
ROOT = Path(os.environ.get("BANDON_SURVEY", "/tmp/bandon-ground"))
SEA = 1.2

def _read(kind,w,s,e,n):
    with rasterio.open(ROOT / (kind + "-utm.tif")) as d:
        win = from_bounds(w,s,e,n,d.transform).round_offsets().round_lengths()
        return d.read(1,window=win,boundless=True,fill_value=np.nan)

def dem(w,s,e,n):
    g = _read("terrain",w,s,e,n)
    # The mosaic ends at the sea's edge; no-data west of the coast is seabed.
    missing = ~np.isfinite(g)
    if missing.any():
        if not (~missing).any(): raise ValueError("No DOGAMI ground data in course")
        dist,near=nd.distance_transform_edt(missing,return_indices=True)
        nearby=g[tuple(near)]
        g[missing]=np.where(nearby[missing]<SEA+3, np.minimum(nearby[missing],SEA-.05)-.014*dist[missing],nearby[missing])
    return g

def cloud(w,s,e,n,roofs):
    g=dem(w,s,e,n)
    top=_read("surface",w,s,e,n)
    high=top-g
    # Samples are one-metre DSM cells, not individual lidar returns. Bare ground
    # is omitted except under buildings, which use the actual elevation there.
    r,c=np.nonzero(np.isfinite(high) & (high>1.2) & (high<45))
    x=w+c+.5; y=n-r-.5
    roof=roofs(x,y)
    return np.c_[x,y,top[r,c],np.where(roof,6,5)]

def around(e,n):
    with rasterio.open(ROOT / "terrain-utm.tif") as d:
        result=np.full(np.shape(e),np.nan)
        take=(e>=d.bounds.left)&(e<d.bounds.right)&(n>d.bounds.bottom)&(n<=d.bounds.top)
        if not take.any(): return result
        w,s,ee,nn = np.floor(e[take].min())-1,np.floor(n[take].min())-1,np.ceil(e[take].max())+1,np.ceil(n[take].max())+1
        a=_read("terrain",w,s,ee,nn)
        result[take]=nd.map_coordinates(a,[nn-n[take]-.5,e[take]-w-.5],order=1,mode="nearest")
        return result
