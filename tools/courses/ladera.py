"""Ladera Golf Course, Albuquerque: the city's 18 on the west mesa, by Dick Phelps, 1980.

The map has the greens, fairways and most tees, but no hole numbers. The order here was worked out from the card: played this way,
the mapped tees of all eighteen holes lie at their card yardages. Tees the map lacks are placed by yardage, in ladera-outlines.json.
Pars, men's stroke indexes and yardages (blue, white, red) are as listed by Greenskeeper.org; blue and white total what the city gives.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ladera_ground as ground

COURSE = dict(
    ground.SHARED, name='Ladera',
    blurb='The city\'s long 18 on the west mesa: wide green corridors through pale desert, and four ponds by the clubhouse.',
    order=2, opening=16, extent=(-450, 570, -810, 735), cell=1.5, teeNames=['Blue', 'White', 'Red'],
    # The Executive Nine lies inside the loop, so it is here to look at too.
    add={**ground.ADD, 'tee': ground.ADD['tee'] + [ground.pad(*p) for p in ground.TRACED['pads18']]},
)

HOLES = [
    dict(par=4, index=9, card=(402, 375, 335), green=(437.6, 261.9), tees=((429, -94.4), (426.7, -76.7), (418.9, -34.6)), line=((407, 120),), exact=True),
    dict(par=5, index=17, card=(563, 520, 455), green=(50, 557.7), tees=((469, 294.7), (428.5, 304.7), (354.5, 314.1)), line=((290, 350), (150, 415), (80, 490)), exact=True),
    dict(par=4, index=13, card=(381, 367, 350), green=(-274.7, 569.2), tees=((54.9, 628.8), (44.7, 625.2), (30.3, 619.2)), line=((-75, 575), (-160, 548)), exact=True),
    dict(par=4, index=5, card=(400, 372, 361), green=(-133.1, 181.7), tees=((-267.2, 519.9), (-256.7, 505.5), (-248.7, 490.8)), line=((-200, 400),), exact=True),
    dict(par=3, index=11, card=(175, 150, 129), green=(-116.7, 40.3), tees=((-101.9, 201.5), (-95.1, 176.8), (-105, 157.7)), line=[], exact=True),
    dict(par=5, index=15, card=(535, 509, 495), green=(-48.3, -512.9), tees=((-104.2, -28), (-96.1, -46), (-117.9, -61.2)), line=((-75, -180), (-52, -350)), exact=True),
    dict(par=4, index=1, card=(441, 415, 364), green=(308.8, -740), tees=((-30.7, -603.1), (-21.7, -616.3), (6.6, -650.5)), line=((60, -712), (150, -742)), exact=True),
    dict(par=3, index=7, card=(184, 150, 140), green=(265.3, -601.1), tees=((357.3, -739.1), (342.7, -714.3), (337.5, -706.7)), line=[], exact=True),
    dict(par=4, index=3, card=(402, 380, 320), green=(338, -251.2), tees=((313.1, -588.7), (310.5, -574.4), (298.6, -520.8)), line=((266, -375),), exact=True),
    dict(par=4, index=14, card=(403, 380, 362), green=(504.5, 277), tees=((467, -85.2), (467.6, -68.5), (469.4, -52.1)), line=[], exact=True),
    dict(par=5, index=16, card=(575, 535, 500), green=(100.3, 612.8), tees=((531.2, 318.1), (506.5, 342.3), (475.1, 359.7)), line=((300, 500),), exact=True),
    dict(par=4, index=6, card=(430, 420, 340), green=(-332.7, 649.3), tees=((58, 660.9), (51.2, 662.1), (-21.9, 659.2)), line=((-130, 655),), exact=True),
    dict(par=3, index=8, card=(219, 185, 160), green=(-312.8, 457.5), tees=((-393.3, 640.8), (-380.8, 612.4), (-371.6, 591.4)), line=[], exact=True),
    dict(par=4, index=2, card=(451, 430, 390), green=(-179.4, 38.7), tees=((-343.3, 412.9), (-332.5, 397), (-288.5, 374.4)), line=((-260, 290),), exact=True),
    dict(par=4, index=10, card=(407, 387, 365), green=(198.7, -184.4), tees=((-131.6, -23.5), (-115.1, -32), (-99.8, -45.1)), line=((40, -140),), exact=True),
    dict(par=3, index=18, card=(174, 138, 110), green=(88.6, -260.8), tees=((240.5, -207.5), (207.9, -219.6), (186.9, -231.9)), line=[], exact=True),
    dict(par=5, index=12, card=(535, 500, 445), green=(204.8, -648.9), tees=((1.9, -227.3), (17.2, -255.5), (43.4, -311.7)), line=((85, -380), (118, -585)), exact=True),
    dict(par=4, index=4, card=(430, 405, 345), green=(259.7, -232.9), tees=((208.1, -603.7), (199.1, -577.9), (194.5, -523.3)), line=((180, -350),), exact=True),
]
