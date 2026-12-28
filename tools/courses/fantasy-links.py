"""Greatest Hits: Links. Eighteen of the world's best known seaside holes, joined into one round on an invented headland.

Nobody can play this course. Its holes are real, each with the ground, greens and bunkers it has in life; the headland between them, its
order, its sea and its cards are made up. fantasy_links_survey.py builds the ground, and fantasy-links.md lists sources and guesses.

Points inside a hole are in that hole's own frame: metres right of its line and up it, from the back tee. `at` takes them to the game's.
"""
import json, math, os, sys
from pathlib import Path

import numpy as np, shapely, shapely.ops

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fantasy_links_survey as survey
from fantasy_links_survey import E0, N0, EXTENT, SEA, HOLES as ROUTED, holes, kin, own, theirs

for name in ('land', 'water', 'houses', 'ways', 'lots', 'cover'):  # open ocean: there is no map to ask
    if not (survey.CACHE / f'{name}.npy').exists(): np.save(survey.CACHE / f'{name}.npy', np.array([None], dtype=object), allow_pickle=True)

def flip(p): return [(round(float(x), 2), round(float(-y), 2)) for x, y in p]  # from x and -z to the frame, and back
def ring(p): return flip(list(p.exterior.coords)[:-1])
def parts(p): return [q for q in getattr(p, 'geoms', [p]) if q.geom_type == 'Polygon']
def at(id, *p): return flip(holes()[id].place(p))

# ---------------------------------------------------------------- the round
# Hole, par, stroke index, name, a point on each tee from the longest, and the pads those points stand on that no map has.
ROUND = [
    ('machrihanish-01', 4, 7, 'Battery', [(-1.5, 1), (8, 4), (8.5, 9)]),
    ('lahinch-04', 5, 13, 'Klondyke', [(2, 4), (1, 25), (10, 49)]),
    ('royal-dornoch-14', 4, 3, 'Foxy', [(2, -2), (5, 34), (29, 55)]),
    ('cape-kidnappers-15', 5, 11, 'Pirate’s Plank', [(16, 44), (22, 87), (27, 130)]),
    ('royal-troon-08', 3, 17, 'Postage Stamp', [(2, 0), (2, 9), (2, 17)]),
    ('royal-county-down-09', 4, 1, '', [(-.3, 0), (-5, 51), (19, 52)]),
    ('ballybunion-11', 4, 9, '', [(1, -2), (-2, 12), (-16, 41)]),
    ('pebble-beach-07', 3, 15, '', [(0, -1), (2, 14), (3, 19)]),
    ('pebble-beach-08', 4, 5, '', [(0, 0), (1, 27), (-37, 50)]),
    ('carnoustie-06', 5, 10, 'Hogan’s Alley', [(-.4, 7), (-2, 60), (-2, 82)]),
    ('cabot-cliffs-16', 3, 18, '', [(0, -20), (-1, 1), (-10, 25)]),
    ('cypress-point-16', 3, 4, '', [(-1, 1), (9, 13), (-47, 28)]),
    ('carnoustie-18', 4, 2, 'Home', [(0, -2), (0, 39), (-2, 99)]),
    ('royal-portrush-16', 3, 8, 'Calamity Corner', [(-2, 8), (-9, 32), (-30, 68)]),
    ('turnberry-10', 5, 12, '', [(0, 0), (0, 42), (10, 96)]),
    ('north-berwick-13', 4, 16, 'Pit', [(4, 12), (12, 41), (0, 54)]),
    ('st-andrews-17', 4, 6, 'Road', [(0, -1), (-3, 58), (-25, 111)]),
    ('pebble-beach-18', 5, 14, '', [(0, 0), (12, 34), (36, 70)]),
]
NUMBER = {r[0]: i for i, r in enumerate(ROUND)}
assert [ROUTED[r[0]]['number'] for r in ROUND] == list(range(1, 19))

