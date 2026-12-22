import type { CourseInfo } from './data';

const NS = 'http://www.w3.org/2000/svg';
const make = (tag: string, attrs: Record<string, string | number>): SVGElement => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
const path = (p: number[], close = true): string => { let s = ''; for (let i = 0; i < p.length; i += 2) s += `${i ? 'L' : 'M'}${p[i]} ${p[i + 1]}`; return close ? `${s}Z` : s; };

/** The whole course from above, north up, with the chosen holes numbered. `pick` makes the numbers buttons. */
export function courseMap(d: CourseInfo, holes: readonly number[], pick?: (hole: number) => void): SVGElement {
  const all = d.holes.flatMap((h) => h.line), xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2 === 1);
  const pad = 45, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) + pad - x0, h = Math.max(...ys) + pad - y0, u = Math.max(w / 1.15, h) / 100;
  const svg = make('svg', { class: 'coursemap', viewBox: `${x0} ${y0} ${w} ${h}`, role: 'img', 'aria-label': 'Map of the course' });
  for (const kind of ['fairway', 'water', 'green', 'sand'] as const) svg.append(make('path', { class: kind, d: d.map[kind].map((p) => path(p)).join('') }));
  for (const hole of d.holes) {
    const on = holes.includes(hole.number), l = hole.line, n = l.length, g = make('g', { class: on ? 'hole on' : 'hole' });
    g.append(make('path', { d: path(l, false), fill: 'none', 'stroke-width': u * 0.75 }));
    if (on || pick) {
      // The number sits a little way off the tee, along the first leg.
      const len = Math.hypot(l[2] - l[0], l[3] - l[1]) || 1, x = l[0] + ((l[2] - l[0]) / len) * u * 1.5, y = l[1] + ((l[3] - l[1]) / len) * u * 1.5, r = u * 2.5;
      const t = make('text', { x, y: y + r * 0.42, 'font-size': r * 1.25, 'text-anchor': 'middle' }); t.textContent = String(hole.number);
      g.append(make('circle', { cx: x, cy: y, r }), t, make('circle', { class: 'pin', cx: l[n - 2], cy: l[n - 1], r: u * 0.8 }));
      if (pick) { g.append(make('circle', { cx: x, cy: y, r: r * 2, fill: 'transparent', stroke: 'none', class: 'hit' })); g.classList.add('pick'); g.addEventListener('click', () => pick(hole.number)); }
    }
    svg.append(g);
  }
  return svg;
}
