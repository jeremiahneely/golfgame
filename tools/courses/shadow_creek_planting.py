"""Where Shadow Creek's small things stand, and its floodlights. Run after `fetch_course.py shadow-creek`, then fetch both courses once more.

    python3 tools/courses/shadow_creek_planting.py

It writes src/courses/planting/shadow-creek.json (the falls, the stones along the creeks, ledges, log-edged paths and clumps of grass, for
src/courses/shadow-creek.ts) and shadow-creek-lights.json. The creeks and falls are the survey's. The rest is placed by rule to match
photographs: the real places of single stones, clumps and log paths are not known, and neither are those of the 2024 light towers.
"""
import json, math, random
from pathlib import Path

import numpy as np, shapely, shapely.ops
import shadow_creek_survey as survey
import shadow_creek_common as common

ROOT = Path(__file__).resolve().parents[2]
course = json.loads((ROOT / 'public/assets/shadow-creek.json').read_text())
rnd = random.Random(1989)
P = shapely.Polygon; union = shapely.union_all
fair, greens, sand, tees = (union([P(f['outline'] if isinstance(f, dict) else f) for f in course[k]]) for k in ('fairways', 'greens', 'bunkers', 'tees'))
creeks = [(shapely.LineString(r['line']), r['level'] - common.BASE) for r in survey.json.loads(survey.OUT.read_text())['creek']]
stream = union([l.buffer(survey.HALF) for l, _ in creeks]); ponds = [p for k, p in survey.mapped('water') if k in ('water', 'pond') and p.geom_type == 'Polygon' and p.area > 300]
water = union([stream, *ponds]); carts = union([shapely.LineString(p['line']).buffer(p['width'] / 2) for p in course['paths'] if p['kind'] != 'dirt'])
houses = union([P(b['outline']) for b in course['buildings']] + [P([(50, -20), (106, -20), (106, 48), (50, 48)])]); trees = np.array([t[:4] for t in course['trees']])
property_ = union(survey.turf('golf_course')); HOLES = common.HOLES
def routes(h): return [shapely.LineString([t, *h['line'], h['green']]) for t in h['tees']]
# What a shot off each tee needs kept clear of anything that stands up.
view = union([shapely.LineString([t, tuple(np.add(t, 45 * (np.subtract(q, t) / np.hypot(*np.subtract(q, t)))))]).buffer(5) for h in HOLES for t in h['tees'] for q in [(h['line'] or [h['green']])[0]]])
up = lambda x, z: float(survey.look(survey.ground(), x, z)[0]) - common.BASE

def logs():
    """A short gravel path from the cart path to each tee, between logs."""
    out = []; aside = carts.difference(view.buffer(2.5))
    for t in course['tees']:
        p = P(t['outline']) if isinstance(t, dict) else P(t)
        if p.area > 400 or not property_.contains(p): continue
        a, b = shapely.ops.nearest_points(p, aside); d = a.distance(b)
        if not 3.5 < d < 24: continue
        l = shapely.LineString([a, b]); u = ((b.x - a.x) / d, (b.y - a.y) / d); l = shapely.LineString([(a.x + u[0] * .6, a.y + u[1] * .6), (b.x - u[0] * .3, b.y - u[1] * .3)])
        if l.intersects(view.buffer(-1)) or l.buffer(1).intersects(union([greens, sand, water, fair])) or any(l.distance(o) < 3 for o in out) or l.intersects(tees): continue
        out.append(l)
    return out

