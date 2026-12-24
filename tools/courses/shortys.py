"""Shorty's (2024): 19 par-threes tucked into steep Bandon coastal dunes.

Actual routing and outlines follow OSM and the resort's card; a June-August
2024 orthophoto supplies the short grass contours, missing green number two,
and current vegetation in areas cleared after the elevation survey. The
survey predates construction, so exact putting contours are estimates.
"""
import json, sys
from pathlib import Path
from types import SimpleNamespace
import numpy as np
import shapely
from scipy import ndimage as nd
from rasterio.features import shapes, rasterize
from rasterio.transform import from_origin

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import bandon_resort_survey as resort

M = json.loads((HERE / 'shortys-map.json').read_text())
HOLES = M['holes']
X0, Y0 = 386600, 4782800
EXTENT = (-630, 1140, -790, 1710)
W, S, E, N = int(X0+EXTENT[0]-6), int(Y0-EXTENT[3]-6), int(X0+EXTENT[1]+6), int(Y0-EXTENT[2]+6)
survey = SimpleNamespace(BOX=(W,S,E,N), SHAPE=(N-S,E-W))
def frame(p): return np.c_[p[:,0]-X0,Y0-p[:,1]]
def utm(p): return np.c_[p[:,0]+X0,Y0-p[:,1]]
G = resort.dem(W,S,E,N)
raw = resort._read('terrain',W,S,E,N)
DSM = resort._read('surface',W,S,E,N)
up = np.where(np.isfinite(DSM-G),np.maximum(DSM-G,0),0).astype(np.float32)
own = shapely.Polygon(M['own'])
canopy = shapely.union_all([shapely.Polygon(p).buffer(.8) for p in M['canopy']])
mown = shapely.union_all([shapely.Polygon(p) for p in M['add']['fairway']]).buffer(1.5)
for p in [own,canopy,mown]: shapely.prepare(p)

# The pre-construction elevation survey preserves the dunes' long slopes,
# but a new putting surface replaces the sharp folds beneath it. Apply
# a gentle blend to the surveyed relief inside the mapped green, retaining
# broad ridges, the uphill/downhill shots and the surrounds as measured.
# This deliberately doesn't assert knowledge of construction-era contours.
smooth = nd.gaussian_filter(G,3.0)
atu = from_origin(W,N,1,1)
for p0 in M['add']['green'][:18]:
    p = shapely.Polygon(p0)
    if not p.intersects(own): continue
    g = shapely.transform(p,utm)
    x0,y0,x1,y1 = g.bounds
    i0,i1 = max(0,int(N-y1-8)),min(G.shape[0],int(N-y0+8)+1)
    j0,j1 = max(0,int(x0-W-8)),min(G.shape[1],int(x1-W+8)+1)
    X,Y = np.meshgrid(W+np.arange(j0,j1)+.5,N-np.arange(i0,i1)-.5)
    dist = shapely.distance(g,shapely.points(X.ravel(),Y.ravel())).reshape(X.shape)
    k = np.clip(1-dist/7,0,1); k = k*k*(3-2*k)
    # Fit a local plane, then keep a fraction of the gentle, measured undulation.
    a = G[i0:i1,j0:j1]; s = smooth[i0:i1,j0:j1]
    inside=dist==0
    if inside.sum() < 8: continue
    xx,yy=X-X[inside].mean(),Y-Y[inside].mean()
    c=np.linalg.lstsq(np.c_[xx[inside],yy[inside],np.ones(inside.sum())],s[inside],rcond=None)[0]
    c[:2]*=min(1,.035/max(1e-9,np.hypot(*c[:2])))
    pz=c[0]*xx+c[1]*yy+c[2]; r=s-pz
    target=pz+np.clip(r,-1,1)*.38
    G[i0:i1,j0:j1]=a*(1-k)+target*k

def dem(w,s,e,n):
    if w>=W and e<=E and s>=S and n<=N:
        return G[int(N-n):int(N-s),int(w-W):int(e-W)].copy()
    return resort.dem(w,s,e,n)
around, cloud = resort.around, resort.cloud
def species(x,z,h,r,solid):
    # This is the key distinction from projecting old canopy through the new course.
    # Keep measured trees where the 2024 contemporary photo still shows one.
    if h<3.2 or r<1 or shapely.contains_xy(mown,x,z): return None
    if shapely.contains_xy(own,x,z) and not shapely.contains_xy(canopy,x,z): return None
    return 0 if h<9.0 or x<20 else 1

