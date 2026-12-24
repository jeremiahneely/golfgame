#!/usr/bin/env python3
"""Cape Kidnappers survey exporter (LINZ 1m DEM/DSM, NZTM2000, NZVD2016).
Run: python tools/courses/cape-kidnappers.py /path/to/prepared-inputs
See cape-kidnappers.md for retrieval and attribution.
"""
import base64,csv,json,math,sys
from pathlib import Path
import numpy as np, rasterio, shapely
import shapely.ops
from rasterio.features import rasterize,shapes
from rasterio.transform import from_origin
from scipy import ndimage as nd
from shapely.geometry import shape,Point,Polygon,LineString,box
from pyproj import Transformer
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
SRC=Path(sys.argv[1])
X0,N0=1945800,5604300
# W/E/S/N encompass every hole, the cliffs and authentic ocean backdrop.
XMIN,XMAX,ZMIN,ZMAX=100,2500,0,2700
CELL=1.8
XMAX=XMIN+CELL*math.ceil((XMAX-XMIN)/CELL);ZMAX=ZMIN+CELL*math.ceil((ZMAX-ZMIN)/CELL)
BOX=box(XMIN,ZMIN,XMAX,ZMAX)
TRAN=Transformer.from_crs(4326,2193,always_xy=True)
LL=Transformer.from_crs(2193,4326,always_xy=True)
def frame(g):
    def f(a):
        e,n=TRAN.transform(a[:,0],a[:,1]);return np.column_stack([e-X0,N0-n])
    return shapely.transform(g,f)
def proj(g):
    return shapely.transform(g,lambda a:np.column_stack([a[:,0]+X0,N0-a[:,1]]))
def parts(g,kind):
    if g.geom_type==kind:return [g]
    return [p for c in getattr(g,'geoms',[]) for p in parts(c,kind)]
def pts(p):return [[round(float(x),2),round(float(z),2)] for x,z in list(p.exterior.coords)[:-1]]
def P(g):return [float(x) for x in g.coords[0]]
def polylist(g,minarea=3):
    return [p for p in parts(g.buffer(0),'Polygon') if p.area>=minarea]
def outline(g,**kw):return dict(outline=pts(g),**kw)
features=[(f['properties'],frame(shape(f['geometry']))) for f in json.loads((HERE/'cape-kidnappers-map.geojson').read_text())['features']]
golf=lambda k:[(p,g) for p,g in features if p.get('golf')==k]
greens=[g.buffer(0) for _,g in golf('green')]
pads=[g.buffer(0) for _,g in golf('tee')]
bunkers=[g.buffer(0) for _,g in golf('bunker')]
fairways=[g.buffer(0) for _,g in golf('fairway')]
routes=sorted([(int(p['ref']),p,g) for p,g in golf('hole')])
pins=[g for _,g in golf('pin')]
card=list(csv.DictReader((HERE/'cape-kidnappers-scorecard.csv').open()))
INDEX=[8,18,16,10,6,4,2,14,12,9,7,13,17,11,1,15,3,5]
# Actual pads as indexed in the OSM extract, selected from the georeferenced
# LINZ 2025–26 aerial and marked tee attributes. Several physical platforms are
# shared by multiple colours. The markers, unlike pad polygons, are inferred.
PAD_IDS=[
 [23,24,25,27,86], [13,11,10,10,87], [2,3,4,90,5],
 [6,9,8,7,88], [18,19,20,21,22], [42,44,45,85,85],
 [50,48,47,46,46], [31,31,30,30,29], [14,14,15,16,17],
 [32,34,35,36,-10], [66,67,69,69,70], [51,52,83,56,82],
 [71,71,71,71,-13], [74,73,72,75,75],
 [62,64,65,65,89], [79,79,78,77,77], [80,59,57,57,91], [41,39,38,37,84]
]
# Unmapped forward tees: surveyed grassy plateaus in the 2025–26 orthophoto.
# #10 front: plateau within the forward fairway approach. #13: close end of
# the same grass shelf adjacent to the lone mapped rear tee. Exact daily
# position is uncertain; never place markers outside the flat turf.
front10=Polygon([(1072,1257),(1082,1255),(1083,1265),(1073,1267)])
front13=Polygon([(1341,773),(1349,773),(1351,781),(1343,782)])
front_idx={-10:len(pads),-13:len(pads)+1}
pads.extend([front10,front13])
# Overlapping duplicate OSM tee 1/85 describes the same platform.
pads[85]=pads[85].union(pads[1])
# Rectilinear resort footprint (including the actual practice range/edge
# paths) is kept within the property's genuine mapped area; sea and coast
# below the ridge remain hazards/out of bounds.
bound=next(g for p,g in features if p.get('leisure')=='golf_course')
bound=bound.buffer(3,join_style='round').buffer(-1).simplify(1.5)
# No clipping the cliff headland itself: only course footprint matters.
with rasterio.open(SRC/'cape-dem-1m.tif') as d:
    dem=d.read(1).astype(np.float32);D=d.transform
    valid=dem> -9000