def planting():
    gravel = logs(); ground = union([l.buffer(1.1) for l in gravel]); keep = union([fair.buffer(4), greens.buffer(7), sand.buffer(1.5), tees.buffer(1.6), water.buffer(.3), carts.buffer(1.1), ground, view, houses.buffer(2)]); shapely.prepare(keep)
    clumps = []
    def clump(x, z, size, plumes):
        if keep.contains(shapely.Point(x, z)) or any(math.hypot(x - c[0], z - c[1]) < 1.7 for c in clumps): return
        clumps.append([round(x, 1), round(z, 1), round(up(x, z), 2), round(size, 2), int(plumes)])
    for l in gravel:
        for s in np.arange(.8, l.length, 1.9):
            p, q = l.interpolate(s), l.interpolate(s + .1); dx, dz = (q.x - p.x) * 10, (q.y - p.y) * 10
            for side in (-1, 1):
                for off in (1.9, 3.8): clump(p.x - dz * side * (off + rnd.random() * .6), p.y + dx * side * (off + rnd.random() * .6), .55 + rnd.random() * .35, False)
    for p in ponds:
        e = p.buffer(2.2).exterior
        for s in np.arange(0, e.length, 4.5):
            q = e.interpolate(s + rnd.random() * 3)
            if rnd.random() < .5: clump(q.x + rnd.uniform(-1, 1), q.y + rnd.uniform(-1, 1), .8 + rnd.random() * .5, rnd.random() < .6)
    for x, z in [(275, -272), (270, -262), (283, -288), (268, -275), (-215, 58), (-190, 88), (-205, 70), (-230, 60), (470, 332), (480, 335), (460, 325), (437, 328), (520, 330), (505, 325)]:
        for _ in range(5): clump(x + rnd.gauss(0, 3), z + rnd.gauss(0, 3), .9 + rnd.random() * .4, True)
    for l, _ in creeks:
        for s in np.arange(0, l.length, 11):
            q = l.interpolate(s); clump(q.x + rnd.choice((-1, 1)) * rnd.uniform(2, 4), q.y + rnd.uniform(-3, 3), .5 + rnd.random() * .3, False)
    stones = []  # x, z, height of the foot, size, turn, which of three
    for l, level in creeks:
        for s in np.arange(.4, l.length, 1.25):
            p, q = l.interpolate(s), l.interpolate(min(s + .2, l.length)); d = math.hypot(q.x - p.x, q.y - p.y) or 1; dx, dz = (q.x - p.x) / d, (q.y - p.y) / d
            for side in (-1, 1):
                if rnd.random() < .28: continue
                off = side * rnd.uniform(1.15, 2.1); x, z = p.x - dz * off, p.y + dx * off
                if common.shapely.LineString(common.BRIDGE['line']).distance(shapely.Point(x, z)) < 5: continue
                stones.append([round(x, 1), round(z, 1), round(max(level - .1, up(x, z)), 2), round(rnd.uniform(.35, .95) * (1.25 if rnd.random() < .12 else 1), 2), round(rnd.random() * 6.28, 1), rnd.randrange(3)])
            if rnd.random() < .07: stones.append([round(p.x + rnd.uniform(-.8, .8), 1), round(p.y, 1), round(level - .05, 2), round(rnd.uniform(.3, .55), 2), 1.0, rnd.randrange(3)])
    for p in ponds:
        level = min(up(x, z) for x, z in p.buffer(-1.5).exterior.coords) if p.buffer(-1.5).geom_type == 'Polygon' else None
        e = p.exterior
        for s in np.arange(0, e.length, 2.4):
            if level is not None and rnd.random() < .45: q = e.interpolate(s); stones.append([round(q.x, 1), round(q.y, 1), round(level + .1, 2), round(rnd.uniform(.35, .9), 2), round(rnd.random() * 6.28, 1), rnd.randrange(3)])
    ledges = []  # x, z, level of the water, turn
    for near, reach in (((187, -32), 36), ((481, 226), 20)):
        p = min(ponds, key=lambda p: p.distance(shapely.Point(near))); e = p.exterior; level = min(up(x, z) for x, z in p.buffer(-1.5).exterior.coords)
        for s in np.arange(0, e.length, 5.2):
            a, b = e.interpolate(s), e.interpolate((s + 5.2) % e.length); m = ((a.x + b.x) / 2, (a.y + b.y) / 2)
            if math.dist(m, near) > reach: continue
            turn = math.atan2(-(b.y - a.y), b.x - a.x); out = shapely.Point(m[0] + math.sin(turn), m[1] + math.cos(turn)) # +z of the piece turned by `turn`
            if not p.contains(out): turn += math.pi
            ledges.append([round(m[0], 1), round(m[1], 1), round(level, 2), round(turn, 2), round(max(up(m[0] - 1.5 * math.sin(turn), m[1] - 1.5 * math.cos(turn)) - level, .6), 2)])
    # The rocks between 18's upper and lower ponds are one broken fall of three metres, mapped only as an outline: four strands over two steps.
    weir = P([(266, 180), (271, 178.5), (283, 180), (283, 191), (277, 194), (268, 193)])
    for _ in range(150):
        x, z = rnd.uniform(265, 284), rnd.uniform(178, 195)
        if weir.contains(shapely.Point(x, z)): stones.append([round(x, 1), round(z, 1), round(up(x, z) + .05, 2), round(rnd.uniform(.45, 1.15), 2), round(rnd.random() * 6.28, 1), rnd.randrange(3)])
    falls = [[x, z, dx, dz, round(level - common.BASE, 2), drop] for x, z, dx, dz, level, drop in json.loads(survey.OUT.read_text())['falls']]
    falls += [[x, z, .1, .99, top, drop] for x, z, top, drop in ((270.5, 183.8, -10.45, 1.5), (271.5, 189.4, -11.95, 1.5), (276, 183.2, -10.45, 1.6), (276.5, 189, -12.05, 1.4), (280.5, 184.5, -10.5, 1.5), (279.5, 190, -12, 1.5))]
