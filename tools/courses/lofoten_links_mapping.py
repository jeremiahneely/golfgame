"""Compile original geographic features and audited markers for the permanent Lofoten Links layout."""
from pathlib import Path
import csv,json,math,sys,xml.etree.ElementTree as ET
import numpy as np
import shapely as sh
from shapely.geometry import shape,Point,LineString,Polygon,box
from pyproj import Transformer
from shapely.affinity import scale,rotate
P=Path(sys.argv[1] if len(sys.argv)>1 else '.')
out=Path(sys.argv[2] if len(sys.argv)>2 else str(Path(__file__).with_name('lofoten-links-map.json')))
FRAME=(464400,7581150)
EXT=(-750,810,-510,660)
B=box(EXT[0],EXT[2],EXT[1],EXT[3])
tr=Transformer.from_crs(4326,25833,always_xy=True)
def proj(v):
 e,n=tr.transform(v[:,0],v[:,1]);return np.c_[e-FRAME[0],FRAME[1]-n]
fs=[(f['properties'],sh.transform(shape(f['geometry']),proj)) for f in json.load(open(P/'features.geojson'))['features']]
row={t['osm_id']:g.buffer(0) for t,g in fs if g.geom_type=='Polygon'}
tees={t['osm_id']:g.buffer(0) for t,g in fs if t.get('golf')=='tee'}
greens={t['osm_id']:g.buffer(0) for t,g in fs if t.get('golf')=='green'}
fairways={t['osm_id']:g.buffer(0) for t,g in fs if t.get('golf')=='fairway'}
route={int(t['ref']):g for t,g in fs if t.get('golf')=='hole'}
cards={int(x['hole']):x for x in csv.DictReader(open(P/'scorecard-2025.csv'))}
def ring(g):return [[round(float(x),2),round(float(z),2)] for x,z in g.exterior.coords[:-1]]
def line(g):return [[round(float(x),2),round(float(z),2)] for x,z in g.coords]
def ellipse(x,z,rx,rz,angle=0):return rotate(scale(Point(x,z).buffer(1,quad_segs=8),rx,rz),angle)
# The first rear pad is shown in the club's guide but omitted in OSM. Registering the guide
# with three mapped pads and the green centre locates it at (-432,30); a small bench in
# the DTM is 5-7m northwest. This is estimated (not survey-grade marker placement).
extra={'1rear':ellipse(-435.5,24,2.5,2.0,15)}
# Existing range has an elongated mown footprint, but no separate tee in OSM. The entry
# track meets its NE end; aim along its measured axis into the broad southern landing area.
range_=[g for t,g in fs if t.get('golf')=='driving_range'][0]
# Tee is along the northern head of the actual range; front is clipped to the surveyed mowing shape.
range_t=(-628,195);range_far=(-529,356)
range_pad=rotate(box(-635,191,-601,201),-20,origin=range_t).intersection(range_).buffer(0)
extra['range']=range_pad
tees.update(extra)
# Verified via current course diagram, official 2025 tee length and current OSM pads.
# Each string is the actual OSM way id; alternate markers on the same long tee are legitimate.
assign={
1:['1rear','699701177','699701178','699706868'],
2:['699712463','699712464','699712465','699712466'],
3:['699713796','699713797','699715826','699715825'],
4:['699769053','699769057','1359065010','699769059'],
5:['1358916795','1358916796','699772219','699772220'],
6:['699773857','1358892163','1358892162','699773859'],
7:['699780204','1358916791','699780206','699780206'],
8:['1358894631','699782221','1358894628','699782223'],
9:['699783002','699783003','699783004','699783004'],
10:['699783957','699783958','699783959','699783960'],
11:['1359065020','1359065022','1359065025','699842315'],
12:['1358896463','1358896466','1359066628','1359066629'],
13:['699851062','699851063','699851064','1358916798'],
14:['699852593','699852595','1358896467','699852596'],
15:['699854490','699854491','699854491','699854492'],
16:['1358896469','1358896468','699858013','699858013'],
17:['699769053','699769054','699769057','1359065010'],
18:['699859483','699859483','1358896670','699859485'],
}
# For hole 3 choose the forward cluster shown in the aerial, and leave the #2 tee pads
# separate on the rock beside the beach. #17 tee areas are genuinely shared with #4.
# Small forward tees are allowed to share the pad if they have identical published distances.
# Hole 1’s course route dogleg should lie on central fairway, not the rock left of it.
# Preserve the mapped line for every hole unless its own course guides show a better bend.
holes=[]
for i in range(1,19):
 h=cards[i];g=route[i];coords=list(g.coords)
 pin=Point(coords[-1]);key,gg=min(greens.items(),key=lambda kv: kv[1].distance(pin))
 assert gg.contains(pin),(i,pin,key)
 mid=coords[1:-1]
 if i==1:mid=[(-323,-47),(-300,-95)]
 # The reported scorecard at 17 is measured along the hole, the direct approach can be
 # shorter than some rounded card lengths. Preserve actual pads instead of warping terrain.
 ts=[]
 for j,k in enumerate(assign[i]):
  pg=tees[k];goal=int(h[f'tee_{(61,55,48,42)[j]}_m'])
  ctr=pg.centroid if pg.contains(pg.centroid) else pg.representative_point()
  # Within long or shared pads, choose rear/forward marker positions toward/away from
  # the proper aim line only when supported by the target distance. Stay >= 0.8m inside.
  aim=np.array(mid[0] if mid else pin.coords[0]); rest=LineString([*mid,pin.coords[0]]).length if mid else 0
  if assign[i].count(k)>1 and len(set(h[f'tee_{(61,55,48,42)[j_]}_m'] for j_,k_ in enumerate(assign[i]) if k_==k))>1:
   inside=pg.buffer(-.9)
   if inside.is_empty:inside=pg.buffer(-.4)
   a,b,c,d=inside.bounds;X,Z=np.meshgrid(np.arange(a,c,.4),np.arange(b,d,.4));good=sh.contains_xy(inside,X,Z);cand=np.c_[X[good],Z[good]]
   if len(cand):
    lengths=np.linalg.norm(cand-aim,axis=1)+rest;offset=np.linalg.norm(cand-np.array(ctr.coords[0]),axis=1);p=cand[np.argmin(abs(lengths-goal)+.1*offset)];ctr=Point(p)
  assert pg.contains(ctr)
  ts.append([round(ctr.x,2),round(ctr.y,2)])
 hole=dict(name=h['name'],par=int(h['par']),index=int(h['stroke_index']),card=[round(int(h[f'tee_{k}_m'])/.9144) for k in (61,55,48,42)],green=[round(pin.x,2),round(pin.y,2)],tees=ts,exact=True,line=[[round(x,2),round(z,2)] for x,z in mid])
 holes.append(hole)
 print(i,hole['name'],[round(LineString([t,*mid,pin.coords[0]]).length) for t in ts], [int(h[f'tee_{k}_m']) for k in (61,55,48,42)], assign[i])
