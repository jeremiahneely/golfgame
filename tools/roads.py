"""Finds the public roads beside and through each course, and writes them into its data for traffic to run on.

  python3 tools/roads.py [course ...]     every course with a frame below, or only the ones named; about half a minute

Run it again after tools/fetch_course.py, which leaves roads out. Roads, names, speed limits and one-way streets are OpenStreetMap's, by way of Overture Maps.
It writes two keys into public/assets/<id>.json:
  roads  name, line, half (half the width, metres), speed (metres a second), gap (seconds between vehicles in a lane), lanes (metres to the right of the
         line, negative ones run against it), and where true: big (tractor-trailers), whole (played as part of the course, with no free drop)
  verge  land past the edge of the course that golfers, carts and balls can still go to: those roads and the strips beside them
"""
import collections, json, math, os, re, statistics, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np, pyarrow.compute as pc, pyarrow.fs as pafs, pyarrow.parquet as pq, shapely, shapely.ops
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon

ROOT = Path(__file__).resolve().parent.parent
RELEASE = '2026-12-16.0'
SQ = math.sqrt(.5)
def mapped(i): return tuple(json.loads((ROOT / f'tools/courses/{i}-map.json').read_text())['frame'])
BANDON, LADERA, LAFORTUNE, ALTOS = (26910, (386600, 4782800)), (26913, (343800, 3887700)), (26915, (237200, 3997050)), (26913, (359500, 3883400))
TURN = math.radians(140)
# Projection, where the frame's zero lies in it, and which way the frame's -z runs when that is not north. As in tools/courses.
FRAMES = {
    'fantasy-parkland': (32624, (589000, 4051000)), 'fantasy-links': (32626, (435000, 5985000)), 'paradise-hills': (26913, (346300, 3896100)), 'arroyo-del-oso': (26913, (357000, 3890000)), 'arthur-b-sim': (32614, mapped('arthur-b-sim')), 'auburn-hills': (26914, mapped('auburn-hills')), 'augusta': (26917, (405000, 3707300)), 'wynn': (26911, (665598, 3999481)),
    'bad-little-nine': (26912, mapped('bad-little-nine')), 'bailey-ranch': (26915, (243000, 4019000)), 'balloon-fiesta-park': (26913, (354380, 3895750)), 'bandon-dunes': BANDON, 'bandon-preserve': BANDON, 'bandon-trails': BANDON,
    'shortys': BANDON, 'winged-foot-west': (26918, (604850, 4535300)), 'bethpage-black': (26918, (631100, 4511950), (SQ, SQ)), 'blackjack-ridge': (26914, (760900, 4005850)), 'canyon-springs': (26914, (550500, 3282650)), 'cape-kidnappers': (2193, (1945800, 5604300)),
    'carroll-national': (26915, (348759, 4658000)), 'cochiti': (26913, (377684.5, 3948040), (39.6, 91.8)), 'crans-sur-sierre': (2056, (2602000, 1128000)), 'dam9': (26913, (357402, 3890064), (-147, -10)), 'kawana-fuji': (6676, mapped('kawana-fuji')),
    'ladera': LADERA, 'ladera-executive': LADERA, 'lafortune': LAFORTUNE, 'shadow-creek': (26911, (670120, 4014230)), 'shadow-creek-night': (26911, (670120, 4014230)), 'lafortune-par3': LAFORTUNE, 'little-miami': (26916, (728330, 4334840)), 'lofoten-links': (25833, mapped('lofoten-links')), 'los-altos': ALTOS, 'los-altos-short': ALTOS,
    'lost-marsh': (26916, (458250, 4612900)), 'macdonald': (26914, mapped('macdonald')), 'oakmont': (26917, (599600, 4487200)), 'old-macdonald': (26910, (387200, 4784500)), 'paako-ridge': (26913, (379200, 3896500)), 'pacific-dunes': (26910, (386900, 4784000)),
    'pebble-beach': (26910, (594600, 4047200), (math.cos(TURN), math.sin(TURN))), 'pinehurst-2': (26917, (639950, 3895350)), 'prairie-dunes': (26914, (601000, 4216800)), 'puerto-del-sol': (26913, (353100, 3881100)),
    'royal-portrush': (29902, (287500, 440400)), 'royal-portrush-valley': (29902, (287500, 440400)),
    'royal-county-down': (29902, (338600, 332500)), 'sandia': (26913, (357600, 3897280)), 'sheep-ranch': (26910, mapped('sheep-ranch')), 'shinnecock': (26918, (715600, 4530400)), 'south-lakes': (26915, (230650, 3991200)), 'southern-hills': (26915, (234450, 3996050)),
    'st-andrews': (27700, (350459, 717041), (-1312, 1899)), 'st-andrews-balgove': (27700, (349300, 717650)), 'st-andrews-castle': (27700, mapped('st-andrews-castle')), 'st-andrews-craigtoun': (27700, (347900, 714500)),
    'st-andrews-eden': (27700, (349575, 717800)), 'st-andrews-jubilee': (27700, (350150, 717350)), 'st-andrews-new': (27700, (350000, 717300)), 'st-andrews-strathtyrum': (27700, (349500, 717750), (-1, 0)),
    'sunningdale-old': (27700, mapped('sunningdale-old')), 'tapatio-springs': (32614, mapped('tapatio-springs')), 'tex-consolver': (26914, mapped('tex-consolver')), 'tobacco-road': (26917, (662200, 3918600)), 'tpc-sawgrass': (26917, (462230, 3340715)),
    'tpc-scottsdale': (26912, (415060, 3722640)), 'unm-championship': (26913, (351000, 3878250)), 'unm-north': (26913, (352300, 3885000)), 'westman-islands': (3057, (434500, 327200)),
}
LEFT = ('st-andrews', 'sunningdale', 'cape-kidnappers', 'kawana', 'royal-county-down', 'royal-portrush')  # people drive on the left
# Speed in metres a second where no limit is mapped, and seconds between vehicles in one lane.
KINDS = dict(motorway=(29, 6), trunk=(24, 8), primary=(20, 9), secondary=(18, 11), tertiary=(15.6, 18), unclassified=(11, 40), residential=(11, 45), living_street=(5, 80), service=(4.5, 60))
MOST = 4  # roads a course
# Country roads that the map ranks as highly as a city's four lanes.
TWO = dict(gap=22, two=True)
TWEAK = {('pebble-beach', '17 Mile Drive'): dict(gap=26, speed=12, two=True), ('bethpage-black', 'Round Swamp Road'): TWO, ('pinehurst-2', 'Palmetto Road'): dict(gap=26, speed=13, two=True), ('carroll-national', 'Olympic Avenue'): TWO, ('carroll-national', 'US 30'): dict(gap=14, two=True), ('pebble-beach', 'Whitman Lane'): dict(trim=(208, 0)), ('pebble-beach', 'Cypress Drive'): dict(trim=(0, 12)), ('st-andrews', 'Old Station Road'): dict(trim=(0, 104)), ('tapatio-springs', None): dict(trim=(0, 24)), ('oakmont', 'Hulton Road'): dict(gap=12, two=True)}
# Courses with walls that stand closer to the mapped line of a road than its cars do.
TIGHT = ('balloon-fiesta-park', 'pebble-beach', 'st-andrews', 'st-andrews-strathtyrum')

