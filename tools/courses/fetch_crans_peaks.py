import json, pathlib,urllib.request,hashlib
import os
P=pathlib.Path(os.getenv('CRANS_CACHE','crans-source-cache'));P.mkdir(parents=True,exist_ok=True)
for key in ('2615-1084','2555-1074'):
 url=f'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissaltiregio/items/swissaltiregio_{key}'
 try:
  r=json.load(urllib.request.urlopen(url,timeout=30))
  for name,a in r['assets'].items():
   if name.endswith('.xyz.zip') and '2056_5728' in name:
    p=P/name
    if p.exists():break
    with urllib.request.urlopen(a['href'],timeout=90) as f,open(p,'wb') as out:
     while (b:=f.read(1<<20)):out.write(b)
    if a.get('checksum:multihash') and a['checksum:multihash'].lower()!='1220'+hashlib.sha256(p.read_bytes()).hexdigest():
     p.unlink();raise RuntimeError('hash mismatch')
    print(name,p.stat().st_size,flush=True);break
 except Exception as e:print(key,e,flush=True)
