"""Westman Islands — 2m ArcticDEM + mapped OSM features and aerial-checked tees.
Run: python tools/courses/westman-islands.py /path/to/prepared/terrain
References and source requirements: westman-islands.md. No photographs embedded.
"""
from pathlib import Path
from xml.etree import ElementTree as ET
from collections import defaultdict
import base64,csv,math,json,sys,gzip
import numpy as np
import rasterio
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
from rasterio.features import shapes,rasterize
from shapely.geometry import Polygon,Point,LineString,box,shape
from shapely.ops import unary_union,polygonize
from shapely import affinity,contains_xy
from scipy import ndimage as nd
from pyproj import Transformer

SOURCE=Path(sys.argv[1]);ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'public/assets'
ID='westman-islands'
X0,Y0=434500,327200
XMIN,XMAX,ZMIN,ZMAX=-350,1550,-250,1490
CELL=2.;xs=np.arange(XMIN,XMAX+.1,CELL);zs=np.arange(ZMIN,ZMAX+.1,CELL)
NX,NZ=len(xs),len(zs)
FRAME=box(XMIN,ZMIN,XMAX,ZMAX)
A=from_origin(X0+XMIN-CELL/2,Y0-ZMIN+CELL/2,CELL,CELL)
tr=Transformer.from_crs(4326,3057,always_xy=True);inv=Transformer.from_crs(3057,4326,always_xy=True)
osm=ET.parse(SOURCE/'westman-course.osm' if (SOURCE/'westman-course.osm').exists() else gzip.open(Path(__file__).with_name('westman-islands.osm.gz'))).getroot()
nodes={el.attrib['id']:tr.transform(float(el.attrib['lon']),float(el.attrib['lat'])) for el in osm.findall('node')}
tag=lambda el:{t.attrib['k']:t.attrib['v'] for t in el.findall('tag')}
ways={}
for el in osm.findall('way'):
 p=[nodes[n.attrib['ref']] for n in el.findall('nd') if n.attrib['ref'] in nodes]
 if len(p)<2:continue
 p=[(x-X0,Y0-y) for x,y in p]
 ways[el.attrib['id']]=(tag(el),p)
def polygon(p):return Polygon(p).buffer(0)
def parts(g):return [p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>1]
def rings(p,tol=.45):
 p=p.simplify(tol,preserve_topology=True)
 return [[round(x,2),round(z,2)] for x,z in list(p.exterior.coords)[:-1]]
def out(p): return dict(outline=rings(p))
def coord(id):return polygon(ways[str(id)][1])
# Green-tagged ways without a matching pin include real tees. Only true putting
# greens are selected here; keep the two practice surfaces as such.
golf=defaultdict(dict)
for i,(t,p) in ways.items():
 if t.get('golf') in ('green','tee','bunker','fairway','lateral_water_hazard','driving_range','clubhouse'):
  golf[t['golf']][i]=polygon(p)
