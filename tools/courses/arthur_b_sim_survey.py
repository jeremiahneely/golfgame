"""Measured USGS 2018 Kansas Statewide lidar and 1m bare-earth DTM, NAIP at 0.5m.
Local raw-data recipe: arthur_b_sim_fetch.py (EPSG:32614, exact survey window).
"""
import os
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
ROOT=Path(os.environ.get('SIM_SURVEY','/tmp/arthur-b-sim-survey'))
BOX=W,S,E,N=643360,4173070,644580,4174610
SHAPE=N-S,E-W
EXTENT=(-135,1075,-105,1425)
_cached=None
def arrays():
 global _cached
 if _cached is None:
  a=np.load(ROOT/'survey.npz');_cached=(a['dem'],a['top'],a['roof'])
 return _cached
def dem(w,s,e,n):
 assert (w,s,e,n)==BOX,(w,s,e,n)
 return arrays()[0].copy()
def cloud(w,s,e,n,roofs):
 assert (w,s,e,n)==BOX
 d,t,r=arrays()
 rr,cc=np.nonzero((t-d>1.35)&(t-d<34))
 x=w+cc+.5;y=n-rr-.5;z=t[rr,cc]
 c=np.where(roofs(x,y)|((r[rr,cc]>0)&(abs(r[rr,cc]-z)<1.3)),6,5)
 return np.c_[x,y,z,c]
def around(e,n):
 d,_,_=arrays()
 result=np.full(np.shape(e),np.nan);m=(e>=W)&(e<E)&(n>S)&(n<=N)
 result[m]=nd.map_coordinates(d,[N-n[m]-.5,e[m]-W-.5],order=1,mode='nearest')
 return result
def photo():return np.load(ROOT/'photo.npy')
