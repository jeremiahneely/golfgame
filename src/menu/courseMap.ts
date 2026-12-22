import type { AreaKind } from '../course/practice';
import type { CourseInfo, MiniInfo } from './data';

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

/** The mini golf from above, with every hole numbered at its tee. */
export function miniMap(m: MiniInfo): SVGElement {
  const all = m.concrete.flat(), xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2 === 1), pad = 2, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) + pad - x0, h = Math.max(...ys) + pad - y0;
  const svg = make('svg', { class: 'coursemap mini', viewBox: `${x0} ${y0} ${w} ${h}`, role: 'img', 'aria-label': 'Map of the mini golf' });
  svg.append(make('path', { class: 'slab', 'fill-rule': 'evenodd', d: m.concrete.map((p) => path(p)).join('') }), make('path', { class: 'green', d: m.holes.map((k) => path(k.carpet)).join('') }));
  m.holes.forEach((k, i) => {
    const g = make('g', { class: 'hole on' }), [x, y] = k.tee, t = make('text', { x, y: y + 0.62, 'font-size': 1.8, 'text-anchor': 'middle' }); t.textContent = String(i + 1);
    g.append(make('circle', { cx: x, cy: y, r: 1.45 }), t, make('circle', { class: 'pin', cx: k.cup[0], cy: k.cup[1], r: 0.42 })); svg.append(g);
  });
  return svg;
}

/** The practice ground from above, north up, with the chosen part marked. */
export function practiceMap(d: CourseInfo, chosen: AreaKind, pick: (kind: AreaKind) => void): SVGElement {
  const { areas, map } = d.practice, all = areas.flatMap((a) => [...a.at, ...(a.to ?? [])]), xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2 === 1);
  const pad = 40, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) + pad - x0, h = Math.max(...ys) + pad - y0, u = Math.max(w / 1.15, h) / 100;
  const svg = make('svg', { class: 'coursemap', viewBox: `${x0} ${y0} ${w} ${h}`, role: 'img', 'aria-label': 'Map of the practice ground' });
  for (const kind of ['fairway', 'water', 'green', 'sand'] as const) svg.append(make('path', { class: kind, d: map[kind].map((p) => path(p)).join('') }));
  const taken: number[][] = [];
  for (const a of [...areas].sort((p, q) => Number(p.kind === chosen) - Number(q.kind === chosen))) {
    const g = make('g', { class: a.kind === chosen ? 'hole on pick' : 'hole pick' }), r = u * 3.4;
    if (a.to) g.append(make('path', { d: path([...a.at, ...a.to], false), fill: 'none', 'stroke-width': u * 0.75 }));
    // One green can be for both putting and chipping, so its two marks stand side by side.
    let [x] = a.at; const y = a.at[1]; while (taken.some(([p, q]) => Math.hypot(p - x, q - y) < r * 2)) x += r * 2.1; taken.push([x, y]);
    const t = make('text', { x, y: y + r * 0.4, 'font-size': r * 1.15, 'text-anchor': 'middle' }); t.textContent = a.name[0];
    g.append(make('circle', { cx: x, cy: y, r }), t, make('circle', { cx: x, cy: y, r: r * 1.8, fill: 'transparent', stroke: 'none', class: 'hit' }));
    g.addEventListener('click', () => pick(a.kind)); svg.append(g);
  }
  return svg;
}
