"""Scottsdale National's Bad Little Nine (Jackson Kahn, 2016).
Course map: OpenStreetMap contributors, ODbL 1.0, 23 Dec 2026.
Bare-earth survey: USGS 3DEP AZ_MaricopaPinal_2020_B20; lidar: AZ_MaricopaPinal_1_2020.
See bad-little-nine.md for the reference photographs and the measured vs estimated details.
"""
import json, math, os
from pathlib import Path
import numpy as np
import shapely
from pyproj import Transformer

MAP = json.loads(Path(__file__).with_name('bad-little-nine-map.json').read_text())
X0, Y0 = MAP['frame']
EXTENT = (-380, 840, -430, 370)
ROWS = MAP['elements']
HOLES = MAP['holes']
LL = Transformer.from_crs(26912, 4326, always_xy=True)
def poly(r): return shapely.Polygon(r['points']).buffer(0)
def coord(e,n): return (e-X0,Y0-n)
def rings(p): return [list(map(float, xy)) for xy in list(p.exterior.coords)[:-1]]
def geometries(r):
    if r['kind']=='path': return shapely.LineString(r['points'])
    return poly(r)
def wkb(r):
    g=geometries(r)
    return shapely.to_wkb(shapely.transform(g, lambda xy: np.column_stack(LL.transform(X0+xy[:,0],Y0-xy[:,1]))))
# Keep a dated and compact snapshot of the much newer, numbered OSM golf survey rather than
# depending on which release of Overture happens to contain it. Same columns the normal reader uses.
cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'bad-little-nine'
cache.mkdir(parents=True,exist_ok=True)
def seed(name,rows):
    if not (cache/f'{name}.npy').exists(): np.save(cache/f'{name}.npy', np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[dict(geometry=wkb(r), **{'class':'golf_course' if r['kind']=='boundary' else r['kind']}, source_tags=list(r['tags'].items())) for r in ROWS if r['kind'] in ('boundary','green','fairway','tee','bunker','rough','driving_range')])
seed('water',[dict(geometry=wkb(r), **{'class':'pond'}, source_tags=list(r['tags'].items())) for r in ROWS if r['kind']=='water'])
seed('houses',[dict(geometry=wkb(r),height=None,num_floors=None) for r in ROWS if r['kind']=='building'])
seed('ways',[dict(geometry=wkb(r), **{'class':'path' if r['tags'].get('golf') in ('cartpath','path') else r['tags'].get('highway','path')}, subclass=None, subtype='road',road_flags=[]) for r in ROWS if r['kind']=='path'])

# 999 sq ft as reported by the club; aerial map's tiny polygon is ~817 sq ft.
# Scale its outline about its centroid, retaining the surveyed shape. No other green is resized.
tiny=next(poly(r) for r in ROWS if r['id']==1155019963)
scaled=shapely.affinity.scale(tiny,xfact=math.sqrt(999*.092903/tiny.area),yfact=math.sqrt(999*.092903/tiny.area),origin='centroid')
# The entire resort's visible turf; the nine holes are selected separately from the other two courses.
turf=[r['points'] for r in ROWS if r['kind'] in ('rough','fairway','tee','green','driving_range')]
# The public-domain USGS 2021 aerial fills the short grass outside OSM's putting outlines.
turf += json.loads(Path(__file__).with_name('bad-little-nine-turf.json').read_text())['outlines']
# Aerials, the architect's photographs, and the 2020 ground contours agree: Shotgun's seven
# 'bunkers' are raised earth knobs; the two lumps in front of Stinger are also up, not down.
mounds = [poly(r) for r in ROWS if r['id'] in (1585870267,1585870268,1585870269,1585870270,1585870271,1585870272,1585870273,1585715170,1585715171)]
turf += [rings(m) for m in mounds]
five = next(poly(r) for r in ROWS if r['id']==1154998516)
island = next(poly(r) for r in ROWS if r['id']==1585870272)
# The little island in the middle is rough, not part of the putting surface.
# A very narrow slit to the closest edge expresses the interior ring in the engine's one-outline form.
from shapely.ops import nearest_points
a,b=nearest_points(island.exterior,five.exterior)
five_cut=five.difference(shapely.union_all([island,shapely.LineString([a,b]).buffer(.18)]))
assert five_cut.geom_type=='Polygon'
# Stinger's narrow trenches are absent in the OSM bunker layer. Their surveyed valleys and
# exposed bands are visible in the public USGS aerial; approximate the edges by hand.
trenches=[
 [(-112,-91),(-108,-99),(-104,-103),(-96,-106),(-87,-110),(-81,-112),(-76,-115),(-72,-114),(-72,-111),(-75,-109),(-83,-108),(-91,-105),(-99,-101),(-104,-97),(-108,-93),(-110,-89)],
 [(-73,-109),(-70,-113),(-68,-120),(-66,-122),(-64,-119),(-65,-112),(-67,-105),(-70,-101),(-73,-101),(-74,-104)],
 [(-54,-121),(-51,-117),(-52,-112),(-53,-107),(-55,-102),(-57,-97),(-59,-92),(-60,-86),(-61,-81),(-63,-78),(-65,-80),(-64,-87),(-62,-94),(-59,-101),(-57,-108),(-57,-114)],
]
# Do not paint sand over the surveyed green.
six=next(poly(r) for r in ROWS if r['id']==1155011165)
trenches=[rings(g) for b in trenches for g in getattr(shapely.Polygon(b).buffer(0).difference(six.buffer(.2)),'geoms',[shapely.Polygon(b).buffer(0).difference(six.buffer(.2))]) if g.geom_type=='Polygon' and g.area>1]

