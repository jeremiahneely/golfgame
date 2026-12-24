"""Draws state and country borders onto the globe's picture: python tools/earth.py <blue-marble.jpg> <folder with states-10m.json and countries-50m.json>

The picture is "Whole world - land and oceans" from Wikimedia Commons (NASA, public domain) at 3840 pixels wide. The
borders are Natural Earth's (public domain), as packed in us-atlas and world-atlas on npm.
"""
import json, sys
from collections import Counter
from PIL import Image, ImageDraw


def borders(path, name):
    """The lines that two neighbours share, as longitudes and latitudes. Coasts belong to one alone, and are left out."""
    t = json.load(open(path)); (kx, ky), (tx, ty) = t['transform']['scale'], t['transform']['translate']; uses = Counter()
    def walk(a):
        for v in a:
            if isinstance(v, list): walk(v)
            else: uses[v if v >= 0 else ~v] += 1
    for g in t['objects'][name]['geometries']: walk(g.get('arcs', []))
    for i, n in uses.items():
        if n < 2: continue
        x = y = 0; line = []
        for dx, dy in t['arcs'][i]: x += dx; y += dy; line.append((x * kx + tx, y * ky + ty))
        yield line


picture = Image.open(sys.argv[1]).convert('RGB'); W, H = picture.size
mask = Image.new('L', (W * 2, H * 2)); draw = ImageDraw.Draw(mask)
for file, name, strength in (('states-10m.json', 'states', 120), ('countries-50m.json', 'countries', 170)):
    for line in borders(f'{sys.argv[2]}/{file}', name):
        draw.line([((lon + 180) / 360 * W * 2, (90 - lat) / 180 * H * 2) for lon, lat in line], fill=strength, width=2)
picture.paste((244, 243, 236), mask=mask.resize((W, H), Image.LANCZOS))
picture.save('public/menu/earth.webp', quality=80, method=6)
picture.resize((1024, 512), Image.LANCZOS).save('public/menu/earth-small.webp', quality=70, method=6)
