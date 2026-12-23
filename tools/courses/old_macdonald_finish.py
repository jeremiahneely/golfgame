"""Correct the mapped fifteenth green's fine-scale surface after course generation.

The state mosaic's 15th green contains excess slope/ridges relative to playable game greens:
median 12% grade on the mapped green, with seeded game putts rolling back off.
Keep its surveyed average level and broader mound; compress the elevation
range over the putting surface, tapering the adjustment gently into the
fringe. This is deliberately limited to the affected green and its immediate
surroundings, not a terrain replacement. Run after fetch_course old-macdonald.
"""
from pathlib import Path
import base64, json
import numpy as np
import shapely
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2] / 'public/assets'
def main():
    p=ROOT/'old-macdonald.json'
    d=json.loads(p.read_text())
    # The note makes the operation idempotent on an existing asset.
    note=' Fine putting relief on the 15th is inferred.'
    if d['credits'].endswith(note): return
    b=ROOT/'old-macdonald.b64.txt'; raw=base64.b64decode(b.read_text()); g=d['grid']; n=g['nx']*g['nz']
    ground=np.frombuffer(raw,dtype='<i2',count=n).reshape(g['nz'],g['nx']).astype(np.float32)*g['scale']
    P=shapely.Polygon(d['greens'][d['holes'][14]['green']]['outline'])
    x0,z0,x1,z1=P.bounds; x=g['x']+np.arange(g['nx'])*g['cell']; z=g['z']+np.arange(g['nz'])*g['cell']
    ii=np.where((x>=x0-18)&(x<=x1+18))[0]; jj=np.where((z>=z0-18)&(z<=z1+18))[0]
    xx,zz=np.meshgrid(x[ii],z[jj]); on=shapely.contains_xy(P,xx,zz)
    a=ground[np.ix_(jj,ii)]
    smooth=nd.gaussian_filter(a,1.2)
    med=float(np.median(smooth[on]))
    # Retain 42% of the surveyed elevation variations. Approximate actual
    # green contour within the larger measured mound, without flattening it.
    gentle=med+(smooth-med)*.42
    dist=shapely.distance(P,shapely.points(xx,zz)); blend=np.clip(1-dist/12,0,1);blend=blend*blend*(3-2*blend)
    ground[np.ix_(jj,ii)]=a+(gentle-a)*blend
    # Keep untouched terrain, horizon, cover and rough exactly as generated.
    result=np.round(ground/g['scale']).clip(-32767,32767).astype('<i2').tobytes()
    b.write_text(base64.b64encode(result+raw[n*2:]).decode())
    d['credits']+=note;p.write_text(json.dumps(d,separators=(',',':')))
    print('15th green prepared; median height preserved',med)

if __name__=='__main__':main()
