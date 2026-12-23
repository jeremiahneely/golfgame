"""The nine-hole Balgove Course, remodelled in 1993 by Donald Steel.
Ground and buildings use Scottish Government lidar. Routes, tee pads, the shared
2nd/8th green and five surveyed bunkers are from OpenStreetMap. The shared Links
Academy is just southeast of the course, with a real driving range and chipping greens.
"""
import json, math, sys
from pathlib import Path
import shapely
import numpy as np
from rasterio.features import rasterize
from rasterio.transform import from_origin
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import st_andrews_resort_survey as terrain
MAP=json.loads((HERE/'st-andrews-balgove-map.json').read_text())
X0,Y0=349300.,717650.
W,S,E,N=348905,717165,349915,718235
survey=terrain.Survey((W,S,E,N))
dem, cloud, around=survey.dem,survey.cloud,survey.around

def frame(e,n): return (e-X0,Y0-n)

def plant(turf,built,hard,edge):
    depth, bushes=survey.plant(turf,built,hard,edge,frame)
    # The well-kept beginner course has much more forgiving short rough than the championship links;
    # the actual lidar shrub belts are retained around the roadside and clubhouse.
    from shapely import Polygon
    p=shapely.transform(Polygon(MAP['bounds']),lambda q:np.c_[q[:,0]+X0,Y0-q[:,1]])
    core=rasterize([p],survey.SHAPE,transform=from_origin(W,N,1,1)).astype(bool)
    depth[core&(depth<.55)]=np.minimum(depth[core&(depth<.55)],.17)
    return depth,bushes

def species(x,z,height,radius,solid):
    # Small mixed woodland and mature broadleaf roadside shelter, with some Scots pine crowns.
    if height<4.2 or radius<1.1:return None
    return 1 if solid>.88 and height>6.5 and radius<height*.26 else 0

def walls(points):
    for a,b in zip(points,points[1:]):
        dx,dz=b[0]-a[0],b[1]-a[1]; l=math.hypot(dx,dz)
        if l<.1: continue
        ux,uz=-dz/l*.29,dx/l*.29
        yield dict(outline=[(a[0]+ux,a[1]+uz),(b[0]+ux,b[1]+uz),(b[0]-ux,b[1]-uz),(a[0]-ux,a[1]-uz)],above=.78,kind='shed',wall='#817e70',roofColour='#8c8879',trim='#8c8879')

HOLES=MAP['holes']
COURSE=dict(
    name='Balgove Course',place='St Andrews, Scotland',order=7.5,opening=6,
    blurb='A friendly nine-hole links beside Pilmour House, with a shared green, low rolling turf and small pot bunkers.',
    epsg=27700,origin=(X0,Y0),toward=(X0,Y0+1),extent=(-390,610,-580,480),cell=1.25,rings=150,sea=terrain.SEA,
    min_tree=4,max_tree=30,lots=True,path_kind='dirt',clear_paths=True,
    bounds=MAP['bounds'],grounds=MAP['grounds'],add=MAP['add'],practice=MAP['practice'],
    species=[['elm-a','elm-b'],['pine-a','pine-b']],treeSets=['trees'],
    look=dict(region='links',sand='#d9caa6',reeds=False,birds=True,farTrees=['elm-a','elm-b'],revetted=True,flag='#cf3438'),
    teeNames=['White'],stimp=9,windFrom=245,
    buildings=list(walls(MAP['wall'])),
    paint={frame(349573.8,717779.3):dict(wall='#c2b18b',roofColour='#697273'),
           frame(349512.9,717720.3):dict(wall='#b9a584',roofColour='#62666b'),
           frame(349462,717463.5):dict(wall='#a78962',roofColour='#626c6c'),
           frame(349457.7,717697.4):dict(wall='#375447',roofColour='#6a7474')},
    credits='Elevation and canopy: © Crown copyright Scottish Government/Fugro (2021), Open Government Licence v3.0. Golf outlines, paths and buildings: © OpenStreetMap contributors (ODbL). Horizon: Terrain Tiles, AWS.',
)