# Behind the 17th green the survey's four steps are one wall of dark rock, some ten metres wide and four high, with white water down it in strands and a
    # narrow chute above, as the photographs from the tee show. Each strand: where it starts and ends, its level, its drop and its width.
    falls = [f for f in falls if not (473 < f[0] < 477 and 199 < f[1] < 209)]
    strands = [[473.4, 195.2, 474.5, 201.6, -4.55, 1.9, 1.3]] + [
        [470.7, 203.4, 470.1, 208.9, -7.3, 3, .7], [472.0, 202.3, 471.9, 206.6, -6.5, 1.9, 1.5], [471.5, 205.4, 471.2, 209.6, -8.4, 2.6, 1.9], [474.2, 201.9, 474.0, 209.2, -6.4, 4.7, 2.3], [476.0, 203.2, 476.1, 209, -7.1, 3.7, .6],
        [477.6, 202.5, 477.5, 206.4, -6.7, 1.5, 1.7], [477.1, 205.2, 476.9, 209.4, -8.3, 2.5, 1.1], [478.6, 205.3, 478.7, 209.2, -8.2, 2, .7]]
    own = random.Random(17); cliff = []  # x, y, z, size across, up and deep, turn
    for z, low, tall, n in ((197.6, -5.9, 1.25, 7), (200.2, -6.7, 1.0, 6), (205.3, -7.6, .95, 9), (206.3, -8.7, 1.0, 9), (207.2, -9.9, 1.05, 9), (208.1, -10.9, .9, 8)):
        for k in range(n):
            x = 474.8 + (k - (n - 1) / 2) * 1.45 + own.uniform(-.25, .25)
            if z < 202 and abs(x - 474) < 1.3: continue
            base = max(low, up(x, z) - .1) if abs(x - 474.8) > 4.5 else low
            cliff.append([round(x, 2), round(base + own.uniform(-.15, .15), 2), round(z + own.uniform(-.2, .2), 2), round(own.uniform(.95, 1.35), 2), round(tall * own.uniform(.85, 1.15), 2), round(own.uniform(.75, 1), 2), round(own.uniform(-.35, .35), 2)])
    bridge = common.BRIDGE; mid = [sum(q[k] for q in bridge['line']) / 2 for k in (0, 1)]; passing = min(creeks, key=lambda c: c[0].distance(shapely.Point(mid)))[1]
    def box(x, z):
        """A telephone box beside the cart path by a tee, its door toward the path."""
        spots = [(x + r * math.cos(a), z + r * math.sin(a)) for r in np.arange(1, 16, .7) for a in np.arange(0, 6.28, .3)]
        u, v = next(q for q in spots if 1.1 < carts.distance(shapely.Point(q)) < 1.9 and not union([tees.buffer(2), ground.buffer(1)]).contains(shapely.Point(q)) and (np.hypot(*(trees[:, :2] - q).T) > 2.5).all())
        q = shapely.ops.nearest_points(carts, shapely.Point(u, v))[0]; return [round(u, 2), round(v, 2), round(math.atan2(q.x - u, q.y - v), 2)]
    drive = min((shapely.LineString(r['line']) for r in course['paths'] if r['kind'] == 'road'), key=lambda l: l.distance(shapely.Point(-598, 72))); a, b = (drive.interpolate(drive.project(shapely.Point(-598, 72)) + k) for k in (-3, 3))
    at = drive.interpolate(drive.project(shapely.Point(-598, 72))); turn = math.atan2(b.x - a.x, b.y - a.y); roads = union([shapely.LineString(r['line']).buffer(r['width'] / 2) for r in course['paths'] if r['kind'] == 'road'])
    # Beside the drive, its window toward it; the aerial photograph is too dim under the trees to say which side.
    at, turn = next(((at.x + math.cos(turn) * k, at.y - math.sin(turn) * k), turn - math.copysign(math.pi / 2, k)) for d in np.arange(5, 14, .5) for k in (d, -d) if not roads.intersects(shapely.Point(at.x + math.cos(turn) * k, at.y - math.sin(turn) * k).buffer(3.6)))
    rest = dict(strands=strands, cliff=cliff, willows=[[265.5, 185.5, 1.05], [-479, -68, .95], [-277.5, 19, 1.1]], telephones=[[round(float(v), 2) for v in box(254, 357)], [round(float(v), 2) for v in box(514, 362)]], bridge=dict(line=bridge['line'], top=round(sum(bridge['top']) / 2, 2), water=round(passing, 2)),
                gate=[round(at[0], 2), round(at[1], 2), round(turn, 2)], hut=round(min(up(x, z) for x in (112.5, 119.5) for z in (27, 31)) + .3, 2))
    (ROOT / 'src/courses/planting/shadow-creek.json').write_text(json.dumps(dict(falls=falls, stones=stones, clumps=clumps, ledges=ledges, logs=[[[round(a, 1), round(b, 1)] for a, b in l.coords] for l in gravel], **rest), separators=(',', ':')) + '\n')
    print('falls', len(falls), 'stones', len(stones), 'clumps', len(clumps), 'ledges', len(ledges), 'log paths', len(gravel), 'gate', rest['gate'])