# Roads whose real rule, name or line the map cannot give.
OURS = {
    # Lanes inside the club's own gates, with nobody driving through.
    'augusta': dict(drop=(None, 'Hilton Court')),
    # It runs beneath the hotel here.
    'tapatio-springs': dict(drop=('White Tail Drive', 'Coterie Place')),
    # Local rules: "the road and path behind the 17th green ... are integral objects", and the same goes for Grannie Clark's Wynd across the 1st and 18th.
    'st-andrews': dict(whole=('Old Station Road',), calm=('Old Station Road',), wynd=dict(name="Grannie Clark’s Wynd", half=2.1, speed=4.5, gap=60, lanes=[-.01], whole=True, left=True)),
    # They follow another road too closely to have traffic of their own.
    'canyon-springs': dict(drop=('Fairway Springs',)), 'southern-hills': dict(drop=('East 61 Place',)),
    # Drawn by src/courses/oakmont.ts, on a level bed with a concrete wall down the middle.
    'oakmont': dict(drop=('Pennsylvania Turnpike',), roads=[dict(name='the turnpike', half=14.5, speed=28.5, gap=5, big=True, raised=True, walls=[0, -14.3], lanes=[8.3, 4.4, -4.4, -8.3], line=[[193, -462], [201, -388], [206.5, -350], [209, -314], [210, -236], [210, -166], [211.5, -28], [212.5, 2], [215, 24], [218, 58], [223, 90], [229.5, 117], [237, 145], [243.5, 173], [260.5, 230], [285, 308], [310.5, 395], [326, 445], [342, 495]])],
                    verge=[[[150, -213], [178, -170], [178, -40], [195, 60], [206, 130], [210, 200], [220, 238], [238, 262], [244, 290], [254, 330], [350, 328], [330, 270], [320, 215], [308, 130], [298, 40], [295, -60], [298, -150], [326, -226]]]),
}