# Tees and fairways that the maps lack, traced from the surveys' own ground and photographs.
PADS = {
    'ballybunion-11': [[(-3, -5), (5, -5), (5, 1), (-3, 1)], [(-6, 5), (2, 5), (1, 20), (-7, 20)], [(-18.5, 34), (-13.5, 34), (-13.5, 48), (-18.5, 48)]],
    'cabot-cliffs-16': [[(-8, -24), (7, -24), (8, -16), (-7, -15)], [(-13.5, 21), (-6.5, 21), (-6.5, 29), (-13.5, 29)]],
}
LAWNS = {
    'royal-dornoch-14': [[(-4, 118), (14, 113), (28, 116), (38, 135), (39, 165), (36, 200), (28, 228), (15, 250), (7, 270), (4, 300), (4, 335), (9, 360), (19, 377), (26, 388), (0, 392), (-24, 388), (-31, 360), (-35, 320), (-35, 280), (-31, 250), (-20, 222), (-9, 195), (-6, 160)]],
    'cypress-point-16': [[(-66, 97), (-72, 96), (-79, 108), (-82, 122), (-82, 140), (-92, 150), (-112, 152), (-112, 195), (-85, 195), (-55, 192), (-30, 190), (-25, 200), (-26, 225), (-20, 247), (0, 252), (22, 244), (28, 228), (26, 205), (12, 196), (-3, 180), (-15, 163), (-17, 148), (-10, 134), (-10, 120), (-18, 111), (-34, 108), (-42, 113), (-56, 114), (-61, 101)]],
    'cabot-cliffs-16': [[(-46, 118), (-36, 116), (-28, 138), (-12, 141), (4, 140), (22, 140), (30, 146), (28, 156), (12, 166), (0, 176), (-16, 178), (-34, 172), (-44, 150)]],
}
# Tees of a neighbour in life that serve this hole here, by their number in the staged list.
BORROWED = {'cypress-point-16': [7], 'carnoustie-06': [51]}
SKIP = {'pebble-beach-08': ('green', 5), }

dry = survey.dry(); LAND = shapely.union_all([shapely.Polygon(r) for r in survey.outlines(dry, 400, .5)])  # in the frame
def inside(id): return shapely.Polygon(ring(holes()[id].envelope)).intersection(LAND)
def outline(id, p): return shapely.Polygon(at(id, *p)).buffer(0)

def collect():
    """Greens, fairways, tees and bunkers of all the holes, in the frame. Neighbours' grass is left out; their sand is kept where it lies in play."""
    made = {k: [] for k in ('green', 'fairway', 'tee', 'bunker')}; mine = {}
    def put(kind, p, room):
        for q in parts(p.intersection(room)):
            if q.area < 6 or any(q.intersection(o).area > .4 * q.area for o in made[kind]): continue
            made[kind].append(q)
    for id, *_ in ROUND:
        h, room = holes()[id], inside(id); rows = h.s['features']; line = shapely.LineString(flip(ROUTED[id]['line'])); strangers = [shapely.Polygon(flip(h.place(f['coords']))).buffer(0) for f in rows if f['kind'] == 'green' and f.get('context')]
        for i, f in enumerate(rows):
            if f['kind'] not in made or len(f['coords']) < 3: continue
            p = shapely.Polygon(flip(h.place(f['coords']))).buffer(0)
            if f.get('context') and not (i in BORROWED.get(id, []) or (f['kind'] == 'bunker' and p.distance(line) < 34 and all(p.distance(g) > 16 for g in strangers) and room.contains(p))): continue
            if f['kind'] == 'fairway' and p.area < 60: continue
            put(f['kind'], p, room if f['kind'] in ('fairway', 'bunker') else room.buffer(6))
        for p in PADS.get(id, []): put('tee', outline(id, p), room.buffer(6))
        for p in LAWNS.get(id, []): put('fairway', outline(id, p).buffer(6).buffer(-6), room)
        t = at(id, ROUND[NUMBER[id]][4][0])[0]
        g = min(made['green'], key=lambda q: q.distance(shapely.Point(at(id, h.s['green'] if len(h.s['green']) == 2 else (0, 0))[0]))); mine[id] = g
    return made, mine
MADE, GREEN = collect()

