"""Tapatio Springs, Boerne TX. Bill Johnston 1981; Tripp Davis 2015 redesign.
18 holes, par 72, current June 2025 scorecard. See tapatio-springs.md.
"""
import json,os,sys
from pathlib import Path
import numpy as np, shapely
from pyproj import Transformer
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import tapatio_springs_survey as survey
MAP=json.loads((HERE/'tapatio-springs-map.json').read_text())
X0,Y0=MAP['frame'];ROWS=MAP['elements'];HOLES=MAP['holes']
LL=Transformer.from_crs(32614,4326,always_xy=True)
def poly(r):return shapely.Polygon(r['points']).buffer(0)
def geom(r):return shapely.LineString(r['points']) if r['kind']=='path' else poly(r)
def wkb(r):
    return shapely.to_wkb(shapely.transform(geom(r),lambda p:np.column_stack(LL.transform(X0+p[:,0],Y0-p[:,1]))))
cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'tapatio-springs'
cache.mkdir(parents=True,exist_ok=True)
def seed(name,rows):np.save(cache/f'{name}.npy',np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[dict(geometry=wkb(r),**{'class':r['kind']},source_tags=list(r['tags'].items())) for r in ROWS if r['kind'] in ('green','fairway','tee','bunker','driving_range')])
seed('water',[dict(geometry=wkb(r),**{'class':'pond'},source_tags=list(r['tags'].items())) for r in ROWS if r['kind']=='water'])
# Additional visible houses measured from aerial brightness and laser heights.
# Only sufficiently solid, rectangular roof blobs away from known golf surfaces qualify.
def surveyed_houses(photo):
    from scipy import ndimage as nd
    ground,top,roof=survey.arrays();height=top-ground
    col=photo.reshape(ground.shape[0],2,ground.shape[1],2,3).mean((1,3))
    red,green,blue=np.moveaxis(col,-1,0)
    mask=(height>2.5)&(height<15)&(red>green-5)&((red+green+blue)/3>104)
    mask=nd.binary_opening(nd.binary_closing(mask,iterations=1),iterations=1)
    labels,n=nd.label(mask);slices=nd.find_objects(labels)
    keep=[]; golf=shapely.union_all([poly(r).buffer(6) for r in ROWS if r['kind'] in ('green','tee','fairway','bunker','water','driving_range')])
    existing=shapely.union_all([poly(r).buffer(3) for r in ROWS if r['kind']=='building'])
    for i,sl in enumerate(slices,1):
        if not sl:continue
        a,b=np.nonzero(labels[sl]==i)
        if not 30<len(a)<1400:continue
        x=b+sl[1].start+survey.W-X0+.5;z=a+sl[0].start+Y0-survey.N+.5
        p=shapely.MultiPoint(np.c_[x,z]).minimum_rotated_rectangle
        if p.geom_type!='Polygon' or p.area>1.65*len(a) or p.area<35 or p.distance(golf)<2 or p.distance(existing)<3:continue
        p=p.buffer(.6,join_style='mitre')
        if p.intersects(shapely.box(1490,1500,1585,1570)):continue
        # The first-tee left oak at (1435,1460) is foliage, not a rectangular roof.
        if p.intersects(shapely.box(1429,1457,1443,1474)):continue
        # A north-shore oak canopy is not a roof.
        if p.intersects(shapely.box(1251,985,1273,995)):continue
        if p.area>400 and p.intersects(shapely.box(1490,1144,1540,1194)):continue
        # Creek-side tree crown on the 13th, opened by the split fairway mask.
        if p.intersects(shapely.box(516,1019,527,1030)):continue
        # Two additional canopy clusters revealed by corrected fairway masks.
        if p.intersects(shapely.box(1097,1014,1113,1033)) or p.intersects(shapely.box(957,1182,968,1193)):continue
        keep.append(dict(kind='building',points=list(p.exterior.coords)[:-1]))
    print('additional aerial-verified roofs',len(keep))
    return keep
if not (cache/'photo.npy').exists():np.save(cache/'photo.npy',survey.photo())
extra=surveyed_houses(np.load(cache/'photo.npy',mmap_mode='r'))
# The main resort's present lodging roof footprints are readily visible in the NAIP image.
# Some postdate the laser survey; use their actual footprint and approximate storey heights.
manual=[[(1648,1350),(1670,1359),(1684,1387),(1665,1396),(1644,1384)],
[(1690,1365),(1726,1375),(1722,1396),(1688,1384)],
[(1754,1382),(1773,1386),(1771,1416),(1750,1411)],
[(1775,1419),(1790,1423),(1786,1458),(1767,1455)],
[(1750,1462),(1768,1474),(1754,1495),(1735,1484)],
[(1711,1491),(1733,1507),(1715,1529),(1692,1513)],
[(1650,1533),(1714,1519),(1728,1534),(1662,1551)],
[(1639,1434),(1682,1438),(1679,1472),(1640,1468)],
[(1616,1395),(1643,1397),(1649,1426),(1625,1431)]]
manual_union=shapely.union_all([shapely.Polygon(p).buffer(2) for p in manual])
houses=[r for r in [*ROWS,*extra] if r['kind']=='building' and not poly(r).intersects(manual_union)]
seed('houses',[dict(geometry=wkb(r),height=None,num_floors=None) for r in houses])
seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=None,subtype='road',road_flags=[]) for r in ROWS if r['kind']=='path'])
seed('lots',[])
dem,cloud,around=survey.dem,survey.cloud,survey.around
property_=shapely.Polygon(MAP['bounds'])
# Keep surveyed oak crowns around but not on putting/teeing surfaces or the range.
no_trees=shapely.union_all([poly(r).buffer(1.6) for r in ROWS if r['kind'] in ('green','tee','bunker','water','driving_range')])
shapely.prepare(no_trees)
def species(x,z,h,r,solid):
    p=shapely.Point(x,z)
    # This adjacent lidar maximum is part of the same first-tee oak crown.
    if 1462<x<1464 and 1519<z<1521:return None
    if no_trees.contains(p) or h<3.3 or r<1.2:return None
    # Small trees in dense oak/juniper woods, not conifer forests like the Pacific Northwest.
    # Thin only the distant belt; near play retain surveyed canopies and the individual oaks.
    off=property_.distance(p)
    if off>100 and (int(x*3)+int(z*5))%3:return None
    if off>65 and h<5:return None
    return 1 if h<8 and r/h<.43 else 0
