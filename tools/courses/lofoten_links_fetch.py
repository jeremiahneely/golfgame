import urllib.request, urllib.parse, subprocess, pathlib, concurrent.futures, json, time
D=pathlib.Path(__import__('sys').argv[1]); D.mkdir(parents=True,exist_ok=True)
ua='Veeter Golf course geographic research'
def get(url,name):
 print(name,flush=True)
 for n in range(3):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':ua}),timeout=180) as r:
    (D/name).write_bytes(r.read());print(name,(D/name).stat().st_size,flush=True);return
  except Exception as e:
   print(name,e,flush=True);time.sleep(3)
 raise RuntimeError(name)
def wcs(kind,bbox,res,name):
 p={'service':'WCS','version':'1.0.0','request':'GetCoverage','coverage':f'nhm_{kind}_topo_25833','crs':'EPSG:25833','response_crs':'EPSG:25833','bbox':','.join(map(str,bbox)),'resx':res,'resy':res,'format':'GeoTIFF'}
 u=f'https://wcs.geonorge.no/skwms1/wcs.hoyde-{kind}-nhm-25833?'+urllib.parse.urlencode(p)
 get(u,name)
jobs=[]
for kind in ['dtm','dom']:
 for y0,y1,suffix in [(7579700,7581000,'south'),(7581000,7582300,'north')]:
  jobs.append((kind,(463400,y0,465700,y1),1,f'{kind}-{suffix}.tif'))
jobs.append(('dtm',(454000,7565000,476000,7586000),10,'dtm-regional-10m.tif'))
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
 futures=[ex.submit(wcs,*job) for job in jobs]
 for f in concurrent.futures.as_completed(futures): f.result()