with rasterio.open(SRC/'cape-dsm-1m.tif') as d:
    dsm=d.read(1).astype(np.float32)
canopy=np.where(valid&(dsm>-9000),np.clip(dsm-dem,0,32),0).astype(np.float32);del dsm
# Map raster to frame coordinates; no ocean interpolation into the cliffs.
def source(a,x,z,order=1,nodata=0):
    e,n=X0+np.asarray(x),N0-np.asarray(z)
    xx=(e-D.c)/D.a-.5;yy=(n-D.f)/D.e-.5
    if np.ndim(xx)==0:return nd.map_coordinates(a,[[float(yy)],[float(xx)]],order=order,mode='constant',cval=nodata)[0]
    return nd.map_coordinates(a,[yy,xx],order=order,mode='constant',cval=nodata)
def ground(x,z):
    return source(terrain,x,z)
terrain=dem.copy();terrain[~valid]=-2
# Planar tee markers placed in their actual pads with target yardages.
smooth=nd.gaussian_filter(terrain,.8)
slope=np.hypot(*np.gradient(smooth)).astype(np.float32);del smooth
holes=[];audit=[]
for j,(number,tags,route) in enumerate(routes):
    a,*middle,c=list(route.coords)
    gp=Point(c)
    gi=min(range(len(greens)),key=lambda k:greens[k].distance(gp))
    green=greens[gi]; centre=np.array(green.centroid.coords[0]); routepts=[np.array(v) for v in middle]+[centre]
    q=routepts[0];after=sum(np.linalg.norm(b-a) for a,b in zip(routepts,routepts[1:]))
    cards=[int(card[j][k+'_yards']) for k in ['blue','white','green','red','yellow']]
    tees=[]
    for i,k in enumerate(PAD_IDS[j]):
        idx=front_idx[k] if k<0 else k
        p=pads[idx]; inset=p.buffer(-1.4)
        if inset.is_empty:inset=p.buffer(-.55)
        if inset.is_empty:inset=p
        x0,z0,x1,z1=inset.bounds
        X,Z=np.meshgrid(np.arange(x0,x1+.05,.4),np.arange(z0,z1+.05,.4))
        cand=np.c_[X.ravel(),Z.ravel()];cand=cand[shapely.contains_xy(inset,cand[:,0],cand[:,1])]
        if not len(cand):cand=np.array([p.representative_point().coords[0]])
        yards=(np.linalg.norm(cand-q,axis=1)+after)/.9144
        sl=source(slope,cand[:,0],cand[:,1])
        # Closest plausible length, but use grass interior and avoid edge / steep
        # banks. Shared platforms retain different marker positions.
        cost=np.abs(yards-cards[i])*.4+sl*40+np.linalg.norm(cand-np.array(p.centroid.coords[0]),axis=1)*.10
        if i:
            prev=np.linalg.norm(np.array(tees[-1])-q)+after
            cost+=np.maximum(0,yards-prev/.9144+.25)*14
        best=cand[np.argmin(cost)]
        tees.append([round(float(x),2) for x in best])
    # Route first waypoint is the mapped centre of the fairway's dogleg. Keep
    # real blind/cross-ravine tee shots (not artificial flattened corridors).
    green_center=centre.tolist()
    holes.append(dict(number=number,par=int(tags['par']),index=INDEX[j],name=tags['name'],green=gi,tees=tees,line=[[round(float(x),2) for x in r] for r in middle]))
    measured=[round((np.linalg.norm(np.array(t)-q)+after)/.9144) for t in tees]
    audit.append(dict(number=number,card=cards,measured=measured,pad_ids=PAD_IDS[j]))
    print(number,cards,measured,flush=True)
