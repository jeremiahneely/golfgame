"""Bandon Preserve, thirteen par threes by Coore & Crenshaw (2012).

The frame is shared with Bandon Dunes. Fescue/gorse ground cover follows measured canopy
heights and the actual tight ribbon of mown turf. The same real resort practice center
is reachable from this course. The double green at holes 4 and 7 is one surface.
"""
import json, math, sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np, shapely
from scipy import ndimage as nd
from rasterio.features import shapes
from rasterio.transform import from_origin

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import bandon_resort_survey as resort

M = json.loads((HERE / 'bandon-preserve-map.json').read_text())
HOLES = M['holes']
X0, Y0 = 386600, 4782800
EXTENT = (-710, 1135, -790, 970)
W,S,E,N = int(X0+EXTENT[0]-6), int(Y0-EXTENT[3]-6), int(X0+EXTENT[1]+6), int(Y0-EXTENT[2]+6)
survey = SimpleNamespace(BOX=(W,S,E,N),SHAPE=(N-S,E-W))
dem,around,cloud = resort.dem,resort.around,resort.cloud

def utm_to_frame(p):
    return np.c_[p[:,0]-X0,Y0-p[:,1]]

G = dem(W,S,E,N)
raw = resort._read("terrain",W,S,E,N)
DSM = resort._read("surface",W,S,E,N)
up = np.where(np.isfinite(DSM-G), np.maximum(DSM-G,0), 0).astype(np.float32)
# Draw the Pacific penalty area and the tidal sands down at the foot of the bluff.
sea0 = (~np.isfinite(raw)) | (G < resort.SEA)
lab,num = nd.label(nd.binary_opening(sea0,iterations=3))
west = np.unique(lab[:,0]); ocean = np.isin(lab,west[west!=0])
ocean = nd.binary_closing(ocean,iterations=2) | (ocean & sea0)
inland = nd.distance_transform_edt(~ocean)
beach = ~ocean & (G<7) & (inland<155) & (up<1.2)
def outlines(mask,slack=1.7,area=100):
    out=[]
    for geometry,v in shapes(mask.astype(np.uint8),mask=mask, transform=from_origin(W,N,1,1)):
        g=shapely.geometry.shape(geometry).buffer(0).simplify(slack)
        for poly in getattr(g,'geoms',[g]):
            if poly.geom_type=='Polygon' and poly.area>area:
                out.append(np.round(utm_to_frame(np.array(poly.exterior.coords)[:-1]),1).tolist())
    return out
M['add']['sea']=outlines(ocean,2.2,500)
# Real adjacent coastal sand mapped by Bandon Dunes; supplemented southwards by elevation-derived beach.
sands=json.loads((HERE/'bandon-dunes-sand.json').read_text())
M['add']['waste']=[*sands,*outlines(beach,1.8,200)]
# OSM way 832457616: a narrow starter's shack just behind the 1st tee. The
# DSM shows the structure but its roof is too small for the automated fit.
M['drop']['building']=[(376.3,418.2)]
STARTER=dict(outline=[(376.2,414.7),(379.0,415.5),(376.8,423.7),(373.6,422.8)],
             base=1.81,eaves=2.5,ridge=3.5,roof='hip',kind='house',
             wall='#8b8170',roofColour='#645c4f',trim='#b0a58f')

turfpoly=shapely.Polygon(M['add']['fairway'][0]).buffer(2)
shapely.prepare(turfpoly)
def species(x,z,h,r,solid):
    if h<3.7 or r<1 or shapely.contains_xy(turfpoly,x,z):return None
    return 0 if h<9.5 or x<50 else 1

def plant(turf,built,hard,edge):
    """Tall fescue and marram, dense gorse where the surface survey records low scrub."""
    clear=nd.distance_transform_edt(~turf)
    wood=nd.uniform_filter((up>4.0).astype(np.float32),7)>.2
    bush=nd.binary_opening((up>.45)&(up<3.7),iterations=1)&~wood
    dune=(inland<190)&(G>7)
    rng=np.random.default_rng(13)
    drift=nd.gaussian_filter(rng.normal(size=G.shape).astype(np.float32),6)
    drift/=max(.001,float(drift.std()))
    depth=np.where(dune,.48,.24)+.08*drift
    depth=np.clip(depth,.12,.68)*np.clip((clear-1.5)/4,0,1)
    depth[bush & (clear>2.5)]=1.06
    depth[turf|built|hard|ocean|beach|wood]=0
    # Place gorse bushes by observed DSM peaks at 4 m spacing, not invented trees.
    from rasterio.features import rasterize
    area=rasterize([shapely.transform(edge,lambda p: np.c_[p[:,0]+X0,Y0-p[:,1]])],G.shape,
                   transform=from_origin(W,N,1,1),all_touched=True).astype(bool)
    spots=[]
    for r in range(2,G.shape[0]-2,4):
        for c in range(2,G.shape[1]-2,4):
            if not(area[r,c] and bush[r,c] and depth[r,c]>.8):continue
            radius=float(np.clip(up[r,c]*.6,.7,1.8))
            spots.append((round(W+c+.5-X0,1),round(Y0-(N-r-.5),1),round(radius,2)))
    print('measured scrub clumps',len(spots))
    return nd.gaussian_filter(depth.astype(np.float32),.6),spots

COURSE=dict(felled=[(-22.0, 656.5), (-7.5, 656.5)],
    name='Bandon Preserve', place='Bandon, Oregon',
    blurb='Thirteen seaside one-shot holes by Coore & Crenshaw, winding over rolling dunes through fescue and gorse. Take the ground route on the last.',
    order=22,grade_greens=True, opening=9, epsg=26910, origin=(X0,Y0), toward=(X0,Y0+1),
    extent=EXTENT,cell=1.7,rings=124,sea=resort.SEA,level_tees=True,strict=True, min_tree=3.7,max_tree=34,
    clear_paths=True,path_kind='dirt',lots=True,
    bounds=M['bounds'],add=M['add'],drop=M['drop'],practice=M['practice'],buildings=[STARTER],
    species=[['cypress-c', 'pine-b'], ['pine-a', 'pine-b', 'pine-a', 'monterey-b']],treeSets=['trees','trees-cypress'],
    look=dict(region='dunes',fescue=True, tint=dict(mown=[.8, .97, .78], rough=[.95, .98, .95]), leaf=[.66, .72, .66],surf=(-708,950,-308,-790),sand='#dfd0b4',
              native=False,reeds=False,birds=True,farTrees=['pine-a', 'pine-b', 'monterey-b']),
    teeNames=['Back','Front'],stimp=10,windFrom=340,
    credits='Elevation and surface: DOGAMI Lidar Data Viewer, 3-foot Oregon mosaics. Course outlines and routes: © OpenStreetMap contributors (ODbL). Shared practice outlines: USGS US Topo. Horizon: Terrain Tiles, AWS.',
)
