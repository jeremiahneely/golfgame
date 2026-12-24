"""The short course at Los Altos: nine holes, par 29, 1,180 yards, between the 12th, 13th, 17th and 18th of the big course.

The map has eight of its greens. Tees stand on level pads in the 2018 lidar, slid to the card's distance, and the order
is the one that fits those distances with every tee beside the last green. No published hole map was reached, so it is worked out, not confirmed.
"""
import importlib.util
from pathlib import Path

_s = importlib.util.spec_from_file_location('los_altos_common', Path(__file__).with_name('los_altos_common.py'))
L = importlib.util.module_from_spec(_s); _s.loader.exec_module(L)
at, along, oval, strip = L.at, L.along, L.oval, L.strip

# Par, stroke index and yards as listed by GolfPass; then the tee's direction and the green, as pixels of the photograph.
CARD = [(3, 1, 120, (2125, 785), (1941, 870)), (3, 8, 83, (2045, 895), (1959, 1026)), (4, 4, 235, (1945, 1093), (1521, 1144)),
        (4, 7, 193, (1522, 1086), (1864, 1005)), (3, 3, 102, (1900, 938), (1816, 775)), (3, 5, 125, (1838, 718), (1623, 636)),
        (3, 9, 70, (1590, 588), (1675, 495)), (3, 2, 135, (1720, 470), (1850, 676)), (3, 6, 117, (1825, 715), (2031, 732))]

HOLES, tees = [], list(L.PRACTICE_ADD['tee'])
for par, index, yards, tee, green in CARD:
    tee, green = at(*tee), at(*green)
    spot = along(tee, green, yards, reach=12)
    tees.append(strip((spot[0] - (green[0] - spot[0]) * 3.5 / (yards * .9144), spot[1] - (green[1] - spot[1]) * 3.5 / (yards * .9144)),
                      (spot[0] + (green[0] - spot[0]) * 3.5 / (yards * .9144), spot[1] + (green[1] - spot[1]) * 3.5 / (yards * .9144)), 7))
    HOLES.append(dict(par=par, index=index, card=(yards,), green=green, tees=(spot,), line=[], exact=True))

COURSE = dict({**L.FRAME, 'look': dict(L.FRAME['look'], stars=2)}, name='Los Altos Short Course', order=2.65, opening=3, extent=(-200, 420, -285, 265),
              blurb='Nine short holes in the middle of Los Altos: wedges and short irons, with two longer par fours.',
              teeNames=['White'], clear={n: 3 for n in range(1, 10)}, practice=L.PRACTICE, paint=L.CLUBHOUSE,
              add=dict(tee=tees, green=[*L.PRACTICE_ADD['green'], oval(at(1675, 495), 7, 6)], fairway=[*L.PRACTICE_ADD['fairway'], L.mown([at(1610, 1066), at(1864, 1005)], 9)]))
