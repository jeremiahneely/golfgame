"""Create the measured Tex Consolver mapping from the archived OSM snapshot.
Coordinates are EPSG:26914 NAD83 UTM metres; game x east and z south.
The original map's rough tags around the fairways are actually the close-mown
fairway strips, verified on 0.5m USGS NAIP ortho imagery on 2026-12-23.
"""
import numpy as np, shapely, json, gzip, xml.etree.ElementTree as ET
from shapely.geometry import Point, Polygon, LineString
from pyproj import Transformer
from pathlib import Path
HERE=Path(__file__).parent
X0,Y0=636250,4170100
FRAME=[X0,Y0]; EXTENT=[0,1300,0,2250]
def pt(p):return [round(p[0]-X0,2),round(Y0-p[1],2)]
def poly(p):return [pt(p) for p in p]
def geometry():
 with gzip.open(HERE/'tex-consolver.osm.gz','rb') as f:r=ET.parse(f).getroot()
 t=Transformer.from_crs(4326,26914,always_xy=True)
 n={x.attrib['id']:t.transform(float(x.attrib['lon']),float(x.attrib['lat'])) for x in r.findall('node')}
 rows=[]
 for w in r.findall('way'):
  tags={x.attrib['k']:x.attrib['v'] for x in w.findall('tag')}
  ids=[k.attrib['ref'] for k in w.findall('nd')]
  if not all(i in n for i in ids):continue
  p=[n[i] for i in ids]
  if len(p)>1:rows.append((int(w.attrib['id']),tags,p))
 return rows
