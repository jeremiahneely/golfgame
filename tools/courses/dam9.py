"""The Dam 9 at Arroyo del Oso, Albuquerque. The smallest complete example of a course config."""

COURSE = dict(
    name='Dam 9', place='Arroyo del Oso, Albuquerque',
    blurb='Nine holes round a dry arroyo and four ponds, under the Sandias.',
    order=1, opening=6, epsg=26913,                                                # UTM zone 13N, metres
    origin=(357402.0, 3890064.0), toward=(357255.0, 3890054.0),  # back tee and green of the 6th, the first hole built
    extent=(-540, 220, -660, 290),                                                # north to the far end of the driving range
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y390_NM_MRCOG_2018_C20',
         '1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y389_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    sentinel='13/S/CU', aerial='NM_Alameda_20230714',
    lots=True, look=dict(stars=4),
    # The practice ground by the clubhouse, traced from the 2023 aerial photograph.
    add=dict(
        tee=[[(-356.2, -425.4), (-360.9, -422.5), (-361.9, -419.2), (-359, -402), (-354.3, -384.5), (-351.2, -378.9), (-336.7, -365.5), (-326, -358.8), (-311.1, -353.3), (-261.3, -342),
              (-253.9, -346.3), (-249.2, -359), (-250.7, -367), (-274.4, -373.9), (-308.1, -389.2), (-346.6, -415.6)]],
        fairway=[[(-227.6, -425.4), (-169.1, -564.8), (-166.2, -576.4), (-167.5, -586.9), (-174.7, -598.6), (-229.9, -628.9), (-239.1, -630.5), (-248.1, -629.3), (-260.3, -624), (-271.5, -617.2),
                  (-283.9, -607.5), (-293.4, -596.9), (-313.8, -559.4), (-321.2, -550.1), (-328.1, -538.6), (-332.7, -526.8), (-335.9, -515.7), (-338.4, -493.6), (-350.7, -456.4), (-351.4, -444.8),
                  (-347.9, -426.1), (-329.2, -408.4), (-292.4, -387.9), (-263.7, -377.3), (-253.3, -376.4), (-244.4, -382.2)]],
        green=[[(-433, -418), (-430, -424.5), (-420, -426.5), (-409, -425), (-405, -419), (-405, -410), (-409, -403.5), (-418, -401.5), (-428, -403), (-432.5, -409)],
               [(-302, -329), (-298, -337), (-289, -340.5), (-279, -338), (-271.5, -330), (-269, -321.5), (-273, -315), (-283, -312.5), (-294, -315), (-300.5, -321)]]),
    practice=dict(range=dict(tee=(-303, -374), toward=(-243, -615), width=70, flags=[(75, -14), (100, 12), (150, -20), (200, 14), (250, -6)]), putting=[(-418, -414)], chipping=[(-285, -326)]),
    drop=dict(building=[(-240, -274)]),                        # mapped on the dam's bare concrete spillway
    # Crowns on the 1st tee are kept this far (metres) off the line of the opening drive.
    clear={1: 4.5},
)

# Hole numbers repeat on the 18-hole course next door, so each feature is picked out by where it lies.
# Pars, stroke indexes and card yardages (back, middle, front) are from the club's scorecard as listed by GolfPass.
HOLES = [
    dict(par=4, index=7, card=(388, 367, 340), green=(136, -268), tees=((-197, -278), (-190, -275), (-183, -273)), line=((-40, -238), (25, -216))),
    dict(par=4, index=5, card=(388, 330, 250), green=(84, 70), tees=((123, -212), (118, -198), (84, -145)), line=((72, -70), (58, -15))),
    dict(par=5, index=1, card=(548, 516, 450), green=(-402, 220), tees=((50, 91), (24, 76), (-35, 66)), line=((-130, 85), (-200, 120), (-300, 195))),
    dict(par=3, index=8, card=(175, 150, 125), green=(-276, 86), tees=((-403, 184), (-382, 173), (-361, 157)), line=[]),
    dict(par=4, index=6, card=(381, 333, 300), green=(-12, 29), tees=((-317, 58), (-286, 42), (-250, 38)), line=((-180, -5), (-120, -35), (-80, -2))),
    dict(par=3, index=9, card=(183, 150, 100), green=(0, -147), tees=((0, -1), (-4, -27), (5, -68)), line=[]),
    dict(par=4, index=3, card=(420, 396, 355), green=(-341, -265), tees=((-38, -168), (-59, -146), (-103, -136)), line=((-170, -130), (-250, -132), (-320, -235))),
    dict(par=4, index=4, card=(402, 385, 361), green=(-377, 117), tees=((-370, -245), (-364, -223), (-358, -204)), line=((-340, -60), (-342, 0), (-360, 60))),
    dict(par=5, index=2, card=(513, 490, 441), green=(-401, -253), tees=((-423, 183), (-419, 158), (-412, 127)), line=((-455, 30), (-447, -80), (-425, -190))),
]