route={int(t['ref']):p for t,p in ways.values() if t.get('golf')=='hole'}
score={int(r['hole']):r for r in csv.DictReader((SOURCE/'scorecard.csv' if (SOURCE/'scorecard.csv').exists() else Path(__file__).with_name('westman-islands-scorecard.csv')).open())}
green_ids=[min(golf['green'],key=lambda i:golf['green'][i].distance(Point(route[n][-1]))) for n in range(1,19)]
assert len(set(green_ids))==18
greens=[golf['green'][i] for i in green_ids]+[coord(1023447444),coord(1023080876)]
# Tee markers read in the physical pads, not simply displaced along a nominal
# yardage line. On the actual shared pads, keep lateral positions separate.
# Each entry is a mapped footprint ID or the two documented hand-traced pads.
P={
1:[(1007151990,(729,810)),(1007151990,(724,791)),(1007151991,(717,764)),('1f',(715,730))],
2:[(1007151997,(669,453)),(1007151997,(675,459)),(1007151997,(677,461)),(1007151997,(680,464))],
3:[(1007152002,(749,626)),(1007152002,(762,618)),(1007152003,(796.8,604.7)),(1007152003,(798.5,603.1))],
4:[(1021768731,(1081,487)),(1021768731,(1073,485)),(1021786711,(1002,456)),(1021786711,(1004,458))],
5:[(1023080864,(523,355)),(1023080864,(537,372)),(1023080864,(539,373)),(1021786712,(642,347))],
6:[(1022428658,(945,427)),(1022428659,(894,398)),('6f',(854,375)),('6f',(857,376))],
7:[(1022428667,(579,320)),(1021786710,(553,323)),(1021786710,(548,326)),(1021786710,(550,327))],
8:[(1022428676,(378,420)),(1022428676,(387,412)),(1022428677,(405,391)),(1022428677,(407,389))],
9:[(1023080864,(525,365)),(1023080864,(529,373)),(1023080864,(534,380)),(1023080864,(537,386))],
10:[(1023080877,(746,827)),(1023080877,(744,829)),(1023080879,(793,799)),(1023080879,(794.5,801))],
11:[(1023080887,(1023,535)),(1023080887,(1019,538)),(1023080888,(999,549)),(1023080888,(1001,547))],
12:[(1023447437,(904,786)),(1023447437,(897,790)),(1023447438,(876,806)),(1023447438,(879,807))],
13:[(1023080877,(739,830)),(1023080877,(741,828)),(1023080877,(730,835)),(1023080877,(731.5,837))],
14:[(1023447452,(504,1107)),(1023447452,(505,1109)),(1023447452,(506,1111)),(1023447452,(503.5,1111))],
15:[(1023447459,(388,1140)),(1023447459,(390,1141)),(1023447459,(394,1135)),(1023447459,(392,1134))],
16:[(1023470086,(478,888)),(1023470086,(484,880)),(1023470087,(494,860)),(1023470088,(537,805))],
17:[(1022428668,(354,472)),(1022428668,(356,472)),(1022428668,(357,474)),(1022428668,(354,474))],
18:[(1023470110,(513,387)),(1023470110,(517,401)),(1023470110,(520,410)),(1023470110,(524,419))],
}
# These small tee patches aren't separately mapped; actual aerial visible
# teeing areas and official hole diagrams locate them. Dimensions are estimates.
hand={'1f':[(710,724),(718,724),(722,737),(714,738)],
      '6f':[(848,371),(860,371),(861,379),(850,381)]}
pads={str(i):coord(i) for i,_ in {q for qlist in P.values() for q in qlist} if isinstance(i,int)}
pads.update({i:polygon(p) for i,p in hand.items()})
# Range is the short mapped practice field southwest of clubhouse, aimed inward.
range_poly=next(iter(golf['driving_range'].values()))
range_tee=Point(528,886)
pads['range']=polygon([(517,883),(524,878),(538,889),(533,895)])
practice_range={'tee':[528,886],'toward':[624,850],'width':40,'targets':[{'x':553,'z':877},{'x':580,'z':866},{'x':607,'z':856},{'x':624,'z':850}]}
# Discern dry land by OSM coastline, rather than the biased ArcticDEM ocean.
# Its long main shore way intersects the frame at the north and south edges.
coast=[]
for t,p in ways.values():
 if t.get('natural')=='coastline':
  q=LineString(p).intersection(FRAME)
  if not q.is_empty:coast.append(q)
shore_sectors=list(polygonize(unary_union([FRAME.boundary,*coast])))
mainland=next(p for p in shore_sectors if p.contains(Point(700,600)))
sea=[p for p in shore_sectors if p is not mainland]
# Preserve true sea depressions at the two carries and true freshwater ponds.
# OSM #16 pool and #17 lagoon-rear waters, #18 deceptive front pond.
pond_polys=list(golf['lateral_water_hazard'].values())
# Genuine tee platforms take precedence over false OSM bunker slivers, not sea.
tee_union=unary_union(list(pads.values()))
for k,p in list(pads.items()):
 if p.intersection(mainland).area < p.area*.995:
  print('tee-coast intersection',k,p.area,p.intersection(mainland).area)
  p=max(parts(p.intersection(mainland)),key=lambda q:q.area);pads[k]=p
tee_union=unary_union(list(pads.values()))
bunkers=[]
for p in golf['bunker'].values():
 # Coarse mapping can overlap a genuine surveyed tee, green or water sliver.
 for q in parts(p.difference(tee_union.buffer(.7)).difference(unary_union(greens).buffer(.25)).intersection(mainland)):
  if q.area>7:bunkers.append(q)
fairways=[]
for p in golf['fairway'].values():
 for q in parts(p.intersection(mainland).difference(unary_union(pond_polys))):
  fairways.append(q)
