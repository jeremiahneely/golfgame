import xml.etree.ElementTree as E, collections, numpy as np, shapely
from pyproj import Transformer
from shapely import Polygon,LineString,Point
from shapely.ops import polygonize,unary_union
r=E.parse('auburn.osm').getroot(); t=Transformer.from_crs(4326,26914,always_xy=True)
X0,Y0=631000,4172000
f=lambda o:{a.attrib['k']:a.attrib['v'] for a in o.findall('tag')}
nodes={o.attrib['id']:np.array(t.transform(float(o.attrib['lon']),float(o.attrib['lat'])))-[X0,Y0] for o in r.findall('node')}
nodes={k:(p[0],-p[1]) for k,p in nodes.items()}
ways={o.attrib['id']:(f(o),[nodes[n.attrib['ref']] for n in o.findall('nd') if n.attrib['ref'] in nodes]) for o in r.findall('way')}
G=collections.defaultdict(list); lines={}; tagged=[]
for k,(tags,p) in ways.items():
 if tags.get('golf')=='hole':lines[int(tags['ref'])]=LineString(p)
 elif tags.get('golf') and len(p)>3 and p[0]==p[-1]:
  g=Polygon(p).buffer(0); G[tags['golf']].append((k,g,tags))
 elif tags.get('golf')=='cartpath':G['path'].append((k,LineString(p),tags))
 elif tags.get('building') and len(p)>3 and p[0]==p[-1]:G['building'].append((k,Polygon(p).buffer(0),tags))
 elif tags.get('highway') and len(p)>1:G['way'].append((k,LineString(p),tags))
for o in r.findall('relation'):
 tags=f(o)
 if tags.get('golf') or tags.get('name')=='Auburn Hills Golf Course':
  outer=[];inner=[]
  for m in o.findall('member'):
   if m.attrib['type']=='way' and m.attrib['ref'] in ways:
    q=ways[m.attrib['ref']][1]
    if len(q)>1:(inner if m.attrib['role']=='inner' else outer).append(LineString(q))
  a=unary_union(list(polygonize(outer))).difference(unary_union(list(polygonize(inner))))
  G['property' if tags.get('name')=='Auburn Hills Golf Course' else tags['golf']].append((o.attrib['id'],a,tags))
if __name__=='__main__':
 print('property',G['property'][0][1].bounds)
 for i,h in sorted(lines.items()):
  start,end=Point(h.coords[0]),Point(h.coords[-1]);print(i,'tee',tuple(round(x) for x in h.coords[0]),'green',tuple(round(x) for x in h.coords[-1]),'length',round(h.length/.9144), 'tees',[(id, tuple(round(x) for x in p.centroid.coords[0]),round(p.distance(start)),round(h.project(p.centroid))) for id,p,t in G['tee'] if p.distance(h)<7 and (p.distance(start)<100 or h.project(p.centroid)<h.length*.45)])
 print('other greens',[(id,tuple(round(x) for x in p.centroid.coords[0]), round(min(q.distance(p) for q in lines.values()))) for id,p,t in G['green'] if min(q.distance(p) for q in lines.values())>20])
 print('range',[(k,p.bounds) for k,p,t in G['driving_range']]);print('counts',[(k,len(v)) for k,v in G.items()])
