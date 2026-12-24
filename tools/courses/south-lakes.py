"""South Lakes Golf Course, Jenks, Oklahoma: the Tulsa County course by Randy Heckenkemper, 1989, south of the Jones Riverside airport.

The map has the greens, fairways, tees, bunkers and ponds, but no hole numbers and not every green. No course map was found, so the order here
was worked out from the card: the four short greens are the par 3s, each green leads on to the next tees, and played this way every hole
measures close to its card. The 1st, 18th, 9th and 10th start and finish by the clubhouse. It is a deduction, not a map.
Greens missing from the map are traced from the USGS lidar (2016-17) ground picture.
Pars, men's stroke indexes and yardages (blue, gold, red) are as listed by TheGrint; GolfLink and GolfPass give the same yardages.

Frame: metres from UTM 15N (230650, 3991200), north up, so x is east and z is south.
"""

# Greens the map lacks: the 16th, 11th and 18th. The practice green lies by the clubhouse.
GREEN18 = [(-247.6, -363.3), (-250.8, -360.1), (-255.6, -358.8), (-261.1, -359.6), (-266.2, -362.3), (-269.9, -366.5), (-271.4, -371.3), (-270.4, -375.7), (-267.2, -378.9), (-262.4, -380.2), (-256.9, -379.4), (-251.8, -376.7), (-248.1, -372.5), (-246.6, -367.7)]
GREEN11 = [(390.0, -369.0), (388.6, -363.4), (384.7, -358.8), (379.1, -356.3), (372.9, -356.3), (367.3, -358.8), (363.4, -363.4), (362.0, -369.0), (363.4, -374.6), (367.3, -379.2), (372.9, -381.7), (379.1, -381.7), (384.7, -379.2), (388.6, -374.6)]
GREEN16 = [(336.4, -220.2), (333.8, -216.0), (329.2, -213.4), (323.6, -212.9), (318.1, -214.6), (313.7, -218.2), (311.4, -222.9), (311.6, -227.8), (314.2, -232.0), (318.8, -234.6), (324.4, -235.1), (329.9, -233.4), (334.3, -229.8), (336.6, -225.1)]
PUTTING_GREEN = [(-309.6, -344.6), (-298.4, -341.2), (-294.5, -327.8), (-299.5, -307.5), (-310.8, -291.8), (-322.0, -286.1), (-327.0, -289.5), (-323.8, -316.5), (-319.3, -334.5)]
# The course lists a chipping area, but none shows in the survey or the photograph: this small green beyond the path is a guess.
CHIPPING_GREEN = [(-267.0, -291.0), (-268.2, -287.5), (-271.5, -284.9), (-276.0, -284.0), (-280.5, -284.9), (-283.8, -287.5), (-285.0, -291.0), (-283.8, -294.5), (-280.5, -297.1), (-276.0, -298.0), (-271.5, -297.1), (-268.2, -294.5)]
BUNKERS = [[(-228.1, -361.0), (-229.6, -361.3), (-231.4, -363.0), (-233.1, -365.8), (-234.4, -369.1), (-235.0, -372.3), (-234.8, -374.7), (-233.9, -376.0), (-232.4, -375.7), (-230.6, -374.0), (-228.9, -371.2), (-227.6, -367.9), (-227.0, -364.7), (-227.2, -362.3)], [(307.6, -200.0), (306.2, -200.7), (305.0, -202.9), (304.2, -206.0), (304.0, -209.6), (304.3, -212.8), (305.2, -215.1), (306.4, -216.0), (307.8, -215.3), (309.0, -213.1), (309.8, -210.0), (310.0, -206.4), (309.7, -203.2), (308.8, -200.9)]]
POND = [(-288.3, -353.1), (-274.7, -354.2), (-251.9, -348.1), (-244.3, -335.4), (-236.7, -321.7), (-246.8, -317.7), (-262.0, -325.3), (-269.6, -335.4), (-286.3, -340.5)]  # the pond under the clubhouse
RANGE_TEE = [(-302.5, -264.5), (-269.6, -297.4), (-258.4, -286.3), (-291.4, -253.4)]
RANGE = [(-284.8, -251.9), (-249.3, -287.3), (-87.3, -132.9), (-117.7, -87.3)]
PADS = [[(-326.0, -264.0), (-319.4, -256.5), (-324.6, -251.8), (-331.2, -259.3)],
             [(-305.7, -238.7), (-299.1, -231.2), (-304.3, -226.5), (-310.9, -234.0)],
             [(-299.0, -142.9), (-299.0, -132.9), (-306.0, -132.9), (-306.0, -142.9)],
             [(-261.0, -410.6), (-251.9, -406.4), (-254.8, -400.0), (-263.9, -404.2)],
             [(-242.0, -406.7), (-233.2, -402.1), (-236.4, -395.9), (-245.2, -400.5)],
             [(-218.9, -400.8), (-210.3, -395.7), (-213.9, -389.6), (-222.5, -394.7)],
             [(392.0, -327.2), (390.3, -317.3), (383.4, -318.4), (385.1, -328.3)],
             [(389.6, -296.7), (387.7, -286.8), (380.8, -288.1), (382.7, -298.0)],
             [(376.0, -256.5), (374.9, -246.5), (368.0, -247.3), (369.1, -257.3)]]  # teeing grounds the map lacks

