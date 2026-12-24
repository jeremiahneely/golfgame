/** The pieces every screen is built from, in the menus and during play. */
export interface Choice { label: string; hint?: string; go?: boolean; act: () => void }

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (text) e.textContent = text; if (className) e.className = className; return e;
}
export function box(className: string, ...content: (Node | string)[]): HTMLDivElement { const d = el('div', '', className); d.append(...content); return d; }
export function buttons(choices: Choice[], className = 'buttons'): HTMLElement {
  return box(className, ...choices.map((c) => { const b = el('button', c.label, c.go ? 'go' : ''); if (c.hint) b.append(el('small', c.hint)); b.onclick = c.act; return b; }));
}
export function segment<T extends string>(label: string, options: readonly (readonly [T, string])[], value: T, set: (v: T) => void): HTMLElement {
  const seg = box('seg'), row = box('row', el('span', label), seg); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', label);
  for (const [v, name] of options) {
    const b = el('button', name); b.setAttribute('aria-pressed', String(v === value));
    b.onclick = () => { seg.querySelectorAll('button').forEach((k) => k.setAttribute('aria-pressed', String(k === b))); set(v); };
    seg.append(b);
  }
  return row;
}
/** The name of the game as it is always written. */
export function wordmark(tag: 'h1' | 'div' = 'div'): HTMLElement { const w = el(tag, '', 'wordmark'), golf = el('span', 'Golf'); golf.append(el('i', '+')); w.append(el('span', 'Veeter'), ' ', golf); return w; }

/** Arrow keys move between the buttons on screen, to the nearest one that way. True when the key was used. */
export function arrows(root: HTMLElement, e: KeyboardEvent): boolean {
  const way = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[e.code];
  if (!way || ['INPUT', 'SELECT'].includes((e.target as HTMLElement).tagName)) return false;
  const all = [...root.querySelectorAll<HTMLElement>('button:not(:disabled)')].filter((b) => b.offsetParent), from = document.activeElement as HTMLElement | null;
  if (!all.length) return false;
  e.preventDefault();
  if (!from || !all.includes(from)) { all[0].focus(); return true; }
  const a = from.getBoundingClientRect(); let best: HTMLElement | null = null, least = Infinity;
  for (const b of all) {
    if (b === from) continue;
    const r = b.getBoundingClientRect();
    // How far on the next one starts, and how far off to the side it lies; one that overlaps sideways is straight ahead.
    const on = way[0] ? (way[0] > 0 ? r.left - a.right : a.left - r.right) : way[1] > 0 ? r.top - a.bottom : a.top - r.bottom;
    const aside = way[0] ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right);
    const middle = way[0] ? Math.abs(r.top + r.bottom - a.top - a.bottom) : Math.abs(r.left + r.right - a.left - a.right);
    if (on < -2) continue;
    const score = on + aside * 4 + middle * 0.1; if (score < least) { least = score; best = b; }
  }
  best?.focus(); best?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return true;
}