sea0 = (~np.isfinite(raw)) | (G<resort.SEA)
lab, _ = nd.label(nd.binary_opening(sea0,iterations=3))
west = np.unique(lab[:,0]); ocean = np.isin(lab,west[west!=0])
ocean = nd.binary_closing(ocean,iterations=2) | (ocean & sea0)
inland = nd.distance_transform_edt(~ocean)
beach = ~ocean & (G<7) & (inland<155) & (up<1.2)
def outlines(mask,slack=1.7,least=100):
    out=[]
    for geometry,v in shapes(mask.astype(np.uint8),mask=mask,transform=atu):
        g=shapely.geometry.shape(geometry).buffer(0).simplify(slack)
        for p in getattr(g,'geoms',[g]):
            if p.geom_type=='Polygon' and p.area>least:
                out.append(np.round(frame(np.array(p.exterior.coords)[:-1]),1).tolist())
    return out
M['add']['sea']=outlines(ocean,2.2,500)
M['add']['waste'] += outlines(beach,1.8,200)
M['add']['waste'] += json.loads((HERE/'bandon-dunes-sand.json').read_text())
def cells(polys):
    return rasterize([shapely.transform(p,utm) for p in polys if not p.is_empty],G.shape,transform=atu,all_touched=True).astype(bool) if polys else np.zeros(G.shape,bool)
def plant(turf,built,hard,edge):
    clear=nd.distance_transform_edt(~turf)
    owncells=cells([own]); current=cells([canopy]); wood=nd.uniform_filter((up>4).astype(np.float32),7)>.2
    # Sparse shore pine and dense, low gorse on the sheltered dune hollows.
    wood &= ~owncells | current
    bush=nd.binary_opening((up>.45)&(up<3.7),iterations=1)&~wood
    bush &= ~owncells | current
    rng=np.random.default_rng(17)
    drift=nd.gaussian_filter(rng.normal(size=G.shape).astype(np.float32),5); drift/=max(.001,float(drift.std()))
    depth=np.where((inland<190)&(G>7),.46,.30)+.07*drift
    depth=np.clip(depth,.13,.64)*np.clip((clear-1.5)/4,0,1)
    depth[bush & (clear>2.5)]=1.07
    depth[turf|built|hard|ocean|beach|wood]=0
    area=cells([edge]); cand=area&bush&(depth>.8)
    # Vectorized stride sampling; bush collision and tall lies stay with the
    # plant field, decorative thickets with these modest spaced clusters.
    r,c=np.nonzero(cand[2::4,2::4]);r=r*4+2;c=c*4+2
    spots=[(round(W+j+.5-X0,1),round(Y0-(N-i-.5),1),round(float(np.clip(up[i,j]*.58,.7,1.5)),2)) for i,j in zip(r,c)]
    return nd.gaussian_filter(depth.astype(np.float32),.6),spots

COURSE=dict(
    name="Shorty's",place='Bandon, Oregon',
    blurb="Nineteen one-shot holes tucked into dramatic natural dunes by Whitman, Axland and Cutten. Two shared greens and a putting tee on every hole.",
    order=23,opening=13,epsg=26910,origin=(X0,Y0),toward=(X0,Y0+1),
    extent=EXTENT,cell=1.65,rings=124,sea=resort.SEA,min_tree=3.2,max_tree=34,
    level_tees=True,strict=True,clear_paths=True,path_kind='dirt',lots=True,
    bounds=M['bounds'],add=M['add'],practice=M['practice'],
    drop=dict(building=[(124.97,1488.01),(126.34,1499.04)]),
    buildings=[
        dict(outline=[(119.25,1484.41),(132.33,1487.83),(130.37,1491.50),(118.03,1488.39)],above=3.22,kind='clubhouse',hidden=True),
        dict(outline=[(126.39,1493.20),(130.44,1494.15),(127.09,1504.73),(121.77,1503.03)],above=3.22,kind='clubhouse',hidden=True),
    ],
    species=[['cypress-c', 'pine-b'], ['pine-a', 'pine-b', 'pine-a', 'monterey-b']],treeSets=['trees','trees-cypress'],
    look=dict(region='dunes',fescue=True, tint=dict(mown=[.8, .97, .78], rough=[.95, .98, .95]), leaf=[.66, .72, .66],surf=(-610,1710,-290,-790),sand='#e0ccaa',
              native=False,reeds=False,birds=True,flag='#e6b830',farTrees=['pine-a', 'pine-b', 'monterey-b']),
    teeNames=['Back','Middle','Front','Putting'],stimp=10,windFrom=340,
    credits='Elevation and surface: DOGAMI Oregon bare-earth and highest-return mosaics (pre-construction). Course outlines and routes: © OpenStreetMap contributors (ODbL). Aerial reference: Oregon Statewide Imagery Program (June-August 2024). Official Shorty’s scorecard. Horizon: Terrain Tiles, AWS.',
)
