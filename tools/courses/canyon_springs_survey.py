"""Canyon Springs' own survey: the 2021 Texas StratMap lidar (TxGIO), 50 cm spacing, classed into ground, plants and roofs.

The tiles are in Texas South Central feet; everything handed on is UTM 14N metres. About 1.3 GB is fetched once.
"""
import os, shutil, urllib.request
from pathlib import Path

import laspy, numpy as np
from pyproj import Transformer
from scipy import ndimage as nd

CACHE = Path('/tmp/course-cache/canyon-springs')
BOX = (549350, 3281750, 551650, 3283550)
SHAPE = (BOX[3] - BOX[1], BOX[2] - BOX[0])
TILES = ['2998213a1', '2998213a2', '2998213a3', '2998213a4', '2998213b1', '2998213b3']
URL = 'https://tnris-data-warehouse.s3.amazonaws.com/LCD/collection/stratmap-2021-28cm-50cm-bexar-travis/items/lpc/stratmap-2021-50cm-bexar-travis_%s.laz'
FOOT = 1200 / 3937


def points():
    """Every return in the box, as x and y from its corner, height, class, strength and echo number."""
    CACHE.mkdir(parents=True, exist_ok=True)
    out = []
    for tile in TILES:
        have = CACHE / f'{tile}.npz'
        if not have.exists():
            raw = CACHE / f'{tile}.laz'
            with urllib.request.urlopen(URL % tile, timeout=300) as r, open(raw, 'wb') as w:
                shutil.copyfileobj(r, w, 1 << 22)
            keep = []
            with laspy.open(raw) as d:
                move = Transformer.from_crs(d.header.parse_crs().sub_crs_list[0], 26914, always_xy=True)
                for p in d.chunk_iterator(4_000_000):
                    x, y = move.transform(np.asarray(p.x), np.asarray(p.y))
                    m = (x > BOX[0]) & (x < BOX[2]) & (y > BOX[1]) & (y < BOX[3])
                    keep.append(((x[m] - BOX[0]).astype(np.float32), (y[m] - BOX[1]).astype(np.float32), (np.asarray(p.z)[m] * FOOT).astype(np.float32),
                                 np.asarray(p.classification)[m].astype(np.uint8), np.asarray(p.intensity)[m].astype(np.uint16),
                                 np.asarray(p.return_number)[m].astype(np.uint8), np.asarray(p.number_of_returns)[m].astype(np.uint8)))
            raw.unlink()
            np.savez(have, **{k: np.concatenate([part[i] for part in keep]) for i, k in enumerate(('x', 'y', 'z', 'c', 'i', 'rn', 'nr'))})
        out.append(np.load(have))
    return {k: np.concatenate([d[k] for d in out]) for k in ('x', 'y', 'z', 'c')}


def ground():
    """Heights at 1 m, rows from the north, from the returns classed as ground."""
    have = CACHE / 'ground.npy'
    if not have.exists():
        p = points(); w, h = BOX[2] - BOX[0], BOX[3] - BOX[1]; g = p['c'] == 2
        at = (np.clip(h - p['y'][g], 0, h - 1).astype(int), np.clip(p['x'][g], 0, w - 1).astype(int))
        total, count = np.zeros((h, w)), np.zeros((h, w))
        np.add.at(total, at, p['z'][g]); np.add.at(count, at, 1)
        out = np.where(count > 0, total / np.maximum(count, 1), np.nan).astype(np.float32)
        gaps = np.isnan(out)
        np.save(have, out[tuple(nd.distance_transform_edt(gaps, return_distances=False, return_indices=True))])
    return np.load(have)


def dem(W, S, E, N):
    rows, cols = np.arange(N - .5, S, -1), np.arange(W + .5, E, 1)
    return nd.map_coordinates(ground(), np.meshgrid(BOX[3] - rows - .5, cols - BOX[0] - .5, indexing='ij'), order=1, mode='nearest').astype(np.float32)


def cloud(W, S, E, N, roofs):
    """Ground and plants, every other return, and the roofs of mapped buildings, whose heights the builder measures.
    Other returns classed as buildings would plant trees on houses, and wires would plant them in the air."""
    p = points()
    m = np.flatnonzero(np.isin(p['c'], (2, 3, 4, 5, 6)))[::2]
    out = np.c_[p['x'][m].astype(np.float64) + BOX[0], p['y'][m].astype(np.float64) + BOX[1], p['z'][m], p['c'][m]]
    roof = out[:, 3] == 6
    keep = ~roof; keep[roof] = roofs(out[roof, 0], out[roof, 1])
    return out[keep]
