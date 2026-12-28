"""Cart paths for Greatest Hits: Parkland. The holes come from fifteen clubs, so their own paths lead nowhere here: all of these are new.

Each path is the cheapest way over the finished ground from a green to the next tee and on along the hole, where fairways, slopes and
sand cost much and a line a few steps outside the mown edge costs little. Ground that already has a path is cheap, so paths join.
"""
import math

import numpy as np, shapely
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

import fantasy_parkland_survey as land

STEP = 2
W, S, E, N = land.WINDOW
SHAPE = ((N - S) // STEP, (E - W) // STEP)
WAYS = [(1, 0), (0, 1), (1, 1), (1, -1), (2, 1), (1, 2), (2, -1), (1, -2)]


def painted(polys):
    polys = [p for p in polys if not p.is_empty]
    return rasterize(polys, SHAPE, transform=from_origin(W, N, STEP, STEP), all_touched=True).astype(bool) if polys else np.zeros(SHAPE, bool)


def away(polys): return nd.distance_transform_edt(~painted(polys)) * STEP


class Paths:
    def __init__(self, shapes, water, solid, bridges):
        h = land.ground(); self.h = h[1::2, 1::2]; mown, green, tee, sand, wet = away(shapes['fairway']), away(shapes['green']), away(shapes['tee']), away(shapes['bunker']), away(water); self.wet = wet
        cost = 1 + 7 * (mown == 0) + 1.6 * land.ramp(7, 1, mown) * (mown > 0) + .7 * land.ramp(14, 60, mown) + 60 * land.ramp(9, 5, green) + 40 * land.ramp(3.5, 1.5, tee) + 40 * land.ramp(4, 1.5, sand) + 5 * land.ramp(8, 4, wet)
        blocked = (wet < 3) | (away(solid) < 3) | (self.h < 2); over = painted([shapely.LineString(b).buffer(1.6, cap_style='flat') for b in bridges]); blocked &= ~over; cost[over] = 1; cost[blocked] = 4000
        parts, _ = nd.label(~blocked, np.ones((3, 3))); self.joined = parts == np.bincount(parts[parts > 0]).argmax()  # an island green can't be driven to
        self.cost, self.laid, self.lines = cost, np.zeros(SHAPE, bool), []

    def cell(self, p): return int((N - p[1]) / STEP), int((p[0] - W) / STEP)

    def graph(self):
        n = self.cost.size; at = np.arange(n).reshape(SHAPE); c = np.where(self.laid, np.minimum(self.cost, .3), self.cost); rows, cols, vals = [], [], []
        for di, dj in WAYS:
            a = (slice(0, SHAPE[0] - di), slice(max(0, -dj), SHAPE[1] - max(0, dj))); b = (slice(di, SHAPE[0]), slice(max(0, dj), SHAPE[1] - max(0, -dj))); run = math.hypot(di, dj) * STEP
            steep = np.abs(self.h[a] - self.h[b]) / run; v = (c[a] + c[b]) / 2 * run * (1 + (steep / .1) ** 2 * 1.2); rows += [at[a].ravel(), at[b].ravel()]; cols += [at[b].ravel(), at[a].ravel()]; vals += [v.ravel(), v.ravel()]
        return coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(n, n)).tocsr()

    def lay(self, *stops, width=2.4, kind='cart'):
        """A path through the stops in turn."""
        g = self.graph()
        for a, b in zip(stops, stops[1:]):
            i, j = (np.ravel_multi_index(self.cell(p), SHAPE) for p in (a, b)); lo = np.array([min(a[0], b[0]) - 150, min(a[1], b[1]) - 150]); dist, back = dijkstra(g, indices=i, return_predecessors=True, limit=np.inf)
            run = [j]
            while run[-1] != i: run.append(back[run[-1]])
            r, c = np.unravel_index(run[::-1], SHAPE); assert self.cost[r, c].max() < 1000, ('a path is forced through something', a, b, [(int(W + q * STEP), int(N - p * STEP)) for p, q in zip(r, c) if self.cost[p, q] >= 1000][:3])
            new = ~self.laid[r, c]; k = 0  # only the parts where there is no path yet
            while k < len(r):
                if not new[k]: k += 1; continue
                e = k
                while e < len(r) and new[e]: e += 1
                lo_, hi = max(0, k - 1), min(len(r), e + 1); pts = np.c_[W + (c[lo_:hi] + .5) * STEP, N - (r[lo_:hi] + .5) * STEP]
                if hi - lo_ > 2: self.lines.append(dict(line=self.eased(pts), width=width, kind=kind))
                k = e
            self.laid[r, c] = True

    @staticmethod
    def eased(p):
        """Without the steps of the grid: the ends stay where they are."""
        if len(p) < 5: return p.tolist()
        q = p.copy()
        for _ in range(12): q[1:-1] = q[1:-1] * .5 + (q[:-2] + q[2:]) * .25
        return [list(v) for v in shapely.LineString(q).simplify(.25).coords]

    def beside(self, polys, toward, gap=8):
        """The best spot for a path to stop beside something, on the side that looks toward a point."""
        off = away(polys); x, y = W + (np.arange(SHAPE[1]) + .5) * STEP, N - (np.arange(SHAPE[0]) + .5) * STEP; far = np.hypot(x[None] - toward[0], y[:, None] - toward[1])
        near = off[self.joined].min(); gap = max(gap, near + 2)
        score = np.where(self.joined & (off > gap - 2) & (off < gap + 3), self.cost * 14 + far * .35, 1e9); i, j = np.unravel_index(score.argmin(), SHAPE); return float(x[j]), float(y[i])
