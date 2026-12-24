#!/usr/bin/env python3
"""Build the course assets from the prepared, open Swiss surveys and audited OSM outlines.
Usage: CRANS_SOURCE=/path/to/prepared/sources CRANS_CACHE=/path/to/cache python build_crans.py /path/to/golfgame
Requires numpy, scipy, rasterio, pyproj, shapely, Pillow. Run horizon_crans.py first."""
from geometry_crans import *
import sys,base64,math
from scipy import ndimage as nd
from rasterio.transform import from_origin
from rasterio.warp import reproject,Resampling
from rasterio.features import rasterize
import rasterio
P=Path(os.getenv('CRANS_SOURCE','/tmp/world-crans'));cache=Path(os.getenv('CRANS_CACHE','crans-source-cache'))
ROOT=Path(sys.argv[1]);OUT=ROOT/'public/assets';OUT.mkdir(exist_ok=True,parents=True);ID='crans-sur-sierre'
XMIN,XMAX,ZMIN,ZMAX=EXTENT;CELL=1.0
nx,nz=round((XMAX-XMIN)/CELL)+1,round((ZMAX-ZMIN)/CELL)+1
at=from_origin(X0+XMIN-CELL/2,Y0-ZMIN+CELL/2,CELL,CELL)
xs,zs=np.linspace(XMIN,XMAX,nx),np.linspace(ZMIN,ZMAX,nz)
def readtiles(paths,band=1,resampling=Resampling.bilinear):
 out=np.full((nz,nx),np.nan,np.float32)
 for p in paths:
  with rasterio.open(p) as ds:
   temp=np.full_like(out,np.nan)
   reproject(rasterio.band(ds,band),temp,dst_crs='EPSG:2056',dst_transform=at,dst_nodata=np.nan,resampling=resampling,num_threads=1)
   m=np.isfinite(temp);out[m]=temp[m]
 return out
ground=readtiles([*P.glob('terrain/*_2_*.tif'),*P.glob('terrain/*_0.5_*.tif')])
assert np.isfinite(ground).all(),np.isfinite(ground).mean()
top=readtiles(P.glob('surface/*.tif'));nv=~np.isfinite(top);top[nv]=ground[nv]
height=np.maximum(0,top-ground)
# Color ortho used as observed turf coverage and roof shade, no copyrighted image texture.
color=np.stack([readtiles(P.glob('ortho/*.tif'),i) for i in (1,2,3)])
color=np.nan_to_num(color,nan=105)
def sample(a,x,z):return nd.map_coordinates(a,[(np.asarray(z)-ZMIN)/CELL,(np.asarray(x)-XMIN)/CELL],order=1,mode='nearest')
base=round(float(sample(ground,[0],[0])[0]),2)
surf=ground.copy()
def localgrid(p,pad):
 x0,z0,x1,z1=p.bounds
 i0=max(0,int((x0-XMIN-pad)/CELL));i1=min(nx,int((x1-XMIN+pad)/CELL)+2)
 j0=max(0,int((z0-ZMIN-pad)/CELL));j1=min(nz,int((z1-ZMIN+pad)/CELL)+2)
 x,z=np.meshgrid(xs[i0:i1],zs[j0:j1]);return (slice(j0,j1),slice(i0,i1)),x,z
# Tees are measured pads. Keep their locations fixed; level only their shallow surveyed surfaces
# as the shared builder does, never move the bunkers or bend the terrain under the actual fairway.
for p in tee:
 sl,x,z=localgrid(p,4);q=shapely.contains_xy(p,x,z);a=surf[sl]
 if q.sum()<5:continue
 plane=np.linalg.lstsq(np.c_[x[q]-x[q].mean(),z[q]-z[q].mean(),np.ones(q.sum())],a[q],rcond=None)[0]
 plane[:2]*=min(1,.014/max(1e-6,float(np.hypot(*plane[:2]))));plane[2]=np.median(a[q])
 flat=plane[0]*(x-x[q].mean())+plane[1]*(z-z[q].mean())+plane[2]
 room=shapely.distance(p,shapely.points(x,z));mix=np.clip((3.2-room)/3.2,0,1);mix=mix*mix*(3-2*mix)
 surf[sl]=a*(1-mix)+flat*mix