# Mapped tee/green overlap is usually a duplicate fringe outline. Sand wins
# on the real sand islands, but tee pads themselves must be turf throughout.
pads=[p for idx,p in enumerate(pads) if idx!=1]
tee_union=shapely.union_all(pads)
bunkers=[q for p in bunkers for q in polylist(p.difference(tee_union.buffer(.7)))]
# Merge overlapping cartway/green collar records only when geometrically redundant.
fairways=polylist(shapely.union_all(fairways),6)
play=shapely.union_all(greens+fairways+pads+bunkers)
# Use actual lake outlines, not raster-derived random ponds.
water_shapes=[]
for p,g in features:
    if (p.get('natural')=='water' or p.get('golf')=='lateral_water_hazard') and g.geom_type=='Polygon' and g.intersects(BOX):
        water_shapes+=polylist(g.intersection(BOX),12)
water_shapes=polylist(shapely.union_all(water_shapes),12)
# Bare earth at the sea versus the ocean missing from the LiDAR tiles.
# Polygonise downsampled DEM land/water with a mapped coastline threshold.
wx=np.arange(XMIN,XMAX+0.01,2.);wz=np.arange(ZMIN,ZMAX+0.01,2.)
xx,zz=np.meshgrid(wx,wz)
raw=ground(xx,zz);land=raw>.22
# Keep legitimate ocean, not isolated inland survey lows.
sea_mask=~land
lbl,nlab=nd.label(sea_mask)
edgeids=np.unique(np.r_[lbl[0],lbl[:,-1],lbl[:,0],lbl[-1]])
sea_mask=np.isin(lbl,edgeids[edgeids>0])
at=from_origin(XMIN-1,ZMIN-1,2,-2)
sea=[]
for geom,v in shapes(sea_mask.astype(np.uint8),mask=sea_mask,transform=at):
    sea+=polylist(shape(geom).simplify(.9).intersection(BOX),25)