# White native limestone and ochre exposed ground along the creek. The broad oak woods
# remain green canopy over pale soils, and watered turf is in its own explicitly traced polygons.
# Paths traced from the public aerial connect actual tee/green areas; residential streets
# are supplied separately by OpenStreetMap.
cart=[
[(1450,1544),(1434,1510),(1388,1432),(1345,1368),(1286,1306),(1210,1243),(1170,1220)],
[(1467,1524),(1468,1454),(1443,1392),(1406,1328),(1340,1224),(1285,1174),(1245,1120),(1213,1086),(1182,1038),(1160,993)],
[(1160,993),(1114,1000),(1098,1024),(1075,1046),(1035,1072),(992,1111),(960,1165),(946,1208),(977,1240),(1020,1270)],
[(1020,1270),(1000,1300),(952,1302),(911,1283),(885,1268),(855,1255),(850,1213),(850,1145),(884,1050),(922,994),(964,979)],
[(964,979),(938,911),(910,873),(887,866),(860,921),(824,970),(790,1050),(755,1104),(745,1150),(759,1197),(794,1219)],
[(759,1197),(716,1165),(691,1114),(648,1068),(598,1033),(550,1008),(500,1002),(450,1025),(389,1072),(340,1095),(300,1130)],
[(300,1130),(254,1110),(206,1075),(142,1048),(127,1003),(185,966),(249,927),(302,892),(375,851),(438,817)],
[(438,817),(455,770),(522,763),(624,775),(700,773),(753,798),(807,849),(851,866),(922,855),(978,878),(1039,914),(1079,938)],
[(1080,938),(1100,978),(1097,1014),(1114,1035),(1160,993)],
[(1191,1026),(1245,1016),(1289,1030),(1325,1070),(1367,1139),(1420,1159),(1470,1190),(1538,1245),(1553,1276),(1576,1350),(1560,1435),(1557,1492)],
[(1245,1150),(1270,1200),(1328,1270),(1400,1358),(1455,1417),(1500,1488),(1535,1492)],
[(1092,1216),(1116,1250),(1106,1290),(1090,1354),(1072,1405),(1028,1416),(975,1427),(926,1408),(867,1398),(803,1370),(768,1374),(737,1340),(726,1280)],
[(1520,1516),(1574,1552),(1550,1590),(1514,1606),(1514,1665),(1542,1682),(1595,1706)]
]
# Clubhouse opened after the survey; keep the current public aerial footprint instead of an older
# automatically inferred roof. Its limestone facade and standing-seam pale roof are approximations.
# The north walls follow the edge of the level pad in the survey, clear of the practice green.
club=[(1500,1524),(1510,1519),(1524,1521),(1546,1519),(1560,1511),(1571,1510),(1578,1518),(1577,1537),(1559,1544),(1551,1553),(1532,1553),(1523,1560),(1508,1552),(1500,1540)]
buildings=[dict(outline=club,base=-19.1,eaves=3.0,ridge=5.6,roof='hip',kind='clubhouse',wall='#e4d6b8',roofColour='#9a5638',trim='#6b4a35')]+[dict(outline=p,above=6.4,kind='house',wall='#dbc7ad',roofColour='#a67b5d',trim='#735744') for p in manual]
# The game has generic roof silhouettes; preserve the resort's cream limestone and warm earth tones.
COURSE=dict(felled=[(164.0, 997.5)],name='Tapatio Springs',place='Boerne, Texas',order=15,opening=17,
    blurb='A Texas Hill Country valley framed by spreading live oaks, limestone hills, spring-fed water and the resort clubhouse.',
    epsg=32614,origin=(X0,Y0),toward=(X0,Y0+1),extent=survey.EXTENT,cell=1.25,
    aerial='TX_Ranger_Creek_20220801',roof_tint=True,bounds=MAP['bounds'],practice=MAP['practice'],
    paths=[dict(line=line,width=2.6,kind='cart') for line in cart],paths_in=False,
    add=dict(fairway=[]),water_classes=('pond',),clear_paths=True,level_tees=True,
    strict=False,drop=dict(building=[(1533,1532)]),buildings=buildings,
    species=[['live-oak','live-oak','hardwood-b','elm-b'],['juniper-a','juniper-b']],treeSets=['trees','trees-georgia','trees-juniper'],
    min_tree=3.1,max_tree=24,look=dict(stars=4, region='woods',forest=True,sand='#e5d8b9',flag='#1b5575',stick='#f6eee0',birds=True,farTrees=['elm-a','elm-b','juniper-b']),
    teeNames=['Black','Gold','White','Green'],stimp=10,windFrom=165,
    credits='Terrain and canopy: USGS 3DEP Texas Hurricane B2 (2018–19) classified laser data and 3DEP bare-earth terrain. Aerial tracing and cover: USGS NAIP imagery. OpenStreetMap contributors (ODbL), snapshot 23 Dec 2026. Routing and tee lengths checked against Tapatio Springs June 2025 scorecard and official 2019 map. Horizon: Terrain Tiles, AWS. No proprietary photographs or map artwork reproduced.')
