"""The par 3 course at Little Miami Golf Center, Newtown, Ohio: nine short holes, a covered range and eighteen holes of mini golf.

Points are given as `at(e, n)`, metres east and north of UTM 16N (728000, 4334500), or as `yard(u, v)` inside the mini golf.

The map has every green, tee and bunker but numbers no holes. They were matched to the scorecard of Great Parks of Hamilton County
by length, and all nine fit within a few yards. The regulation nine that shares the property is there to look at, not to play.
"""
import math

E0, N0 = 728000.0, 4334500.0
X0, Y0 = 728330.0, 4334840.0  # the frame's zero, beside the clubhouse; north is straight ahead
def at(e, n): return (round(e - 330, 2), round(340 - n, 2))

# ---------------------------------------------------------------- mini golf
# Measured from the lidar, which put about 45 points on every square metre here. Carpets show nearly black against the concrete round
# them and lie 4 to 5 cm lower; mounds, boulders and the little house stand out by height. The yard has its own axes: `u` runs along
# the car park from the clubhouse and `v` away from it. Heights are metres above sea level less 151.
TURN = math.radians(-27.2)
def yard(u, v): return (round(728319 + u * math.cos(TURN) - v * math.sin(TURN) - X0, 2), round(Y0 - (4334833 + u * math.sin(TURN) + v * math.cos(TURN)), 2))
def box(u0, u1, v0, v1): return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
def stem(axis, a, b, mid, half, far, near, side):
    """A narrow lane from `a` to `b` along `axis`, then a wide end reaching from `near` to `far` across `side`."""
    lane = [(a, mid - half), (b, mid - half), (near, side[0]), (far, side[0]), (far, side[1]), (near, side[1]), (b, mid + half), (a, mid + half)]
    return lane if axis == 'u' else [(q, p) for p, q in lane]
def round_end(u, v, r, start, stop, n=8): return [(u + r * math.cos(math.radians(start + (stop - start) * i / n)), v + r * math.sin(math.radians(start + (stop - start) * i / n))) for i in range(n + 1)]

def carpet(par, outline, tee, cup, level, line=(), rise=(), rocks=(), house=None, post=None, name=''):
    """`level` is the height at the tee and at the cup. `rise` adds (metres from the tee, extra height). A rock is (u, v, length along u, width along v, height)."""
    turn = round(math.degrees(TURN), 1)
    return dict(par=par, outline=[yard(*p) for p in outline], tee=yard(*tee), cup=yard(*cup), level=list(level), line=[yard(*p) for p in line], rise=[list(r) for r in rise],
                rocks=[dict(at=yard(u, v), size=[a, b], turn=turn, height=h) for u, v, a, b, h in rocks],
                **(dict(house=dict(house, at=yard(*house['at']), turn=round(turn + house['turn'], 1))) if house else {}), **(dict(post=yard(*post)) if post else {}), **(dict(name=name) if name else {}))
