"""Derive Pacific Dunes bare sand, turf and gorse from public surveys.

The 2024 US Topo photograph is not shipped. Its colour separates dark coastal
brush, tawny grass, bare sand and irrigated turf. DOGAMI 2020/2009 surface
heights separate low gorse from forest canopy. Plant sizes and fescue depths
remain game estimates. Coordinates north up in the course's metre frame.
"""
from pathlib import Path
import os
import subprocess
import sys
import json

import numpy as np
import shapely
from PIL import Image
from scipy import ndimage as nd
from rasterio.features import shapes, rasterize
from rasterio.transform import from_origin
from pyproj import Transformer

import bandon_resort_survey as elevation

X0, Y0 = 386900,4784000
BOX=W,S,E,N=385745,4783095,387905,4784855
SHAPE = (N-S,E-W)
CACHE=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'pacific-dunes'
AERIAL='OR_Bullards_20240515'
HERE=Path(__file__).resolve().parent
AT=from_origin(W,N,1,1)

def survey_photo():
    p=CACHE/'aerial.png'
    if not p.exists():
        subprocess.run([sys.executable,'-I',str(HERE.parent/'fetch_aerial.py'),AERIAL,'26910',*map(str,BOX),str(p)],check=True)
    return p

def photo1m():
    return np.asarray(Image.open(survey_photo()).convert('RGB').resize(SHAPE[::-1],Image.BOX))

def cover():
    p=nd.gaussian_filter(photo1m().astype(np.float32),(.8,.8,0)); r,g,b=p[...,0],p[...,1],p[...,2]
    light=r+g+b
    pale=(light>480)&(r-b<62)&(g-r<4)
    dark=(light<285)&(g>r-4)
    return pale,dark

def spread(m,n):return nd.distance_transform_edt(~m)<=n
def at(e,n):return e-X0,Y0-n
def mask(polys):return rasterize(polys,SHAPE,transform=AT,all_touched=True).astype(bool) if polys else np.zeros(SHAPE,bool)
def frame(g):return shapely.transform(g,lambda p: np.c_[p[:,0]-X0,Y0-p[:,1]])
def world(g):return shapely.transform(g,lambda p: np.c_[p[:,0]+X0,Y0-p[:,1]])
def noise(n,seed):
    p=nd.gaussian_filter(np.random.default_rng(seed).normal(size=SHAPE).astype(np.float32),n)
    return p/p.std()
def outlines(m,slack,minimum):
    out=[]
    for g,_ in shapes(m.astype(np.uint8),mask=m,transform=AT):
      q=shapely.Polygon(shapely.geometry.shape(g).exterior).buffer(.8).buffer(-.8).simplify(slack)
      for p in getattr(q,'geoms',[q]):
        if p.geom_type!='Polygon' or p.area<minimum:continue
        p=frame(p)
        out.append([[round(x,2),round(z,2)] for x,z in list(p.exterior.coords)[:-1]])
    return out

def add_sand():
    """Generate natural sand outlines, kept separate from the raked mapped bunkers."""
    data=json.loads((HERE/'pacific-dunes-map.json').read_text())
    pale,dark=cover()
    ground=elevation.dem(*BOX)
    wet=ground<elevation.SEA
    shore=nd.distance_transform_edt(~wet)
    clear=nd.distance_transform_edt(wet)
    geo=Transformer.from_crs(4326,26910,always_xy=True)
    def load(name):return [r for r in np.load(CACHE/(name+'.npy'),allow_pickle=True) if r is not None]
    def geom(r):return shapely.transform(shapely.from_wkb(r['geometry']),lambda p:np.column_stack(geo.transform(p[:,0],p[:,1])))
    turf=mask([geom(r).buffer(2) for r in load('land') if r['class'] in ('green','tee','fairway','bunker','driving_range')]
              + [world(shapely.Polygon(p)).buffer(2) for kind in ('tee','fairway','green','bunker') for p in data['add'].get(kind,[])])
    built=mask([geom(r).buffer(5) for r in load('houses')]+[geom(r).buffer(4) for r in load('ways')]+[geom(r) for r in load('lots')])
    beach=nd.binary_opening((shore<190)&(ground<7)&~wet&~(dark&(ground>4.2)),iterations=3)
    lab,_=nd.label(beach); size=np.bincount(lab.ravel()); size[0]=0
    if size.size>1: beach=lab==int(size.argmax())
    bare=nd.binary_opening(pale&~turf&~built&~spread(beach,5)&~wet,iterations=1)
    sand=outlines(beach,1.2,2000)+outlines(nd.gaussian_filter(bare.astype(np.float32),.8)>.53,.75,50)
    target=HERE/'pacific-dunes-sand.json'
    target.write_text(json.dumps(sand,separators=(',',':'))+'\n')
    print('bare sand patches',len(sand))

def plant(turf,built,hard,edge):
    g=elevation.dem(*BOX)
    up=np.maximum(0,elevation._read('surface',*BOX)-g)
    pale,dark=cover()
    clear=nd.distance_transform_edt(~turf)
    wet=g<elevation.SEA; inland=nd.distance_transform_edt(~wet)
    shrub=(up>0.6)&(up<3.8)
    wood=nd.uniform_filter((up>5).astype(np.float32),7)>.24
    house=spread(built,3); sandy=spread(pale,8)
    bush=nd.binary_opening(dark&~house&~wood&~hard&~wet&(clear>2.5)&(shrub|spread(shrub,2)),iterations=1)
    drift=noise(7,3)
    hump=np.clip((g-nd.gaussian_filter(g,9))/.7,-.6,1.6)
    fescue=np.clip(.25+.13*hump+.07*drift,.13,.50)*np.clip((clear-2.5)/5,0,1)
    fescue[fescue<.12]=0
    marram=.72*np.clip(.62+.22*hump+.25*drift,.25,1)*np.clip((clear-1.5)/3,0,1)
    depth=np.where(sandy|((inland<175)&(g>7)),marram,fescue)
    depth[bush]=1.15
    depth[house|hard|wet|wood|((g<5.5)&(inland<170))|(pale&(nd.uniform_filter(pale.astype(np.float32),9)>.55))]=0
    # Gorse positions inferred from low canopy returns and the dark brush in the
    # photograph, not scattered randomly across the landing areas.
    usable=mask([world(edge)])
    spots=[]; picked=np.zeros(SHAPE,bool)
    tall=np.where(bush & usable,np.clip(nd.maximum_filter(np.nan_to_num(np.where(up<3.8,up,0)),3),1.1,2.7),0)
    deep=nd.distance_transform_edt(tall>0)
    rng=np.random.default_rng(43)
    for k in np.argsort(-tall,axis=None)[:int((tall>0).sum())]:
        r,c=divmod(int(k),SHAPE[1])
        if picked[r,c]:continue
        wide=max(.8,float(tall[r,c])*.74); radius=int(np.ceil(wide*(2 if deep[r,c]<5 else 3))); wide*=1 if deep[r,c]<5 else 1.4
        picked[max(0,r-radius):r+radius+1,max(0,c-radius):c+radius+1]=True
        x,z=at(W+c+.5+rng.uniform(-.4,.4),N-r-.5+rng.uniform(-.4,.4))
        spots.append((round(x,1),round(z,1),round(wide,2)))
    print('gorse',len(spots))
    return nd.gaussian_filter(depth,.6).astype(np.float32),spots

if __name__=='__main__':add_sand()
