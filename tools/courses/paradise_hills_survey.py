"""Reproducible OSM snapshot for Paradise Hills (ODbL, no addresses or resident names).

The standard importer ordinarily reads Overture. This course can be regenerated
from the dated direct OSM geometry snapshot when Overture is unavailable:
    python tools/courses/paradise_hills_survey.py
    python tools/fetch_course.py paradise-hills
    python tools/courses/paradise_hills_survey.py roads
"""
import json, os, re, sys
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, LineString, Point

HERE = Path(__file__).resolve().parent
ID = 'paradise-hills'
OSM = json.loads((HERE / f'{ID}-map.json').read_text())

def geometries(key):
    poly = key != 'ways'
    for r in OSM[key]:
        g = Polygon(r['xy']).buffer(0) if poly else LineString(r['xy'])
        if not g.is_empty:
            yield r, g

def seed():
    cache = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / ID
    cache.mkdir(parents=True, exist_ok=True)
    for k in ('land', 'water', 'houses', 'ways', 'lots'):
        out=[]
        for r,g in geometries(k):
            d=dict(geometry=g.wkb)
            if k == 'houses':
                d.update(height=r['height'], num_floors=r['num_floors'])
            elif k == 'ways':
                d.update({'class':r['kind'], 'subclass':r['subclass'], 'subtype':'road', 'road_flags':[]})
            else:
                d.update({'class':r['kind'], 'source_tags':list(r['tags'].items())})
            out.append(d)
        np.save(cache / f'{k}.npy', np.array(out or [None], dtype=object))
    print('Seeded direct OpenStreetMap outlines, footprints, paths and water.')

def roads():
    sys.path.insert(0, str(HERE.parent)); import roads as common
    rows=[]
    for r,g in geometries('ways'):
        speed=r['speed']; limits=[]
        if speed and (m:=re.match(r'^(\d+)\s*(mph)?$',speed)):
            limits=[{'max_speed':{'value':int(m[1]),'unit':'mph' if m[2] else 'km/h'}}]
        rows.append({'class':r['kind'],'subtype':'road','geometry':g.wkb,'names':{'primary':r['name']} if r['name'] else None,
                     'speed_limits':limits, 'access_restrictions':[{'access_type':'denied','when':{'heading':'backward'}}] if r['oneway'] else []})
    d=common.read(ID); road, verge=common.survey(ID,d,rows)
    d.pop('roads',None);d.pop('verge',None)
    if road:d['roads'],d['verge']=road,verge
    strips=[LineString(r['line']).buffer(r['half']+.3) for r in road if not r.get('raised')]
    d['trees']=[t for t in d['trees'] if not any(w.contains(Point(t[0],t[1])) for w in strips)]
    (HERE.parent.parent/'public/assets'/f'{ID}.json').write_text(json.dumps(d,separators=(',',':'))+'\n')
    print('Traffic:',[(r['name'],round(LineString(r['line']).length)) for r in road])

if __name__=='__main__':
    roads() if sys.argv[1:]==['roads'] else seed()