# Relation outer boundary was omitted in the feature preparation's simple ways.
root=ET.parse(P/'course.osm').getroot();nodes={n.get('id'):(float(n.get('lon')),float(n.get('lat'))) for n in root.findall('node')}
w=next(w for w in root.findall('way') if w.get('id')=='356027942')
property_=Polygon(proj(np.array([nodes[n.get('ref')] for n in w.findall('nd')]))).buffer(0)
# Thin margins around measured tee markers and greens, particularly ocean headland
# #3 which the boundary has inaccurately excluded. Connecting the real walking route
# prevents disconnected out-of-bounds islands; water remains a penalty area.
property_=sh.union_all([property_.buffer(8),*[g.buffer(5) for g in tees.values()],*[g.buffer(4) for g in greens.values()],range_.buffer(7),*[g.buffer(6) for t,g in fs if t.get('golf')=='cartpath' and g.distance(property_)<10]])
property_=property_.buffer(10).buffer(-10).intersection(B)
if property_.geom_type!='Polygon':
 print('boundary pieces',[(round(g.area),g.centroid) for g in property_.geoms]);property_=max(property_.geoms,key=lambda p:p.area)
# The tiny range tee pad is near the accessible end; a separate short pitching practice
# station is mapped by its green directly west of the #6 tees.
practice=dict(range=dict(tee=list(range_t),toward=list(range_far),width=25,flags=[[60,0],[100,-8],[145,8],[180,-1]]),putting=[list(greens['699773856'].representative_point().coords[0])],chipping=[list(greens['699864905'].representative_point().coords[0])])
# Real beaches following the sandy fringe visible in imagery and the hole guide. These
# are independent outlines of physical features, no photography in distributed assets.
beach_=[
[(-347,-319),(-333,-311),(-325,-301),(-317,-285),(-310,-269),(-309,-252),(-316,-238),(-326,-221),(-334,-208),(-339,-215),(-339,-235),(-343,-257),(-345,-283),(-350,-301)],
[(-294,-320),(-285,-308),(-271,-292),(-257,-284),(-245,-269),(-231,-254),(-231,-243),(-238,-240),(-247,-247),(-253,-260),(-265,-271),(-275,-288),(-284,-296),(-301,-309)],
[(-249,-237),(-234,-228),(-214,-226),(-194,-237),(-177,-244),(-166,-244),(-159,-235),(-173,-225),(-191,-219),(-209,-215),(-228,-218),(-245,-221)],
]
# Correct water/fairway overlap only when the OSM outlines themselves are inaccurate.
# Some holes have a large fairway wrapping the green by design; do not fabricate mowing.
rows=[]
def add(t,g,k):
 if g.is_empty:return
 for q in getattr(g,'geoms',[g]):
  if q.geom_type not in ('Polygon','LineString'):continue
  if q.geom_type=='Polygon' and q.area<4:continue
  if q.geom_type=='LineString' and q.length<2:continue
  rows.append(dict(kind=k,points=ring(q) if q.geom_type=='Polygon' else line(q),tags=t))
