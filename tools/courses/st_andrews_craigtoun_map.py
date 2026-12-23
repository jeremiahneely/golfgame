"""Prepare course routing from current Craigtoun scorecard and surveyed OSM pads.

The public OSM golf-hole ways still use the former Duke's numbering.
St Andrews Links now plays the former back nine first.
Run against local OSM XML (see course notes).
"""
import sys,json
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import Point,LineString
from pyproj import Transformer
from bandon_osm import Map
X0,Y0=347900,714500
tr=Transformer.from_crs(4326,27700,always_xy=True)
def geo(g):return shapely.transform(g,lambda a:np.c_[tr.transform(a[:,0],a[:,1])])
def fr(p):return [round(p.x-X0,2),round(Y0-p.y,2)]
def ring(p):return [fr(Point(x,y)) for x,y in p.exterior.coords[:-1]]
m=Map(sys.argv[1]); features=[(i,t,geo(g)) for i,t,g in m.features() if t.get('golf') or t.get('leisure')=='golf_course']
bounds=next(g for i,t,g in features if i=='w411433333')
routes={int(t['ref']):g for i,t,g in features if t.get('golf')=='hole'}
pads=[(i,g) for i,t,g in features if t.get('golf')=='tee' and g.geom_type=='Polygon' and bounds.buffer(20).contains(g.centroid)]
greens=[(i,g) for i,t,g in features if t.get('golf')=='green' and g.geom_type=='Polygon' and bounds.buffer(20).contains(g.centroid)]
par=[4,5,3,4,4,4,3,4,4,5,4,3,4,4,5,4,3,4]
si=[3,9,17,11,13,1,15,7,5,16,4,18,6,14,10,2,12,8]
black=[425,567,207,372,432,409,206,402,395,476,402,168,433,369,560,458,196,391]
blue=[392,538,185,361,406,361,183,377,372,473,351,154,396,333,498,420,178,359]
grey=[365,487,150,328,390,350,159,366,354,455,328,138,352,295,449,390,145,322]
green=[293,439,133,301,310,304,134,334,303,412,289,124,316,270,402,323,112,274]
names=['Bum Brig','Winthank','Double Dyke','Braw View','Well','Steading','Melville','Strath','Ice House','Highland','Drumcarrow','Denhead','Roundel','Beeches','Badgers','Denbrae','Fair Dunt','Craigtoun']
holes=[]
for n,old in enumerate(list(range(10,19))+list(range(1,10))):
    route=routes[old]; coords=list(route.coords)
    end=Point(coords[-1]); ident,g=min(greens,key=lambda p:p[1].distance(end))
    pin=g.centroid if not g.contains(end) else end
    middle=[Point(x,y) for x,y in coords[1:-1]] if par[n]!=3 else []
    remaining=LineString([*middle,pin]).length if middle else 0
    start=Point(coords[0]); target=middle[0] if middle else pin
    vx,vy=target.x-start.x,target.y-start.y
    length=np.hypot(vx,vy); v=np.array([vx,vy])/length
    # Candidate marker locations on actual tee surfaces. Avoid unrelated tee
    # corridors by using the perpendicular distance to the first leg.
    candidates=[]
    for pid,p in pads:
        if p.distance(start)>180:continue
        q=p.buffer(-.45)
        if q.is_empty:q=p
        a,b,c,d=q.bounds
        pts=[q.representative_point(),q.centroid]+[Point(x,y) for x in np.arange(a,c,.9) for y in np.arange(b,d,.9) if q.contains(Point(x,y))]
        for t in pts:
            dv=np.array([t.x-start.x,t.y-start.y]); along=float(dv@v); cross=abs(float(v[0]*dv[1]-v[1]*dv[0]))
            if -40<=along<length*.83 and cross<67 and bounds.contains(t):
                measured=(t.distance(target)+remaining)/.9144
                candidates.append((pid,t,measured,cross,along))
    if not candidates:raise ValueError(old)
    tees=[]; last=-100; cs=[black[n],blue[n],grey[n],green[n]]
    pids=[]
    for yd in cs:
        avail=[c for c in candidates if c[4]>=last-4] or candidates
        pid,t,d,cross,along=min(avail,key=lambda p:abs(p[2]-yd)+p[3]*.28+max(0,-p[4]-15)*.15)
        tees.append(fr(t));pids.append(pid);last=along
        print(n+1,old,yd,round(d,1),round(cross,1),pid)
    holes.append(dict(name=names[n],par=par[n],index=si[n],card=cs,green=fr(pin),tees=tees,line=[fr(p) for p in middle],exact=True))
m.cache(['st-andrews-craigtoun'])
out=dict(bounds=ring(bounds),holes=holes,practice=dict(range=dict(tee=fr(Point(347693.64,714507.01)),toward=fr(Point(347480,714372)),width=33,flags=[[65,0],[100,8],[145,-6],[190,3]]),putting=[fr(Point(347788.7,714471.3))],chipping=[fr(Point(347640.4,714530.1))]))
Path(__file__).with_name('st-andrews-craigtoun-map.json').write_text(json.dumps(out,indent=2)+'\n')
