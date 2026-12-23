"""Recreate Pacific Dunes configuration geometry from a local original OSM
XML extract. Usage: python tools/courses/pacific_dunes_mapping.py map.xml.
Course relation 21826241 carries hole centerlines and official yardage tags.
The shared resort practice ground was checked against Bandon's existing
survey and the actual aerial map. © OpenStreetMap contributors (ODbL).
"""
import sys,math,json
from pathlib import Path
import shapely,numpy as np
from pyproj import Transformer
from shapely.geometry import Point,LineString,Polygon,box
from shapely.ops import nearest_points,split
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from bandon_osm import Map
m=Map(sys.argv[1])
X0,Y0=386900,4784000
T=Transformer.from_crs(4326,26910,always_xy=True)
def project(g):
 return shapely.transform(g,lambda p: np.c_[T.transform(p[:,0],p[:,1])[0]-X0,Y0-T.transform(p[:,0],p[:,1])[1]])
def pt(v): return [round(float(x),2) for x in v]
def ring(p): return [pt(v) for v in p.exterior.coords[:-1]]
feats=[(i,t,project(g)) for i,t,g in m.features()]
tees=[(i,t,g) for i,t,g in feats if t.get('golf')=='tee' and g.geom_type=='Polygon']
greens=[(i,t,g) for i,t,g in feats if t.get('golf')=='green' and g.geom_type=='Polygon']
fair=[(i,t,g) for i,t,g in feats if t.get('golf')=='fairway']
bunkers=[(i,t,g) for i,t,g in feats if t.get('golf')=='bunker']
allholes=[]
adds=[]; used=set(); match=[]
for member in m.relations['21826241'][1]:
 wid=member['ref']; tags,_=m.ways[wid]; n=int(tags['ref']); par=int(tags['par'])
 route=project(LineString(m.coords(wid))); coords=list(route.coords)
 end=Point(coords[-1]); near=min(greens,key=lambda x:x[2].distance(end))
 gid,gt,g=near; end=g.centroid
 # Route through mapped central aiming points. Preserve actual par-3 direct line.
 coords[-1]=end.coords[0]
 route=LineString(coords)
 # Extend a few metres toward back of tee in case mapped start is between sets.
 ds=np.array(coords[1])-coords[0]; ds/=np.linalg.norm(ds); extend=np.array(coords[0])-ds*100
 path=LineString([extend,*coords]); 
 card=[int(tags['dist:'+k].split()[0]) for k in ['black','green','gold','orange','royal_blue']]
 hole_tees=[]; hmatch=[]
 for j,d in enumerate(card):
  # Locate scorecard distance along the mapped route, then pick the closest
  # actual pad along the same centreline; if absent add a small square.
  s=path.length-d*.9144
  goal=path.interpolate(s)
  def score_poly(item):
   i,t,p=item; cen=p.centroid
   if p.area<6: return 1000
   safe=p.buffer(-.55)
   if safe.is_empty:safe=p
   q=safe.representative_point() if not safe.contains(goal) and goal.distance(safe)>20 else nearest_points(safe,goal)[0]
   chain=path.length-path.project(q)
   cross=path.distance(q)
   score=math.hypot((chain-d*.9144)*1.15,cross*1.6)
   if t.get('ref') and t['ref']!=str(n): score+=22
   return score
  i,t,p=min(tees,key=score_poly); md=score_poly((i,t,p))
  safe=p.buffer(-.7)
  if safe.is_empty: safe=p
  q=nearest_points(safe,goal)[0]
  if md>23 or goal.distance(q)>28:
   # Missing forward pad inferred from scorecard. Keep it out of mapped sand,
   # prefer the playable corridor close to where the scorecard puts the tee.
   q=goal
   best=None
   s0=path.project(goal)
   u=np.array(path.interpolate(min(path.length,s0+1)).coords[0])-np.array(path.interpolate(max(0,s0-1)).coords[0]); u/=np.linalg.norm(u)
   v=np.array([-u[1],u[0]])
   for dx in (0,4,-4,8,-8,12,-12,17,-17):
    q0=np.array(goal.coords[0])+v*dx
    cand=Polygon([q0+u*a+v*b for a,b in ((-3,-2.5),(-3,2.5),(3,2.5),(3,-2.5))])
    if any(cand.intersects(poly) for _,_,poly in bunkers+greens): continue
    if any(cand.intersection(poly).area>1 for _,_,poly in tees): continue
    if any(cand.intersects(poly) for poly in adds):continue
    best=(cand,Point(q0));break
   if best:
    cand,q=best;adds.append(cand);hmatch.append('estimated')
   else:
    # A tee already under construction, partially overlapping the sole viable mapped pad.
    hmatch.append(i)
  else:
   used.add(i);hmatch.append(i)
  hole_tees.append(pt(q.coords[0]))
 # Keep centerline intermediate points only after the black tee, and avoid near-duplicates.
 # Some championship starts extend rather than shorten the first displayed segment.
 black=Point(hole_tees[0]); pos=path.project(black); line=[]
 if par>3:
  for p0 in coords[1:-1]:
   if path.project(Point(p0))>pos+35 and Point(p0).distance(end)>35: line.append(pt(p0))
 h=dict(par=par,index=int(tags['handicap:men']),card=card,green=pt(end.coords[0]),tees=hole_tees,line=line,exact=True)
 allholes.append(h)
 chain=[h['tees'][0],*h['line'],h['green']]
 measured=sum(math.dist(a,b) for a,b in zip(chain,chain[1:]))/.9144
 print(n, 'green', gid, round(measured),card[0], hmatch,[round((path.length-path.project(Point(t)))/.9144) for t in h['tees']])
 match.append(hmatch)
