"""Buildings of the Sandia Resort and golf clubhouse, UTM 13N, heights above sea level in metres.

Shapes and roof heights are measured from the 2010 lidar. The casino, its porch, the hotel and the ring wall round the
amphitheater are all arcs about one centre, so most blocks are (inner radius, outer radius, from, to, roof) with angles
in degrees anticlockwise from east. Buildings put up after 2010 use the mapped outline and an estimated height.
Colours and windows are not in any survey: they follow the architect's description, worn stucco with stone accents.
"""
import math

CENTRE = (357252, 3897012)

def arc(r0, r1, a0, a1):
    n = max(2, math.ceil(abs(a1 - a0) / 6) + 1); a = [math.radians(a0 + (a1 - a0) * i / (n - 1)) for i in range(n)]
    ring = [(r1, t) for t in a] + [(r0, t) for t in reversed(a)]
    return [(CENTRE[0] + r * math.cos(t), CENTRE[1] + r * math.sin(t)) for r, t in ring]
def polar(*at): return [(CENTRE[0] + r * math.cos(math.radians(a)), CENTRE[1] + r * math.sin(math.radians(a))) for r, a in at]
def disc(x, y, r): return [(x + r * math.cos(i * math.pi / 8), y + r * math.sin(i * math.pi / 8)) for i in range(16)]
def picture(*at): return [(357030 + x * .365, 3897330 - y * .365) for x, y in at]

def traced(*at): return [(357000 + x / 2, 3897550 - y / 2) for x, y in at]

# (outline, roof height, kind). Kinds pick a facade: `hotel` has rows of room windows, `casino` is plain stucco,
# `lodge` has a few deep windows, `porch` stands on columns, `wall` is a garden wall.
BLOCKS = [
    (arc(113, 192, 56.5, 77.5), 1631.6, 'casino'),
    (polar((222, 59), (224, 56), (205, 50), (205, 36), (202, 22), (194, 9.5), (134, 9.5), (131, 25), (133, 40), (134, 56), (192, 57)), 1638.9, 'casino'),
    (arc(172, 191, 22.5, 35), 1641.9, 'casino'),
    (arc(114, 197, -3, 9.5), 1632.8, 'casino'),
    (arc(106, 134, 44, 56), 1633.4, 'casino'), (arc(106, 134, 34, 44), 1635.2, 'casino'), (arc(106, 134, 11, 22), 1635.2, 'casino'),
    (arc(106, 132, 22, 34), 1638.0, 'casino'), (disc(357367, 3897075, 9.5), 1641.7, 'casino'),
    (arc(79, 107, 20.5, 35.5), 1632.8, 'porch'),
    (arc(104, 111, 36, 88), 1628.5, 'porch'), (arc(104, 111, -13, 20), 1628.5, 'porch'),
    # Hotel: seven storeys stepping down to the south.
    (arc(203, 226, 32, 49), 1664.8, 'hotel'), (disc(357401.5, 3897170, 7.2), 1668.5, 'hotel'), (arc(202, 219, 48, 51.5), 1659.2, 'hotel'),
    (disc(357423, 3897123, 5.8), 1668.7, 'hotel'), (arc(203, 226, 28.5, 32), 1662.6, 'hotel'),
    (arc(201, 225, 20.5, 28.5), 1658.9, 'hotel'), (arc(200, 226, 12, 20.5), 1648.7, 'hotel'),
    # Ballrooms and spa on the course side.
    (picture((950, 365), (975, 326), (1115, 238), (1130, 238), (1245, 360), (1150, 450), (1068, 387), (1020, 408)), 1637.3, 'casino'),
    (picture((975, 326), (1112, 212), (1168, 198), (1275, 300), (1276, 414), (1186, 478), (1192, 512), (1130, 545), (1040, 440), (1020, 408), (1068, 387), (1150, 450), (1245, 360), (1130, 238), (1115, 238)), 1633.8, 'lodge'),
    (disc(357496, 3897189, 8), 1639.8, 'lodge'),
    (arc(226, 239, 24, 32), 1639.0, 'lodge'), (arc(224, 239, 17, 24), 1636.2, 'lodge'), (picture((1236, 650), (1290, 672), (1267, 728), (1206, 702)), 1632.9, 'lodge'),
    # Amphitheater: ring wall.
    (arc(51, 57, 78, 228), 1627.5, 'wall'),
    # Clubhouse: a bent two-storey building round a small tower, with a lower wing on the course side.
    (picture((1521, 720), (1560, 697), (1585, 706), (1606, 735), (1620, 740), (1622, 795), (1600, 796), (1576, 782), (1574, 755), (1550, 743), (1524, 745)), 1637.4, 'lodge'),
    (picture((1532, 706), (1540, 696), (1583, 696), (1604, 708), (1614, 735), (1604, 735), (1590, 713), (1562, 703)), 1633.0, 'porch'),
    (disc(357601, 3897059, 5), 1639.5, 'lodge'),
]
# Newer than the lidar: outlines traced from the 2023 photograph and the map, heights above the ground estimated.
NEWER = [
    (arc(200, 224, -9, 8.5), 10.0, 'casino'),                # south wing
    (arc(75, 190, 98, 163), 12.5, 'garage'),                 # parking garage, four levels
    (traced((1298, 1005), (1362, 965), (1405, 1020), (1378, 1050), (1335, 1068)), 8.0, 'lodge'),                    # Event Center
    (traced((1335, 1048), (1378, 1050), (1405, 1020), (1412, 1042), (1434, 1050), (1430, 1108), (1385, 1135), (1345, 1118), (1338, 1090)), 6.0, 'lodge'),  # Green Reed Spa
    (disc(357677.5, 3897012.5, 9), 7.5, 'lodge'),
    (traced((95, 722), (190, 782), (160, 822), (65, 765)), 9.7, 'casino'),
]
# Spots inside the mapped outlines that the shapes above stand in for.
REPLACED = [(357398, 3897130), (357605, 3897059), (357672, 3897043), (357692, 3897008), (357700, 3897037), (357176, 3897118), (357245, 3897197), (357061, 3897161), (357501, 3897121),
            (357271, 3897056), (357243, 3897060), (357272, 3897130), (357117, 3897063), (357220, 3896970), (357203, 3896994), (357208, 3897036), (357263, 3896981)]
