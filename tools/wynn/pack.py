"""Packs the Wynn's scenery for the game: the Strip from skyline.py, the waterfall and the pavilion from course.py, and the
Sphere's pictures from sphere_art.py. Run with a Python that has bpy, pyproj, rasterio and Pillow.

    python3 tools/wynn/pack.py

Writes public/assets/wynn-scenery.b64.txt (the layout is at `export` in skyline.py), src/courses/wynn/floors.json (the
floors of the towers, for the game to paint) and public/assets/wynn-sphere.webp.
"""
import base64, json, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
import skyline as sk
import course as own

def take(make, names):
    """Runs `make` into empty parts and gives them back under other names."""
    sk.parts.clear(); make(); return {names[k]: v for k, v in sk.parts.items()}

strip = take(lambda: (sk.buildings(), sk.sphere(), sk.wheel(), sk.strat(), sk.guitar(), sk.eiffel(), sk.monorail()), dict(glass='glass', solid='solid', screen='screen'))
fall = take(own.waterfall, dict(solid='rock', water='water'))
tent = take(own.pavilion, dict(solid='tent', glass='tentwall'))
sk.parts.clear(); sk.parts.update({**strip, **fall, **tent})
blob = sk.export(Path(tempfile.gettempdir()) / 'wynn-scenery.bin')
(ROOT / 'public/assets/wynn-scenery.b64.txt').write_text(base64.b64encode(blob).decode())
hexed = lambda c: '#' + ''.join(f'{min(255, round(k * 255)):02x}' for k in c)
(ROOT / 'src/courses/wynn/floors.json').write_text(json.dumps([[hexed(g), hexed(l), share] for g, l, _, share in sk.STYLES]) + '\n')
assert len(sk.STYLES) <= 16, len(sk.STYLES)
subprocess.run([sys.executable, str(HERE / 'sphere_art.py')], check=True)
shutil.copy(sk.OUT / 'sphere.webp', ROOT / 'public/assets/wynn-sphere.webp')