# The 2026 #7 green shape and tee extension are in current OSM. The pre-remodel
# lidar is still the best source for terrain underneath: smooth only tiny surface
# irregularities inside the remodeled footprint, retaining all surrounding grade.
g=greens[6];sl,x,z=localgrid(g,3);q=shapely.contains_xy(g,x,z)
a=surf[sl];d=shapely.distance(g,shapely.points(x,z));mix=np.clip((2-d)/2,0,1)*.45
surf[sl]=a*(1-mix)+nd.gaussian_filter(a,1.2)*mix
# Building footprints with real canopy/surface elevations separated from ground.
building_data=[];roof_exclusion=[]
for p,t,i in houses:
 if not p.intersects(window) or p.area<16:continue
 sl,x,z=localgrid(p,1);inside=shapely.contains_xy(p.buffer(-.5),x,z)
 if inside.sum()<4:continue
 h=height[sl][inside];floor=ground[sl][inside];rgb=color[:,sl[0],sl[1]][:,inside]
 try:level=float(t.get('building:levels',2))
 except ValueError:level=2
 fallback=3.2*level+1
 high=float(np.percentile(h,85));low=float(np.percentile(h,30))
 if high<2:high=fallback;low=max(2.8,high-2.0)
 roof=t.get('roof:shape','')
 flat=(roof=='flat' or high-low<.9 or p.area>600 and roof not in ('gabled','hipped'))
 eaves=high if flat else max(2.3,min(low,high-1.1))
 ridge=max(eaves,min(high,eaves+7.0))
 darkest=np.percentile(rgb.sum(0),25);sampled=rgb[:,rgb.sum(0)>=darkest]
 med=np.median(sampled,axis=1).clip(45,190).astype(int)
 tint='#%02x%02x%02x'%tuple(med)
 wall='#d7cbad' if p.area>160 else '#d4c5af'
 kind='clubhouse' if i=='1174715093' else 'shed' if p.area<45 else 'house'
 # The Le Sporting building is an actual dark slate roof, cream facade and balcony complex.
 if kind=='clubhouse':wall='#ddceb0';tint='#777571'
 building_data.append(dict(outline=coords(p.simplify(.35)),base=round(float(np.percentile(floor,15))-base,2),eaves=round(eaves,2),ridge=round(ridge,2),roof='flat' if flat else 'hip',kind=kind,wall=wall,roofColour=tint,trim='#66513c'))
 roof_exclusion.append(p.buffer(2))
# Water surface level from surveyed water bed/surface sample; courts and pools retain their real boundaries.
water_data=[]
for p,i in water:
 if not p.intersects(window) or p.area<6:continue
 sl,x,z=localgrid(p,0);q=shapely.contains_xy(p,x,z)
 if not q.any():continue
 water_data.append(dict(outline=coords(p),level=round(float(np.median(ground[sl][q]))-base,2),**({'walled':True} if i==914168274 else {})))
# Tree crowns from DSM-DTM (2022/2024). Distinct maxima, watershed attribution in 1m
# cells, canopy radius from local measured footprint. Trunks only on native/rough.
# Nearby tree crowns can legitimately overhang fairways; a peak inside mown grass
# represents canopy overhang or survey mismatch, not a trunk rooted in mown grass.
# Exclude mown surfaces and roofs from crown seed placement, preserving all adjacent woodland.
exclusions=[*roof_exclusion,*greens,*tee,*bunkers,*fairways,*[g for g,i in water]]
# road only: narrow cart paths still allow genuine overhanging crowns; trunk on path not allowed.
exclusions.extend(LineString(r['line']).buffer(r['width']/2+.35) for r in roads if len(r['line'])>=2)
# north-up rasters in LV95, transform local x,z to LV95.
from shapely.affinity import scale,translate
def world(g):return translate(scale(g,xfact=1,yfact=-1,origin=(0,0)),X0,Y0)
masked=rasterize(((world(p),1) for p in exclusions),out_shape=height.shape,transform=at,fill=0,dtype='uint8').astype(bool)
can=np.where(~masked,np.minimum(height,42),0).astype(np.float32)
smooth=nd.gaussian_filter(can,.85)
peaks=(smooth==nd.maximum_filter(smooth,size=5))&(smooth>3.0)
rr,cc=np.where(peaks);tree=[]
# cheap peak area local footprint measured in disk, excluding surfaces and neighboring crowns.
for r,c in zip(rr,cc):
 h=float(can[r,c]);h=max(h,float(smooth[r,c]))
 if h<3.3 or h>40:continue
 x=XMIN+c*CELL;z=ZMIN+r*CELL
 p=Point(x,z)
 off=bounds.distance(p)
 if off>60 and (int(x)+int(z)*3)%2:continue
 q=can[max(0,r-7):min(nz,r+8),max(0,c-7):min(nx,c+8)]
 radius=float(np.clip(math.sqrt(float((q>max(2.0,h*.33)).sum())/math.pi)*.8,1.3,5.8))
 if radius<1.4:continue
 # Needle silhouettes for local spruce and larch (species not individually surveyed).
 # Existing slim pine silhouettes best represent larch; use tall-trunk conifer meshes
 # on the course margins, broadleaf where the crown is wide.
 k=0 if radius/h<.30 or h>15 else 1
 tree.append([round(x,1),round(z,1),round(h,1),round(radius,1),k])
