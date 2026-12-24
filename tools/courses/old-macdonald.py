"""Old Macdonald, Bandon Dunes Resort, Oregon, Tom Doak/Jim Urbina (2010).

The routing and named holes follow OpenStreetMap's eighteen course ways plus
the published current scorecard. Data are in UTM 10N, 387200E, 4784500N.
The few mapped tee grounds remain in place; absent tees use distance-calibrated
positions on the routing, with small teeing grounds, and are estimates.
"""
import sys, math, json
from pathlib import Path
import numpy as np
import shapely

HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import bandon_resort_survey as survey

MAP = json.loads((HERE/'old-macdonald-map.json').read_text())
HOLES = MAP['holes']
ORIGIN = (387200,4784500)
EXTENT = (-1040, 810, -1100, 1510)
SEA = survey.SEA

def at(e,n): return (round(e-1200,1),round(2500-n,1))
def ring(*points): return [at(*p) for p in points]
def oval(e,n,a,b,turn=0,count=26):
    c,s=math.cos(math.radians(turn)),math.sin(math.radians(turn))
    return [at(e+a*math.cos(t)*c-b*math.sin(t)*s,n+a*math.cos(t)*s+b*math.sin(t)*c) for t in np.linspace(0,2*math.pi,count,endpoint=False)]

dem, around, cloud = survey.dem, survey.around, survey.cloud
# Mapped turf, roads, DSM-derived scrub and measured bare earth determine the
# tall rough. Old Macdonald's fescue is predominantly low, with deeper gorse
# confined to the mounds and dune edges.
survey.BOX=(ORIGIN[0]+EXTENT[0],ORIGIN[1]-EXTENT[3],ORIGIN[0]+EXTENT[1],ORIGIN[1]-EXTENT[2])
survey.SHAPE=(survey.BOX[3]-survey.BOX[1],survey.BOX[2]-survey.BOX[0])
def plant(turf,built,hard,edge):
    from scipy import ndimage as nd
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    w,s,e,n=survey.BOX
    g=dem(w,s,e,n); top=survey._read('surface',w,s,e,n); up=top-g
    local=shapely.transform(edge,lambda a: np.c_[a[:,0]+ORIGIN[0],ORIGIN[1]-a[:,1]])
    inside=rasterize([local],survey.SHAPE,transform=from_origin(w,n,1,1),all_touched=True).astype(bool)
    clear=nd.distance_transform_edt(~turf)
    cover=nd.binary_opening((up>.65)&(up<3.6),iterations=2)&inside&(clear>4)&~built&~hard
    noise=nd.gaussian_filter(np.random.default_rng(2).normal(size=survey.SHAPE).astype(np.float32),5)
    noise/=max(noise.std(),.001)
    depth=(np.clip(.24+.075*noise,.10,.42)*np.clip((clear-2)/4,0,1)).astype(np.float32)
    depth[cover]=.85
    depth[~inside|hard|nd.binary_dilation(built,iterations=3)|(g<SEA+1)|(up>4.5)]=0
    # Place thickets just where the surface survey indicates an elevated
    # shrub canopy, with a coarse grid to cap the draw cost.
    rr,cc=np.nonzero(cover[2::5,2::5]);rr=rr*5+2;cc=cc*5+2
    rng=np.random.default_rng(31); thin=rng.random(len(rr))<.65
    shrubs=[(round(w+int(c)+.5-ORIGIN[0],1),round(ORIGIN[1]-n+int(r)+.5,1),round(float(np.clip(up[r,c]*.78,.9,2.3)),2)) for r,c in zip(rr[thin],cc[thin])]
    print('Old Macdonald mapped gorse patches',len(shrubs)); return depth,shrubs
ghost = MAP['ghost']
HOME = shapely.Polygon(MAP['bounds'])
# The Old Macdonald links has almost no trees among its open holes. The
# surrounding resort's shore pine and spruce are measured by the surface DEM.
def species(x,z,h,r,solid):
    if math.dist((x,z),ghost)<14: return None # the leafless cedar is hand modelled below
    if h<4.5 or r<1.2: return None
    # Thin the surrounding woodland, where distant crowns would overwhelm
    # mobile draw budgets. Keep all measured trees on the course and close
    # to its edge. Seed by rounded location for deterministic regeneration.
    x,z=round(x,1),round(z,1)
    off=HOME.distance(shapely.Point(x,z))
    if off>35 and np.random.default_rng(int(abs(x)*7919+abs(z)*104729)).random()>(.65 if off<80 else .4 if off<150 else .23 if off<250 else .12): return None
    return 0 if h<9.5 else 1

