"""Carroll National Golf Club (Carroll Country Club until 2024), Carroll, Iowa: founded 1922, par 71.

The map has the greens, fairways, tees, bunkers and ponds, but no hole numbers. The club's site gives each hole's par and describes it
(dogleg, water, bunkers, out of bounds, uphill or down); with the card's yardages those descriptions pick out one route through the map,
and every hole but the 9th's back tee measures within a few yards of the card. It is a deduction, not a course map.
Blue yardages and stroke indexes are as listed by 18Birdies and total the club's own 6,305; white, gold and red are GolfLink's.
The club's description of 6 as nearly a copy of 5 and of 14's water and bunkers agree with the route.

Frame: metres from UTM 15N (348759, 4658000), north up, so x is east and z is south.
"""

# A driving range is listed but not mapped: the mown strip along the north fence, ending in a green no hole uses, is taken to be it.
RANGE_TEE = [(146.0, -485.0), (154.0, -485.0), (154.0, -467.0), (146.0, -467.0)]

PADS = [[(52.3, 335.6), (59.3, 335.6), (59.3, 342.6), (52.3, 342.6)], [(250.9, -150.6), (257.9, -150.6), (257.9, -143.6), (250.9, -143.6)], [(258.8, -158.2), (265.8, -158.2), (265.8, -151.2), (258.8, -151.2)], [(141.5, -362.0), (148.5, -362.0), (148.5, -355.0), (141.5, -355.0)], [(152.1, -344.9), (159.1, -344.9), (159.1, -337.9), (152.1, -337.9)], [(195.2, 297.9), (202.2, 297.9), (202.2, 304.9), (195.2, 304.9)], [(194.7, 286.0), (201.7, 286.0), (201.7, 293.0), (194.7, 293.0)], [(212.3, -140.4), (219.3, -140.4), (219.3, -133.4), (212.3, -133.4)], [(213.5, -150.4), (220.5, -150.4), (220.5, -143.4), (213.5, -143.4)]]

