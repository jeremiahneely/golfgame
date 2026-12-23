"""Reconcile three first-tee crown proxies with the Dec 2026 photo and raw lidar returns.

Keeps every tree in the source order so the engine's seeded species/rotation
choices for all non-edited trees are unchanged. Run after fetch_course.py.
"""
import json
from pathlib import Path
p=Path(__file__).resolve().parents[2]/'public/assets/tapatio-springs.json'
c=json.loads(p.read_text())
# The stock live oak's minimum scale is too wide for the narrower tall
# components of this real crown. Use an existing open-understorey hardwood
# proxy for only these components, preserving the surveyed height.
c['species'].append(['hardwood-b'])
kind=len(c['species'])-1
corrections={
    (1470.0,1516.5): [1467.3,1518.5,10.8,4.6,kind],
    (1454.5,1494.5): [1454.4,1494.5,15.5,6.0,kind],
    (1455.0,1499.5): [1454.8,1499.8,15.1,6.0,kind],
}
for key,replacement in corrections.items():
    found=[i for i,t in enumerate(c['trees']) if tuple(t[:2])==key]
    assert len(found)==1,(key,found)
    c['trees'][found[0]]=replacement
p.write_text(json.dumps(c,separators=(',',':')))