def read(asset): return json.loads((ROOT / f'public/assets/{asset}.json').read_text())
def onto(i):
    """Longitudes and latitudes into a course's frame."""
    epsg, zero, *way = FRAMES[i]; f = np.array(way[0] if way else (0, 1), float); f /= np.hypot(*f); t = Transformer.from_crs(4326, epsg, always_xy=True)
    def go(line): e, n = t.transform(*np.array(line)[:, :2].T); e, n = e - zero[0], n - zero[1]; return np.c_[e * f[1] - n * f[0], -(e * f[0] + n * f[1])]
    return go

def fetch(courses, radius=2600):
    """Every mapped road near any of the courses, in one pass."""
    px, ca = os.environ.get('HTTPS_PROXY'), os.environ.get('SSL_CERT_FILE') or os.path.expanduser('~/.ccr/ca-bundle.crt')
    s3 = pafs.S3FileSystem(anonymous=True, region='us-west-2', **(dict(proxy_options=px, tls_ca_file_path=ca) if px else {}))
    boxes = []
    for i, d in courses.items(): a, b = radius / (111000 * math.cos(math.radians(d['latitude']))), radius / 111000; boxes.append((i, d['longitude'] - a, d['longitude'] + a, d['latitude'] - b, d['latitude'] + b))
    def scan(path):
        f = pq.ParquetFile(s3.open_input_file(path)); m = f.metadata; names = [m.schema.column(k).path for k in range(m.num_columns)]; at = {k: names.index('bbox.' + k) for k in ('xmin', 'xmax', 'ymin', 'ymax')}; out = []
        for g in range(m.num_row_groups):
            st = {k: m.row_group(g).column(at[k]).statistics for k in at}; hit = [b for b in boxes if st['xmin'].min < b[2] and st['xmax'].max > b[1] and st['ymin'].min < b[4] and st['ymax'].max > b[3]]
            if not hit: continue
            t = f.read_row_group(g, columns=['class', 'subtype', 'geometry', 'names', 'speed_limits', 'access_restrictions', 'bbox']); b = t['bbox'].combine_chunks()
            for i, w, e, s, n in hit: out += [(i, r) for r in t.filter(pc.and_(pc.and_(pc.less(b.field('xmin'), e), pc.greater(b.field('xmax'), w)), pc.and_(pc.less(b.field('ymin'), n), pc.greater(b.field('ymax'), s)))).to_pylist() if r['subtype'] == 'road']
        return out
    found = collections.defaultdict(list)
    with ThreadPoolExecutor(32) as ex:
        for rows in ex.map(scan, [f.path for f in s3.get_file_info(pafs.FileSelector(f'overturemaps-us-west-2/release/{RELEASE}/theme=transportation/type=segment/'))]):
            for i, r in rows: found[i].append(r)
    return found

def title(row): return (row['names'] or {}).get('primary')
def limit(row):
    v = [s['max_speed']['value'] * (.447 if s['max_speed']['unit'] == 'mph' else 1 / 3.6) for s in row['speed_limits'] or [] if s.get('max_speed')]
    return statistics.median(v) if v else None
def one_way(row): return any(a['access_type'] == 'denied' and (a.get('when') or {}).get('heading') == 'backward' and not (a.get('when') or {}).get('mode') for a in row['access_restrictions'] or [])
def pieces(g): return [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'LineString' and q.length > .5]
def bearing(a, b): return math.atan2(b[0] - a[0], b[1] - a[1])
def bent(a, b): return abs(math.atan2(math.sin(a - b), math.cos(a - b)))

