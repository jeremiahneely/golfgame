"""Recreate bandon-preserve-map.json from a current OSM XML extract.

Run from the repo root: python tools/courses/bandon_preserve_map.py path/to/resort.osm
"""
import sys,json, math, copy
from pathlib import Path
import numpy as np, shapely
from shapely.ops import nearest_points
from pyproj import Transformer
sys.path.insert(0,"tools/courses")
from bandon_osm import Map
ROOT=Path("tools/courses")
T=Transformer.from_crs(4326,26910,always_xy=True)
def tr(p):e,n=T.transform(*p.T);return np.c_[e-386600,4782800-n]
def pts(poly):return np.round(np.array(poly.exterior.coords)[:-1],1).tolist()
m=Map(sys.argv[1])
features={i:(t,shapely.transform(g,tr)) for i,t,g in m.features()}
turf=features['w674855473'][1]
# The existing OSM Preserve outline follows the edge of continuous closely mown turf, not the property.
poly=lambda kind: [g for i,(t,g) in features.items() if t.get('golf')==kind and g.geom_type=='Polygon' and g.intersects(turf.buffer(40))]
greens=poly('green'); bunks=poly('bunker'); tees=poly('tee')
shared1=features['w833092173'][1];shared2=features['w833094299'][1]
shared=shared1.union(shared2)
assert shared.geom_type=='Polygon'
# Existing Bandon Dunes's practice ground was mapped from the USGS photo. It serves the whole resort.
old=json.loads(Path("public/assets/bandon-dunes.json").read_text()); oldbound=shapely.Polygon(old['bounds']).buffer(0)
bounds=oldbound.union(turf.buffer(60)).simplify(1.2)
assert bounds.geom_type=='Polygon'
back=[134,150,87,118,142,131,147,63,134,120,142,132,109]
front=[90,93,65,83,95,77,119,40,88,93,95,108,75]
# Actual pads explicitly mapped on the Preserve's northeast section are preserved. Remaining markers use
# the source hole's measured bearing and card length, snapping only to closely mown turf.
obstacles=shapely.union_all([g.buffer(2.5) for g in greens+bunks])
safe=turf.buffer(-2.3).difference(obstacles)
pads=[];holes=[]
ways=sorted([(int(t["ref"]),i,np.asarray(g.coords)) for i,(t,g) in features.items() if t.get('name','').startswith('Bandon Preserve Hole')],key=lambda a:a[0])
for n,id,p in ways:
    start,end=p[0],p[-1]
    u=(start-end)/np.linalg.norm(start-end)
    assert safe.area>100
    out=[]
    for label,card in zip(['back','front'],(back[n-1],front[n-1])):
        aim=end+u*card*.9144
        p_=shapely.Point(aim)
        # nearest mapped tee must be in line with this tee area, and at a sensible distance; otherwise this is a
        # marker on the broad fairway-like teeing surface whose location the map leaves out.
        known=min(tees,key=lambda g:g.distance(p_))
        if known.distance(p_) <= 5 and known.distance(shapely.Point(start))<14:
            inner=known.buffer(-1.0)
            if inner.is_empty: inner=known
            coord=nearest_points(p_,inner)[1]
        else:
            # back may rightfully be a separate pad not touching the mapped continuous turf
            # when the point is close to the actual surveyed start; choose nearest short turf if gap is small.
            coord=nearest_points(p_,safe)[1]
            if p_.distance(coord)>12 and label=='back' and np.linalg.norm(start-aim)<15:
                coord=shapely.Point(start)
            center=np.asarray(coord.coords[0]); across=np.array([-u[1],u[0]])
            # pad lies at the marker and is a closely mown tee surface, not a fabricated green
            pad=shapely.Polygon([center+u*a+across*b for a,b in ((-3,-2.4),(-3,2.4),(3,2.4),(3,-2.4))])
            pads.append(pts(pad))
        out.append(list(np.round(coord.coords[0],1)))
    print(n,id,'card',back[n-1],front[n-1],'measured',*[round(np.linalg.norm(np.asarray(o)-end)/.9144) for o in out])
    holes.append(dict(par=3,index=n,card=[back[n-1],front[n-1]],green=np.round(end,1).tolist(),tees=out,line=[],exact=True))
practice=old['practice']
practicegreens=[old['greens'][i]['outline'] for i in practice['putting']+practice['chipping']]
def center(poly):
    # point inside each; representative avoids the edge
    q=shapely.Polygon(poly).representative_point();return [round(q.x,1),round(q.y,1)]
practice_area=lambda q: shapely.Polygon(q['outline']).centroid.x>800 and shapely.Polygon(q['outline']).centroid.y<-360
pracb=[v['outline'] for v in old['bunkers'] if practice_area(v)]
pract=[v['outline'] for v in old['tees'] if practice_area(v)]
pracf=[v['outline'] for v in old['fairways'] if practice_area(v)]
add=dict(green=[pts(shared),*practicegreens],tee=[*pads,*pract],fairway=[pts(turf),*pracf],bunker=pracb)
# Drop original map outlines only for the merged green; the shared green is added before these checks.
drop=dict(green=[center(pts(q)) for q in [shared1,shared2]])
# Keep Bandon Dunes shared facility, and use the Preserve's thirteen holes with the same surveyed frame.
meta=dict(holes=holes,bounds=pts(bounds),add=add,drop=drop,practice=dict(range=dict(tee=practice['range']['tee'],toward=practice['range']['toward'],width=60,flags=[(75,-10),(110,14),(150,-16),(200,10),(250,-6)]),putting=[center(p) for p in practicegreens[:2]],chipping=[center(p) for p in practicegreens[2:]]))
(ROOT/'bandon-preserve-map.json').write_text(json.dumps(meta,separators=(',',':'))+'\n')