# Geo-referenced actual range grass is not a normal fairway but the game uses
# the same mown surface for practice shots.
fairways.append(range_poly)
# The club's boundary can skip a short shoreline carry. It must still include
# all the true tees and greens; club path along the south and tee 17 included.
property_=next(polygon(p) for t,p in ways.values() if t.get('leisure')=='golf_course')
property_=unary_union([property_,tee_union.buffer(6),unary_union(greens).buffer(5),range_poly.buffer(3)]).buffer(5).buffer(-5)
# Connect mapped detached tee platforms along existing playing routes; ocean remains water.
property_=unary_union([property_,*[LineString([p[0],*p[1:]]).buffer(5) for p in route.values()]]).buffer(3).buffer(-3)
if property_.geom_type!='Polygon':
 from shapely.ops import nearest_points
 islands=sorted(parts(property_),key=lambda p:p.area,reverse=True); property_=islands[0]
 for piece in islands[1:]:
  if piece.area>10: property_=unary_union([property_,piece,LineString(nearest_points(property_,piece)).buffer(5)])
property_=max(parts(property_),key=lambda p:p.area)
holes=[]
for n in range(1,19):
 tees=[]
 for id,(x,z) in P[n]:
  p=pads[str(id)]
  safe=p.buffer(-1.1)
  if safe.is_empty:safe=p
  q=Point(x,z)
  if not safe.contains(q):
   from shapely.ops import nearest_points
   q=nearest_points(safe,q)[0]
  tees.append([round(q.x,2),round(q.y,2)])
  assert p.contains(q) and mainland.contains(q), (n,id,q)
 line=route[n][1:-1]
 # #16 runs north beside cliffs then into the crater. Its opening path is
 # through the inland strip of the actual mapped fairway, NOT out at sea.
 if n==16:line=[(527,728),(539,632)]
 # #11 plays around the actual southward bend (not direct across #10).
 if n==11:line=[(875,611),(808,665)]
 # #13 dogleg follows actual fairway strip through the coastal corridor.
 if n==13:line=[(557,946),(516,1024)]
 if n==15:line=[(456,1014)]
 row=score[n]; centre=greens[n-1].centroid
 holes.append(dict(number=n,par=int(row['par']),index=int(row['strokeIndex']),name=row['name'],green=n-1,tees=tees,line=[[round(x,2),round(z,2)] for x,z in line]))
 length=LineString([tees[0],*line,(centre.x,centre.y)]).length
 print(n,row['name'],round(length),row['white_m'], 'tees',tees)
# True 2m surface elevations. Remove DSM roof artefacts locally later.
g=np.full((NZ,NX),np.nan,np.float32)
with rasterio.open(SOURCE/'heimaey-2m-elevation-ellipsoid.tif') as d:
 reproject(rasterio.band(d,1),g,dst_transform=A,dst_crs=3057,dst_nodata=np.nan,resampling=Resampling.bilinear)
g-=65.038
def mask(polys):
 polys=list(polys)
 if not polys:return np.zeros(g.shape,bool)
 # Transform local game coordinates to survey north-up.
 poly=[affinity.scale(affinity.translate(p,xoff=X0,yoff=-Y0),xfact=1,yfact=-1,origin=(0,0)) for p in polys]
 return rasterize(poly,g.shape,transform=A,all_touched=False).astype(bool)
land=mask([mainland]); wet=~land
bad=~np.isfinite(g) & land
if bad.any():
 near=nd.distance_transform_edt(~np.isfinite(g),return_indices=True,return_distances=False);g[bad]=g[tuple(near)][bad]
g[land]=np.maximum(g[land],.16)
dist=nd.distance_transform_edt(wet).astype(np.float32)*CELL
g[wet]=-np.clip(.3+dist[wet]*.12,.45,12.)
del dist,bad
# Real tee and green topography is sampled from the native grid. At tee pads
# fit a shallow-draining plane with blended banks. Smooth only 2m DSM noise on
# green surfaces, retaining the major surveyed gradients.
X,Z=np.meshgrid(xs,zs)
for p in pads.values():
 a,b,c,d=p.bounds; ii=(X>=a-4)&(X<=c+4)&(Z>=b-4)&(Z<=d+4)&land
 x=X[ii];z=Z[ii]; inside=contains_xy(p,x,z)
 if inside.sum()<3:continue
 v=g[ii]; xm,zm=x[inside].mean(),z[inside].mean()
 coeff=np.linalg.lstsq(np.c_[x[inside]-xm,z[inside]-zm,np.ones(inside.sum())],v[inside],rcond=None)[0]
 coeff[:2]*=min(1,.018/max(.001,np.linalg.norm(coeff[:2])))
 coeff[2]=np.median(v[inside])
 from shapely import distance,points
 w=np.clip((3.7-distance(p,points(x,z)))/3.5,0,1);w=w*w*(3-2*w)
 g[ii]=v*(1-w)+(coeff[0]*(x-xm)+coeff[1]*(z-zm)+coeff[2])*w