# ---------------------------------------------------------------- practice grounds
_range, _bowl = survey.near()[0]['range'], survey.near()[0]['punchbowl']
_grass = {k: [shapely.Polygon(ring(p)) for n, p in _range.features(k) if n != 'Practice Center - North Driving Range'] for k in ('greens', 'fairways', 'tees', 'bunkers')}
_reserve = shapely.Polygon(ring(max(parts(_range.envelope), key=lambda p: p.area))).buffer(-4)
BOWL = shapely.Polygon(ring(_bowl.features('greens')[0][1]))
for a, b in (('greens', 'green'), ('fairways', 'fairway'), ('tees', 'tee'), ('bunkers', 'bunker')): MADE[b] += [q for p in _grass[a] for q in parts(p.buffer(0).intersection(_reserve)) if q.area > 6]
MADE['green'].append(BOWL)

# ---------------------------------------------------------------- what stands on it
def solid(outline, above, **more): return dict(outline=[tuple(p) for p in outline], above=above, kind=more.pop('kind', 'house'), hidden=True, **more)
def box(x, y, w, d, turn=0): return list(shapely.affinity.rotate(shapely.box(x - w / 2, y - d / 2, x + w / 2, y + d / 2), turn, origin=(x, y)).exterior.coords)[:-1]
def moved(id, *numbers, **more):
    """Buildings of the course a hole came from, set down where they stand to that hole."""
    out = []
    for n in numbers:
        b = kin(survey.KIN[id])['buildings'][n]; q = own(holes()[id], b['outline']); low = float(survey.heights(survey.raw(), q).min()); out.append({**{k: v for k, v in b.items() if k != 'base'}, 'outline': flip(q), 'low': low, **more})
    return out
CLUB = shapely.affinity.translate(shapely.affinity.rotate(shapely.box(-16.4, -11.2, 16.4, 11.2), 15, origin=(0, 0)), 81.6, -71.5)
HOTEL = holes()['carnoustie-18'].place([p for l in survey.table('architecture-manifest.json')['holes'] if l['id'] == 'carnoustie-18' for g in l['landmarks'][0]['geometry'][:1] for p in g['local_xy_m']])
LIGHT = holes()['turnberry-10'].place([(-134, 33)])[0]
DONARD = own(holes()['royal-county-down-09'], kin('royal-county-down')['buildings'][517]['outline'])
LODGE = [113]
OLD = [*range(133, 141), 13, 16, *range(142, 156)]  # the Old Course Hotel, its sheds and the walls along the Road Hole
def pit_wall():
    """North Berwick's wall runs across the front of the 13th green: two lengths with a gap to walk through."""
    out = []
    for l in survey.table('architecture-manifest.json')['holes']:
        if l['id'] == 'north-berwick-13':
            for g in l['landmarks'][0]['geometry']: out.append(holes()['north-berwick-13'].place(g['local_xy_m']))
    return out
WALLS = [(p, .55, .95) for p in pit_wall()] + [(holes()['lahinch-04'].place([(-26, 446.5), (-10, 449), (8, 449.5), (26, 447)]), .5, 1.25)]  # line, width, height
def wall_boxes():
    out = []
    for line, wide, high in WALLS:
        for a, b in zip(line, line[1:]):
            a, b = np.array(a), np.array(b); l = math.dist(a, b); n = max(1, round(l / 6)); u = (b - a) / l; v = np.array([-u[1], u[0]]) * wide / 2
            for i in range(n): p, q = a + u * l * i / n, a + u * l * (i + 1) / n; out.append(solid(flip([p - v, q - v, q + v, p + v]), high, kind='wall'))
    return out

def stand(id, p):
    """The spot on a tee nearest to a point, a stride inside its edge."""
    q = shapely.Point(at(id, p)[0]); pad = min(MADE['tee'], key=lambda t: t.distance(q)); pad = next(b for b in (pad.buffer(-1.2), pad.buffer(-.5), pad) if not b.is_empty); return tuple(np.round(shapely.ops.nearest_points(pad, q)[0].coords[0], 2))
def corners(id):
    """The bends of a hole past its foremost tee."""
    h = holes()[id]; far_ = max(t[1] for t in ROUND[NUMBER[id]][4]) + 30; return flip([p for p in ROUTED[id]['line'][1:-1] if ((np.array(p) - h.t) @ h.Q)[1] > far_])

