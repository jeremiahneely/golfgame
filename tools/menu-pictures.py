"""Prepares the menu pictures: gives the raw frames from tools/menu-pictures.mjs one warm grade and writes public/menu.

    python3 tools/menu-pictures.py <folder of frames> [--portrait-crops]

For a MENU_FAST capture, --portrait-crops fills the mobile image slots from
real widescreen frames only when a separately rendered portrait is absent.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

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
    # Frames drawn large for smooth edges come down to the size the menus load.
    size = (900, 1600) if name.endswith('-tall') else (1920, 1080)
    if im.width > size[0]:
        im = im.resize(size, Image.LANCZOS)
    im.save(OUT / f'{name}.webp', quality=80, method=6)
    if '--portrait-crops' in sys.argv[2:] and name.endswith(('-view', '-golfer')):
        portrait = f.with_name(f'{f.stem}-tall.png')
        if not portrait.exists():
            width = round(im.height * 9 / 16)
            ImageOps.fit(im, (width, im.height), centering=(.62 if name.endswith('-golfer') else .17 if name == 'old-macdonald-view' else .5, .5)).save(OUT / f'{name}-tall.webp', quality=85, method=6)
    if name.endswith('-view'):
        im.resize((480, 270), Image.LANCZOS).save(OUT / f'{name[:-5]}-thumb.webp', quality=78, method=6)
