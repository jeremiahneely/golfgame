#!/usr/bin/env python3
"""Serialize the geographic Alpine horizon's actual elevations and the existing renderer heights
for a per-course snow/rock overlay (standard materials compatible with both renderer backends)."""
import sys,os,base64,json,zipfile,numpy as np
from scipy import ndimage as nd
from pathlib import Path
ROOT=Path(sys.argv[1]);cache=Path(os.getenv('CRANS_CACHE','crans-source-cache'))
a=np.load(cache/'overlay.npz')
far=a['far'];alt=a['absolute'];rad=a['rad'];dist=a['actualDist']
# sparse overlay only after the mountains begin. Geometry follows the same triangulation and
# camera radius arrangement as the shared horizon. Keep the genuinely measured values.
s=np.flatnonzero(rad>=2200)[0];f=far[s:];h=alt[s:];scale=max(.1,np.abs(f).max()/32760)
# difference actual altitude minus game height captures compressed range and curvature.
sample=np.stack([np.rint(f/scale),np.rint(h)]).astype('<i2')
out=ROOT/'src/courses/crans-sur-sierre-skyline.ts'
encoded=base64.b64encode(sample.tobytes()).decode()
peaks=[]
for path in sorted(cache.glob('swissaltiregio_*.xyz.zip')):
 with zipfile.ZipFile(path) as z:
  name=next(x for x in z.namelist() if x.endswith('.xyz'))
  with z.open(name) as file: xyz=np.loadtxt(file,skiprows=1,dtype=np.float32)
 e0,n0=(int(x)*1000 for x in path.name.split('_')[1].split('-'))
 i=np.floor((xyz[:,1]-n0)/10).astype(int);j=np.floor((xyz[:,0]-e0)/10).astype(int)
 a=np.full((1000,1000),-9999,np.float32);q=(i>=0)&(i<1000)&(j>=0)&(j<1000);a[i[q],j[q]]=xyz[q,2];del xyz
 # 100m geographic sample spacing. Max over 70m capture exact sharp summit height
 # rather than risking losing the pinnacle between cells.
 a=nd.maximum_filter(a,size=7)[5::10,5::10]
 peaks.append(dict(e0=e0+55,n0=n0+55,step=100,n=a.shape[0],samples=base64.b64encode(np.rint(a).astype('<i2').tobytes()).decode()))
out.write_text('// Generated from SwissALTIRegio + public terrain tile relief.\nexport const bands = '+str(s)+';\nexport const scale = '+str(scale)+';\nexport const packed = "'+encoded+'";\nexport const peaks = '+json.dumps(peaks,separators=(',',':'))+';\n')
print('snow mesh',sample.shape,'peak patches',len(peaks),'bytes',out.stat().st_size)
