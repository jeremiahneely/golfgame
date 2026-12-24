"""Auburn Hills ODbL extraction and surveyed tee matching. See auburn-hills.md."""
from auburn_hills_extract import *
from auburn_hills_score import CARD,PARS,INDEX,GROUPS,TEES,green_for,route_len
import json,csv,math
import rasterio
from scipy.ndimage import map_coordinates
from shapely.ops import nearest_points
from pathlib import Path
cards=CARD[:5]
names=['Black','Blue','White','Gold','Red']
def fmt(p):return [round(float(a),2) for a in p]
def outline(p):return [fmt(q) for q in list(p.exterior.coords)[:-1]]
with rasterio.open('dem.tif') as d:
 D=d.read(1);w,n=d.bounds.left,d.bounds.top
def height(x,z):return float(map_coordinates(D,[[n-Y0+z-.5],[X0+x-w-.5]],order=1,mode='nearest')[0])
rows=[]
def add(kind,k,g,t):
 if kind=='way' or kind=='path':
  if g.length>3:rows.append(dict(kind=kind,id=k,points=[fmt(p) for p in g.coords],tags=t));return
 if kind=='cartpath':return
 for p in getattr(g,'geoms',[g]):
  if p.geom_type!='Polygon' or p.area<2:continue
  rows.append(dict(kind=kind,id=k,points=outline(p),tags=t))
for kind in ['green','fairway','bunker','tee','driving_range','lateral_water_hazard','building','way','path']:
 for k,g,t in G[kind]:
  # A few OSM "rough" polygons are simply grass, not fairways.
  if kind=='way' and 'golf' in t:continue
  if kind=='way' and t.get('highway') not in ('residential','secondary','primary','service','path','footway','track','cycleway','tertiary','unclassified'):continue
  if not g.intersects(shapely.box(-165,775,3105,2235)):continue
  add(kind,k,g,t)
# Named clubhouse carries both golf=clubhouse and building=yes in OSM.
for k,g,t in G['clubhouse']:
 add('building',k,g,t)
# Small closed cart-path loops at green/range turnarounds.
for k,g,t in G['cartpath']:
 add('path',k,LineString(g.exterior.coords),t)
# Nearby residential retention lakes are visible from multiple holes. Include them
# from independently mapped natural-water boundaries; don't draw unrelated grass.
for k,(t,p) in ways.items():
 if 'golf' in t or not (t.get('natural')=='water' or t.get('waterway')=='riverbank' or t.get('water') in ('pond','lake','reservoir')) or len(p)<4 or p[0]!=p[-1]:continue
 g=Polygon(p).buffer(0)
 if g.intersects(shapely.box(-165,775,3105,2235)):add('lateral_water_hazard',k,g,t)
# Surveyed parking areas near clubhouse and local streets.
for k,(t,p) in ways.items():
 if t.get('amenity')!='parking' or len(p)<4 or p[0]!=p[-1]:continue
 g=Polygon(p).buffer(0)
 if g.intersects(shapely.box(-165,775,3105,2235)):add('parking',k,g,t)