# ---------------------------------------------------------------- tracks and bridges
_turf = {k: [shapely.Polygon(flip(p.exterior.coords)) for p in v] for k, v in MADE.items()}  # as x and -z
def ground_and_tracks():
    g, water = survey.burn(survey.raw()); pad = survey.drawn(CLUB.buffer(9)); d = survey.far(pad); g = np.where(d < 14, survey.PAD + (g - survey.PAD) * survey.smooth(d / 14), g); survey.build(np.where(dry, g, survey.raw()))
    step = survey.STEP; pick = lambda m: m[step // 2::step, step // 2::step]; sea = pick(~dry); play = survey.drawn(*[p.buffer(3) for k in ('green', 'tee', 'bunker') for p in _turf[k]]); lawn = survey.drawn(*_turf['fairway']); wet = survey.drawn(*[p.buffer(1) for p, _ in water])
    built = survey.drawn(CLUB.buffer(4), shapely.Polygon(HOTEL).buffer(4), *[shapely.Polygon(flip(b['outline'])).buffer(2.5) for b in moved('st-andrews-17', *OLD) + moved('pebble-beach-18', *LODGE)], *[shapely.LineString(l).buffer(1.2) for l, _, _ in WALLS])
    cost = np.ones(play.shape, np.float32); by = survey.far(lawn); cost += np.where(lawn, 7, np.clip(2.5 - by / 4, 0, 2.5)); cost[play] = 45; cost[wet] = 40; cost += 2 * (survey.far(dry == 0) < 5); cost[built] = 900; front = survey.drawn(*[shapely.LineString([p, p + (q - p) * min(1, 95 / math.dist(p, q))]).buffer(9, cap_style='flat') for id, *_, tees in ROUND for t in tees for p in [np.array(flip([stand(id, t)])[0])] for q in [np.array((flip(corners(id)) or [flip([GREEN[id].centroid.coords[0]])[0]])[0])]]); cost[front] += 30  # nobody tees off over a track
    cost = pick(cost); cost[sea] = 22
    z = survey.slopes(); z[sea] = 7
    def beside(shape, toward, off):
        """A free spot `off` metres outside an outline, on the side nearest to where the track goes next."""
        ring_ = shape.buffer(off).exterior; q = np.array([ring_.interpolate(t, True).coords[0] for t in np.arange(0, 1, .02)]); r = ((survey.BOX[3] - N0 - q[:, 1]) // step).astype(int); c = ((q[:, 0] - survey.BOX[0] + E0) // step).astype(int); return tuple(q[np.argmin(cost[r, c] * 25 + np.hypot(*(q - toward).T))])
    pads, ends = [], []
    for id, *_, tees in ROUND:
        spot = shapely.Point(flip(at(id, tees[0]))[0]); pads.append(min(_turf['tee'], key=lambda p: p.distance(spot))); ends.append(shapely.Polygon(flip(GREEN[id].exterior.coords)))
    door = (62, -82); lines = []; go = lambda a, b: lines.append(survey.track(cost, a, b))
    starts = [beside(p, np.array(e.centroid.coords[0]), 4) for p, e in zip(pads, ends)]; stops = [beside(e, np.array(p.centroid.coords[0]), 13) for p, e in zip(pads, ends)]
    for i in range(18):
        go(starts[i], stops[i])
        if i < 17: go(stops[i], starts[i + 1])
    go(door, starts[0]); go(stops[17], door); go(stops[8], door); go(door, starts[9]); go(starts[2], (1236, -240)); go((1236, -240), (1250, -300))
    # Where a track meets water it goes over on a bridge, straight from bank to bank.
    decks, tracks = [], []; water_ = shapely.union_all([shapely.union_all([shapely.geometry.shape(s).buffer(0) for s, _ in survey.shapes((~dry).astype(np.uint8), mask=~dry, transform=survey.AT)]), *[p for p, _ in water]])
    shapely.prepare(water_)
    for l in lines:
        n = max(2, int(l.length)); q = np.array([l.interpolate(t, True).coords[0] for t in np.linspace(0, 1, n)]); w = shapely.contains_xy(water_, q[:, 0], q[:, 1]); i = 0; from_ = 0
        while i < n:
            if not w[i]: i += 1; continue
            j = i
            while j < n and w[j:j + 12].any(): j += 1
            a, b = max(from_, i - 5), min(n - 1, j + 4)
            if a - from_ > 2: tracks.append(q[from_:a + 1])
            decks.append((q[a], q[b])); from_ = i = b
            if b >= n - 1: break
        if n - 1 - from_ > 2: tracks.append(q[from_:])
    g = survey.ground().copy(); lines = [shapely.LineString(t).simplify(.2) for t in tracks]; hold = 1 - survey.smooth(1 - survey.far(play) / 3); hold *= survey.smooth(survey.far(wet | ~dry) / 4)
    for l in sorted(lines, key=lambda l: -l.length): g = survey.bench(g, l, keep=hold)
    survey.build(np.where(dry, np.maximum(g, SEA + .2), g)); return water, lines, decks
WATER, TRACKS, BRIDGES = ground_and_tracks()
dem = lambda W, S, E, N: survey.ground()[int(survey.BOX[3] - N):int(survey.BOX[3] - S), int(W - survey.BOX[0]):int(E - survey.BOX[0])]
def around(e, n): return np.full(np.shape(e), SEA - 9.)  # nothing but water past the detailed ground
def cloud(W, S, E, N, under): return np.zeros((0, 4))
def cover(e, n): return np.ones(np.shape(e))
_first = tuple(np.array(GREEN['machrihanish-01'].representative_point().coords[0])); BASE = float(survey.heights(survey.ground(), flip([_first]))[0])  # the frame's zero height
def level(p): return float(survey.heights(survey.ground(), [p])[0])
def deck(a, b):
    """A timber bridge from bank to bank, a little proud of both and arched where it is long."""
    a, b = np.array(a), np.array(b); l = math.dist(a, b); n = max(1, round(l / 6)); t = np.linspace(0, 1, n + 1); h0, h1 = level(a), level(b); return dict(line=flip([a + (b - a) * v for v in t]), width=2.6 if l < 25 else 3.0, top=[round(h0 + (h1 - h0) * v + .06 + min(1.6, l * .02) * 4 * v * (1 - v) - BASE, 2) for v in t], thick=.35, kind='wood', rail=1.05)

BUILDINGS = [dict(outline=flip(CLUB.exterior.coords)[:-1], base=0, eaves=9.4, ridge=13.3, roof='flat', kind='clubhouse', hidden=True), solid(flip(HOTEL)[:-1], 17), solid(flip(box(*LIGHT, 7, 7)), 24),
             *moved('st-andrews-17', *OLD), *moved('pebble-beach-18', *LODGE), *wall_boxes(), dict(outline=flip(DONARD), low=0, eaves=12, ridge=24, roof='flat', kind='house', hidden=True)]
for b in BUILDINGS:
    if 'above' not in b: b['base'] = round(float(survey.heights(survey.ground(), flip(b['outline'])).min()) - BASE, 2); b.pop('low', None)

# ---------------------------------------------------------------- what grows
PLAY = [p for k in _turf for p in _turf[k]]; SAND, ROCK = survey.strand(tuple(PLAY))
_soft = [*survey.PARKLAND, 'cape-kidnappers-15', 'cabot-cliffs-16', 'royal-county-down-09']  # bunkers here have banks, not stacked turf
LAWN = [ring(q) for id in survey.PARKLAND for q in parts(holes()[id].envelope.buffer(4).difference(shapely.union_all([h.envelope for k, h in holes().items() if k not in survey.PARKLAND])))]
def plant(turf, built, hard, edge):
    lines = survey.drawn(*[shapely.LineString(np.array(ROUTED[id]['line'])) for id in ROUTED]); tracks = survey.drawn(*[l.buffer(1.4) for l in TRACKS]); works = built | survey.drawn(*[shapely.Polygon(flip(b['outline'])).buffer(3) for b in BUILDINGS if len(b['outline']) > 2], *[p for p, _ in WATER])
    return survey.grow(turf, hard | tracks | works | SAND | ROCK, survey.drawn(*[shapely.Polygon(flip(p)) for p in LAWN]), lines, SAND)
# Cypresses and pines come with the Californian holes from Pebble Beach's own lidar; Cypress Point's were read off its photograph by eye.
GROVE = [(-95, 128, 11, 7), (-104, 122, 12, 7), (-100, 112, 10, 6), (-96, 88, 11, 7), (-104, 84, 12, 7), (-90, 92, 9, 5), (-84, 30, 12, 7), (-94, 38, 13, 7), (-104, 28, 13, 8), (-92, 18, 12, 7), (-80, 16, 11, 6), (-100, 10, 12, 7), (-84, 42, 10, 6), (-104, 46, 11, 6),
         (-60, -14, 11, 6), (-50, -18, 12, 7), (-38, -16, 11, 6), (-26, -14, 11, 6), (-14, -16, 12, 7), (-2, -17, 12, 6), (10, -16, 11, 6), (22, -14, 10, 6), (34, -14, 10, 6), (48, -14, 9, 5), (-56, -30, 13, 7), (-40, -32, 13, 7), (-24, -30, 13, 7), (-8, -32, 13, 7), (8, -31, 13, 7), (24, -30, 12, 7), (40, -30, 11, 6)]
def cypresses():
    out = [t for id in ('pebble-beach-07', 'pebble-beach-08', 'pebble-beach-18') for t in [[*t[:4], 0 if t[4] == 3 else t[4]] for t in theirs(id, 'trees')]]; land_ = LAND.buffer(-6); taken = shapely.union_all([holes()[k].envelope for k in holes() if k not in survey.PARKLAND]); clear = shapely.union_all(MADE['green'] + MADE['tee'] + MADE['fairway']).buffer(3)
    for x, y, h, r in GROVE: out.append([*at('cypress-point-16', (x, y))[0], h, r, 0])
    seen = []
    for x, z, h, r, k in out:
        p = shapely.Point(x, z)
        if land_.contains(p) and not taken.contains(shapely.Point(x, -z)) and (k == 0 or not clear.contains(p)) and all(math.dist((x, z), q) > 1.5 for q in seen): seen.append((x, z)); yield (x, z, h, r, k)

def road():
    """The road behind the 17th green and along the wall of the sheds, from the Old Course."""
    h = holes()['st-andrews-17']
    for p in kin('st-andrews')['paths']:
        q = shapely.LineString(own(h, p['line'])).intersection(h.envelope.buffer(6))
        if p['kind'] == 'road': yield from (dict(line=flip(l.coords), width=p['width'], kind='road') for l in getattr(q, 'geoms', [q]) if l.geom_type == 'LineString' and l.length > 12)
RANGE = dict(tee=(1244.5, 273.8), toward=(968.8, 267.2), width=52, flags=[(75, -12), (110, 14), (150, -6), (200, 10), (250, -8)])
COURSE = dict(
    name='Greatest Hits: Links', place='The Realm, North Atlantic', order=1.5, opening=8,
    blurb='Eighteen of the world’s great seaside holes on one headland: Battery, Klondyke, the Postage Stamp, Hogan’s Alley, the Road Hole, and home along the sea wall at Pebble Beach.',
    epsg=32626, origin=(E0, N0), toward=(E0, N0 + 1), extent=EXTENT, cell=1.75, rings=60, sea=SEA, mapped=False, level_tees=True, tee_slide=1, clear_paths=True, strict=False, path_kind='dirt',
    bounds=[(EXTENT[0] + 6, EXTENT[2] + 6), (EXTENT[1] - 6, EXTENT[2] + 6), (EXTENT[1] - 6, EXTENT[3] - 6), (EXTENT[0] + 6, EXTENT[3] - 6)],
    species=[['cypress-a', 'cypress-b', 'cypress-c'], ['monterey-a', 'monterey-b'], ['cypress-c']], treeSets=['trees-cypress'],
    look=dict(region='dunes', fescue=True, shore=True, revetted=True, lawns=LAWN, native=False, reeds=False, birds=True, sand='#d6c6a2', flag='#f2c53d', stick='#f4f2ea', tint=dict(mown=[.78, 1.0, .72], rough=[.9, .98, .8]), farTrees=['cypress-c']),
    teeNames=['Championship', 'Medal', 'Forward'], stimp=10.5, windFrom=250, soft=[ring(holes()[id].envelope) for id in _soft],
    add=dict(green=[ring_.exterior.coords[:-1] for ring_ in MADE['green']], fairway=[p.exterior.coords[:-1] for p in MADE['fairway']], tee=[p.exterior.coords[:-1] for p in MADE['tee']], bunker=[p.exterior.coords[:-1] for p in MADE['bunker']],
             water=[ring(p) for p, _ in WATER], sea=survey.sea(), beach=survey.outlines(SAND, 60), waste=survey.outlines(ROCK) + survey.outlines(SAND, 60)),
    paths=[dict(line=flip(l.coords), width=2, kind='dirt') for l in TRACKS] + list(road()), decks=[deck(a, b) for a, b in BRIDGES], buildings=BUILDINGS, trees=list(cypresses()),
    practice=dict(range=RANGE, putting=[(1306, 211), tuple(np.round(BOWL.representative_point().coords[0], 1))], chipping=[(1212, 179), (1159, 135)]),
    credits='The holes are real and the headland is invented. Elevation: © Crown copyright Scottish Government, SEPA and Fugro, OGL v3.0; DAERA and OSNI, © Crown copyright, OGL v3.0; Office of Public Works, Ireland, CC BY 4.0; LINZ and Hawke’s Bay Regional Council, CC BY 4.0; Natural Resources Canada, OGL Canada; USGS 3DEP; Oregon DOGAMI. Course outlines: © OpenStreetMap contributors, ODbL.',
)
def length(id, tee):
    p = [stand(id, tee), *corners(id), tuple(GREEN[id].centroid.coords[0])]; return round(sum(math.dist(a, b) for a, b in zip(p, p[1:])) / .9144)
HOLES = [dict(par=par, index=index, name=name, card=tuple(length(id, t) for t in tees), green=tuple(np.round(GREEN[id].representative_point().coords[0], 1)), tees=[stand(id, t) for t in tees], line=corners(id), exact=True) for id, par, index, name, tees in ROUND]
# What src/courses/fantasy-links.ts needs to set its landmarks down.
def carry(id, spot):
    """How a course's own metres go to this frame: x = a u + b v + c and z = d u + e v + f."""
    o, u, v = (np.array(flip(own(holes()[id], [spot(*p)]))[0]) for p in ((0, 0), (1000, 0), (0, 1000))); a, b = (u - o) / 1000, (v - o) / 1000; return [round(float(k), 6) for k in (a[0], b[0], o[0], a[1], b[1], o[1])]
_turn = math.radians(kin('st-andrews')['heading'])
def _fife(e, n): a, b = e - 1459, n - 41; return a * math.cos(_turn) - b * math.sin(_turn), -(a * math.sin(_turn) + b * math.cos(_turn))
_marks = {l['id']: l.get('landmarks', []) for l in survey.table('architecture-manifest.json')['holes']}
def _shape(id, i, j): return [[round(v, 1) for v in p] for p in flip(holes()[id].place(_marks[id][i]['geometry'][j]['local_xy_m']))]
(survey.HERE / '../../src/courses/planting/fantasy-links.json').resolve().write_text(json.dumps(dict(
    fife=carry('st-andrews-17', _fife), down=carry('royal-county-down-09', lambda e, n: (e - 1600, 1500 - n)), hotel=_shape('carnoustie-18', 0, 0), light=[round(float(v), 1) for v in flip([LIGHT])[0]],
    keepers=[_shape('turnberry-10', 0, j) for j in (3,)], castle=_shape('turnberry-10', 0, 4), fence=[_shape('carnoustie-06', 0, j) for j in range(len(_marks['carnoustie-06'][0]['geometry']))],
    club=[81.6, 71.5, 15], walls=[dict(outline=[[round(float(v), 2) for v in p] for p in b['outline']], high=b['above']) for b in wall_boxes()]), separators=(',', ':')))
if os.environ.get('SHOW'):
    print('greens', len(MADE['green']), 'tees', len(MADE['tee']), 'bunkers', len(MADE['bunker']), 'tracks', len(TRACKS), round(sum(l.length for l in TRACKS)), 'bridges', [round(math.dist(a, b)) for a, b in BRIDGES])
    for h in HOLES: print(h['par'], h['index'], h['name'], h['card'])
    print([sum(h['card'][k] for h in HOLES) for k in range(3)], 'par', sum(h['par'] for h in HOLES))