HIGH, POWER, SPILL = 15, 8, .035  # metres to the lamps, judged from photographs beside the pines; how strong, beside the game's ordinary floodlight; and the share thrown behind
def reach(lights, pts):
    """The game's own sum of lamplight (src/course/lamps.ts) at some spots, 0 to 1."""
    pts = np.asarray(pts, float); total = np.zeros(len(pts))
    for x, z, h, ax, az in lights:
        d = np.hypot(ax - x, az - z); q = pts - (x, z); far = np.hypot(*q.T); ahead = np.where(far > .01, q @ np.array([(ax - x) / d, (az - z) / d]) / np.maximum(far, .01), 1)
        total += (SPILL + (1 - SPILL) * np.maximum(0, (ahead + .25) / 1.25) ** 2) / (1 + (far / (h * 1.5)) ** 2) ** 1.5 * np.clip((h * 6 - far) / h, 0, 1)
    return 1 - np.exp(-1.9 * POWER * total)

def lights():
    """Towers along every hole: behind the tees, down both sides and two at the green. Then more wherever the play is still dim."""
    bar = union([shapely.LineString([(3, -100), (20, -330)]).buffer(46), fair.buffer(3), greens.buffer(8), sand.buffer(2), tees.buffer(3), water.buffer(2), carts.buffer(2.2), view.buffer(1), houses.buffer(4), union([shapely.LineString(p['line']).buffer(p['width'] / 2 + 2) for p in course['paths']])]); shapely.prepare(bar); out = []
    def tower(x, z, aim, room=17):
        best = None
        for r in np.arange(0, room, 1.5):
            for a in np.arange(0, 6.28, .7 if r else 7):
                u, v = x + r * math.cos(a), z + r * math.sin(a); p = shapely.Point(u, v)
                if bar.contains(p) or not property_.buffer(-4).contains(p) or any(math.hypot(u - o[0], v - o[1]) < 19 for o in out): continue
                hit = (np.hypot(trees[:, 0] - u, trees[:, 1] - v) < 2.4).sum(); cost = r + 3 * hit
                if best is None or cost < best[0]: best = (cost, u, v)
        if best is None: return False
        out.append((round(best[1], 1), round(best[2], 1), HIGH, round(float(aim[0]), 1), round(float(aim[1]), 1))); return True
    def beside(l, s, side, off):
        p, q = l.interpolate(max(0, s - 1)), l.interpolate(min(l.length, s + 1)); d = p.distance(q); dx, dz = (q.x - p.x) / d, (q.y - p.y) / d; m = l.interpolate(s); return (m.x - dz * off * side, m.y + dx * off * side), (m.x + dx * 9, m.y + dz * 9)
    for x, z, aim in ((-14, -74, (2, -110)), (24, -74, (6, -110)), (-46, -95, (0, -110)), (52, -95, (8, -110)), (-44, -130, (5, -165)), (56, -130, (5, -165)), (-44, -190, (8, -220)), (70, -200, (8, -230)), (-40, -255, (8, -275)), (72, -290, (15, -275))): tower(x, z, aim, 14)  # the range
    for h in HOLES:
        l = max(routes(h), key=lambda l: l.length); g = h['green']; side = 1
        for s in ([8] if h['par'] == 3 else np.arange(8, l.length - 45, 74)): at, aim = beside(l, s, side, 17 if s < 20 else 30); tower(*at, aim); side = -side
        for sd in (-1, 1): at, _ = beside(l, l.length - 14, sd, 25); tower(*at, g, 12)
    spots = [(p.x, p.y, w) for h in HOLES for l in routes(h)[:1] for s in np.arange(0, l.length + 1, 9) for p in [l.interpolate(s)] for w in [1 if s < l.length - 25 else 1.35]] + [(*t, 1.1) for h in HOLES for t in h['tees']] + [(x, z, 1.1) for x, z in ((-45, -59), (-77, 83), (-34, 209), (-57, 166), (-79, 207), (-34, 260), (3, -91), (6, -140), (8, -190), (12, -240), (20, -270), (66, 14))]
    given = set()  # spots where no tower fits
    for _ in range(140):  # the dimmest spot gets a tower of its own
        v = reach(out, [s[:2] for s in spots]) / [s[2] for s in spots]; i = min((i for i in range(len(spots)) if i not in given), key=lambda i: v[i])
        if v[i] > .5: break
        x, z = spots[i][:2]; a = rnd.random() * 6.28
        if not any(tower(x + 24 * math.cos(a + k), z + 24 * math.sin(a + k), (x, z), 12) for k in np.arange(0, 6.28, .8)): given.add(i)
    v = reach(out, [s[:2] for s in spots]); print('towers', len(out), 'light on the line of play: least', v.min().round(2), 'median', np.median(v).round(2), 'dim spots', [(round(s[0]), round(s[1])) for s, q in zip(spots, v) if q < .45][:12])
    felled = [[float(t[0]), float(t[1])] for t in trees if min(math.hypot(t[0] - o[0], t[1] - o[1]) for o in out) < 2.3]
    (Path(__file__).with_name('shadow-creek-lights.json')).write_text(json.dumps(dict(towers=[POWER, SPILL], lights=out, felled=felled), separators=(',', ':')) + '\n')

