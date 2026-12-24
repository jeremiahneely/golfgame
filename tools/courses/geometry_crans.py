"""Crans-sur-Sierre geometry from the Dec 23 2026 OSM extract, with audited historical tournament reconstruction."""
import os,json,math,gzip,xml.etree.ElementTree as ET
from pathlib import Path
import shapely,numpy as np
from shapely.geometry import Polygon,Point,LineString,box,shape
from shapely.ops import polygonize,unary_union
from pyproj import Transformer
P=Path(os.getenv('CRANS_SOURCE','/tmp/world-crans'));X0,Y0=2602000,1128000
archive=Path(__file__).with_name('crans-sur-sierre-map.json.gz')
snapshot=json.load(gzip.open(archive,'rt')) if archive.exists() else None
def original(name):
 return snapshot[name] if snapshot else (P/name).read_text() if name.endswith('.osm') else json.load(open(P/name))

T=Transformer.from_crs(4326,2056,always_xy=True);LL=Transformer.from_crs(2056,4326,always_xy=True)
EXTENT=(-800,390,-290,760)
window=box(EXTENT[0],EXTENT[2],EXTENT[1],EXTENT[3])
def local(x,y):
 e,n=T.transform(x,y);return np.asarray(e)-X0,Y0-np.asarray(n)
def xy(x):return shapely.transform(x,lambda p: np.column_stack(local(*p.T)))
def coords(p):return [[round(x,2),round(z,2)] for x,z in p.exterior.coords[:-1]]
def linecoords(l):return [[round(x,2),round(z,2)] for x,z in l.coords]
features=[(f['properties'],xy(shape(f['geometry']))) for f in original('golf-features.geojson')['features'] if f['geometry']['type'] in ('Polygon','Point','LineString')]
routes={int(f['properties']['ref']):(f['properties'],xy(shape(f['geometry']))) for f in original('routing.geojson')['features'] if f['properties']['course']=='Ballesteros'}
tags={int(p['osm_id']):p for p,g in features if p['osm_type']=='way'}
fmap={int(p['osm_id']):g.buffer(0) for p,g in features if p['osm_type']=='way' and g.geom_type=='Polygon'}
# Every colour is matched to its physical OSM teeing pad, not a generic distance offset.
# Multi-colour markers are spaced along real shared pads.
tee_ids=[
[434501825,434501827,434501827,434501827,1173969660],
[424016101,424016101,1556645736,1173969664,1173969665],
[1173969674,1556645738,1556645738,1556645739,1556645739],
[1173969688,1173969688,1173969689,1173969687,1173969686],
[1173976411,1173976412,1173976412,1173976413,1173976413],
[434501814,1173976423,1173976423,1173976423,1173976423],
[1173987669,1173987669,1173987669,1173987670,1173987671],
[441708032]*5,
[441708034,1174034507,1173987690,1173987691,1173987692],
[424016095,424016095,1553511578,1174013028,1174013028],
[434501841,434501841,434501841,434501841,1173997226],
[1557433054,424016093,424016093,1174018577,1174018579],
[1173997237,1173997238,1173997239,1173997241,1173997241],
[441708046,441708046,1174002625,1174002627,1174002627],
[1174002642,1174002643,1174002643,1174002644,1174002645],
[1174013010,1174013010,1174013011,1174013011,1174013012],
[441708048,441708048,441708047,1174013013,1174013014],
[422508970,422508970,1173997231,433492126,1174013019]]
# Course #13 historical green was re-tagged as tee in September OSM (before the announced
# October construction closure): its outline and pin precisely match the earlier aerial.
# Preserve the 2026 tournament version; actual 2027 redesign is still under construction.
green_ids=[424016102,1173969670,1173969675,1556645740,424016096,1556645741,1556645742,422508972,1173987686,422508971,1556645735,1556645743,1556645744,1174002639,1556645747,1556645748,422508969,424016104]
# Published men's indexes & tournament par settings (hole 1 par4 at Omega 2026).
pars=[4,4,3,4,4,4,4,3,5,4,3,4,3,5,5,3,4,4]
indexes=[13,3,15,1,7,9,17,11,5,10,16,8,18,2,6,14,4,12]
yard_ref=[530,446,178,497,364,324,347,166,633,418,200,417,195,552,566,198,397,402]
# Actual pad assigned to each tee marker; positioning via samples along direction of play.
tee=[];tee_index={};greens=[];holes=[]
for h in range(1,19):
 p,l=routes[h]
 g=fmap[green_ids[h-1]]
 greens.append(g)
 line=list(l.coords)
 front=np.array(line[1])-line[0];front=front/np.linalg.norm(front)
 htees=[];ids=tee_ids[h-1]
 for i,k in enumerate(ids):
  poly=fmap[k]
  if k not in tee_index:tee_index[k]=len(tee);tee.append(poly)
  safe=poly.buffer(-1.3);safe=safe if not safe.is_empty else poly.buffer(-.45)
  if safe.is_empty:safe=poly
  same=[j for j,v in enumerate(ids) if v==k]
  if len(same)==1:
   at=safe.centroid if safe.contains(safe.centroid) else safe.representative_point()
  else:
   loc=np.array(safe.exterior.coords);on=loc@front
   pp=(np.array(safe.centroid.coords[0])-front*(safe.centroid.x*front[0]+safe.centroid.y*front[1]))
   a=on.min()+(on.max()-on.min())*(same.index(i)+.55)/(len(same)+.1)
   at=Point(pp+front*a)
   # Nearest safe point when a narrow pad bends.
   if not safe.contains(at): at=shapely.ops.nearest_points(at,safe)[1]
  htees.append([round(at.x,2),round(at.y,2)])
 if h==7:
  # Newly extended OSM back pad is long enough for the black marker at the rear
  # (current surveyed green edge preserved; no unverified artificial second tee).
  pass
 holes.append(dict(number=h,par=pars[h-1],index=indexes[h-1],green=h-1,tees=htees,line=[list(map(lambda x:round(x,2),pt)) for pt in line[1:-1]] if pars[h-1]!=3 else []))
