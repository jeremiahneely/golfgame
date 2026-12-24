"""Cochiti Golf Club, Cochiti Lake, New Mexico: Robert Trent Jones Jr., 1981. Eighteen strips of grass in juniper desert.

The frame is turned so that x follows the long axis of the course, roughly east-southeast.

The map numbers no holes, so greens were matched to the scorecard by length, par and published descriptions.
It has the blue and white tees only. The gold tees were found as level grass pads in the lidar.
The turf edge is traced from the strength of the lidar echo, which is far brighter on watered grass than on desert;
the arroyos from the photograph in the 2023 USGS map; the clubhouse terraces from its roof heights in the lidar.
"""
import json
from pathlib import Path

TRACED = json.loads(Path(__file__).with_name('cochiti-outlines.json').read_text())  # turf, wash, waste


def species(x, z, height, radius, solid):
    """One-seed junipers nearly everywhere. The few tall trees stand beside the watered grass."""
    if height > 7.5: return 2 if solid > .55 else 3
    return 1 if height > 2 * radius * .95 else 0


COURSE = dict(
    name='Cochiti', place='Cochiti Lake, New Mexico',
    blurb='Ribbons of grass through juniper mesas and arroyos, by Robert Trent Jones Jr.',
    order=4, opening=10, epsg=26913,                                               # UTM zone 13N, metres
    origin=(377684.5, 3948040.0), toward=(377724.1, 3948131.8),
    extent=(-1205, 1195, -410, 405), cell=1.25,
    dem=['1m/Projects/NM_North_Central_FEMA_R6_Lidar_2016_D17/TIFF/USGS_1M_13_x37y394_NM_North_Central_FEMA_R6_Lidar_2016_D17',
         '1m/Projects/NM_North_Central_FEMA_R6_Lidar_2016_D17/TIFF/USGS_1M_13_x37y395_NM_North_Central_FEMA_R6_Lidar_2016_D17'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_NorthCentral_B2_2016/'],
    teeNames=['Gold', 'Blue', 'White'], stimp=9.5, min_tree=1.5,
    species=[['juniper-a', 'juniper-c'], ['juniper-b'], ['pine-a', 'pine-b'], ['elm-a', 'elm-b', 'cottonwood']], treeSets=['trees', 'trees-juniper'],
    look=dict(stars=4, region='desert', bareEdge=True, sand='#cdb893', reeds=False, farTrees=['juniper-a', 'juniper-b', 'juniper-c']),
    add=dict(
        turf=TRACED['turf'], wash=TRACED['wash'], waste=TRACED['waste'],
        green=[[(108, 191), (106, 197.5), (100, 202.5), (91, 204.5), (82, 203), (76, 198), (74, 191), (76, 184.5), (82, 180), (91, 178), (100, 179.5), (106, 184.5)]],  # practice green, from the 2023 photograph
        # Back tees, and a few forward ones, that the map lacks. The first is the teeing ground of the range.
        tee=[[(133, 167), (163, 164), (167, 185), (166, 205), (136, 207), (133, 188)],
             [(-14.8, 203.1), (-15.8, 205.8), (-18.5, 207.5), (-21.7, 207.5), (-24.4, 205.8), (-25.4, 203.1), (-24.4, 200.4), (-21.7, 198.7), (-18.5, 198.7), (-15.8, 200.4)],
             [(43.3, 225.4), (42.3, 228.1), (39.6, 229.8), (36.4, 229.8), (33.7, 228.1), (32.7, 225.4), (33.7, 222.7), (36.4, 221), (39.6, 221), (42.3, 222.7)],
             [(497.9, 360.3), (496.9, 363), (494.2, 364.7), (491, 364.7), (488.3, 363), (487.3, 360.3), (488.3, 357.6), (491, 355.9), (494.2, 355.9), (496.9, 357.6)],
             [(555.9, 101), (554.9, 103.7), (552.2, 105.4), (549, 105.4), (546.3, 103.7), (545.3, 101), (546.3, 98.3), (549, 96.6), (552.2, 96.6), (554.9, 98.3)],
             [(787.6, -163.4), (786.6, -160.7), (783.9, -159), (780.7, -159), (778, -160.7), (777, -163.4), (778, -166.1), (780.7, -167.8), (783.9, -167.8), (786.6, -166.1)],
             [(776.3, 69.1), (775.3, 71.8), (772.6, 73.5), (769.4, 73.5), (766.7, 71.8), (765.7, 69.1), (766.7, 66.4), (769.4, 64.7), (772.6, 64.7), (775.3, 66.4)],
             [(1040.4, -325.9), (1039.4, -323.2), (1036.7, -321.5), (1033.5, -321.5), (1030.8, -323.2), (1029.8, -325.9), (1030.8, -328.6), (1033.5, -330.3), (1036.7, -330.3), (1039.4, -328.6)],
             [(622.3, -164), (621.3, -161.3), (618.6, -159.6), (615.4, -159.6), (612.7, -161.3), (611.7, -164), (612.7, -166.7), (615.4, -168.4), (618.6, -168.4), (621.3, -166.7)],
             [(556.6, -165), (555.6, -162.3), (552.9, -160.6), (549.7, -160.6), (547, -162.3), (546, -165), (547, -167.7), (549.7, -169.4), (552.9, -169.4), (555.6, -167.7)],
             [(382.1, -57), (381.1, -54.3), (378.4, -52.6), (375.2, -52.6), (372.5, -54.3), (371.5, -57), (372.5, -59.7), (375.2, -61.4), (378.4, -61.4), (381.1, -59.7)],
             [(-37.7, 132.7), (-38.6, 135.1), (-41, 136.6), (-43.8, 136.6), (-46.2, 135.1), (-47.1, 132.7), (-46.2, 130.3), (-43.8, 128.8), (-41, 128.8), (-38.6, 130.3)],
             [(-266.7, -182.1), (-267.7, -179.4), (-270.4, -177.7), (-273.6, -177.7), (-276.3, -179.4), (-277.3, -182.1), (-276.3, -184.8), (-273.6, -186.5), (-270.4, -186.5), (-267.7, -184.8)],
             [(-1060.8, 24.5), (-1061.8, 27.2), (-1064.5, 28.9), (-1067.7, 28.9), (-1070.4, 27.2), (-1071.4, 24.5), (-1070.4, 21.8), (-1067.7, 20.1), (-1064.5, 20.1), (-1061.8, 21.8)],
             [(-556.7, -82), (-557.7, -79.3), (-560.4, -77.6), (-563.6, -77.6), (-566.3, -79.3), (-567.3, -82), (-566.3, -84.7), (-563.6, -86.4), (-560.4, -86.4), (-557.7, -84.7)],
             [(-752.6, -366.6), (-753.6, -363.9), (-756.3, -362.2), (-759.5, -362.2), (-762.2, -363.9), (-763.2, -366.6), (-762.2, -369.3), (-759.5, -371), (-756.3, -371), (-753.6, -369.3)],
             [(-714.3, -338.5), (-715.3, -335.8), (-718, -334.1), (-721.2, -334.1), (-723.9, -335.8), (-724.9, -338.5), (-723.9, -341.2), (-721.2, -342.9), (-718, -342.9), (-715.3, -341.2)],
             [(-604.8, -327), (-605.8, -324.3), (-608.5, -322.6), (-611.7, -322.6), (-614.4, -324.3), (-615.4, -327), (-614.4, -329.7), (-611.7, -331.4), (-608.5, -331.4), (-605.8, -329.7)],
             [(-53.7, -281.7), (-54.7, -279), (-57.4, -277.3), (-60.6, -277.3), (-63.3, -279), (-64.3, -281.7), (-63.3, -284.4), (-60.6, -286.1), (-57.4, -286.1), (-54.7, -284.4)],
             [(-52.2, -260.6), (-53.2, -257.9), (-55.9, -256.2), (-59.1, -256.2), (-61.8, -257.9), (-62.8, -260.6), (-61.8, -263.3), (-59.1, -265), (-55.9, -265), (-53.2, -263.3)]],
    ),
    # Range and practice green lie beside the car park. Chipping is from the lawn round the same green.
    practice=dict(range=dict(tee=(151, 186), toward=(440, 179), width=36, flags=[(75, -10), (100, 14), (150, -16), (200, 12), (250, -8), (300, 6)]), putting=[(91, 191)], chipping=[(91, 191)]),
    drop=dict(building=[(33.5, 121.7), (695.4, 130.1), (673.6, 176.3), (679.1, 163.2)]),
    # The clubhouse steps up in three pueblo terraces. The sheds are the maintenance yard by the 2nd.
    buildings=[
        dict(outline=[(28.8, 141.1), (27.6, 130.8), (16.9, 113.6), (26.2, 99.8), (47.6, 115.7), (49.5, 137.8), (47.3, 140.5), (39.7, 138.6)],
         base=5.1, eaves=4.9, ridge=4.9, roof='flat', kind='clubhouse', wall='#bb9a76', roofColour='#a08d78', trim='#5b4636'),
        dict(outline=[(29.2, 101.8), (40.8, 110.9), (42.3, 116.8), (44.5, 116.9), (47.7, 131.9), (45.6, 137.2), (34.3, 138.8), (28.1, 137.1), (26.4, 128), (24.2, 127.9), (21.1, 118.3), (18.5, 117.3), (18.3, 111.9)],
         base=5.1, eaves=7.8, ridge=7.8, roof='flat', kind='clubhouse', wall='#c2a27d', roofColour='#a08d78', trim='#5b4636'),
        dict(outline=[(29.1, 104), (34.4, 106.1), (34.9, 112.4), (46.9, 122.5), (45.3, 126.4), (36.3, 128.1), (34, 135.6), (31.4, 134.6), (30.3, 129.6), (23.4, 126.1), (19.5, 114.6)],
         base=5.1, eaves=11.7, ridge=11.7, roof='flat', kind='shed', wall='#c8a983', roofColour='#a08d78', trim='#5b4636'),
        dict(outline=[(694.5, 112.4), (682.3, 142.2), (696.2, 147.8), (708.4, 118)],
         base=-18.2, eaves=3.7, ridge=4.6, roof='hip', kind='shed', wall='#b9b4a8', roofColour='#c3cad0', trim='#8c8c88'),
        dict(outline=[(673.2, 165.9), (665.4, 182.7), (673.9, 186.7), (681.8, 169.9)],
         base=-18.1, eaves=3.0, ridge=3.9, roof='hip', kind='shed', wall='#b9b4a8', roofColour='#c3cad0', trim='#8c8c88'),
        dict(outline=[(673.7, 165), (681.1, 168.4), (684.5, 161.4), (677, 157.9)],
         base=-18.2, eaves=1.9, ridge=2.8, roof='hip', kind='shed', wall='#b9b4a8', roofColour='#c3cad0', trim='#8c8c88'),
    ],
    paths=[dict(line=[(-42.9, 156.8), (34.1, 173.7)], width=30, kind='road')],   # car park
    credits='Elevation and trees: USGS 3DEP. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars, stroke indexes and yardages (gold, blue, white) are from the club's scorecard as listed by GolfPass.
HOLES = [
    dict(par=5, index=14, card=(525, 517, 460), green=(444, 300.6), tees=((-20.1, 203.1), (-2.3, 207.9), (38, 225.4)), line=((143, 292.2), (212, 300.6), (397, 300.2))),
    dict(par=4, index=12, card=(450, 430, 370), green=(672.3, 9.3), tees=((492.6, 360.3), (508.8, 334.7), (522.2, 312.6)), line=((567, 239.9), (639.5, 105.1))),
    dict(par=4, index=16, card=(405, 385, 340), green=(756.4, -196.9), tees=((550.6, 101), (560.3, 72.9), (580.3, 51.2)), line=((637.2, -51.8), (712.4, -155))),
    dict(par=3, index=10, card=(185, 167, 125), green=(734.3, -3.3), tees=((782.3, -163.4), (771.1, -147.7), (756.5, -110.9)), line=[]),
    dict(par=5, index=8, card=(565, 550, 485), green=(1089, -296.9), tees=((771, 69.1), (777.4, 51.1), (807.7, -9.9)), line=((834.6, -137), (881.2, -193), (1033.8, -255.7))),
    dict(par=4, index=4, card=(375, 360, 345), green=(710.7, -252.3), tees=((1035.1, -325.9), (1010.1, -328.2), (996.2, -327.7)), line=((920.8, -277.7), (858.6, -245.4), (782.4, -245.2))),
    dict(par=3, index=18, card=(132, 115, 110), green=(576.4, -205.2), tees=((691.4, -203.7), (686.5, -204.9), (682.6, -206.4)), line=[]),
    dict(par=4, index=2, card=(365, 336, 292), green=(297.9, -128.6), tees=((617, -164), (598.7, -156.1), (551.3, -165)), line=((485.2, -176.8), (407, -181.2), (344.7, -148.8))),
    dict(par=4, index=6, card=(419, 389, 375), green=(87.6, 131), tees=((376.8, -57), (345.8, -63.2), (313.4, -77.6)), line=((232, -31.5), (170.5, 2.6), (120.7, 76.4))),
    dict(par=4, index=11, card=(335, 320, 305), green=(-91.9, -166.2), tees=((-42.4, 132.7), (-43.1, 121), (-48.6, 108.1)), line=((-78.2, 12), (-107.4, -73.4))),
    dict(par=3, index=17, card=(150, 115, 105), green=(-218.9, -177.8), tees=((-103.4, -240.7), (-125, -230.3), (-136, -225.6)), line=[]),
    dict(par=4, index=5, card=(415, 395, 315), green=(-581.1, 2.5), tees=((-272, -182.1), (-301.1, -181.5), (-352.8, -147.3)), line=((-388.4, -55.6), (-486.9, -31.6))),
    dict(par=5, index=3, card=(530, 503, 489), green=(-1107.9, 99.2), tees=((-636.2, 18.7), (-655, 25.7), (-677.5, 44.1)), line=((-762.3, 87.3), (-862.5, 107.6), (-940.8, 90.3), (-1037.8, 79.9))),
    dict(par=4, index=1, card=(440, 411, 395), green=(-680.2, -68), tees=((-1066.1, 24.5), (-1047.1, 13.1), (-1029.5, 10.9)), line=((-899.7, -3.7), (-797.9, -20.4))),
    dict(par=4, index=13, card=(351, 325, 303), green=(-757.1, -284.2), tees=((-562, -82), (-583.4, -91.2), (-612.9, -101.4)), line=((-678.9, -153.5), (-722.9, -199.8), (-756.5, -239.8))),
    dict(par=3, index=15, card=(225, 195, 174), green=(-595.1, -249.6), tees=((-757.9, -366.6), (-736.4, -349.8), (-719.6, -338.5)), line=[]),
    dict(par=5, index=9, card=(560, 525, 503), green=(-109.4, -277.4), tees=((-610.1, -327), (-584.3, -322.9), (-555.7, -322.1)), line=((-449.5, -323.3), (-291.2, -310), (-170.4, -307.7))),
    dict(par=4, index=7, card=(390, 375, 350), green=(68.8, 26.9), tees=((-59, -281.7), (-57.5, -260.6), (-44.2, -217.3)), line=((-3.1, -96.7), (17.3, -29.3))),
]
