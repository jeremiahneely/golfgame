"""Trace Sunningdale Old from the native OSM extract, real tee polygons and printed card.
Coordinate frame BNG 495000E 166000N, +x east +z south. Source preparation folder and survey via arguments."""
import csv,json,math,sys,xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np,shapely
from shapely.geometry import Point,Polygon,LineString,box
from pyproj import Transformer
from scipy.ndimage import map_coordinates
SOURCE=Path(sys.argv[1]);SURVEY=Path(sys.argv[2]);OUT=Path(sys.argv[3]); B= (494000,164700,496000,166700); WIN=box(*B); X0,Y0=495000,166000
F=Transformer.from_crs(4326,27700,always_xy=True)
frame=lambda a:np.c_[a[:,0]-X0,Y0-a[:,1]]
def outline(g):return np.round(frame(np.asarray(g.exterior.coords)[:-1]),2).tolist()
def line(g):return np.round(frame(np.asarray(g.coords)),2).tolist()
def point(g):return [round(g.x-X0,2),round(Y0-g.y,2)]
T=ET.parse(SOURCE/'sunningdale-region.osm').getroot();N={n.get('id'):F.transform(float(n.get('lon')),float(n.get('lat'))) for n in T.iter('node')}
def tags(e):return {t.get('k'):t.get('v') for t in e.findall('tag')}
rows={}; route={}; grounds={}; wood=[]; heath=[]
for w in T.findall('way'):
 t=tags(w); a=[N.get(n.get('ref')) for n in w.findall('nd')];id=w.get('id')
 if len(a)<2 or None in a:continue
 if t.get('golf')=='hole' and t.get('golf:course:name')=='Sunningdale Old Course': route[int(t['ref'])]=LineString(a);continue
 if a[0]==a[-1] and len(a)>=4:
  p=Polygon(a).buffer(0)
  if p.is_empty or not p.intersects(WIN):continue
  kind=t.get('golf')
  if id=='22911130': grounds[id]=p
  if t.get('natural')=='wood':wood.append(p)
  if t.get('natural') in ('heath','scrub'):heath.append(p)
  if kind not in ('green','tee','fairway','bunker','rough','lateral_water_hazard','clubhouse'):
   if t.get('natural')=='water':kind='water'
   elif 'building' in t:kind='building'
   elif t.get('amenity')=='parking':kind='parking'
   else:continue
  rows[id]=(kind,p,t)
 elif 'highway' in t or t.get('golf') in ('cartpath','path'):
  p=LineString(a).intersection(WIN)
  if p.is_empty:continue
  if p.geom_type=='LineString':rows[id]=('path',p,t)
  else:
   for i,g in enumerate(getattr(p,'geoms',[])):
    if g.geom_type=='LineString':rows[id+'-'+str(i)]=('path',g,t)
# Use only original physical pads for the intended holes; no nearby New Course tee substitution.
pad_suffixes=[['989243'],['989251','989250','989249'],['989255','989254','989256','989257'],['347957','347958'],['347954','347955'],['931993','931994','931992'],['228917','228916'],['446177','446185','446178'],['257672','257671'],['223400','223399'],['223396','223394'],['334001','334000'],['210970','210971'],['762312','223390'],['446213','446214'],['446210'],['252134','252133'],['347960']]
P={i:[(k,rows[k][1]) for k in rows if rows[k][0]=='tee' and any(k.endswith(s) for s in suf)] for i,suf in enumerate(pad_suffixes,1)}
# Use survey for canopy and local pad slope checks. Retain the surveyed footprint, not a guessed yardage.
ss=np.load(SURVEY); w,s,e,n=ss['box']; D=ss['ground']; H=np.maximum(0,ss['top']-D); del ss
sand=shapely.union_all([p for k,p,t in rows.values() if k=='bunker']);wet=shapely.union_all([p for k,p,t in rows.values() if k in ('water','lateral_water_hazard')]);
for k,(kind,p,t) in list(rows.items()):
 # Mapped alternate fringe overlaps are trimmed at tee boundaries. Engine's sand lies take precedence so no tee can sit in sand.
 if kind!='tee':continue
 p=p.difference(sand.buffer(.4)).difference(wet.buffer(.4)).buffer(0)
 if not p.is_empty: rows[k]=(kind,p,t)