COURSE = dict(
    name='South Lakes', place='Jenks, Oklahoma',
    blurb='A flat, open county course laced with ponds, where the big Oklahoma sky and the wind are half the fight.',
    order=2, opening=8, epsg=26915, origin=(230650.0, 3991200.0), toward=(230650.0, 3991300.0),
    extent=(-440, 440, -470, 400), cell=1.25,
    dem=['1m/Projects/OK_Woodward_UTM15_B6_2016/TIFF/USGS_one_meter_x23y400_OK_Woodward_UTM15_B6_2016'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/USGS_LPC_OK_Woodward_UTM15_B6_2016_LAS_2019/'],
    min_tree=3, max_tree=22, lone_echoes=1.2, lots=True, level_tees=True, clear_paths=True, stimp=9.5, windFrom=180,
    species=[['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b']],
    look=dict(stars=3, region='woods', flag='#e8c51f', birds=True),
    teeNames=['Blue', 'Gold', 'Red'],
    # No branches over a tee or square in front of one.
    felled=[(-96.5, 244.5), (-294.5, -151.5), (-226.5, -397.5), (-64.5, -84.0), (-32.0, 367.5), (111.5, -96.0), (254.0, 178.5), (380.0, -297.5), (383.0, -330.0), (388.5, -332.0)],
    # The clubhouse by the car park: brick under grey roofs.
    paint={(-329, -351): dict(kind='clubhouse', wall='#a5755a', roofColour='#5a5856', trim='#ece6da'), (-338, -318): dict(kind='clubhouse', wall='#a5755a', roofColour='#5a5856', trim='#ece6da')},
    add=dict(tee=[RANGE_TEE, *PADS], fairway=[RANGE], green=[GREEN18, GREEN11, GREEN16, PUTTING_GREEN, CHIPPING_GREEN], bunker=BUNKERS, water=[POND]),
    practice=dict(range=dict(tee=(-281.2, -273.6), toward=(-105.0, -99.9), width=36, flags=[(75, -8), (100, 10), (150, -12), (200, 8), (240, -4)]),
                  putting=[(-312.5, -321.0)], chipping=[(-276.0, -291.0)]),
    credits='Elevation, trees and turf: USGS 3DEP lidar (2016-17). Card: TheGrint. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

HOLES = [
    dict(par=4, index=7, card=(391, 358, 325), green=(-76.6, -23.0), tees=((-325.3, -257.9), (-305.0, -232.6), (-291.2, -211.9)), line=((-226.5, -145.5),), exact=True),
    dict(par=3, index=17, card=(155, 136, 119), green=(35.3, -63.5), tees=((-91.2, -120.9), (-77.3, -112.7), (-72.1, -90.8)), line=[], exact=True),
    dict(par=4, index=3, card=(371, 337, 320), green=(-41.7, 180.1), tees=((119.3, -97.2), (112.2, -72.7), (102.6, -58.4)), line=((-9.0, 56.0),), exact=True),
    dict(par=4, index=15, card=(368, 341, 316), green=(-246.8, -55.4), tees=((-101.5, 231.2), (-102.5, 209.0), (-102.5, 181.1)), line=((-134.4, 100.1),), exact=True),
    dict(par=4, index=9, card=(385, 353, 305), green=(-169.8, 155.8), tees=((-302.5, -137.9), (-301.0, -107.5), (-304.9, -48.9)), line=((-300.0, 56.0),), exact=True),
    dict(par=3, index=11, card=(200, 173, 143), green=(-321.7, 195.8), tees=((-147.4, 212.9), (-164.6, 212.8), (-198.7, 207.4)), line=[], exact=True),
    dict(par=4, index=5, card=(359, 334, 313), green=(-56.9, 300.1), tees=((-390.5, 257.6), (-364.3, 266.7), (-335.4, 268.2)), line=((-196.2, 269.7),), exact=True),
    dict(par=4, index=1, card=(396, 367, 306), green=(-379.5, 332.0), tees=((-31.6, 358.3), (-47.8, 357.3), (-112.6, 348.2)), line=((-170.8, 330.5),), exact=True),
    dict(par=5, index=13, card=(539, 512, 460), green=(-362.3, -197.2), tees=((-399.7, 278.3), (-396.2, 255.5), (-382.0, 209.0)), line=((-375.9, 153.3),), exact=True),
    dict(par=4, index=14, card=(370, 348, 320), green=(30.2, -215.4), tees=((-257.9, -405.3), (-239.2, -401.3), (-216.4, -395.2)), line=((-145.5, -353.1),), exact=True),
    dict(par=4, index=4, card=(386, 367, 336), green=(375.6, -368.3), tees=((86.7, -185.5), (109.2, -193.6), (134.0, -200.2)), line=((234.3, -262.0),), exact=True),
    dict(par=5, index=6, card=(521, 485, 434), green=(351.8, 149.2), tees=((387.7, -322.8), (385.2, -292.4), (372.0, -251.9)), line=((363.4, -175.9),), exact=True),
    dict(par=3, index=18, card=(181, 126, 105), green=(93.5, 142.1), tees=((248.5, 182.1), (207.4, 172.5), (177.6, 163.4)), line=[], exact=True),
    dict(par=4, index=10, card=(357, 305, 281), green=(167.4, -91.8), tees=((6.4, 174.5), (19.2, 150.3), (40.3, 117.8)), line=((79.0, 49.0),), exact=True),
    dict(par=4, index=8, card=(331, 297, 269), green=(236.8, 122.9), tees=((257.1, -163.2), (249.5, -135.4), (244.4, -106.0)), line=((221.6, -54.4),), exact=True),
    dict(par=4, index=2, card=(428, 385, 358), green=(322.9, -223.0), tees=((288.5, 159.3), (295.0, 116.3), (295.0, 96.5)), line=((290.0, -44.0),), exact=True),
    dict(par=3, index=16, card=(181, 153, 132), green=(126.4, -140.5), tees=((272.3, -197.2), (248.5, -189.1), (229.2, -185.0)), line=[], exact=True),
    dict(par=5, index=12, card=(494, 462, 400), green=(-259.0, -369.3), tees=((87.4, -98.9), (62.1, -110.1), (24.1, -155.6)), line=((-41.7, -182.0), (-175.9, -287.3)), exact=True),
]
