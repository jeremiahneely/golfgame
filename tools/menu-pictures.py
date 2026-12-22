"""Prepares the menu pictures: gives the raw frames from tools/menu-pictures.mjs one warm grade and writes public/menu.

    python3 tools/menu-pictures.py <folder of frames>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).parent.parent / 'public/menu'


def curves():
    """Lookup tables: a gentle S for contrast, warm lights and slightly green shadows."""
    x = np.linspace(0, 1, 256)
    s = x + 0.16 * (x - 0.5) * (1 - np.abs(2 * x - 1)) * 2 - 0.012
    warm = x ** 1.5
    return np.concatenate([np.clip((s * k + lift * (1 - x) ** 3) * 255, 0, 255) for k, lift in ((1 + 0.045 * warm, 0.0), (1 + 0.008 * warm, 0.012), (1 - 0.075 * warm, 0.008))]).astype(int).tolist()


OUT.mkdir(parents=True, exist_ok=True)
table = curves()
for f in sorted(Path(sys.argv[1]).glob('f-*.png')):
    name = f.stem[2:]
    im = Image.open(f).convert('RGB').point(table)
    im.save(OUT / f'{name}.webp', quality=80, method=6)
    if name.endswith('-view'):
        im.resize((480, 270), Image.LANCZOS).save(OUT / f'{name[:-5]}-thumb.webp', quality=78, method=6)