for p in greens:
 a,b,c,d=p.bounds; r0=max(0,int((b-ZMIN)/CELL)-3);r1=min(NZ,int((d-ZMIN)/CELL)+4);c0=max(0,int((a-XMIN)/CELL)-3);c1=min(NX,int((c-XMIN)/CELL)+4)
 sub=g[r0:r1,c0:c1]; xx=X[r0:r1,c0:c1];zz=Z[r0:r1,c0:c1]
 from shapely import distance,points
 off=distance(p,points(xx,zz));mix=np.clip((3-off)/3,0,1);mix*=land[r0:r1,c0:c1]
 smooth=nd.gaussian_filter(sub,.9)
 sub[:]=sub*(1-mix)+smooth*mix
# Use sparse paths and buildings from the same OSM data.
def sample(x,z):return float(nd.map_coordinates(g,[[(z-ZMIN)/CELL],[(x-XMIN)/CELL]],order=1,mode='nearest')[0])
BASE=round(sample(*holes[0]['tees'][0]),2)
paths=[]; buildings=[];town=[]
clubpoly=next(iter(golf['clubhouse'].values()))
allgolf=unary_union([*fairways,*greens,*pads.values(),*bunkers])
for id,(t,ps) in ways.items():
 h=t.get('highway','');gg=t.get('golf','')
 if h in ('primary','secondary','tertiary','unclassified','residential','service','footway','path','track','cycleway') or gg in ('cartpath','path'):
  q=LineString(ps).intersection(FRAME)
  for l in getattr(q,'geoms',[q]):
   if l.geom_type!='LineString' or l.length<5:continue
   near=property_.intersection(l).length>l.length*.45
   k='dirt' if gg=='path' or h in ('footway','path','track') else ('cart' if gg=='cartpath' else 'road')
   w={'primary':8,'secondary':7,'tertiary':6,'unclassified':5,'residential':5,'service':3,'footway':1.7,'path':1.4,'track':2.4,'cycleway':2.5}.get(h,2.5)
   paths.append(dict(line=[[round(x,2),round(z,2)] for x,z in l.simplify(.4).coords],width=w,kind=k))
 if not (t.get('building') or gg=='clubhouse'):continue
 if len(ps)<4:continue
 p=polygon(ps)
 if p.area<8 or not p.is_valid:continue
 x,z=p.centroid.coords[0]
 if p.intersection(clubpoly).area>p.area*.5 and gg!='clubhouse':continue
 if p.intersects(allgolf.buffer(1)) and gg!='clubhouse':continue
 if not FRAME.contains(p):continue
 # Interpolate bare-earth building bases from immediate survey surroundings;
 # a DSM is not a DTM and includes the roof.
 rectangle=p.minimum_rotated_rectangle; coords=np.array(rectangle.exterior.coords)[:4]
 ground=p.buffer(2).exterior
 b=float(np.percentile([sample(x,z) for x,z in ground.coords],18))
 top=sample(x,z); height=float(np.clip(top-b,2.8,12.0))
 if gg=='clubhouse':height=max(6.0,height)
 if p.area<35:height=min(height,4.2)
 a0,z0,a1,z1=p.bounds
 slx=(X>a0-2)&(X<a1+2)&(Z>z0-2)&(Z<z1+2)
 xin=X[slx];zin=Z[slx];vv=g[slx];ins=contains_xy(p.buffer(.6),xin,zin)
 vv[ins]=b;g[slx]=vv
 color=['#e3ddd0','#eae8df','#c9c5b8','#a5b1b9','#b4aaa0','#e8dfd1'][int(id)%6]
 roof=['#a2a5a2','#3c444d','#adaba7','#8a453d','#cecac3','#596269'][int(id)%6]
 if gg=='clubhouse':color='#3b2e25';roof='#2f7a62'
 buildings.append(dict(outline=rings(p,.25),base=round(b-BASE,2),eaves=round(height*.75,2),roof='hip',ridge=round(height,2),kind='clubhouse' if gg=='clubhouse' else 'house',wall=color,roofColour=roof))