# Include only physically mapped tee pads. Five official non-family sets are matched
# to nearest actual distance on mapped platforms (where colours share a pad, different positions).
# Silver / family locations are not marked in current OSM or reliably distinguishable
# from fairway on imagery, so do not invent pads.
holes=[];qa=[]
for i,h in sorted(lines.items()):
 g=green_for(h);corners=list(h.coords)[1:-1]
 # Road line in OSM can be very wiggly; keep all mapped bend points.
 selected=[]
 for color,card in zip(names,cards):
  target=card[i-1]; candidates=[]
  for k in GROUPS[i-1]:
   pad=TEES[k];inner=pad.buffer(-1.45)
   if inner.is_empty:inner=pad.buffer(-.65)
   if inner.is_empty:inner=pad
   a,b,c,d=inner.bounds
   X,Z=np.meshgrid(np.arange(a,c+.5,.5),np.arange(b,d+.5,.5))
   m=shapely.contains_xy(inner,X,Z)
   q=np.c_[X[m],Z[m]]
   if not len(q):q=np.array([inner.representative_point().coords[0]])
   r=np.linalg.norm(q-np.array(corners[0] if corners else g.centroid.coords[0]),axis=1)
   if corners:r+=LineString([*corners,g.centroid.coords[0]]).length
   lengths=r/.9144
   # Prefer non-edge, low gradient, and conventional pad near nominal distance;
   # preserve descending tee lengths when two colours happen to share a pad.
   for v,pp in zip(lengths,q):
    if selected and v>selected[-1][2]+.15:continue
    p=Point(pp)
    # A tee location may differ by less than a metre for matching yardages.
    overlap=0 if not selected else max(0,1.0-min(p.distance(Point(other[1])) for other in selected))*3
    score=abs(v-target)+.035*p.distance(pad.centroid)+overlap
    candidates.append((score,k,pp.tolist(),float(v)))
  if not candidates:raise ValueError((i,color))
  _,k,p,length=min(candidates,key=lambda v:v[0]);selected.append((k,p,length))
  qa.append([i,color,target,round(length,1),round(length-target,1),k,round(p[0],2),round(p[1],2)])
 holes.append(dict(par=PARS[i-1],index=INDEX[i-1],card=[v[i-1] for v in cards],green=fmt(g.representative_point().coords[0]),tees=[fmt(s[1]) for s in selected],line=[fmt(p) for p in corners],exact=True))
print('black lengths',[(r[0],r[2],r[3]) for r in qa if r[1]=='Black'])
print('outliers',[r[:5] for r in qa if abs(r[4])>12])
# 2024 image: range greens are not clearly separate mown targets; only the marked small
# green at west of range tee and the two putting/chipping surfaces at the clubhouse.
# Aim north-west from broad range tee toward property heading.
range_=G['driving_range'][0][1]
rp=TEES['881222290'];print('range tee',rp.bounds,'range bounds',range_.bounds)
practice=dict(range=dict(tee=(1258,1189),toward=(1225,923),width=75,flags=[(50,0),(100,-19),(150,18),(200,-9),(250,8)]),putting=[(1319,1230),(1330,1268)],chipping=[(1192,1181)])
boundary=G['property'][0][1]
deck=[]
base=height(0,-1)
# Decks are measured crossing locations, with bridge top approximated from survey adjacent elevations.
for k,p,t in G['path']:
 if t.get('bridge'):
  a,b=[np.array(v) for v in p.coords];d=(b-a)/np.linalg.norm(b-a)
  a=a-1.5*d;b=b+1.5*d
  deck.append(dict(line=[fmt(a),fmt(b)],width=3.3,top=[round(height(*a)-base+.15,2),round(height(*b)-base+.15,2)],thick=.25,kind='cart',rail=.75))
# Actual 135th St underpass: cut a narrow corridor to existing entrance level
# and keep the surveyed top of the road on a solid deck. Portal clearance is approximate
# as the bare-earth lidar captures road, not tunnel roof.
tunnel=next(p for k,p,t in G['path'] if t.get('tunnel')=='yes')
road=next(p for k,p,t in G['way'] if k=='681288792')
cross=road.intersection(tunnel);print('tunnel cross',cross,base)
d=road.project(cross)
a=road.interpolate(d-24).coords[0];b=road.interpolate(d+24).coords[0]
deck.append(dict(line=[fmt(a),fmt(cross.coords[0]),fmt(b)],width=35,top=[round(height(*p)-base,2) for p in [a,cross.coords[0],b]],thick=.55,kind='road',rail=0,passage=dict(line=[fmt(p) for p in tunnel.coords],width=3.6)))
map=dict(frame=[X0,Y0],elements=rows,holes=holes,bounds=outline(boundary),outside=[outline(Polygon(a)) for a in boundary.interiors],practice=practice,decks=deck,tunnel=dict(line=[fmt(p) for p in tunnel.coords],elevation=[round(height(*p),2) for p in tunnel.coords]))
Path('auburn-hills-map.json').write_text(json.dumps(map,separators=(',',':')))
with open('auburn-hills-tee-qa.csv','w',newline='') as f:
 wr=csv.writer(f);wr.writerow(['hole','tee','official_yards','mapped_yards','difference','osm_pad','x','z']);wr.writerows(qa)