print('trees',len(tree),'buildings',len(building_data),flush=True)
# Turf cover for damp Alpine parkland. Aerial highlights forest in dark shade; low
# confidence roof/shadow pixels stay grass rather than fake desert.
red,grn,blu=color[:,::2,::2];light=red+grn+blu
lawn=np.clip(.78+(grn-red)/(light+1)*2.0,0.44,1)
cover=np.round(lawn*255).astype(np.uint8)
del top,height,smooth,can,masked,color
# Actual surveyed panorama is sampled as native geographic terrain, below a course-specific
# vertex-colour snow/rock overlay. It is serialized with the existing horizon contract.
hh=np.load(cache/'horizon.npz');abs_=hh['absolute'];rad=hh['rad'];dist=hh['dist']
raw_rel=abs_-base-dist[:,None]**2/(2*6371000*1.16)
far=raw_rel*rad[:,None]/dist[:,None]
r0,r1=float(rad[0]),float(rad[-1]);RINGS,SPOKES=far.shape
hscale=max(.004,float(np.max(np.abs(surf-base)))/32760)
fscale=max(.1,float(np.max(np.abs(far)))/32760)
def outlines(geoms):return [dict(outline=coords(g.simplify(.18))) for g in geoms if not g.is_empty]
assert len(greens)>=18
data=dict(id=ID,name='Crans-sur-Sierre',place='Crans-Montana, Switzerland',opening=7,holes=holes,bounds=coords(bounds.simplify(.3)),elevation=base,heading=0,latitude=round(LL.transform(X0,Y0)[1],5),longitude=round(LL.transform(X0,Y0)[0],5),grid=dict(x=XMIN,z=ZMIN,nx=nx,nz=nz,cell=CELL,scale=hscale),horizon=dict(rings=RINGS,spokes=SPOKES,r0=r0,r1=r1,x=-210,z=200,scale=fscale),cover=dict(x=XMIN,z=ZMIN,nx=cover.shape[1],nz=cover.shape[0],cell=2),greens=outlines(greens),fairways=outlines(fairways),bunkers=outlines(bunkers),tees=outlines(tee),practice=practice,water=water_data,washes=[],straw=[],waste=[],paths=roads,buildings=building_data,decks=[],trees=tree,town=[],teeNames=['Black','White','Yellow','Blue','Red'],species=[['pine-a','pine-b'],['elm-a','elm-b','hardwood-b']],treeSets=['trees','trees-georgia'],look=dict(region='woods',forest=True,native=False,reeds=False,birds=True,stillWater=True,sand='#e8ded1',flag='#d12e35',stick='#f4efe4',farTrees=['pine-a','pine-b','elm-b']),stimp=10.5,windFrom=230,credits='Ground, canopy and orthophoto: © swisstopo (swissALTI3D 2024, swissSURFACE3D 2022, swissimage 2023). Alpine horizon: © swisstopo swissALTIRegio and Terrain Tiles (AWS). Geometry © OpenStreetMap contributors, ODbL, Dec 23 2026. Tournament references: Omega European Masters 2026 & Golf Club Crans-sur-Sierre. No copyrighted photos reproduced.')
def compact(p,v):p.write_text(json.dumps(v,separators=(',',':')))
compact(OUT/f'{ID}.json',data)
(OUT/f'{ID}.b64.txt').write_text(base64.b64encode(np.rint((surf-base)/hscale).astype('<i2').tobytes()+np.rint(far/fscale).astype('<i2').tobytes()+cover.tobytes()).decode())
lengths=[LineString([h['tees'][0],*h['line'],list(greens[h['green']].centroid.coords[0])]).length/.9144 for h in holes]
for h,m in enumerate(lengths):print('hole',h+1,'actual',round(m),'official tournament',yard_ref[h])
card=dict(id=ID,name=data['name'],place=data['place'],blurb='Alpine championship parkland, the Omega European Masters layout with real Rhone Valley views, steep wooded approaches and five tee sets.',holes=18,par=sum(pars),yards=round(sum(lengths)/10)*10,order=43)
(ROOT/f'src/courses/{ID}.json').write_text(json.dumps(card,indent=2)+'\n')
# The data-only course-specific alpine overlay contains exact horizon geometry vertices and
# per-vertex surface colour, using actual altitude and slope for late-summer snow/rock.
np.savez_compressed(cache/'overlay.npz',far=far,absolute=abs_,rad=rad,actualDist=dist,base=base)
print('course elevation',base,'terrain range',surf.min(),surf.max(),'horizon',float(np.min(far)),float(np.max(far)),'size MB',round((OUT/f'{ID}.b64.txt').stat().st_size/1e6,2),flush=True)
