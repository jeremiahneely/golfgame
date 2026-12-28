"""Los Altos, Albuquerque's city course beside Interstate 40: 18 holes, par 71. The short course is los-altos-short.py.

The map has most greens, bunkers and some fairways but no holes. Each tee was found as a level pad in the 2018 lidar, and
the holes were put in order so that each one matches the card's length and the next tee is beside the last green.
No published hole map was reached, so the order is worked out, not confirmed.
"""
import importlib.util
import json
from pathlib import Path

_s = importlib.util.spec_from_file_location('los_altos_common', Path(__file__).with_name('los_altos_common.py'))
L = importlib.util.module_from_spec(_s); _s.loader.exec_module(L)
at, along, oval, strip = L.at, L.along, L.oval, L.strip

# Pars, men's stroke indexes and yardages (blue, white, red) as listed by golfingrecord and greenskeeper.org; the white total
# and par are the city's own 6,180 and 71. Older lists play the 14th as a par 5, so its blue and red are estimates.
CARD = [(4, 7, 377, 377, 367), (4, 13, 302, 302, 282), (5, 5, 509, 509, 489), (3, 17, 145, 145, 135), (4, 9, 361, 361, 341),
        (4, 11, 348, 348, 328), (3, 15, 149, 149, 139), (5, 1, 525, 525, 505), (4, 3, 359, 359, 339), (4, 12, 377, 367, 357),
        (4, 8, 369, 359, 339), (4, 6, 444, 434, 414), (3, 18, 237, 227, 215), (4, 4, 430, 430, 400), (3, 16, 174, 165, 155),
        (5, 2, 500, 485, 465), (4, 14, 310, 300, 285), (4, 10, 373, 338, 318)]
# Tee pad, corners and green of each hole, as pixels of the photograph.
ROUTE = [
    ((2468, 770), [(2750, 965)], (2961, 1204)),
    ((3050, 1150), [(3175, 1390)], (3295, 1627)),
    ((3205, 1672), [(2770, 1658)], (2325, 1620)),
    ((2290, 1692), [], (2025, 1650)),
    ((1910, 1682), [(1590, 1612)], (1265, 1645)),
    ((1120, 1640), [(1380, 1455)], (1650, 1315)),
    ((1635, 1427), [], (1875, 1570)),
    ((2015, 1560), [(2400, 1455), (2730, 1467)], (2960, 1480)),
    ((2915, 1330), [(2640, 1090)], (2438, 884)),
    ((2155, 815), [(2085, 1110)], (1870, 1385)),
    ((1735, 1215), [(1420, 1265)], (1115, 1405)),
    ((1105, 1288), [(1420, 1045)], (1740, 845)),
    ((1615, 752), [], (1220, 855)),
    ((1090, 782), [(700, 672)], (315, 720)),
    ((205, 695), [], (255, 345)),
    ((278, 200), [(510, 385), (760, 495)], (1048, 595)),
    ((1085, 688), [(1350, 565)], (1587, 432)),
    ((1665, 372), [(1900, 522)], (2209, 714)),
]

COURSE = dict(L.FRAME, name='Los Altos', order=2.6, opening=16, extent=(-830, 790, -440, 400), cell=1.25,
              blurb='Albuquerque\'s busy city course by the interstate: wide fairways between bare desert and old trees.',
              teeNames=['Blue', 'White', 'Red'], clear={n: 3 for n in range(1, 19)}, practice=L.PRACTICE, paint=L.CLUBHOUSE,)

HOLES, tees = [], list(L.PRACTICE_ADD['tee'])
for (par, index, *card), (pad, corners, green) in zip(CARD, ROUTE):
    pad, corners, green = at(*pad), [at(*c) for c in corners], at(*green)
    line = [*corners, green]
    rest = sum(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** .5 for a, b in zip(line, line[1:]))
    spots = [along(pad, line[0], yards - rest / .9144, reach=40) for yards in card]
    ends = sorted(spots, key=lambda t: (t[0] - line[0][0]) ** 2 + (t[1] - line[0][1]) ** 2)
    d = ((ends[-1][0] - line[0][0]) ** 2 + (ends[-1][1] - line[0][1]) ** 2) ** .5
    u = ((ends[-1][0] - line[0][0]) / d, (ends[-1][1] - line[0][1]) / d)
    tees.append(strip((ends[0][0] - u[0] * 4, ends[0][1] - u[1] * 4), (ends[-1][0] + u[0] * 4, ends[-1][1] + u[1] * 4), 9))
    HOLES.append(dict(par=par, index=index, card=tuple(card), green=green, tees=tuple(spots), line=corners, exact=True))

# Hole 8's original straight synthetic fairway ran across the left cart path.
# The terrain painter masks paths under fairway, which broke the visible path.
# Use the USDA NAIP traced fairway and pavement, including the short connecting spur.
# The other sections of this one long mapped cart-path loop are kept unchanged.
H8 = json.loads(Path(__file__).with_name('los-altos-hole8-path.json').read_text())
COURSE['drop'] = dict(path=[tuple(H8['drop'])])
COURSE['paths'] = H8['paths']
# Sparse rectangles previously rounded outward into the path. Keep straight edges densely sampled.
tees[8] = H8['tee']
COURSE['credits'] = L.FRAME['credits'] + ' Hole 8 cart path and fairway traced from USDA NAIP aerial imagery.'

# The map draws the fairways of the other holes; these follow the mown strips in the photograph.
extra = [H8['range_fairway']]
for number in (3, 6, 8, 10, 11, 12, 17, 18):
    if number == 8:
        extra.append(H8['fairway'])
        continue
    h = HOLES[number - 1]; pad = h['tees'][1]; run = [*h['line'], h['green']]
    k = min(.6, 100 / ((run[0][0] - pad[0]) ** 2 + (run[0][1] - pad[1]) ** 2) ** .5)
    extra.append(L.mown([(pad[0] + (run[0][0] - pad[0]) * k, pad[1] + (run[0][1] - pad[1]) * k), *run], {18: 13}.get(number, 15)))

COURSE['add'] = dict(tee=tees, green=L.PRACTICE_ADD['green'], fairway=extra)
