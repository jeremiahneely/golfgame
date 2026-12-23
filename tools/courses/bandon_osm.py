"""Bandon-area OSM extract → fetch_course.py's map caches.

Run: python tools/courses/bandon_osm.py <course-id> <map.xml>
A local XML from https://api.openstreetmap.org/api/0.6/map?bbox=W,S,E,N
includes original mapped tee/green/bunker polygons and the route ways that
Overture omits. Handles joined outer ways of multipolygon fairways and
the other mapped features used by the course builder. Source: OSM (ODbL).
"""
from pathlib import Path
import os
import sys
import xml.etree.ElementTree as ET

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union

def tags(element):
    return {t.get("k"): t.get("v") for t in element.findall("tag")}

class Map:
    def __init__(self, path):
        root = ET.parse(path).getroot()
        self.nodes = {n.get("id"): (float(n.get("lon")), float(n.get("lat"))) for n in root.findall("node")}
        self.ways = {w.get("id"): (tags(w), [n.get("ref") for n in w.findall("nd")]) for w in root.findall("way")}
        self.relations = {r.get("id"): (tags(r), [dict(m.attrib) for m in r.findall("member")]) for r in root.findall("relation")}
        self._features = None

    def coords(self, way):
        ids = self.ways[way][1]
        return [self.nodes[i] for i in ids] if all(i in self.nodes for i in ids) else []

    def features(self):
        if self._features is not None: return self._features
        feats = []
        for i, (t, _) in self.ways.items():
            p = self.coords(i)
            if len(p) < 2: continue
            geometry = Polygon(p).buffer(0) if len(p) > 3 and p[0] == p[-1] and not ("highway" in t and t.get("area") != "yes") and t.get("golf") not in ("hole", "path", "cartpath") else LineString(p)
            if not geometry.is_empty: feats.append(("w" + i, t, geometry))
        for i, (t, members) in self.relations.items():
            if t.get("type") != "multipolygon": continue
            lines = {"outer": [], "inner": []}
            for m in members:
                if m["type"] != "way" or m["ref"] not in self.ways: continue
                p = self.coords(m["ref"]); role = "inner" if m["role"] == "inner" else "outer"
                if len(p) >= 2: lines[role].append(LineString(p))
            outer, inner = [unary_union(list(polygonize(unary_union(lines[k])))) if lines[k] else Polygon() for k in ("outer", "inner")]
            geometry = outer.difference(inner).buffer(0)
            if not geometry.is_empty: feats.append(("r" + i, t, geometry))
        self._features = feats
        return feats

    def cache(self, course_ids):
        cache = {k: [] for k in ("land", "water", "houses", "ways", "lots", "cover")}
        for ident, t, g in self.features():
            if not (g.geom_type in ("Polygon", "MultiPolygon", "LineString", "MultiLineString")): continue
            b = shapely.to_wkb(g); st = list(t.items())
            polygon = g.geom_type in ("Polygon", "MultiPolygon")
            def f(value): return dict(geometry=b, source_tags=st, **{"class":value})
            golf = t.get("golf")
            if polygon and golf in ("green", "fairway", "bunker", "tee", "driving_range", "rough"): cache["land"].append(f(golf))
            if polygon and t.get("leisure") == "golf_course": cache["land"].append(f("golf_course"))
            if polygon and ("building" in t or golf == "clubhouse"):
                def number(v):
                    try: return float(v.split()[0].strip("'m"))
                    except (TypeError, AttributeError, ValueError): return None
                cache["houses"].append(dict(geometry=b, height=number(t.get("height")), num_floors=number(t.get("building:levels"))))
            if polygon and t.get("amenity") == "parking": cache["lots"].append(f("parking"))
            if polygon and (t.get("natural") in ("wood","beach","sand","scrub") or t.get("landuse") == "forest"):
                cache["cover"].append(f(t.get("natural") or "forest"))
            if polygon and (t.get("natural") == "water" or golf in ("water_hazard","lateral_water_hazard")):
                cache["water"].append(f(t.get("water", "pond")))
            if not polygon:
                hw = t.get("highway")
                if not hw and golf in ("path", "cartpath"): hw = "path"
                if hw in ("path","footway","cycleway","track","service","residential","unclassified","tertiary","secondary","primary","motorway","trunk"):
                    cache["ways"].append({"class":hw,"subclass":t.get("service") or t.get("footway"), "subtype":"road","geometry":b,"road_flags":[]})
        for course_id in course_ids:
            out = Path(os.environ.get("COURSE_CACHE", "/tmp/course-cache")) / course_id
            out.mkdir(exist_ok=True, parents=True)
            for key, rows in cache.items(): np.save(out / (key + ".npy"), np.array(rows or [None], dtype=object))
            print(course_id, {k: len(v) for k, v in cache.items()})
        return cache

if __name__ == "__main__":
    Map(sys.argv[2]).cache([sys.argv[1], *sys.argv[3:]])