def city():
    """The lights of Las Vegas out to the south and west, as [x, z, height, colour]: street lamps along the valley's mile grid, more at random between, and the
    tall hotels of the Strip and downtown. Streets, hotels and densities are only roughly where they are; the land's height is the game's own horizon."""
    import base64
    d = course; raw = base64.b64decode((ROOT / 'public/assets/shadow-creek.b64.txt').read_text()); h = d['horizon']; n = d['grid']['nx'] * d['grid']['nz']
    far = np.frombuffer(raw, '<i2', h['rings'] * h['spokes'], n * 2).reshape(h['rings'], h['spokes']) * h['scale']; out = []
    def land(x, z):
        dx, dz = x - h['x'], z - h['z']; i = np.clip(math.log(math.hypot(dx, dz) / h['r0']) / math.log(h['r1'] / h['r0']) * (h['rings'] - 1), 0, h['rings'] - 1); a = (math.atan2(dx, -dz) / (2 * math.pi) * h['spokes']) % h['spokes']
        return float(survey.nd.map_coordinates(far, [[i], [a]], order=1, mode='wrap')[0])
    def lamp(x, z, up, colour): out.append([round(x), round(z), round(land(x, z) + up, 1), colour])
    inside = lambda x, z: -15500 < x < 8500 and (1300 if x > -2500 else -2500) < z < 24000 and math.hypot(x, z) > 1500 and land(x, z) < 420
    near = lambda x, z: rnd.random() < min(1, (5200 / math.hypot(x, z)) ** .7)
    for _ in range(9000):
        if len(out) > 1500: break
        if rnd.random() < .6:  # along an arterial, a mile or half a mile apart
            road = rnd.randint(-20, 30) * 804.7 + 150; x, z = (road + rnd.gauss(0, 9), rnd.uniform(-2500, 24000)) if rnd.random() < .5 else (rnd.uniform(-15500, 8500), road + rnd.gauss(0, 9))
        else: x, z = rnd.uniform(-15500, 8500), rnd.uniform(-2500, 24000)
        if inside(x, z) and near(x, z): lamp(x, z, rnd.uniform(6, 12), 0 if rnd.random() < .78 else 1)
    for k in range(190):  # the Strip, from the Stratosphere's place south to Mandalay Bay, and downtown
        t = rnd.random(); x, z = (-4450 - 1950 * t + rnd.gauss(0, 260), 12300 + 6200 * t) if k > 40 else (-3470 + rnd.gauss(0, 260), 9750 + rnd.gauss(0, 220)); lamp(x, z, rnd.uniform(10, 165), rnd.choice((1, 1, 2, 3, 0)))
    for up in range(20, 350, 22): lamp(-4415, 12260, up, 1 if up < 300 else 3)
    (ROOT / 'src/courses/planting/shadow-creek-city.json').write_text(json.dumps(out, separators=(',', ':')) + '\n'); print('city lights', len(out))

if __name__ == '__main__': planting(); lights(); city()