sea_union=shapely.union_all(sea)
# The rocky pale sedimentary cliff is derived from actual 1m slope, distance
# from the shore, and 2025–26 aerial colour; not a broad grass-covered wall.
near=nd.distance_transform_edt(~sea_mask)*2
slope2=source(slope,xx,zz)
can2=source(canopy,xx,zz)
# Aerial availability is mandatory for this verified export.
with rasterio.open(SRC/'aerial.tif') as im:
    A=im.read([1,2,3],out_shape=(3,im.height//4,im.width//4),resampling=rasterio.enums.Resampling.average)
    ax=im.transform.c;an=im.transform.f;aa=im.transform.a*4
    alpha=im.read(4,out_shape=(im.height//4,im.width//4),resampling=rasterio.enums.Resampling.nearest) if im.count>3 else np.full(A.shape[1:],255,np.uint8)
def colour(x,z):
    loc=[(an-(N0-z))/aa-.5,((X0+x)-ax)/aa-.5]
    return np.asarray([nd.map_coordinates(a,loc,order=1,mode='constant',cval=0) for a in A],np.float32)
rgb=colour(xx,zz)
bright=rgb.mean(0);green=rgb[1]-rgb[0]
# Sand beach is narrow and at low elevation. Rock is limited to bare steep
# cliff flanks, plus loose strata/readily visible rock scars close to ocean.
bare=(near<150)&land&((slope2>.67)|((slope2>.37)&(bright>105)&(green<9)&(can2<1.1)))
bare |= (near<10)&land&(raw<8)
beach=bare&(raw<3.0)&(slope2<.52)&(bright>100)
rd=rasterize([(play,1)],sea_mask.shape,transform=at,all_touched=True).astype(bool)
bare &= ~rd;beach &= ~rd
bare=nd.binary_closing(bare,iterations=1);bare&=~rd & land
beach &=land
rock=[]
for geom,v in shapes(bare.astype(np.uint8),mask=bare,transform=at):rock+=polylist(shape(geom).simplify(1.).intersection(BOX),18)
beaches=[]
for geom,v in shapes(beach.astype(np.uint8),mask=beach,transform=at):beaches+=polylist(shape(geom).simplify(.9).intersection(BOX),10)
del lbl,raw,sea_mask,near,slope2,can2,rgb,bright,green,bare,beach,rd,xx,zz
# Actual detailed terrain. A smooth surface at MSL in unsurveyed ocean,
# rather than dragging high rock into the sea.
xs=np.arange(XMIN,XMAX+.01,CELL);zs=np.arange(ZMIN,ZMAX+.01,CELL)
X,Z=np.meshgrid(xs,zs)
heights=ground(X,Z)
base=float(ground(1050,1470))
# Local plane levelling only within actual teeing pads plus a 2.5m blend. No
# shifting tee boxes or editing greens/ravines; the real contours persist.
for p in pads:
    x0,z0,x1,z1=p.bounds
    ir=np.where((zs>z0-4)&(zs<z1+4))[0];ic=np.where((xs>x0-4)&(xs<x1+4))[0]
    if len(ir)==0 or len(ic)==0:continue
    k=np.ix_(ir,ic);x,z=X[k],Z[k];h=heights[k];inside=shapely.contains_xy(p,x,z)
    if inside.sum()==0:continue
    v=float(np.median(h[inside]))
    # Small drainage gradient from original pad. Extremely tiny tee pads
    # still level to their measured median rather than an arbitrary height.
    diff=shapely.distance(p,shapely.points(x.ravel(),z.ravel())).reshape(x.shape)
    w=np.clip((3.0-diff)/3.0,0,1);w=w*w*(3-2*w)
    heights[k]=h*(1-w)+v*w
# ground is unchanged at the green vertices; all sea levels use NZVD2016.
elev=heights-base; del heights,X,Z
# Paths and physical golf clubhouse. Heights are measured from DSM/DEM
# within mapped footprints; no building-like clusters get invented from trees.
buildings=[];paths=[];decks=[];house_p=[]
for p,g in features:
    if p.get('building') and g.geom_type=='Polygon' and BOX.buffer(4).contains(g.centroid):
        hbase=ground(*np.array(g.exterior.coords).T).min()
        x0,z0,x1,z1=g.bounds;x,z=np.meshgrid(np.arange(x0,x1,1),np.arange(z0,z1,1));m=shapely.contains_xy(g,x,z)
        h=source(canopy,x[m],z[m])
        tall=float(np.percentile(h,80)) if len(h) else 3.6
        tall=float(np.clip(tall,2.7,15))
        clubhouse=p.get('golf')=='clubhouse'
        rgb=colour(np.array([g.centroid.x]),np.array([g.centroid.y]))[:,0]
        tint='#%02x%02x%02x'%tuple(rgb.clip(45,190).astype(int))
        buildings.append(dict(outline=pts(g),base=round(float(hbase-base),2),eaves=round(max(2.35,tall*.69),2),ridge=round(tall,2),roof='hip',kind='clubhouse' if clubhouse else 'house',wall='#54554c' if clubhouse else '#a0a18a',roofColour='#555c62' if clubhouse else tint,trim='#cdcbb6' if clubhouse else '#62665c',**({'hidden':True} if clubhouse else {})))
        house_p.append(g)
    if g.geom_type=='LineString' and (p.get('golf') in ('cartpath','path') or p.get('highway') in ('path','footway','track','unclassified','service')):
        if p.get('access')=='no':continue
        for l in parts(g.intersection(BOX),'LineString'):
            if l.length<4:continue
            road=p.get('surface')=='paved' and p.get('highway') in ('unclassified','service')
            if p.get('bridge')=='yes' and p.get('golf')=='path':
                # Actual timber paths across ravines; OSM endpoints are on
                # the surveyed banks. Bridge top spans the valley over the
                # unaltered terrain rather than painting a downhill trail.
                q=np.array(l.simplify(.5).coords)
                heights_=ground(q[:,0],q[:,1])-base
                delta=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
                top=np.linspace(heights_[0]+.04,heights_[-1]+.04,len(q)) if len(q)==2 else np.interp(delta,[0,delta[-1]],[heights_[0]+.04,heights_[-1]+.04])
                decks.append(dict(line=[[round(float(x),2),round(float(z),2)] for x,z in q],width=2.6,top=[round(float(y),2) for y in top],thick=.32,rail=1.,kind='wood'))
                continue
            paths.append(dict(line=[[round(float(x),2),round(float(z),2)] for x,z in l.simplify(.5).coords],width=5 if road else 2.1 if p.get('golf')=='cartpath' else 1.7,kind='road' if road else 'dirt'))
# Practice structure: existing mapped 950m² rectangular range tee #28 and
# elongated unmapped-as-range fairway #8 verified on aerial; flags stay on
# real mown turf. The two putting/chipping greens by the actual clubhouse.
range_tee=next(g for g in pads if g.area>900 and g.centroid.distance(Point(1048,1422))<5)
rt=np.array(range_tee.centroid.coords[0]);rt=np.array([1048.,1422.])
range_lawn=next(g for g in fairways if g.contains(Point(1150,1322)))
rfar=np.array([1207.,1237.]);targets=[]
for n in [65,105,145,185,225]:
    dist=n*.9144;v=(rfar-rt)/np.linalg.norm(rfar-rt);q=rt+dist*v
    if not range_lawn.contains(Point(q)):
        q=np.asarray(shapely.ops.nearest_points(range_lawn.buffer(-3),Point(q))[0].coords[0])
    targets.append(dict(x=round(float(q[0]),2),z=round(float(q[1]),2)))
practice=dict(range=dict(tee=rt.tolist(),toward=rfar.tolist(),width=34,targets=targets),putting=[5],chipping=[19])
# Include every surveyed playing surface inside the property boundary. If
# OSM boundary excludes edge markers or practice area, minimally widen it.
tee_buf=shapely.union_all([Point(t).buffer(3) for h in holes for t in h['tees']])
if not bound.contains(tee_buf):
    bound=shapely.union_all([bound,tee_buf,tee_union.buffer(2)]).buffer(2).buffer(-2)
    bound=max(parts(bound,'Polygon'),key=lambda g:g.area)
# Actual canopy: DSM minus DTM, raster peaks and crown radius. Dense manuka /
# kanuka type woodland is mapped from measured foliage rather than a tree
# grid. Do not turn a rocky cliff into trees; aerial confirms no trees in
# fairway or tee areas. At most one crown per local maximum.
cover_cell=3.0
cx=np.arange(XMIN,XMAX+.01,cover_cell);cz=np.arange(ZMIN,ZMAX+.01,cover_cell)
CX,CZ=np.meshgrid(cx,cz)
C=source(canopy,CX,CZ).astype(np.float32)
m=source(slope,CX,CZ)
v=ground(CX,CZ)
color=colour(CX,CZ)
woods=shapely.union_all([g for p,g in features if g.geom_type=='Polygon' and (p.get('natural') in ('wood','scrub') or p.get('landuse')=='forest')])
plant_exclude=shapely.union_all([play.buffer(2.5),sea_union.buffer(1.5),*house_p,*[p.buffer(.5) for p in water_shapes],*[LineString(p['line']).buffer(p['width']/2+.5) for p in paths],*[LineString(p['line']).buffer(p['width']/2+.6) for p in decks]])
H=nd.gaussian_filter(C,.62)
# Foliage shouldn't be generated from a single false return. Limiting
# maximum-filter spacing in distant forest reduces asset/render cost.
peaks=(H==nd.maximum_filter(H,size=3))&(H>1.4)&(C>2.6)&(m<1.35)&(v>4)
ii,jj=np.nonzero(peaks)
locations=np.column_stack([CX[ii,jj],CZ[ii,jj]])
eligible=~shapely.contains_xy(plant_exclude,locations[:,0],locations[:,1])
# Foreground trees remain where their actual canopy is measured, with
# smaller measured native shrub crowns supporting the rough gullies.
tree=[]
for y,x,ok in zip(ii,jj,eligible):
    if not ok:continue
    px,pz=float(CX[y,x]),float(CZ[y,x])
    h=float(C[y,x]);p=Point(px,pz);wood=woods.contains(p)
    rr=C[max(0,y-2):y+3,max(0,x-2):x+3]
    count=int(np.count_nonzero(rr>max(1.2,h*.38)))
    if count<2:continue
    r=float(np.clip(math.sqrt(count*cover_cell**2/math.pi)*.7,1.2,7.2))
    # Use mature canopy from measured returns, not arbitrarily huge trunks.
    h=float(np.clip(h,2.8,28))
    if bound.distance(p)>250 and (int(px)+int(pz))%3:continue
    # Open scrub and manuka shape; no Arizona species id enters the course.
    kind=2 if h>=14 and wood and p.x<500 else 0 if h>=5.5 else 1
    tree.append([round(px,1),round(pz,1),round(h,1),round(r,1),kind])
# Aerial hue drives the dry rough variation (mown playing shapes override
# that field). Grass is muted olive on dry, windy headlands, green on fairways.
cover=np.clip(.52+(color[1]-color[0])*.015,.46,.94)
cover[shapely.contains_xy(play,CX,CZ)]=.96
cover[(v<0)]=0
# Survey-informed tall grass below the exposed plateau and above rocky faces,
# using 3m cells. Keep native shrubs/trunks on actual ravine terrain.
prairie=np.clip(.1+np.maximum(0,m-.08)*1.18,0,1.36)
prairie+=np.minimum(.28,np.maximum(0, .75-cover)*.7)
prairie[shapely.contains_xy(play.buffer(2),CX,CZ)]=0
prairie[shapely.contains_xy(shapely.union_all(rock+beaches),CX,CZ)]=0
prairie[(v<5)|(C>3.5)]=0
# Actual local and regional terrain from hill grid and Terrain Tiles; all
# ocean pixels use below-level seabed, correcting missing LiDAR cells.
farpack=np.load(SRC/'horizon.npz')
far=farpack['absolute'];radius=farpack['radius']
hcx,hcz=int(farpack['cx']),int(farpack['cz'])
ang=np.arange(360)*math.pi/180
hx=hcx+radius[:,None]*np.sin(ang);hz=hcz-radius[:,None]*np.cos(ang)
lie=np.full(far.shape,3,np.uint8)
lie[shapely.contains_xy(woods,hx,hz)]=2
lie[shapely.contains_xy(bound,hx,hz)]=0
lie[(far<2)&(radius[:,None]<5000)]=1
far-=base+radius[:,None]**2/(2*6371000*1.16)
data=dict(id='cape-kidnappers',name='Cape Kidnappers',place='Hawke’s Bay, New Zealand',opening=15,holes=holes,bounds=pts(bound),elevation=round(base,1),heading=0,latitude=-39.654,longitude=177.043,
    grid=dict(x=XMIN,z=ZMIN,nx=len(xs),nz=len(zs),cell=CELL,scale=.01),
    horizon=dict(rings=len(radius),spokes=360,r0=float(radius[0]),r1=float(radius[-1]),x=hcx,z=hcz,scale=.1),
    cover=dict(x=XMIN,z=ZMIN,nx=len(cx),nz=len(cz),cell=cover_cell),
    prairie=dict(x=XMIN,z=ZMIN,nx=len(cx),nz=len(cz),cell=cover_cell,scale=1.6/255),
    sea=round(-base,2),lie=''.join(map(str,lie.ravel())),
    greens=[outline(g) for g in greens],fairways=[outline(g) for g in fairways],bunkers=[outline(g) for g in bunkers],tees=[outline(g) for g in pads],
    water=[dict(outline=pts(g),level=round(float(np.median(ground(*np.array(g.exterior.coords).T))-base),2)) for g in water_shapes]+[dict(outline=pts(g),level=round(-base,2),sea=True) for g in sea],
    washes=[],waste=[pts(g) for g in rock],beach=[pts(g) for g in beaches],straw=[],paths=paths,buildings=buildings,decks=decks,
    practice=practice,trees=tree,town=[],teeNames=['Blue','White','Green','Red','Yellow'],stimp=11,windFrom=55,
    species=[['magnolia','elm-a','elm-b'],['juniper-a','juniper-b','juniper-c'],['monterey-a','monterey-b']],
    treeSets=['trees','trees-georgia','trees-juniper','trees-cypress'],
    look=dict(tint=dict(mown=[0.55,0.93,0.72]),region='links',softTurf=True,shore=True,fescue=True,revetted=False,native=True,reeds=False,sand='#d7c5a7',flag='#fbf8eb',stick='#f4f0df',birds=True,farTrees=['elm-a','elm-b','monterey-a']),
    credits='Terrain and canopy: Toitū Te Whenua Land Information New Zealand, national DEM and DSM 1m, NZVD2016 (CC BY 4.0). 2025–26 Hawke’s Bay 20cm orthophotos: Hawke’s Bay Regional Council, produced by Woolpert and hosted by LINZ (CC BY 4.0); used for verified geometry and cover. Course mapping: © OpenStreetMap contributors (ODbL). Scorecard: Rosewood 2024 fact sheet, GolfTraxx and Golfify. Regional horizon: Terrain Tiles on AWS.',
)
out=ROOT/'public/assets';out.mkdir(exist_ok=True,parents=True)
(out/'cape-kidnappers.json').write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))
bin_=np.round(elev/.01).clip(-32767,32767).astype('<i2').tobytes()+np.round(far/.1).clip(-32767,32767).astype('<i2').tobytes()+np.round(np.clip(cover,0,1)*255).astype(np.uint8).tobytes()+np.round(np.clip(prairie/1.6,0,1)*255).astype(np.uint8).tobytes()
(out/'cape-kidnappers.b64.txt').write_text(base64.b64encode(bin_).decode())
yards=sum(a['measured'][0] for a in audit)
(ROOT/'src/courses/cape-kidnappers.json').write_text(json.dumps(dict(id=data['id'],name=data['name'],place=data['place'],blurb='Tom Doak’s exposed ridges run into the Pacific: deep wooded ravines, firm running golf and a vertiginous cliff-side Pirate’s Plank at the fifteenth.',holes=18,par=71,yards=round(yards/10)*10,order=41),indent=2,ensure_ascii=False)+'\n')
(SRC/'tee-audit.json').write_text(json.dumps(audit,indent=2))
print('Elevation',base,'grid',len(xs),len(zs),'asset bytes',len(bin_),'trees',len(tree),'rock',len(rock),'water',len(data['water']),'practice',practice,'yardage',yards,flush=True)