# Route the opening line through actual mown corridors, not the original OSM
# approximate chord through surveyed trees. #4 doglegs left into the real
# broad landing zone; #5's dogleg corner is the playable halfway point.
holes[3]['line']=[[-175,-91],[-312.16,-92.4]]
holes[4]['line']=[[-340,-38],[-290.73,-34.22]]
# The closing drive plays up the left side of the mown corridor, away from the
# two existing right fairway bunkers and waterfront boundary.
holes[17]['line']=[[95,43],[145,-9]]
# Get all course polygons that touch the Ballesteros course boundary.
R=ET.fromstring(original('merged.osm'))
nodes={n.get('id'):(float(n.get('lon')),float(n.get('lat'))) for n in R.findall('node')}
ways={w.get('id'):w for w in R.findall('way')}
def wtags(w):return {x.get('k'):x.get('v') for x in w.findall('tag')}
def waypts(w):return [nodes[n.get('ref')] for n in w.findall('nd') if n.get('ref') in nodes]
rel=next(r for r in R.findall('relation') if r.get('id')=='5303230')
lines=[xy(LineString(waypts(ways[m.get('ref')]))) for m in rel.findall('member') if m.get('ref') in ways]
pieces=list(polygonize(lines));assert pieces,'Course relation does not close'
site=unary_union(pieces).buffer(0)
# Stitch holes and the real practice surfaces if OSM course boundary has a road gap.
range_id=1150258726
range_poly=fmap[range_id]
practices=[(p,g) for p,g in features if p['golf']=='green' and p['osm_id'] not in green_ids and g.distance(site)<3 and g.bounds[0]<280]
for p,g in practices:print('practice',p['osm_id'],g.centroid.coords[0],g.area)
# Real putting beside #1, green and short-game strip west of range, chipping practice near #17.
put_idx=[]
for p,g in practices:
 if g.geom_type=='Polygon':
  put_idx.append(len(greens));greens.append(g)
land_union=unary_union([*greens,*tee,range_poly])
# Add only mapped site plus existing nearby paths so rounds and practice remain connected.
bounds=unary_union([site,land_union.buffer(9)]).buffer(8).buffer(-4)
if bounds.geom_type=='MultiPolygon':
 print('site parts',len(bounds.geoms))
 bounds=shapely.concave_hull(bounds,ratio=.2,allow_holes=False)
