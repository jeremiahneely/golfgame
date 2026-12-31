"""Build assets/sounds from the checked-in listening-ready recording bank.

The archive contains trimmed and leveled mono WAV takes and encoded loop audio,
the WAV takes going out as FLAC (needs ffmpeg),
including exact retained recorded clips. Attribution and changes are in
public/assets/sounds-CREDITS.txt. No network access or synthesis is required.
Run: python3 tools/build-sounds.py
"""
import base64,io,json,subprocess,wave,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'public/assets'
payload=bytearray();index={'clips':{},'loops':{}}
def append(data):
 if len(payload)%2:payload.append(0)
 at=len(payload);payload.extend(data);return at
with zipfile.ZipFile(ROOT/'tools/recordings/recorded-bank.zip') as bank:
 info=json.loads(bank.read('index.json'))
 for name,takes in info['clips'].items():
  index['clips'][name]=[]
  for take in takes:
   data=bank.read(take)
   if take.endswith('.wav'):
    with wave.open(io.BytesIO(data)) as w:
     assert w.getnchannels()==1 and w.getsampwidth()==2 and w.getcomptype()=='NONE',take
     rate=w.getframerate();pcm=w.readframes(w.getnframes())
    # FLAC loses nothing and is about half the download of the raw samples. Rate 0 tells the game to decode it.
    flac=subprocess.run(['ffmpeg','-v','error','-f','s16le','-ar',str(rate),'-ac','1','-i','-','-map_metadata','-1','-fflags','+bitexact','-flags','+bitexact','-compression_level','12','-metadata_header_padding','0','-f','flac','-'],input=pcm,capture_output=True,check=True).stdout
    index['clips'][name].append([append(flac),len(flac),0])
   else:
    index['clips'][name].append([append(data),len(data),0])
 for name,(take,seconds,start) in info['loops'].items():
  if name=='tyres':continue  # Nothing plays it.
  data=bank.read(take);index['loops'][name]=[append(data),len(data),seconds]+([] if start is None else [start])
(OUT/'sounds.json').write_text(json.dumps(index,separators=(',',':'))+'\n')
(OUT/'sounds.b64.txt').write_text(base64.b64encode(payload).decode()+'\n')
print(f'{len(payload):,} packed bytes; {sum(map(len,index["clips"].values()))} takes; {len(index["loops"])} loops')