range_=next(r['points'] for r in ROWS if r['id']==1231427070)
# Compact upright lidar returns are interpreted as saguaros, an important part of the horizon and
# the course's character. Branch form is procedural; the height and ground position are surveyed.
from scipy.spatial import cKDTree
CACTI=json.loads(Path(__file__).with_name('bad-little-nine-cacti.json').read_text())['trees']
cactus_spots=cKDTree([r[:2] for r in CACTI])
def species(x,z,h,r,solid):
    if cactus_spots.query((x,z))[0] < 1.7: return None
    if h>3.5 and r<1.35: return 2
    return 0
# Contemporary course photographs show the small humps rising about two to three feet.
# Restore the measured mound footprints where the one-metre survey smoothed their relief.
def restore_knobs(D, W, S, E, N):
    from scipy.ndimage import distance_transform_edt
    from shapely import contains_xy
    gx,gz=np.meshgrid(np.arange(W,E)+.5-X0,Y0-(N-np.arange(int(N-S))-.5))
    out=D.copy()
    for p in mounds[:7]:
        # Restrict to Shotgun proper, excluding the two earthworks in the Stinger trench complex.
        if p.centroid.y > -128: continue
        inside=contains_xy(p,gx,gz)
        outside=contains_xy(p.buffer(2.2),gx,gz)&~contains_xy(p.buffer(.25),gx,gz)
        if not inside.any() or not outside.any():continue
        edge=float(np.median(D[outside]));rise=float(np.max(D[inside]))-edge
        missing=max(0,.85-rise)
        if not missing:continue
        bump=distance_transform_edt(inside);bump=bump/max(bump.max(),1)
        out+=missing*bump*bump*(3-2*bump)
    return out
def dem(W,S,E,N):
    import rasterio
    from rasterio.transform import from_origin
    from rasterio.warp import reproject,Resampling
    u='/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/AZ_MaricopaPinal_2020_B20/TIFF/USGS_1M_12_x42y374_AZ_MaricopaPinal_2020_B20.tif'
    D=np.full((int(N-S),int(E-W)),np.nan,np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'),rasterio.open(u) as d:
        reproject(rasterio.band(d,1),D,dst_transform=from_origin(W,N,1,1),dst_crs=26912,dst_nodata=np.nan,resampling=Resampling.bilinear)
    if not np.isfinite(D).all():raise ValueError('Incomplete USGS survey')
    return restore_knobs(D,W,S,E,N)
COURSE=dict(
    name='The Bad Little Nine',place='Scottsdale National, Arizona',
    blurb='Nine wicked par threes: rolling greens, trench bunkers, desert ridges and a final green scarcely a thousand square feet.',
    order=14,grade_greens=True,opening=5,epsg=26912,origin=(X0,Y0),toward=(X0,Y0+1),extent=EXTENT,cell=1,
    dem=['1m/Projects/AZ_MaricopaPinal_2020_B20/TIFF/USGS_1M_12_x42y374_AZ_MaricopaPinal_2020_B20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/AZ_MaricopaPinal_1_2020/'],
    add=dict(turf=turf, fairway=[range_],green=[rings(scaled),rings(five_cut)],bunker=trenches,dryRough=[rings(m) for m in mounds]),
    drop=dict(green=[tuple(tiny.representative_point().coords[0]),tuple(five.representative_point().coords[0])],bunker=[tuple(m.representative_point().coords[0]) for m in mounds]),
    water_classes=('pond',),level_tees=True,
    teeNames=['White'],look=dict(region='desert',bareEdge=True,sand='#e2c9a5',flag='#bc2624',stick='#f1e8d5',plants='sonoran',farTrees=['paloverde-a','paloverde-b','mesquite-a','saguaro-a']),
    practice=dict(range=dict(tee=coord(424436,3734447),toward=coord(424190,3734220),width=70,
        flags=[(75,-9),(125,16),(175,-14),(225,12),(275,-8),(325,0)]),
        putting=[coord(424457,3734523)],chipping=[coord(424505,3734495),coord(424556,3734499)]),
    trees=CACTI,species=[['paloverde-a','paloverde-b','mesquite-a'],['mesquite-a','mesquite-b','paloverde-a'],['saguaro-a','saguaro-c','saguaro-b']],treeSets=['trees-sonoran'],stimp=12,
    credits='Turf classification: USGS US Topo McDowell Peak 2021. Ground and lidar: USGS 3DEP, Maricopa/Pinal 2020. Course outlines: © OpenStreetMap contributors (ODbL), snapshot 2026-12-23. Horizon: Terrain Tiles, AWS. Reference only: USGS 2021 aerial and published course photographs; no photos reproduced.'
)