# Outlines, slopes, mounds and boulders are measured. The order of play, pars, cups and names are guesses, and so is what the house on
# the 8th, the arch on the 3rd and the post on the 18th look like from the side.
CARPETS = [
    carpet(2, [(5, 7.8), (6.2, 7.8), (6.45, 5), *round_end(5.55, 3.5, 1.02, 0, -180), (4.6, 5)], (5.6, 7.1), (5.55, 3.4), (-.41, -.43)),
    carpet(3, stem('u', 9.7, 14.7, 3.15, .56, 17.2, 14.72, (2.1, 4.2)), (10.2, 3.15), (16.1, 3.15), (-.49, -.45), rise=((1.1, 0), (3.7, .36), (4.1, .36), (4.55, 0)), name='The Ramp'),
    carpet(2, stem('u', 20, 24.4, 3.1, .6, 28.2, 25.1, (2, 4.2)), (20.6, 3.1), (27, 3.1), (-.67, -.61), house=dict(at=(22.9, 3.1), size=[.7, 1.2], turn=0, gap=.4, eaves=1.0, ridge=1.15, kind='arch'), name='The Arch'),
    carpet(2, [(30.8, 2.9), (36.4, 2.9), *round_end(37.65, 3.6, 1.28, -112, 112), (36.4, 4.1), (30.8, 4.1)], (31.4, 3.5), (37.9, 3.6), (-.70, -.61)),
    carpet(3, [(41.7, 3), (45.6, 3), (46.5, 2.3), (48.9, 2.3), (49.7, 3), (49.7, 4.2), (48.9, 4.9), (46.5, 4.9), (45.6, 4.2), (41.7, 4.2)], (42.3, 3.6), (48.3, 3.5), (-.62, -.49), rocks=[(45.3, 3.92, .75, .5, .8)], name='The Boulder'),
    carpet(3, [(53, 3.3), (56.2, 3.3), (57.05, 2.5), (57.9, 3.3), (59, 3.3), (59.02, 2.8), (62, 2.8), (62, 5.1), (59.02, 5.1), (59, 4.5), (57.9, 4.5), (57.05, 5.3), (56.2, 4.5), (53, 4.5)], (53.6, 3.9), (60.7, 3.95), (-.62, -.55), rocks=[(57, 3.95, .6, .6, .6)], name='The Diamond'),
    carpet(3, [(60, 8), (62.5, 8), *round_end(61.25, 12.8, 1.25, 0, 180)], (61.25, 8.6), (61.25, 13.1), (-.49, -.47), rocks=[(61.2, 11.2, .9, 1.2, .6)]),
    carpet(3, stem('v', 16.5, 20.7, 61.25, .65, 23.7, 20.72, (60, 62.5)), (61.25, 17), (61.25, 22.6), (-.59, -.49), house=dict(at=(61.25, 20), size=[1.4, 1.4], turn=90, gap=.36, eaves=1.28, ridge=1.75, kind='house'), name='The House'),
    carpet(2, box(60, 62.5, 26.5, 31.2), (61.25, 27.1), (61.6, 30.3), (-.49, -.43)),
    carpet(2, [(60.8, 32.3), (62, 32.3), (62, 35.1), (62.4, 35.6), (62.4, 37.5), (60.3, 37.5), (60.3, 35.6), (60.8, 35.1)], (61.4, 32.8), (61.35, 36.6), (-.41, -.39), rise=((.5, 0), (1.35, .17), (2.2, 0)), name='The Hump'),
    carpet(3, [(61.05, 41.2), (62.3, 41.2), (62.3, 44.6), (61.9, 44.95), (59.9, 45.1), *round_end(58.8, 44, 1.25, 60, 300), (59.9, 43), (61.05, 42.9)], (61.7, 41.7), (58.6, 44), (-.59, -.53), line=((61.65, 44),), rocks=[(61.15, 43.45, .34, .34, .25)], name='The Corner'),
    carpet(2, [(54, 43.2), (54, 44.4), (50.6, 44.4), (50, 45.1), (46.9, 45.1), (46.9, 42.9), (50, 42.9), (50.6, 43.2)], (53.4, 43.8), (47.9, 44), (-.46, -.38), rocks=[(49.5, 43.95, .36, .3, .19)]),
    carpet(3, stem('v', 39.4, 36.6, 47.95, .6, 32, 36.3, (46.9, 49.05)), (47.95, 38.8), (47.95, 33), (-.49, -.32), rocks=[(47.92, 35.4, 1.0, 1.4, .75)], name='Big Rock'),
    carpet(2, stem('v', 29.3, 24.5, 47.97, .68, 20.7, 23.7, (46.7, 49.3)), (47.97, 28.7), (47.9, 21.9), (-.41, -.29)),
    carpet(3, [(48.9, 17.6), (50.2, 17.6), (50.3, 12.3), *round_end(48.6, 11.8, 1.72, 0, -180, 10), (46.95, 12.6), (47.6, 13.35), (48.9, 13.6)], (49.55, 17), (47.8, 11.6), (-.59, -.53), line=((49.5, 12.5),), name='The Hook'),
    carpet(3, [(44.4, 12.5), (44.4, 13.7), (38.9, 13.7), (38.3, 14.4), (36.4, 14.4), (35.8, 13.7), (34.7, 13.6), (34.7, 12.6), (35.8, 12.6), (36.4, 11.9), (38.3, 11.9), (38.9, 12.5)], (43.8, 13.1), (37.2, 13.15), (-.61, -.50), rocks=[(41.1, 13.1, .95, .5, .6)], name='The Split'),
    carpet(2, [(31.8, 12.8), (31.8, 14), (27.6, 14), (27, 14.5), (24.2, 14.5), (24.2, 12.1), (27, 12.1), (27.6, 12.8)], (31.2, 13.4), (25.3, 13.3), (-.55, -.48)),
    carpet(2, [(21, 12.7), (21, 13.9), (16.6, 13.9), (16, 14.5), (13.3, 14.5), (13.3, 12.2), (16, 12.2), (16.6, 12.7)], (20.4, 13.3), (14.4, 13.35), (-.54, -.40), post=(16.75, 13.3), name='Home'),
]
# Concrete round the carpets, as the lidar shows it, in overlapping pieces.
CONCRETE = [box(3.4, 64.3, .4, 5.4), box(3.4, 9.4, .4, 10.2), box(57.6, 64.3, .4, 47), box(44.6, 64.3, 41.4, 47), box(44.6, 50.9, 28, 42), box(43, 50.4, 19.6, 30), box(42, 51, 9.4, 20.4), box(12.2, 47, 11.2, 15.4), box(12.6, 34.5, 15, 18.6), box(7, 13.4, 9.8, 18.4)]

