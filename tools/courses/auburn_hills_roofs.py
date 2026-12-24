import json,numpy as np,shapely,rasterio
from scipy import ndimage as nd
from pathlib import Path
m=json.load(open('auburn-hills-map.json'));f=np.load('lidar-grid-9.npz')
with rasterio.open('dem.tif') as ds:D=ds.read(1)
A=np.load('naip-1m.npy');h=f['top']-D
R,G,B,N=np.moveaxis(A.astype(np.float32),-1,0);ndvi=(N-R)/(N+R+1)
mask=(h>2.2)&(h<15)&(ndvi<.14)&((R+G+B)/3>63)&(G<R+16)
mask=nd.binary_opening(nd.binary_closing(mask,iterations=1),iterations=1)
labels,n=nd.label(mask);slices=nd.find_objects(labels)
existing=shapely.union_all([shapely.Polygon(r['points']).buffer(2.2) for r in m['elements'] if r['kind']=='building'])
edge=shapely.Polygon(m['bounds']).difference(shapely.union_all([shapely.Polygon(r) for r in m['outside']])).buffer(2)
roofs=[]
for i,sl in enumerate(slices,1):
 if not sl:continue
 a,b=np.nonzero(labels[sl]==i); nn=len(a)
 if not 28<=nn<=1100:continue
 x=b+sl[1].start-165+.5; z=a+sl[0].start+775+.5
 p=shapely.MultiPoint(np.c_[x,z]).minimum_rotated_rectangle
 if p.geom_type!='Polygon' or not 25<=p.area<1.62*nn or existing.intersects(p) or edge.intersects(p) or edge.distance(p)>180:continue
 q=np.asarray(p.exterior.coords); l=np.linalg.norm(np.diff(q,axis=0),axis=1)
 if min(l)<3.7 or max(l)/min(l)>3.2:continue
 p=p.buffer(.6,join_style='mitre')
 roofs.append(dict(kind='building',id=f'lidar-roof-{i}',points=[[round(a,2),round(b,2)] for a,b in list(p.exterior.coords)[:-1]],tags={'source':'USGS 3DEP B5/NAIP rectangle'}))
print('measured extra roof rectangles',len(roofs))
Path('extra-roofs.json').write_text(json.dumps(roofs,separators=(',',':')))