COURSE = dict(
    name='Carroll National', place='Carroll, Iowa',
    blurb='A 1922 parkland course among old trees on the edge of the cornfields, with ponds waiting at the 2nd and 14th.',
    order=2, opening=14, epsg=26915, origin=(348759.0, 4658000.0), toward=(348759.0, 4658100.0),
    extent=(-450, 440, -525, 525), cell=1.25,
    dem=['1m/Projects/IA_NorthCentral_2020_D20/TIFF/USGS_1M_15_x34y466_IA_NorthCentral_2020_D20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/IA_NorthCentral_2_2020/'],
    min_tree=3, max_tree=28, felled=[(337.0, -390.0), (15.5, -155.5), (15.0, -164.5), (17.0, -168.5)], lone_echoes=1.2, lots=True, level_tees=True, clear_paths=True, stimp=10.5, windFrom=170, detail=150,
    species=[['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b']],
    look=dict(stars=4, region='prairie', flag='#d8262c', birds=True),
    teeNames=['Blue', 'White', 'Gold', 'Red'],
    # The club's photographs from these tees look out on open ground.
    clear={4: 9, 6: 8, 8: 8, 10: 9, 14: 9, 15: 8, 17: 8},
    drop=dict(fairway=[(370.0, -368.0)]),  # mapped on the clubhouse
    # The clubhouse by the car park. Its colours are a guess.
    paint={(373, -392): dict(kind='clubhouse', wall='#b8a58c', roofColour='#4c4642', trim='#efeae0'), (367, -369): dict(kind='clubhouse', wall='#b8a58c', roofColour='#4c4642', trim='#efeae0')},
    add=dict(tee=[RANGE_TEE, *PADS], fairway=[[(140.0, -484.0), (45.0, -489.0), (45.0, -472.0), (140.0, -468.0)]]),
    practice=dict(range=dict(tee=(150.0, -476.0), toward=(40.0, -481.0), width=14, flags=[(50, -3), (80, 4), (118, 0)], greens=[(41.1, -480.7)]),
                  putting=[(341.2, -432.4)], chipping=[(341.2, -432.4)]),
    credits='Elevation and trees: USGS 3DEP lidar (2020). Card: 18Birdies and GolfLink. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

HOLES = [
    dict(par=4, index=9, card=(398, 379, 330, 318), green=(259.5, -80.2), tees=((338.0, -387.4), (342.1, -368.2), (357.6, -328.6), (374.3, -315.6)), line=((364, -244), (351, -134)), exact=True),
    dict(par=5, index=1, card=(445, 438, 367, 357), green=(289.0, 358.8), tees=((224.0, -42.9), (222.0, -35.9), (241.1, 29.6), (244.1, 35.6)), line=((249, 91), (272, 241)), exact=True),
    dict(par=5, index=11, card=(533, 500, 409, 389), green=(-303.8, 331.7), tees=((173.3, 390.0), (144.3, 381.0), (41.5, 354.5), (55.8, 339.1)), line=((54, 341), (-91, 329)), exact=True),
    dict(par=3, index=15, card=(141, 131, 120, 113), green=(-363.3, 410.8), tees=((-384.2, 283.6), (-342.4, 292.8), (-381.2, 302.6), (-384.2, 309.6)), line=[], exact=True),
    dict(par=4, index=3, card=(407, 377, 312, 304), green=(-20.8, 447.9), tees=((-390.3, 457.9), (-365.3, 450.9), (-304.4, 443.6), (-297.4, 438.6)), line=((-141, 431),), exact=True),
    dict(par=4, index=5, card=(409, 374, 317, 303), green=(329.7, 460.5), tees=((-42.5, 487.7), (-10.9, 484.1), (40.0, 467.6), (53.0, 468.6)), line=((189, 459),), exact=True),
    dict(par=5, index=13, card=(519, 501, 428, 422), green=(366.1, 5.4), tees=((379.3, 469.1), (377.3, 461.1), (382.9, 385.4), (378.9, 386.4)), line=((355, 321), (353, 141)), exact=True),
    dict(par=3, index=17, card=(144, 128, 111, 83), green=(268.3, -18.3), tees=((385.4, -78.6), (380.1, -52.9), (365.2, -48.5), (341.2, -39.5)), line=[], exact=True),
    dict(par=4, index=7, card=(363, 356, 295, 283), green=(304.4, -404.7), tees=((228.0, -122.2), (228.0, -122.2), (254.4, -147.1), (262.3, -154.7)), line=((303, -176), (312, -262)), exact=True),
    dict(par=3, index=6, card=(178, 158, 134, 126), green=(146.3, -416.2), tees=((296.2, -479.5), (280.2, -470.5), (254.3, -474.3), (246.3, -473.3)), line=[], exact=True),
    dict(par=4, index=8, card=(380, 371, 271, 249), green=(171.8, -116.7), tees=((89.9, -441.6), (95.9, -435.6), (145.0, -358.5), (155.6, -341.4)), line=((154, -344), (179, -249)), exact=True),
    dict(par=4, index=14, card=(361, 352, 294, 284), green=(60.4, -429.3), tees=((132.2, -112.4), (131.2, -115.4), (106.3, -165.7), (106.3, -173.7)), line=((103, -259),), exact=True),
    dict(par=4, index=16, card=(300, 289, 279, 272), green=(46.8, -181.8), tees=((30.8, -450.9), (35.8, -445.9), (35.8, -436.9), (35.8, -430.9)), line=((43, -309),), exact=True),
    dict(par=5, index=2, card=(584, 530, 449, 437), green=(145.3, 324.8), tees=((19.6, -158.4), (38.2, -112.6), (20.1, -29.1), (26.1, -24.1)), line=((34, 61), (41, 211), (77, 291)), exact=True),
    dict(par=3, index=10, card=(197, 160, 108, 95), green=(194.5, 202.7), tees=((207.3, 372.0), (200.3, 349.0), (198.7, 301.4), (198.2, 289.5)), line=[], exact=True),
    dict(par=4, index=12, card=(424, 335, 279, 273), green=(85.3, -87.1), tees=((211.8, 287.5), (136.4, 202.5), (159.5, 155.4), (156.5, 149.4)), line=((159, 141), (131, 16)), exact=True),
    dict(par=3, index=18, card=(154, 132, 120, 111), green=(183.8, -32.4), tees=((84.9, -130.7), (99.3, -118.6), (105.3, -108.6), (111.3, -103.6)), line=[], exact=True),
    dict(par=4, index=4, card=(368, 353, 316, 305), green=(251.0, -423.7), tees=((207.9, -95.2), (205.9, -104.2), (215.8, -136.9), (217.0, -146.9)), line=[], exact=True),
]