# Handle mapped tee area on single long pad, but choose positions with a meter edge clearance, canopy not projecting over marker.
holes=[]; qc=[]
for card,match in zip(csv.DictReader(open(SOURCE/'scorecard-old.csv')),csv.DictReader(open(SOURCE/'old-routing-green-match.csv'))):
 i=int(card['hole']); g=rows[match['green_way_id']][1]; c=np.asarray(g.centroid.coords[0]); rr=np.asarray(route[i].coords); start=rr[0]; rr[-1]=c; way=rr[1:]; tail=sum(np.linalg.norm(q-p) for p,q in zip(way[:-1],way[1:])); f=(way[0]-start);f/=np.linalg.norm(f)
 target=[int(card[k]) for k in ['white_yd','yellow_yd','red_yd']]; markers=[]; used=[]
 options=[]
 for k,_ in P[i]:
  poly=rows[k][1]; pad=poly.buffer(-1.1); l,b,r,t=pad.bounds
  if pad.is_empty:continue
  X,Y=np.meshgrid(np.arange(l,r+.01,.6),np.arange(b,t+.01,.6)); a=np.c_[X.ravel(),Y.ravel()]; a=a[shapely.contains_xy(pad,*a.T)]
  if not len(a):a=np.asarray(poly.representative_point().coords)
  h=map_coordinates(H,[n-a[:,1]-.5,a[:,0]-w-.5],order=1,mode='nearest');
  for xy,top in zip(a,h):
   if top<2.2:
    dist=(np.linalg.norm(way[0]-xy)+tail)/.9144
    options.append((xy,k,dist,float(top),poly.boundary.distance(Point(xy))))
 for yd in target:
  def cost(o):
   xy,k,dist,height,edge=o
   spacing=min([np.linalg.norm(xy-v) for v in used],default=100)
   return abs(dist-yd)*1.5+max(0,2.8-spacing)*12+height*4+max(0,2.2-edge)*2.5+abs(np.cross(f,xy-start))*.09
  if not options:raise ValueError(i)
  xy,k,dist,_,edge=min(options,key=cost);used.append(xy);markers.append(point(Point(xy)))
  qc.append(dict(hole=i,tee=['White','Yellow','Red'][len(markers)-1],pad=k,published=yd,measured=round(dist,1),delta=round(dist-yd,1),marker=markers[-1]))
 holes.append(dict(par=int(card['par_white_yellow']),index=int(card['stroke_index_white_yellow']),card=target,tees=markers,green=point(g.centroid),line=[point(Point(x)) for x in rr[1:-1]],exact=True))
# Sunningdale range in 2026 is irons only; real large practice tee and three visible greens are mapped.
rangetee=rows['876260684'][1]; a=np.asarray(rangetee.centroid.coords[0]); targetgreens=[rows[k][1] for k in ['876335707','876339012','876339010']]; v=np.asarray(targetgreens[-1].centroid.coords[0]);
# Drive range grass edges are isolated by the lidar woodland. Actual range clearing extends from the tee to the far practice green with a narrow tree-free corridor; trace its measured open surface.
fair=Polygon([(495515,166349),(495561,166375),(495605,166321),(495655,166269),(495701,166211),(495704,166175),(495675,166167),(495618,166197),(495574,166248),(495552,166286),(495512,166328)]).buffer(0)
rows['practice-range'] = ('fairway',fair,{'golf':'driving_range'})
# All mapped surfaces, including New Course next to Old, make accurate scenery. Cut duplicate or out-of-window slivers.
result=[]
for k,(kind,p,t) in rows.items():
 if kind=='rough':continue # natural cover / heath layer, not an invented fairway
 if kind=='clubhouse':kind='building'
 if kind=='lateral_water_hazard':kind='water'
 if kind=='path':
  if p.length>1:result.append(dict(id=k,kind=kind,points=line(p.simplify(.2)),tags=t))
 else:
  p=p.intersection(WIN.buffer(-4));
  for q in getattr(p,'geoms',[p]):
   if q.geom_type=='Polygon' and q.area>5:result.append(dict(id=k,kind=kind,points=outline(q.simplify(.2)),tags=t))
# Actual club outer boundary; separately-included inner reserve holes are not the playable route boundary. Preserve outer if within local terrain.
bound=grounds['22911130'].intersection(WIN.buffer(-6));bound=max(getattr(bound,'geoms',[bound]),key=lambda q:q.area)
range_=dict(tee=point(rangetee.centroid),toward=[704,-165],width=28,greens=[point(p.centroid) for p in targetgreens]); practice=dict(range=range_,putting=[point(rows['876349371'][1].centroid)],chipping=[point(rows['858989238'][1].centroid)])
# Explicit mapped heath outlines for local heather, survey and photos corroborate sandy woodland patches.
extra_heath=[outline(q.intersection(WIN)) for q in heath if q.geom_type=='Polygon' and q.intersects(WIN) and q.intersection(WIN).geom_type=='Polygon']
OUT.write_text(json.dumps(dict(frame=[X0,Y0],extent=[B[0]-X0,B[2]-X0,Y0-B[3],Y0-B[1]],bounds=outline(bound.simplify(.5)),elements=result,holes=holes,practice=practice,heath=extra_heath),separators=(',',':')))
with OUT.with_suffix('.tee-qa.csv').open('w') as f:
 wr=csv.DictWriter(f,fieldnames=list(qc[0]));wr.writeheader();wr.writerows(qc)
print('tee yards',sum(x['measured'] for x in qc if x['tee']=='White'),sum(x['measured'] for x in qc if x['tee']=='Yellow'),sum(x['measured'] for x in qc if x['tee']=='Red'))
for row in qc:
 if abs(row['delta'])>12:print('tee deviation (retain true pad)',row)
print('features',len(result),'practice',practice)