# Course plus access corridor to the shared practice centre documented in the
# original Bandon Dunes course. Buffer actual hole routes, not whole resort.
paths=[LineString([h['tees'][0],*h['line'],h['green']]) for h in allholes]
course=shapely.union_all([p.buffer(43) for p in paths])
course=course.convex_hull.buffer(15).simplify(3)
# Pacific Dunes' local 100,000 square foot Punchbowl putting green.
punch=next(g for i,t,g in greens if i=='w759067092')
course=course.union(punch.buffer(18)).union(LineString([allholes[0]['tees'][0],punch.centroid.coords[0]]).buffer(18))
# Original Bandon practice survey traces in existing frame.
def at(e,n): return [e+386000-X0,Y0-(4782000+n)]
def local_ring(ps): return [at(*p) for p in ps]
def oldoval(e,n,a,b,turn=0,count=28):
 c,s=math.cos(math.radians(turn)),math.sin(math.radians(turn))
 return local_ring([(e+a*math.cos(t)*c-b*math.sin(t)*s,n+a*math.cos(t)*s+b*math.sin(t)*c) for t in np.arange(count)*2*math.pi/count])
prcenter=next(g for i,t,g in feats if t.get('name')=='Practice Center' and t.get('leisure')=='golf_course')
corr=LineString([allholes[0]['tees'][0],at(1280,1370),at(1398,1430),at(1440,1480)])
course=course.union(corr.buffer(30)).union(prcenter.buffer(12)).buffer(3).buffer(-3)
bounds=ring(max(getattr(course,'geoms',[course]),key=lambda p:p.area).simplify(2))
ext=(-1150,1000,-850,900)
coast=next(g for i,t,g in feats if t.get('natural')=='coastline')
extent=box(ext[0]-1,ext[2]-1,ext[1]+1,ext[3]+1)
ocean=split(extent,coast)
sea=[ring(p) for p in ocean.geoms if p.contains(Point(ext[0]+2,0))]
beach=[ring(g.intersection(extent)) for i,t,g in feats if t.get('natural')=='beach' and g.geom_type=='Polygon' and g.intersects(extent) and g.intersection(extent).geom_type=='Polygon']
# Additional general-area sand mapped as natural sand, not the raked bunkers.
waste=[ring(g.intersection(extent)) for i,t,g in feats if t.get('natural')=='sand' and t.get('golf')!='bunker' and g.geom_type=='Polygon' and g.intersects(extent) and g.intersection(extent).geom_type=='Polygon']
result=dict(holes=allholes, bounds=bounds, add=dict(tee=[ring(p) for p in adds]+[local_ring([(1504,1458),(1586,1490),(1591,1478),(1509,1446)])],green=[oldoval(1464,1413,12,18,10),oldoval(1435,1350,10,17,-8)],fairway=[local_ring([(1500,1440),(1595,1472),(1640,1448),(1700,1405),(1705,1330),(1690,1260),(1650,1215),(1580,1185),(1500,1190),(1440,1215),(1430,1290),(1424,1360),(1428,1430),(1446,1446)])],bunker=[oldoval(1460,1433,3.4,7,-30),oldoval(1449,1413,7,4,40),oldoval(1476,1381,4,7,10),oldoval(1483,1358,6,5),oldoval(1449,1346,4.5,8,-10)],sea=sea,beach=beach,waste=waste),practice=dict(range=dict(tee=at(1547,1468),toward=at(1612,1200),width=60,flags=[(75,-10),(110,14),(150,-16),(200,10),(250,-6)]),putting=[pt(punch.representative_point().coords[0]),at(1473,1510)],chipping=[at(1464,1413),at(1435,1350)]))
(HERE/'pacific-dunes-map.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
print('bounds',len(bounds),'pads added',len(adds),'sea',len(sea),'practice',result['practice'])
