"""Derive exposed-rock outlines from georeferenced visual reference and Kartverket DTM.
Usage: python lofoten_links_rock.py <1m UTM aerial JPG> <survey folder>
The aerial must be north-up EPSG:25833, bbox 463640,7580430,465280,7581760.
Only the geographic outlines, not image pixels, are written.
"""
import os, sys, json, numpy as np, shapely
from PIL import Image
from scipy import ndimage as nd
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from pathlib import Path
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
os.environ['LOFOTEN_SURVEY']=sys.argv[2]
import lofoten_links_survey as terra
m=json.loads((ROOT/'lofoten-links-map.json').read_text()); X,Y=m['frame']; W,S,E,N=(463645,7580485,465215,7581665)
s=terra.Survey((W,S,E,N)); im=np.asarray(Image.open(sys.argv[1]))[7581760-N:7581760-S,W-463640:E-463640].astype('float32')
assert im.shape[:2]==s.SHAPE
def mask(rs):
 return rasterize([shapely.transform(shapely.Polygon(p).buffer(0),lambda xy: np.c_[xy[:,0]+X,Y-xy[:,1]]) for p in rs],s.SHAPE,transform=from_origin(W,N,1,1),all_touched=True).astype(bool)
play=mask([r['points'] for r in m['elements'] if r['kind'] in ('green','fairway','tee','bunker','driving_range','water','building')])
beach=mask(m['beach'])
paths=rasterize([shapely.transform(shapely.LineString(r['points']).buffer(2.2),lambda xy: np.c_[xy[:,0]+X,Y-xy[:,1]]) for r in m['elements'] if r['kind']=='path'],s.SHAPE,transform=from_origin(W,N,1,1),all_touched=True).astype(bool)
inside=mask([m['bounds']])
g=s.raw; slope=np.hypot(*np.gradient(nd.gaussian_filter(np.nan_to_num(g),.7))); near=nd.distance_transform_edt(~s.wet)
r,gr,b=im.transpose(2,0,1); ex=gr-(r+b)/2; lum=(r+gr+b)/3
# Grey/brown exposed bedrock and boulder fields, not green turf or scrub.
nonveg=(ex<14)&(gr-r<8)&(lum<163)&(lum>35)
# On the rock platform the sandy grey tide flats are actual weathered stone.
coast=(near<125) & (g>terra.SEA-.15)&((g<terra.SEA+15)|(slope>.25))
rough=nd.uniform_filter(nonveg.astype('float32'),3)>.58
exposure=(coast | (inside & (slope>.25) & (g>terra.SEA+2))) & rough & (s.up<1.4)
# Lower shore often dark even at low resolution; keep measured steep bedrock.
steep=(near<85)&((slope>.42)|(g<terra.SEA+1.8))&(g>terra.SEA-.2)
# Preserve the obvious pale sand of the three beaches, except dark rock outcrops.
sand=(beach & ((lum>143)|(~rough)) | ((near<45)&(lum>164)&(ex<15)&(gr-r<7)&(g<terra.SEA+5))) & (slope<.39)
rock=nd.binary_closing(exposure|steep,iterations=2)&~s.wet&~play&~sand&~paths
rock=nd.binary_opening(rock,iterations=1)
# preserve actual narrow rock ribs by incorporating original steep classification
rock|=steep&~s.wet&~play&~sand&~paths
sand=sand&~rock&~s.wet&~play&~paths
def rings(a,area=9):
 out=[]
 for p,_ in shapes(a.astype('uint8'),mask=a,transform=from_origin(W,N,1,1)):
  q=shapely.geometry.shape(p).buffer(0).simplify(.8)
  def visit(q):
   if q.geom_type!='Polygon':
    for g in getattr(q,'geoms',[]): visit(g)
   elif q.area>=area:
    if q.interiors:
     _,y,_,y2=q.interiors[0].bounds; h=(y+y2)/2; a,b,c,d=q.bounds
     visit(q.intersection(shapely.box(a-1,b-1,c+1,h)));visit(q.intersection(shapely.box(a-1,h,c+1,d+1)))
    else:out.append([[round(x-X,1),round(Y-y,1)] for x,y in list(q.exterior.coords)[:-1]])
  visit(q)
 return out
# Actual aerial is comparison only; export geodetic outlines, never image bytes.
result={'rock':rings(rock),'beach':rings(sand,5)}
print('class area',rock.sum(),sand.sum(),'polys',len(result['rock']),len(result['beach']))
(ROOT/'lofoten-links-rock.json').write_text(json.dumps(result,separators=(',',':')))
