from concurrent.futures import ThreadPoolExecutor
import urllib.request,urllib.parse, pathlib,time
W,S,E,N=630835,4169765,634105,4171225
DEM="https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
NAIP="https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage"
def fetch(fn,service,params):
 p=pathlib.Path(fn);u=service+"?"+urllib.parse.urlencode(params)
 for i in range(3):
  if p.exists() and p.stat().st_size>20000:return
  try:
   with urllib.request.urlopen(u,timeout=90) as r: b=r.read()
   if len(b)<20000: raise ValueError(b[:400])
   p.write_bytes(b);print(fn,len(b),flush=True);return
  except Exception as e:print(fn,"retry",e,flush=True);time.sleep(3)
common=dict(bboxSR=26914,imageSR=26914,format='tiff',f='image')
jobs=[('dem.tif',DEM,dict(**common,bbox=f'{W},{S},{E},{N}',size=f'{E-W},{N-S}',pixelType='F32'))]
for w in [630000,631000,632000,633000,634000]:
 for s in [4169000,4170000,4171000]:
  if w+1000 < W or s+1000 < S or w>E or s>N:continue
  # clip exports to actual DEM grid; tiled at full metre (adequate for mapping), some overlap none
  a,b,c,d=max(w,W),max(s,S),min(w+1000,E),min(s+1000,N)
  jobs.append((f'naip-{a}-{b}.tif',NAIP,dict(**common,bbox=f'{a},{b},{c},{d}',size=f'{2*(c-a)},{2*(d-b)}',pixelType='U8')))
with ThreadPoolExecutor(4) as ex:list(ex.map(lambda j:fetch(*j),jobs))