# Slope-based exposed basalt, not fake shrub/tree scatter. The six crater and
# coastal rock outcrops are truly rocky. For near coastline mark only exposed
# non-playing slopes. Use masks derived from source DSM and mapped hard geology.
mown=mask([*fairways,*greens,*bunkers,*pads.values()]);slope=np.hypot(*np.gradient(nd.gaussian_filter(g,.65),CELL))
shore_dist=nd.distance_transform_edt(land)*CELL
rock=land & ~nd.binary_dilation(mown,iterations=3) & ((slope>.70)|((shore_dist<11)&(g<6.5)))
# Broad dry lava apron visible beneath the coastal 17th in the club's flyover
# and aerial reference. Keep mapped grass and pads; do not fake a sea carry.
rock |= mask([Polygon([(361,480),(375,483),(390,477),(409,477),(431,487),(452,493),(451,512),(430,527),(391,543),(373,535),(361,521)])]) & land & ~nd.binary_dilation(mown,iterations=2)
rock=nd.binary_closing(rock,iterations=1)&land&~nd.binary_dilation(mown,iterations=2)
raw_rock=[]
for gg,v in shapes(rock.astype(np.uint8),mask=rock,transform=from_origin(XMIN-CELL/2,ZMIN-CELL/2,CELL,-CELL)):
 p=shape(gg).buffer(0).simplify(2.5)
 for q in parts(p):
  if q.area>26:
   # Large rock masks can enclose golf turf. Split around sizeable holes
   # so exterior-only course outlines don't paint the inside.
   if q.interiors:
    from shapely.ops import triangulate
    raw_rock.extend(t for t in triangulate(q) if q.covers(t) and t.area>4)
   else:raw_rock.append(q)
waste=[rings(p,1.2) for p in raw_rock]
# No tree trunks were found in playing corridors; Iceland's exposed terrain
# in the reference photographs is essentially treeless. Render moss/grass
# banks and keep slope/aspect without adding artificial conifers.
cover=np.clip(.95-.20*np.clip(slope,0,1)-.19*rock,0,1);cover[wet]=0;cover[mown]=1
# Coarse taller rough contributes wind-blown native tufts off the playing lines.
prairie_cell=4;px=np.arange(XMIN,XMAX+.1,prairie_cell);pz=np.arange(ZMIN,ZMAX+.1,prairie_cell)
rng=np.random.default_rng(62026);drift=nd.gaussian_filter(rng.normal(size=g.shape).astype(np.float32),2.8);drift/=max(.01,drift.std())
grass=np.clip(.18+.045*drift,0,.30)*np.clip(nd.distance_transform_edt(~mown)/4,0,1)
grass[wet|rock]=0;grass[slope>.58]*=.16
PZ,PX=np.meshgrid(pz,px,indexing='ij')
prairie=nd.map_coordinates(grass,[(PZ-ZMIN)/CELL,(PX-XMIN)/CELL],order=1)
del X,Z,mown,grass,drift,shore_dist
# Actual wider ArcticDEM 5m and official 10m orthometric DEM for regional skyline.
# Where tiles contain no valid land, use Atlantic. Main crater, Eldfell, Helgafell
# and regional sea stacks are represented by actual measured elevation.
RINGS,SPOKES,R0,R1=160,360,590,45000;cx,cz=(XMIN+XMAX)/2,(ZMIN+ZMAX)/2
rad=R0*(R1/R0)**(np.arange(RINGS)/(RINGS-1));ang=np.arange(SPOKES)*math.tau/SPOKES
hx=cx+rad[:,None]*np.sin(ang);hz=cz-rad[:,None]*np.cos(ang)
he=X0+hx;hn=Y0-hz
def read_context(name,subtract):
 with rasterio.open(SOURCE/name) as d:
  col,row=(~d.transform)*(he,hn)
  a=d.read(1,masked=True).filled(np.nan)
  return nd.map_coordinates(a,[row-.5,col-.5],order=1,mode='constant',cval=np.nan)-subtract
# Note inverse affine returns column then row.
far=read_context('heimaey-context-5m-ellipsoid.tif',65.038)
national=read_context('island-10m-sealevel.tif',0)
far=np.where(np.isfinite(far),far,national)
# Original water surface is noisy in ArcticDEM; discard values below 1.2m.
# Outside native context, supplement with actual Terrarium elevation tiles
# if prepared by optional horizon acquisition helper. Never extrapolate peaks.
extra=SOURCE/'westman-horizon-terrarium.npy'
if extra.exists():
 fallback=np.load(extra);assert fallback.shape==far.shape
 far=np.where(np.isfinite(far),far,fallback)