# Shared resort practice complex, same located features as the existing
# Bandon Dunes replica. North range's tee and chipping greens were individually
# traced from the USGS aerial for that course.
RANGE_TEE = ring((1504,1458),(1586,1490),(1591,1478),(1509,1446))
RANGE_TURF = ring((1500,1440),(1595,1472),(1640,1448),(1700,1405),(1705,1330),(1690,1260),(1650,1215),(1580,1185),(1500,1190),(1440,1215),(1430,1290),(1424,1360),(1428,1430),(1446,1446))
CHIP = [oval(1464,1413,12,18,10),oval(1435,1350,10,17,-8)]
PRACTICE_BUNKERS = [oval(1460,1433,3.4,7,-30),oval(1449,1413,7,4,40),oval(1476,1381,4,7,10),oval(1483,1358,6,5),oval(1449,1346,4.5,8,-10),oval(1558,1333,3,4),oval(1561,1206,5,8,-20),oval(1597,1227,4,5),oval(1625,1237,4,3),oval(1557,1402,3,2.4)]

# Geometric approximation of the surf line; water volume edge is refined
# from actual low coastal terrain rather than assuming a straight shoreline.
def sea_outline():
    from scipy import ndimage as nd
    from rasterio.features import shapes
    from rasterio.transform import from_origin
    x0,x1,z0,z1=EXTENT
    w,s,e,n=ORIGIN[0]+x0,ORIGIN[1]-z1,ORIGIN[0]+x1,ORIGIN[1]-z0
    g=dem(w,s,e,n)
    low=(g<SEA)
    lab,_=nd.label(nd.binary_opening(low,iterations=2))
    # The sea is the low contiguous area at the western side.
    ids,counts=np.unique(lab[:,0],return_counts=True)
    if not len(ids[ids!=0]): return []
    idx=ids[ids!=0][np.argmax(counts[ids!=0])]
    wet=nd.binary_closing(lab==idx,iterations=2)
    out=[]
    for f,_ in shapes(wet.astype(np.uint8),mask=wet,transform=from_origin(w,n,1,1)):
        p=shapely.geometry.shape(f).simplify(1.4)
        for q in getattr(p,'geoms',[p]):
            if q.geom_type=='Polygon' and q.area>50: out.append([(round(e-ORIGIN[0],2),round(ORIGIN[1]-n,2)) for e,n in q.exterior.coords[:-1]])
    return out

COURSE = dict(
    name='Old Macdonald',place='Bandon, Oregon',
    blurb='Immense fescue greens, classic template holes and deep sand among rolling Oregon dunes. Find the line over Sahara’s ridge beneath the ghost tree.',
    order=20,grade_greens=True,opening=3,epsg=26910,origin=ORIGIN,toward=(ORIGIN[0],ORIGIN[1]+1),
    extent=EXTENT,cell=1.8,rings=140,sea=SEA,
    level_tees=True,min_tree=4.5,max_tree=35,strict=False,lots=True,path_kind='dirt',
    aerial='OR_Bullards_20240515',roof_tint=False,
    bounds=MAP['bounds'],
    # Hidden trunk collider; renderable branch geometry is the landmark.
    buildings=[dict(outline=[(ghost[0]+.36*math.cos(a),ghost[1]+.36*math.sin(a)) for a in np.linspace(0,2*math.pi,10,endpoint=False)], above=13.8,kind='wall',hidden=True)],
    species=[['cypress-c', 'pine-b'], ['pine-a', 'pine-b', 'pine-a', 'monterey-b']],treeSets=['trees','trees-cypress'],
    look=dict(region='dunes',fescue=True, tint=dict(mown=[.8, .97, .78], rough=[.95, .98, .95]), leaf=[.66, .72, .66],surf=(-900,1510,-900,-1100),sand='#dfd0b4',native=False,reeds=False,birds=True,farTrees=['pine-a', 'pine-b', 'monterey-b']),
    teeNames=['Black','Green','Gold','Orange','Royal Blue'],stimp=10,windFrom=340,
    add=dict(tee=[*MAP['laid'],RANGE_TEE],green=CHIP,fairway=[RANGE_TURF],bunker=PRACTICE_BUNKERS,sea=sea_outline()),
    practice=dict(range=dict(tee=at(1547,1468),toward=at(1612,1200),width=60,flags=[(75,-10),(110,14),(150,-16),(200,10),(250,-6)]),putting=[(359,243),at(1473,1510)],chipping=[at(1464,1413),at(1435,1350)]),
    credits='Terrain and canopy: DOGAMI bare-earth and surface lidar mosaic. Course and path outlines: © OpenStreetMap contributors (ODbL). Photo: USGS US Topo, 2024. Horizon: Terrain Tiles, AWS.',
)
