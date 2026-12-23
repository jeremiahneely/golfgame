"""Turns Poly Haven photographs (CC0) into the clubhouse interiors' floors, woodwork and walls.

    pip install numpy pillow
    python tools/room-textures.py [download cache dir]

Each picture is evened out around one grey, so src/render/room.ts can stain or paint it any colour.
"""
import sys, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

CACHE = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/polyhaven')
OUT = Path(__file__).resolve().parent.parent / 'public/assets'
SITE = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'


def fetch(name, kind):
    f = CACHE / f'{name}_{kind}_1k.jpg'
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(f'{SITE}{name}/{f.name}', headers={'User-Agent': 'curl/8'})).read())
    return Image.open(f).convert('RGB')


def paintable(name, out, contrast=1.0):
    a = np.asarray(fetch(name, 'diff')).astype(np.float32)
    a = (a / a.mean((0, 1)) - 1) * contrast + 1
    # Keep a third of the colour differences, or stained boards all turn the same brown.
    grey = a.mean(2, keepdims=True)
    Image.fromarray(np.clip((grey + (a - grey) * .35) * 178, 0, 255).astype(np.uint8)).save(OUT / f'{out}.webp', quality=80, method=6)


def bumps(name, out):
    fetch(name, 'nor_gl').resize((512, 512), Image.LANCZOS).save(OUT / f'{out}.webp', quality=82, method=6)


paintable('wood_floor', 'room-boards', 1.15)
paintable('terracotta_floor_tiles', 'room-tiles', .8)
bumps('terracotta_floor_tiles', 'room-tiles-normal')
paintable('oak_veneer_03', 'room-grain', 2.4)
bumps('clay_plaster', 'room-plaster-normal')