def onward(line, net, box, straight):
    """Carries a road on past the end of its name, the straightest way through each junction, until it leaves the map."""
    pts = [tuple(p) for p in line.coords]; gone = 0; used = set()
    while gone < 900:
        end, here = Point(pts[-1]), bearing(pts[-2] if math.dist(pts[-2], pts[-1]) > .3 or len(pts) < 3 else pts[-3], pts[-1])
        if end.distance(box.exterior) < .5: return pts, True
        ways = []
        for k, p in net:
            if k in used: continue
            c = list(p.coords)
            for q in (c, c[::-1]):
                if math.dist(q[0], pts[-1]) < .6:
                    # Never back along what is already behind.
                    turn = bent(bearing(q[0], q[1]), here); ways.append((turn, k, q))
        ways = [w for w in ways if w[0] < straight and LineString(pts).distance(Point(w[2][-1])) > 2]
        if not ways: return pts, False
        _, k, q = min(ways); used.add(k); pts += q[1:]; gone += LineString(q).length
    return pts, False

def one_side(line):
    """Where a divided road is mapped as two lines, following it can come round at the end of the divide and back along the other side. Keeps the longer of the two."""
    marks = np.arange(0, line.length, 4); at = np.array([line.interpolate(t).coords[0] for t in marks]); way = np.gradient(at, axis=0); way /= np.linalg.norm(way, axis=1)[:, None] + 1e-9
    back = [(b - a, a, b) for a in range(len(at)) for b in range(a + 6, len(at)) if way[a] @ way[b] < -.94 and math.dist(at[a], at[b]) < 16]
    if not back: return line
    _, a, b = min(back); cut = marks[(a + b) // 2]; print(f'  turns back on itself after {cut:.0f} of {line.length:.0f} m')
    return shapely.ops.substring(line, *((0, cut - 6) if cut > line.length / 2 else (cut + 6, line.length)))

def clear(line, walls, room):
    """Moves a road sideways, by up to three metres and gradually, off the walls that the course has beside it."""
    if walls.is_empty or line.distance(walls) >= room: return line
    marks = np.linspace(0, line.length, max(3, round(line.length / 4) + 1)); at = np.array([line.interpolate(t).coords[0] for t in marks]); way = np.gradient(at, axis=0); way /= np.linalg.norm(way, axis=1)[:, None]; side = np.c_[-way[:, 1], way[:, 0]]; off = np.zeros(len(marks))
    for _ in range(4):
        need = np.zeros(len(marks))
        for k, p in enumerate(at + side * off[:, None]):
            near = shapely.ops.nearest_points(Point(p), walls)[1]; far = math.dist(p, near.coords[0])
            if .01 < far < room: need[k] = -math.copysign(room - far, np.dot(np.array(near.coords[0]) - p, side[k]))
        wide = np.array([max(need[max(0, k - 3):k + 4], key=abs) for k in range(len(need))]); off = np.clip(off + np.convolve(np.pad(wide, 2, 'edge'), np.ones(5) / 5, 'valid'), -3, 3)
    return LineString(at + side * off[:, None]).simplify(.08)

def rounded(pts):
    """Cuts the corners the way a car does, then drops the points that say nothing."""
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = map(np.array, (pts[i - 1], pts[i], pts[i + 1])); la, lc = np.linalg.norm(a - b), np.linalg.norm(c - b)
        if min(la, lc) < 1e-6: continue
        k = min(9, .48 * la, .48 * lc); p, r = b + (a - b) / la * k, b + (c - b) / lc * k
        out += [tuple((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * r) for t in ((0, .25, .5, .75, 1) if bent(bearing(a, b), bearing(b, c)) > .1 else (0, 1))]
    return LineString([*out, pts[-1]]).simplify(.08)

def survey(i, d, rows):
    mine, go = OURS.get(i, {}), onto(i); g = d['grid']; box = shapely.box(g['x'], g['z'], g['x'] + (g['nx'] - 1) * g['cell'], g['z'] + (g['nz'] - 1) * g['cell']).buffer(-1, join_style='mitre')
    bounds = Polygon(d['bounds']).buffer(0); play = []
    for h in d['holes']: play.append(LineString([h['tees'][0][:2], *[p[:2] for p in h['line']], np.mean(d['greens'][h['green']]['outline'], 0)]))
    play = shapely.union_all(play); near, reach = play.buffer(75), bounds.buffer(24)
    roads = [(r, LineString(go(shapely.from_wkb(r['geometry']).coords)).intersection(box)) for r in rows if r['class'] in KINDS and r['class'] != 'service']
    roads = [(r, l) for r, l in roads if not l.is_empty]; drawn = [(p['width'], LineString(p['line'])) for p in d['paths'] if len(p['line']) > 1 and p['kind'] == 'road']
    # At Bailey Ranch the streets are outlines of concrete.
    slab = shapely.union_all([Polygon(o).buffer(.1) for o in d.get('paving', []) if len(o) > 2])
    walls = shapely.union_all([Polygon(b['outline']).buffer(0) for b in d['buildings']] or [Polygon()])
    groups = collections.defaultdict(list)
    for r, l in roads:
        if title(r) not in mine.get('drop', ()): groups[title(r), r['class'], one_way(r)] += [(r, q) for q in pieces(l)]
    net = list(enumerate(q for r, l in roads if r['class'] != 'motorway' for q in pieces(l))) ; net = list(enumerate(pieces(shapely.union_all([q for _, q in net])))) if net else []
    seeds = []
    for (name, kind, single), parts in groups.items():
        joined = pieces(shapely.line_merge(shapely.MultiLineString([q for _, q in parts]), directed=single))
        for l in joined:
            by = l.intersection(reach).intersection(near).length
            if by < 60 and not (l.crosses(play) and l.length > 60) or l.length < 40: continue
            sp = [v for r, q in parts if (v := limit(r)) and q.distance(l) < 1]; seeds.append((list(KINDS).index(kind), -by, name, kind, single, l, statistics.median(sp) if sp else None))
    out, kept = [], []
    for _, _, name, kind, single, l, sp in sorted(seeds, key=lambda s: (s[1] * (1.6 if s[0] < 5 else 1))):
        if len(out) >= MOST or any(l.intersection(k.buffer(5)).length > .4 * l.length for k in kept): continue
        turn = .5 if single or kind == 'motorway' else 1.2; pts = list(l.coords); others = net if kind != 'motorway' else []
        if name not in mine.get('calm', ()):
            pts, _ = onward(LineString(pts), others, box, turn)
            if not single: pts, _ = onward(LineString(pts[::-1]), others, box, turn); pts = pts[::-1]
        line = one_side(rounded(pts))
        if line.length < 110 or any(line.intersection(k.buffer(5)).length > .4 * line.length for k in kept): continue
        # Only as far as the course shows it, but for short breaks where mown grass or a bridge covers it.
        shown = shapely.union_all([slab, *[LineString(k['line']).buffer(k['width'] / 2) for k in d['decks'] if k['kind'] == 'road'], *[q.buffer(p / 2 + .4) for p, q in drawn if q.distance(line) < 12]]); marks = np.arange(0, line.length, 4); on = [shown.covers(line.interpolate(t)) for t in marks]; runs, last = [], None
        for t, ok in zip(marks, on):
            if not ok: continue
            if last is None or t - last > 32: runs.append([t, t])
            runs[-1][1] = last = t
        mid = max(runs, key=lambda q: LineString([line.interpolate(q[0]), line.interpolate(q[1])]).length if q[1] - q[0] < 1 else shapely.ops.substring(line, *q).intersection(reach).length + .001 * (q[1] - q[0]), default=None)
        if mid is None or mid[1] - mid[0] < 110: print('  not drawn:', i, name); continue
        if mid[0] > 8 or mid[1] < line.length - 8: line = shapely.ops.substring(line, *mid)
        # As wide as the asphalt that the course already shows there. A road that it does not show has no traffic either.
        under = [p for p in (min(drawn, key=lambda p: p[1].distance(q), default=None) for q in (line.interpolate(t, normalized=True) for t in np.linspace(.05, .95, 19))) if p]
        if slab.is_empty or line.intersection(slab).length < .7 * line.intersection(reach).length: slabbed = False
        else: slabbed, under = True, []
        if not slabbed and statistics.median([p[1].distance(line.interpolate(t, normalized=True)) for p, t in zip(under, np.linspace(.05, .95, 19))] or [99]) > 2: print('  not drawn:', i, name); continue
        w = min(statistics.median([p[0] for p in under]), 24) if under else 8; half = round(w / 2, 2)
        tweak = TWEAK.get((i, name), {})
        if single: lanes = [-4.2, 0, 4.2] if w > 20 else [-w / 5, w / 5] if w >= 10 else [0]
        elif w < 5.4: lanes = [.01, -.01]
        else:
            lanes = [min(w / 4, 2.6)] if w < 14 or tweak.get('two') or not -130 < d['longitude'] < -60 else [w * .13, w * .37]; lanes = lanes + [-v for v in lanes]
        # Lanes lie to the right of the line; where people drive on the left, the one against it does.
        left = i.startswith(LEFT) and not single; default, gap = KINDS[kind]; full = re.sub(r' (North|South)(east|west)$', '', name or ''); full = '' if ' - ' in full else full
        a, b = tweak.get('trim', (0, 0)); line = shapely.ops.substring(line, a, line.length - b)
        if i in TIGHT: line = clear(line, walls, max(map(abs, lanes)) + 1.4)
        road = dict(name=full or 'the road', half=half, speed=round(tweak.get('speed') or min(30, sp or default), 1), gap=tweak.get('gap', gap), lanes=[round(v, 2) for v in lanes], line=[[round(x, 1), round(z, 1)] for x, z in line.coords])
        if left: road['left'] = True
        if single: road['single'] = True
        if kind in ('motorway', 'trunk', 'primary', 'secondary') and -130 < d['longitude'] < -60: road['big'] = True
        if name in mine.get('whole', ()): road['whole'] = True
        out.append(road); kept.append(line)
    # The game's own line for it, which has been put right by hand.
    if 'wynd' in mine: out.append(dict(mine['wynd'], line=[p['line'] for p in d['paths'] if p['width'] == 4.2][0]))
    out = mine.get('roads', []) + out
    if not out: return [], []
    # Close the gap between the course and each road near it, up to 24 metres, and take in the road itself.
    # Oakmont's turnpike lies in a wide cutting, which is traced by hand.
    strips = shapely.union_all([LineString(r['line']).intersection(reach).buffer(r['half'] + 2) for r in out if not r.get('raised')] or [Polygon()])
    # It reaches a little way over the edge of the course, so that no gap is left between the two.
    whole = shapely.union_all([bounds, strips]); town = shapely.union_all([Polygon([(x + math.cos(t) * u + math.sin(t) * v, z - math.sin(t) * u + math.cos(t) * v) for u, v in ((-w / 2, -q / 2), (w / 2, -q / 2), (w / 2, q / 2), (-w / 2, q / 2))]).buffer(2.4) for x, z, _, w, q, t, *_ in d['town']] or [Polygon()])
    verge = shapely.union_all([strips, whole.buffer(12).buffer(-12).difference(bounds)]).difference(town).buffer(-.6).buffer(2.4).intersection(box)
    rings = [p.simplify(.4) for p in getattr(verge, 'geoms', [verge]) if p.geom_type == 'Polygon' and p.area > 25 and p.distance(strips) < 1]
    return out, mine.get('verge', []) + [[[round(x, 1), round(z, 1)] for x, z in p.exterior.coords[:-1]] for p in rings]

if __name__ == '__main__':
    ids = sys.argv[1:] or [i for i in FRAMES if (ROOT / f'public/assets/{i}.json').exists()]; courses = {i: read(i) for i in ids}; found = fetch(courses)
    for i, d in courses.items():
        roads, verge = survey(i, d, found[i]); d.pop('roads', None); d.pop('verge', None)
        if roads: d['roads'], d['verge'] = roads, verge
        # No trunk stands in a road, whatever the laser saw over it.
        ways = [LineString(r['line']).buffer(r['half'] + .3) for r in roads if not r.get('raised')]; felled = [t for t in d['trees'] if any(w.contains(Point(t[0], t[1])) for w in ways)]
        if felled: d['trees'] = [t for t in d['trees'] if t not in felled]; print(f'  {len(felled)} trees out of the road at {i}')
        text = (ROOT / f'public/assets/{i}.json').read_text(); (ROOT / f'public/assets/{i}.json').write_text(json.dumps(d, separators=(',', ':'), ensure_ascii='\\u' in text or text.isascii()) + ('\n' if text.endswith('\n') else ''))
        print(f'{i:24s}', '; '.join(f"{r['name']} {LineString(r['line']).length:.0f} m at {r['speed']:.0f}, {len(r['lanes'])} lanes, {2 * r['half']:.0f} wide" for r in roads) or '-', f'| verge {len(verge)}, {len(json.dumps([roads, verge])) / 1000:.1f} kB')