# Outer property includes the official clubhouse frontage; add exact small apron up to its door.
bounds=unary_union([bounds,box(186,-93,270,-19),box(213,-80,285,1)]).buffer(6).buffer(-5)
if bounds.geom_type!='Polygon':bounds=shapely.concave_hull(bounds,ratio=.2,allow_holes=False)
bounds=bounds.intersection(window)
fairways=[];bunkers=[];water=[]
for p,g in features:
 k=p['golf']
 if g.geom_type!='Polygon' or not g.intersects(window) or g.centroid.distance(site)>5:continue
 if k=='fairway':fairways.append(g)
 if k=='bunker':bunkers.append(g)
 if k in ('water_hazard','lateral_water_hazard'):water.append((g,p['osm_id']))
# #13 original water shoreline is intact in OSM and has timber bank; avoid any overlap
# from smoothing the old green edge after the tag changed.
# OSM natural-water polygons, roads and chalets are included in the frame.
houses=[];roads=[]
for w in ways.values():
 t=wtags(w);pts=waypts(w)
 if len(pts)<2:continue
 xypts=list(zip(*local(*np.array(pts).T)))
 if len(xypts)>2 and pts[0]==pts[-1]:
  try:g=Polygon(xypts).buffer(0)
  except Exception:continue
  if g.geom_type!='Polygon' or not g.intersects(window):continue
  if t.get('building') and g.area>16:
   if g.distance(bounds)<160:houses.append((g,t,w.get('id')))
  if (t.get('natural')=='water' or t.get('leisure')=='swimming_pool') and g.area>8:
   if any(g.intersection(h).area>.2*g.area for h,k in water):continue
   water.append((g,int(w.get('id'))))
 if t.get('highway') and t['highway'] not in ('steps','construction','proposed','platform'):
  l=LineString(xypts)
  if l.intersects(window) and l.distance(bounds)<75 and l.length>1:
   kind='cart' if t.get('golf_cart')=='yes' or t['highway'] in ('footway','path','track') else 'road'
   width=2.0 if kind=='cart' else 3.0 if t['highway'] in ('service','living_street') else 6
   roads.append(dict(line=linecoords(l.intersection(window)) if l.intersection(window).geom_type=='LineString' else linecoords(l),width=width,kind=kind))
# Actual north-west range tee beside the covered mat building, driving southeast.
# Tee line is perpendicular to range direction and 29m across on the visible pad.
range_tee=Polygon([(-383,258),(-362,240),(-355,247),(-376,267)])
tee.append(range_tee);fairways.append(range_poly)
# The three mown practice greens (clubhouse, academy and short game)
putting=sorted(put_idx,key=lambda i:greens[i].distance(Point(175,-95)))[:2]
chipping=sorted(put_idx,key=lambda i:greens[i].distance(Point(61,171)))[:1]
practice={'range':{'tee':[-369,253],'toward':[-180,452],'width':23,'targets':[]},'putting':putting,'chipping':chipping}
u=np.array(practice['range']['toward'])-practice['range']['tee'];u=u/np.linalg.norm(u);v=np.array([-u[1],u[0]])
for d,side in [(55,-6),(105,8),(155,-7),(205,9),(250,0)]:
 pt=np.array(practice['range']['tee'])+d*u+side*v
 if range_poly.contains(Point(pt)):practice['range']['targets'].append({'x':round(pt[0],2),'z':round(pt[1],2)})
print('range targets',practice['range']['targets'])
# Correct map overlaps specifically: no golfing sand or natural water crossing tee pads.
sand=[]
for s in bunkers:
 for t in tee:
  if s.intersection(t).area>1: print('sand overlap',s.centroid.coords[0],t.centroid.coords[0],s.intersection(t).area);s=s.difference(t.buffer(.5))
 if s.geom_type=='Polygon' and s.area>2:sand.append(s)
 elif s.geom_type=='MultiPolygon':sand.extend(g for g in s.geoms if g.area>2)
bunkers=sand
print('boundary',bounds.bounds,'tees',len(tee),'greens',len(greens),'fairways',len(fairways),'bunkers',len(bunkers),'water',len(water),'buildings',len(houses),'roads',len(roads))