far=np.where(np.isfinite(far)&(far>1.2),far,-4)
kind=np.zeros_like(far,dtype=np.uint8)
kind[far<1.2]=1;kind[(hx>1150)&(hx<2350)&(hz>450)&(hz<1600)&(far>1.2)]=4
far-=BASE+(rad[:,None]**2/(2*6371000*1.16))
print('height range',g.min(),g.max(),'horizon',far.min(),far.max(),'base',BASE)
water=[dict(outline=rings(p,.7),level=round(-BASE,2),sea=True) for p in sea]
for p in pond_polys:
 h=sample(p.centroid.x,p.centroid.y);water.append(dict(outline=rings(p,.3),level=round(h-BASE,2)))
# Native 2m grid fits all 322m cliffs with quantization under 1cm.
scale=.012
data=dict(id=ID,name='Westman Islands Golf Club',place='Heimaey, Iceland',opening=17,heading=0,
 latitude=63.438,longitude=-20.298,grid=dict(x=XMIN,z=ZMIN,nx=NX,nz=NZ,cell=CELL,scale=scale),
 elevation=BASE,sea=round(-BASE,2),bounds=rings(property_,.8),
 horizon=dict(rings=RINGS,spokes=SPOKES,r0=R0,r1=R1,x=cx,z=cz,scale=.1),lie=''.join(map(str,kind.ravel())),
 cover=dict(x=XMIN,z=ZMIN,nx=NX,nz=NZ,cell=CELL),
 prairie=dict(x=XMIN,z=ZMIN,nx=len(px),nz=len(pz),cell=prairie_cell,scale=round(1.6/255,5)),
 greens=list(map(out,greens)),tees=list(map(out,pads.values())),fairways=list(map(out,fairways)),bunkers=list(map(out,bunkers)),holes=holes,
 practice=dict(range=practice_range,putting=[18],chipping=[19]),water=water,washes=[],straw=[],waste=waste,beach=[],
 paths=paths,buildings=buildings,decks=[],town=town,trees=[],species=[['elm-a']],treeSets=['trees'],
 look=dict(tint=dict(mown=[0.55,0.9,0.75],rough=[0.62,0.88,0.72]),basalt=True,region='links',softTurf=True,shore=True,fescue=True,sand='#c2b49a',native=False,reeds=False,birds=True,farTrees=[]),
 teeNames=['White','Yellow','Blue','Red'],stimp=9.4,windFrom=245,
 credits='ArcticDEM v4.1, Polar Geospatial Center, CC BY 4.0, Porter et al. 2023 DOI 10.7910/DVN/3VDC4W; ÍslandsDEM v1.0 Iceland National Land Survey/Natural Science Institute, IMO and PGC, CC BY 4.0; © OpenStreetMap contributors ODbL, Dec 23 2026. Tee imagery checked against official Golfklúbbur Vestmannaeyja hole guide and Esri World Imagery (reference only). Horizon: Terrain Tiles, AWS where available.')
assert np.max(np.abs(g-BASE))/scale<32767
assert all(property_.contains(Point(t)) for h in holes for t in h['tees']),[(h['number'],t) for h in holes for t in h['tees'] if not property_.contains(Point(t))]
OUT.mkdir(exist_ok=True)
(OUT/f'{ID}.json').write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))
binary=(np.round((g-BASE)/scale).astype('<i2').tobytes()+np.round(far/.1).clip(-32767,32767).astype('<i2').tobytes()+np.round(cover*255).astype('uint8').tobytes()+np.round(np.clip(prairie/1.6,0,1)*255).astype('uint8').tobytes())
(OUT/f'{ID}.b64.txt').write_text(base64.b64encode(binary).decode())
total=sum(LineString([h['tees'][0],*h['line'],greens[h['green']].centroid.coords[0]]).length for h in holes)
card=dict(id=ID,name=data['name'],place=data['place'],blurb='Eighteen windswept Icelandic holes between the Herjólfsdalur volcanic crater and the Atlantic’s basalt cliffs. The signature seventeenth skirts the Mormónapollur sea lagoon.',holes=18,par=70,yards=round(total/.9144/10)*10,order=45)
(ROOT/f'src/courses/{ID}.json').write_text(json.dumps(card,indent=2,ensure_ascii=False)+'\n')
print('wrote',card,'pads',len(pads),'greens',len(greens),'bunkers',len(bunkers),'fairways',len(fairways),'buildings',len(buildings),'paths',len(paths),'rock',len(waste))
import sys; sys.path.insert(0,str(Path(__file__).resolve().parent.parent)); import grade_greens; grade_greens.apply(ID)
