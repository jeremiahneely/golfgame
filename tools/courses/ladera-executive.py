"""Ladera's Executive Nine, Albuquerque: a par 31 inside the loop of the 18, by Dick Phelps, 1980.

No map of it was found, so it is traced: see ladera_ground.py. Played in the order of the tracks between its holes, the traced tees
and greens lie within about 13 yards of the card on every hole, which is the evidence for the numbering.
Pars, men's stroke indexes and yardages (white, red) are as listed by GolfPass; the totals match the city's.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ladera_ground as ground

COURSE = dict(
    ground.SHARED, name='Ladera Executive',
    blurb='A quick nine inside the big course: six par threes, two short par fours and one par five.',
    order=2, opening=9, extent=(-230, 480, -300, 570), teeNames=['White', 'Red'], add=ground.ADD,
    look=dict(ground.SHARED['look'], softEdge=True),
)

HOLES = [
    dict(par=4, index=5, card=(350, 332), green=(101.5, 175.5), tees=((257.6, -100.9), (250.9, -79.4)), line=((160, 25),), exact=True),
    dict(par=3, index=9, card=(138, 111), green=(252.4, 220.2), tees=((127, 205), (152, 207)), line=[], exact=True),
    dict(par=5, index=7, card=(450, 405), green=(-18.1, 507.8), tees=((293.4, 263.5), (261.2, 276)), line=((210, 290), (105, 352), (28, 440)), exact=True),
    dict(par=3, index=3, card=(120, 103), green=(-146.8, 468.9), tees=((-53, 513), (-53.2, 496)), line=[], exact=True),
    dict(par=3, index=6, card=(142, 125), green=(-21.5, 375.6), tees=((-138, 430), (-128, 419)), line=[], exact=True),
    dict(par=3, index=8, card=(148, 128), green=(94.5, 245.9), tees=((-11.1, 335.7), (13.1, 329.1)), line=[], exact=True),
    dict(par=3, index=1, card=(188, 175), green=(-44.6, 288.7), tees=((69.4, 159.5), (59.1, 170)), line=[], exact=True),
    dict(par=4, index=4, card=(342, 321), green=(99.3, -22), tees=((-45.8, 236.2), (-26.4, 218.4)), line=((-20, 185), (-10, 95), (33, 18)), exact=True),
    dict(par=3, index=2, card=(175, 152), green=(222.1, -121.2), tees=((71.4, -68.1), (87.4, -75.9)), line=[], exact=True),
]
