"""Run the shared course compiler with optional existing coarse horizon tiles.
Use TEX_COARSE_HORIZON=1 where the z14 cache is unavailable: z12 only for
near-horizon samples. Native 1m DTM still governs all detailed gameplay turf.
Without the flag, use the standard full-detail course compiler.
"""
from pathlib import Path
import sys,os
tool=Path(__file__).resolve().parent.parent/'fetch_course.py'
sys.argv=[str(tool),'tex-consolver'];source=tool.read_text()
if os.getenv('TEX_COARSE_HORIZON')=='1':
 needle='def terrain(e, n, zoom):\n'
 assert needle in source
 source=source.replace(needle,needle+'    if zoom == 14: zoom = 12\n',1)
exec(compile(source,str(tool),'exec'),dict(__file__=str(tool),__name__='__main__'))
