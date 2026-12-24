from pathlib import Path
import csv, math, json, subprocess, xml.etree.ElementTree as ET
from collections import Counter
d=Path(__import__('sys').argv[1])
r=ET.parse(d/'course.osm').getroot()
nodes={n.get('id'):(float(n.get('lon')),float(n.get('lat'))) for n in r.findall('node')}
features=[]
cnt=Counter()
holes={}
for el in r:
 t={k.get('k'):k.get('v') for k in el.findall('tag')}
 if not (any(k in t for k in ['golf','natural','building','waterway','highway','historic','leisure','tourism','landuse']) or t.get('man_made')):
  continue
 # Preserve useful geometry, not authors' user account details.
 if el.tag=='node':
  geom={'type':'Point','coordinates':nodes[el.get('id')]}
 elif el.tag=='way':
  coords=[nodes[n.get('ref')] for n in el.findall('nd') if n.get('ref') in nodes]
  if len(coords)<2: continue
  closed=coords[0]==coords[-1] and len(coords)>=4
  polygon=closed and (any(k in t for k in ['building','leisure','landuse']) or t.get('golf') not in [None,'hole','cartpath'] or t.get('natural') in ['water','wood','sand','wetland','bare_rock','scrub','heath'])
  geom={'type':'Polygon' if polygon else 'LineString','coordinates':[coords] if polygon else coords}
 else:
  continue
 if t.get('golf') and el.tag=='way':cnt[t['golf']]+=1
 features.append({'type':'Feature','properties':dict(t,osm_id=el.get('id'),osm_type=el.tag),'geometry':geom})
 if el.tag=='way' and t.get('golf')=='hole':holes[int(t['ref'])]={'osm_id':el.get('id'),'coordinates':coords,'par':int(t['par'])}
(d/'features.geojson').write_text(json.dumps({'type':'FeatureCollection','features':features},separators=(',',':')))
names=['Tore Hjort','Arholmen','Makkleirstranda','Arvikhaugen','Leite','Småhaugan','Arvikvannet','Moltemyra','Hovsflesa','Storknubben','Raet','Skuvingan','Titsneset','Langstranda','Kvalhaugen','Arvikflesa','Hoven','Alkosletta']
tees=[
[301,138,420,375,344,149,481,518,321,343,383,222,478,381,319,430,146,343],
[287,134,304,312,311,145,449,476,300,315,357,201,437,326,283,402,131,329],
[272,111,286,276,270,130,389,415,260,273,283,149,384,323,273,311,115,284],
[196,97,267,237,227,84,389,391,260,235,233,98,351,258,233,311,107,242]]
pars=[4,3,4,4,4,3,5,5,4,4,4,3,5,4,4,4,3,4]
si=[15,7,13,11,9,17,3,1,5,10,8,6,16,2,14,4,18,12]
assert [sum(t) for t in tees]==[6092,5499,4804,4216]
assert sum(pars)==71 and all(holes[i+1]['par']==pars[i] for i in range(18))
with open(d/'scorecard-2025.csv','w') as f:
 w=csv.writer(f);w.writerow(['hole','name','par','stroke_index','tee_61_m','tee_55_m','tee_48_m','tee_42_m'])
 for i in range(18):
  w.writerow([i+1,names[i],pars[i],si[i],*[t[i] for t in tees]])
with open(d/'routing-qa.csv','w') as f:
 w=csv.writer(f);w.writerow(['hole','osm_way_id','osm_length_m','championship_m','tee_lon','tee_lat','pin_lon','pin_lat','tee_ground_m','pin_ground_m'])
 for i in range(1,19):
  h=holes[i]; pts=h['coordinates']
  length=sum(math.hypot((x1-x2)*111200*math.cos(math.radians((y1+y2)/2)),(y1-y2)*111200) for ((x1,y1),(x2,y2)) in zip(pts,pts[1:]))
  a,b=pts[0],pts[-1]
  def sample(p):
   cmd=['gdallocationinfo','-wgs84','-valonly',str(d/'dtm-core.vrt'),*map(str,p)]
   return float(subprocess.check_output(cmd).decode().strip())
  elevs=[sample(a),sample(b)]
  assert all(-2<x<300 for x in elevs),(i,elevs)
  w.writerow([i,h['osm_id'],round(length),tees[0][i-1],*a,*b,*[round(e,2) for e in elevs]])
print('OSM:',cnt,'features:', len(features))
print('All 18 tee and green endpoints sampled and valid; official 2025 par matches OSM exactly.')