TEES={1:[689148589],2:[689170668],3:[689181811],4:[689265377],5:[689195829,878682665],6:[689163426],7:[689265363,689265364,689265365,689265366],8:[689265375],9:[688971085],10:[691243436],11:[691246301],12:[691246848],13:[691244563],14:[691245215],15:[691244565,691244564],16:[691246304,691246305],17:[691251276],18:[691243439]}
BLUE=[452,440,178,434,558,413,577,218,433,545,423,204,600,431,423,194,418,420]
WHITE=[421,410,154,406,528,385,546,172,405,518,398,182,564,407,404,175,392,396]
GOLD=[391,383,120,380,499,368,515,167,380,490,373,160,526,379,375,155,366,371]
RED=[360,355,106,352,469,346,485,142,350,462,349,139,490,352,350,135,340,346]
PAR=[4,4,3,4,5,4,5,3,4,5,4,3,5,4,4,3,4,4]
INDEX=[5,7,17,11,3,13,1,15,9,4,10,18,2,6,8,16,14,12]
# The turn points follow the visible centre of the closely mown fairway.
# Avoid tiny spur points before a forward tee or around a green.
ROUTE={
 1:[(636962,4169401)],2:[(636709,4169567)],
 3:[],4:[(636869,4169683)],
 5:[(637050,4169467),(637069,4169394)],
 6:[(636864,4169340)],7:[(636653,4169333),(636691,4169227)],
 8:[],9:[(636891,4169082)],10:[(636944,4168900),(636904,4168867)],
 11:[(637052,4168436)],12:[],
 13:[(637050,4168752),(637139,4168889)],14:[(637147,4168749)],
 15:[],16:[],17:[(636953,4168424),(636948,4168462)],18:[(637030,4168909)]
}
def build():
 rows=geometry(); greens=[(i,Polygon(p).buffer(0)) for i,t,p in rows if t.get('golf')=='green']
 tees={i:Polygon(p).buffer(0) for i,t,p in rows if t.get('golf')=='tee'}
 bounds=next(Polygon(p).buffer(0) for i,t,p in rows if t.get('leisure')=='golf_course')
 outline=lambda p:poly(list(p.exterior.coords)[:-1])
 property_buffer=bounds.buffer(20)
 holes=sorted([(int(t['ref']),p,t) for i,t,p in rows if t.get('golf')=='hole'])
 # Delineate long grass/dry edges by natural cover rather than adding imaginary hazards.
 elements=[]; actual_fairways=[]; water=[]; sand=[]
 for i,t,p in rows:
  if len(p)<4 or p[0]!=p[-1]:continue
  q=Polygon(p).buffer(0)
  if q.geom_type!='Polygon' or q.area<4:continue
  k=t.get('golf')
  if k=='rough' and q.area>1900: # fairway, not the outlines tracing tee corridors 
   k='fairway';actual_fairways.append(q)
  if k in ('green','tee','fairway','bunker','lateral_water_hazard','water_hazard') and q.intersects(property_buffer):
   if k in ('lateral_water_hazard','water_hazard'): k='water';water.append(q)
   if k=='bunker':sand.append(q)
   elements.append(dict(id=i,kind=k,points=outline(q),tags=t))
 # Bunkers are genuine visible sand; the cart path follows paved ribbons.
 obstacles=shapely.union_all(sand+water)
 hlist=[]
 for k,line,t in holes:
  g=min(greens,key=lambda p:p[1].distance(Point(line[-1])))[1]
  gc=np.array(g.centroid.coords[0]); middle=ROUTE[k]
  to=np.array(middle[0] if middle else gc)
  rest=LineString([*middle,gc]).length if middle else 0
  start=np.array(line[0]); on=to-start;on/=np.linalg.norm(on);right=np.array([-on[1],on[0]])
  candidates=[]
  for i in TEES[k]:
   pad=tees[i].buffer(-1.4).difference(obstacles.buffer(2))
   if pad.is_empty:pad=tees[i].buffer(-.6).difference(obstacles.buffer(1))
   b=pad.bounds
   X,Y=np.meshgrid(np.arange(b[0],b[2],.4),np.arange(b[1],b[3],.4))
   keep=shapely.contains_xy(pad,X,Y);pts=np.c_[X[keep],Y[keep]]
   # physical marker locations stay in the observed tee pad 
   # and close to the tee's longitudinal axis, preferring its high-clearance middle.
   if not len(pts):continue
   l=np.linalg.norm(pts-to,axis=1)+rest
   inner=shapely.distance(tees[i].boundary,shapely.points(pts))
   for p,dist,margin in zip(pts,l,inner):candidates.append((i,p,dist,margin))
  result=[];selected=[]
  card=[BLUE[k-1],WHITE[k-1],GOLD[k-1],RED[k-1]]
  for j,yd in enumerate(card):
   options=[(i,p,dist,margin) for i,p,dist,margin in candidates if not selected or dist<selected[-1]-1.5]
   if k==7:options=[v for v in options if v[0]==TEES[k][j]]
   if not options:raise RuntimeError(('no legal markers',k,j))
   def rank(v):
    i,p,dist,margin=v
    return abs(dist-yd*.9144)*2 + .16*abs((p-start)@right) - 1.2*min(4.,margin)
   i,p,dist,margin=min(options,key=rank)
   selected.append(dist);result.append(pt(p))
  print(f'{k:2}: '+', '.join(f'{round(d/.9144)} / {y}' for d,y in zip(selected,card)),flush=True)
  hlist.append(dict(par=PAR[k-1],index=INDEX[k-1],card=card,green=pt(gc),tees=result,line=poly(middle),exact=True))
 # Extra mapped roads and buildings provide airport/park-side surroundings.
 window=shapely.box(X0,Y0-2250,X0+1300,Y0)
 for i,t,p in rows:
  if t.get('building') and len(p)>=4 and p[0]==p[-1]:
   g=Polygon(p).buffer(0)
   if g.geom_type=='Polygon' and g.area>=12 and g.intersects(window):
    elements.append(dict(id=i,kind='building',points=outline(g),tags=t))
  elif (t.get('highway') in ('path','footway','cycleway','track','service','residential','unclassified','tertiary','secondary','primary','motorway','trunk') or t.get('golf')=='cartpath'):
   g=LineString(p)
   if g.intersects(window):
    q=g.intersection(window)
    for s in getattr(q,'geoms',[q]):
     if s.geom_type!='LineString' or s.length<3:continue
     elements.append(dict(id=i,kind='path',points=poly(list(s.coords)),tags=t))
 # Range uses the actual large tee pad on the airport-side strip; target greens
 # are not separately mapped, so flags stand on its open grass at standard practice distances.
 practice=dict(range=dict(tee=pt((637196,4169254)),toward=pt((637192,4169599)),width=62,flags=[(75,0),(125,-9),(175,10),(225,-8),(275,8),(325,0)]),putting=[pt((637130,4169171))],chipping=[pt((637091,4169132))])
 return dict(frame=FRAME,extent=EXTENT,bounds=outline(bounds),holes=hlist,elements=elements,practice=practice)
if __name__=='__main__':
 (HERE/'tex-consolver-map.json').write_text(json.dumps(build(),separators=(',',':'))+'\n')