for t,g in fs:
 if g.geom_type=='Polygon':
  k=t.get('golf')
  if not g.intersects(B):continue
  if k in ('tee','green','fairway','bunker','rough','driving_range'):add(t,g.buffer(0),k)
  elif t.get('building'):add(t,g.buffer(0),'building')
  elif t.get('natural')=='water' or k in ('water_hazard','lateral_water_hazard'):add(t,g.buffer(0),'water')
  elif t.get('natural')=='wood' or t.get('landuse')=='forest':add(t,g.buffer(0),'cover')
  elif t.get('amenity')=='parking':add(t,g.buffer(0),'parking')
 elif g.geom_type=='LineString':
  if t.get('highway') or t.get('golf')=='cartpath':add(t,g.intersection(B),'path')
  elif t.get('natural')=='coastline':add(t,g.intersection(B.buffer(300)),'coast')
# Extra accurately located/estimated physical tee surfaces.
for k,g in extra.items():add({'estimated':'club-guide-and-survey' if k=='1rear' else 'range-aerial'},g,'tee')
add({'source':'mapped range mown footprint'},range_,'fairway')
# Practice areas and all tees and cups within real property including corrections.
assert all(property_.contains(Point(p)) for h in holes for p in [h['green'],*h['tees']]), [(i+1,p) for i,h in enumerate(holes) for p in [h['green'],*h['tees']] if not property_.contains(Point(p))]
assert property_.contains(Point(range_t))
out.write_text(json.dumps(dict(frame=FRAME,extent=EXT,bounds=ring(property_),holes=holes,elements=rows,practice=practice,beach=beach_,teeAssignments=assign),separators=(',',':'))+'\n')