BAY, FAR = (336.1, 427.1), (446, 671)  # the middle of the hitting bays, and the far end of the range
ROOF = [(-28.13, -100.9), (-.85, -85.52), (8.13, -81.53), (21.93, -75.83), (39.87, -71.45)]  # its middle, in the frame
def flag(e, n):
    """One of the range's mown targets as (yards from the bays, metres right of the middle line)."""
    dx, dn, l = FAR[0] - BAY[0], FAR[1] - BAY[1], math.dist(BAY, FAR)
    return (round(math.dist(BAY, (e, n)) / .9144), round(((e - BAY[0]) * dn - (n - BAY[1]) * dx) / l, 1))

def species(x, z, height, radius, solid):
    """Bare crowns let some of the March survey through and evergreens hardly any. The tallest stand in for sycamores and cottonwoods along the river."""
    return 1 if solid > .78 else 2 if height > 18 else 0

COURSE = dict(
    name='Little Miami', place='Newtown, Ohio',
    blurb='Nine par 3s by the river outside Cincinnati, and eighteen holes of mini golf by the clubhouse.',
    order=7, opening=2, epsg=26916, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-250, 235, -425, 415), cell=1,
    dem=['1m/Projects/OH_Statewide_Phase3_2021_B21/TIFF/USGS_1M_16_x72y434_OH_Statewide_Phase3_2021_B21'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/OH_StatewideP3_6_B21/'], lots=True, min_tree=3,
    species=[['elm-a', 'elm-b'], ['pine-a', 'pine-b'], ['cottonwood', 'cottonwood', 'elm-a']],
    look=dict(region='woods', native=False, reeds=False),
    teeNames=['Blue', 'White'], stimp=9.5, windFrom=225,
    add=dict(tee=[[at(*p) for p in ((303, 443.5), (301.4, 446.6), (328.6, 432.1), (352, 422), (371.4, 416.8), (370.6, 413.6), (351, 418.8), (327.4, 428.8))]]),  # hitting bays along the open front of the range
    paths=[dict(line=[yard(-4, -3.1), yard(56, -3.1)], width=6.4, kind='road')],  # the edge of the car park
    practice=dict(range=dict(tee=at(*BAY), toward=at(*FAR), width=56, flags=[flag(364, 502), flag(416, 482), flag(451, 531), flag(388, 605), flag(465, 641)]), putting=[at(309, 403)], chipping=[at(453, 347), at(389, 387)]),
    drop=dict(building=[at(334, 424)]),
    # The range's roof, open to the north: 5.2 m at the ridge, 3.7 m over the bays. src/courses/little-miami.ts draws it.
    decks=[dict(line=ROOF, width=7.5, top=[5.1] * len(ROOF), thick=1.55, kind='wood', hidden=True)],
    mini=dict(holes=CARPETS, concrete=[[yard(*p) for p in o] for o in CONCRETE], datum=151),
)

# Lengths are from the scorecard of Great Parks of Hamilton County. Stroke indexes too.
def hole(index, card, green, *tees): return dict(par=3, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[])
HOLES = [
    hole(5, (112, 98), (413, 220), (470, 305), (474, 287)),
    hole(6, (105, 80), (369, 105), (302, 177), (316, 164)),
    hole(7, (112, 77), (293, -12), (364, 61), (346, 42)),
    hole(4, (113, 95), (309, 67), (246, -14), (258, -2)),
    hole(8, (101, 71), (228, 101), (320, 107), (293, 108)),
    hole(2, (125, 100), (219, 13), (180, 123), (188, 101)),
    hole(3, (148, 109), (144, 103), (196, -25), (180, 10)),
    hole(1, (147, 111), (263, 151), (127, 162), (160, 161)),
    hole(9, (70, 51), (417, 318), (399, 257), (404, 271)),
]
