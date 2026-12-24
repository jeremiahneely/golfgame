"""MacDonald Golf Course, Wichita, Kansas. City course since 1913; par 72.
Mapped routing, fairways, ponds, mature cottonwoods, and first tee practice range.
"""
import json,os,sys,math
from pathlib import Path
import numpy as np,shapely
from pyproj import Transformer
from scipy import ndimage as nd
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import macdonald_survey as survey
MAP=json.loads((HERE/'macdonald-map.json').read_text())
X0,Y0=MAP['frame'];ROWS=MAP['elements'];HOLES=MAP['holes']
LL=Transformer.from_crs(26914,4326,always_xy=True)
def poly(r):return shapely.Polygon(r['points']).buffer(0)
def geom(r):return shapely.LineString(r['points']) if r['kind']=='path' else poly(r)
def wkb(r):
    return shapely.to_wkb(shapely.transform(geom(r),lambda p:np.column_stack(LL.transform(X0+p[:,0],Y0-p[:,1]))))
cache=Path(os.environ.get('COURSE_CACHE','/tmp/course-cache'))/'macdonald';cache.mkdir(parents=True,exist_ok=True)
def seed(name,rows):np.save(cache/f'{name}.npy',np.array(rows or [None],dtype=object),allow_pickle=True)
seed('land',[dict(geometry=wkb(r),**{'class':r['kind']},source_tags=list(r['tags'].items())) for r in ROWS if r['kind'] in ('green','fairway','tee','bunker','driving_range')])
seed('water',[dict(geometry=wkb(r),**{'class':'pond'},source_tags=list(r['tags'].items())) for r in ROWS if r['kind']=='water'])
seed('houses',[dict(geometry=wkb(r),height=None,num_floors=None) for r in ROWS if r['kind']=='building'])
seed('ways',[dict(geometry=wkb(r),**{'class':r['tags'].get('highway','path')},subclass=None,subtype='road',road_flags=[]) for r in ROWS if r['kind']=='path'])
seed('lots',[dict(geometry=wkb(r),**{'class':'parking'},source_tags=list(r['tags'].items())) for r in ROWS if r['kind']=='parking'])
if not (cache/'photo.npy').exists():np.save(cache/'photo.npy',survey.photo())
dem,cloud,around=survey.dem,survey.cloud,survey.around
property_=shapely.Polygon(MAP['bounds'])
# Reject trees growing through mapped tees, bunkers, greens, ponds and actual mown strips. 
# Mapped fairway ribbons were trimmed where aerial shows merely rough trails. Mature cottonwoods 
# are retained along the real course's side corridors. New 2020 range excludes former trees.
exclusions=shapely.union_all([poly(r).buffer(.8 if r['kind']=='fairway' else 1.8) for r in ROWS if r['kind'] in ('green','tee','bunker','water','fairway')])
shapely.prepare(exclusions)
range_land=shapely.Polygon([(600,704),(600,425),(621,383),(677,368),(693,426),(690,690),(676,710)])
def species(x,z,h,r,solid):
    p=shapely.Point(x,z)
    if h<3 or r<1.4 or exclusions.contains(p) or range_land.contains(p):return None
    # Dense, established city canopy, primarily broadleaf; very distant residential
    # trees are thinned and isolated spikes rejected as poles.
    far=property_.distance(p)
    if far>95 and ((int(x*7)+int(z*3))%3 or h<4):return None
    if h>13 and r<2:return None
    if h>14:return 0 # cottonwood
    if h>7:return 1 # elm/hackberry
    return 2
# Actual bridge footprints, tagged OSM and confirmed in NAIP, bridge top follows each
# surveyed bank elevation rather than the smooth hydro-enforced water bed.
D=dem(survey.W,survey.S,survey.E,survey.N)
base=float(D[0,0])
def height(p):
    x,z=p
    return float(nd.map_coordinates(D,[[Y0-survey.N+z-.5],[X0-survey.W+x-.5]],order=1,mode='nearest')[0])-base
decks=[]
for r in ROWS:
    if r.get('id') in ('1127611068','1299189677','1299190017'):
        a,b=r['points'];top=[round(height(a)+.22,2),round(height(b)+.22,2)]
        decks.append(dict(line=r['points'],width=2.8,top=top,thick=.25,kind='wood',rail=.7))
# Existing principal building uses its measured roof and visible pale facade.
COURSE=dict(felled=[(731.5, 568.5), (1058.0, 720.5), (814.5, 1073.0)],name='MacDonald Golf Course',place='Wichita, Kansas',order=65,opening=17,
  blurb='Wichita’s historic 1913 municipal golf course, with mature cottonwoods, narrow tree-lined fairways and a network of parkland ponds.',
  epsg=26914,origin=(X0,Y0),toward=(X0,Y0+1),extent=survey.EXTENT,cell=1.25,
  aerial='USGSNAIPImagery',roof_tint=True,bounds=MAP['bounds'],practice=MAP['practice'],
  lots=True,water_classes=('pond',),clear_paths=True,level_tees=False,strict=False,
  decks=decks,
  # The raised north hall of the clubhouse, read from the 2018 lidar.
  buildings=[dict(outline=[(579.5,1235),(591.4,1236.5),(589,1254.7),(577.1,1253.1)],base=-5.49,eaves=4.9,ridge=6.9,roof='hip',kind='house',wall='#c6bdb0',roofColour='#7d776d',trim='#746455')],
 paint={(577.5,1260.5):dict(kind='clubhouse',wall='#c6bdb0',roofColour='#d9d6cc',trim='#746455')},
  species=[['cottonwood','cottonwood-broad','cottonwood-vase'],['elm-a','elm-b','hardwood-b'],['elm-a','elm-b','juniper-a']],
  treeSets=['trees','trees-cottonwood','trees-juniper','trees-georgia'],
  min_tree=3,max_tree=34,look=dict(stars=2, region='woods',forest=True,sand='#ded2af',flag='#205238',stick='#f0f0df',birds=True,farTrees=['elm-a','elm-b','cottonwood']),
  teeNames=['Blue','White','Gold','Red','Silver'],stimp=10,windFrom=180,
  credits='Terrain: USGS 3DEP Kansas Statewide 2018 1 m lidar DTM. Canopy: Meta & WRI High Resolution Canopy Height Maps v2 (CC BY 4.0, model-estimated from Maxar imagery; 23 Dec 2026). Turf, tee and range tracing: USGS NAIP public-domain imagery. OpenStreetMap contributors (ODbL), snapshot 23 Dec 2026. Official City of Wichita card and First Tee Greater Wichita public facility description. Horizon: Terrain Tiles, AWS. No proprietary photos redistributed.')
