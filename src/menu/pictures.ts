import { CARDS } from '../course/catalogue';
import { box, el } from './parts';

type Kind = 'view' | 'golfer';
const EVERY = 9000;
const tall = () => innerWidth < innerHeight * 0.85;
const url = (course: string, kind: Kind) => `./menu/${course}-${kind}${tall() ? '-tall' : ''}.webp`;

/** The small picture of a course. */
export function thumb(course: string): HTMLImageElement { const i = el('img'); i.src = `./menu/${course}-thumb.webp`; i.alt = ''; i.width = 480; i.height = 270; i.draggable = false; return i; }

/** A golfer from the chest up, or only the face for a button. */
export function portrait(golfer: string, face = false): HTMLImageElement { const i = el('img'); i.src = `./menu/golfers/${golfer}${face ? '-face' : ''}.webp`; i.alt = ''; [i.width, i.height] = face ? [144, 144] : [640, 800]; i.draggable = false; return i; }

/** The picture behind the menus. One is held at a time, besides the moment one fades into the next. */
export class Backdrop {
  readonly element = box('backdrop');
  private wanted = '';
  private timer = 0;

  constructor() { addEventListener('resize', () => { const [course, kind] = this.wanted.split('|'); if (course) void this.swap(course, kind as Kind); }); }

  show(course: string, kind: Kind): void { clearInterval(this.timer); void this.swap(course, kind); }
  /** Goes round all the courses, starting with one. */
  tour(first: string): void {
    let i = CARDS.findIndex((c) => c.id === first); this.show(first, 'golfer');
    this.timer = window.setInterval(() => { if (!document.hidden) void this.swap(CARDS[i = (i + 1) % CARDS.length].id, 'golfer'); }, EVERY);
  }
  /** Lets go of the picture during play. */
  rest(): void { clearInterval(this.timer); this.wanted = ''; this.element.replaceChildren(); }

  private async swap(course: string, kind: Kind): Promise<void> {
    const key = `${course}|${kind}`, src = url(course, kind); this.wanted = key;
    if ((this.element.lastElementChild as HTMLImageElement | null)?.getAttribute('src') === src) return;
    const next = el('img'); next.src = src; next.alt = '';
    try { await next.decode(); } catch { return; }
    if (this.wanted !== key || src !== url(course, kind)) return;
    const old = [...this.element.children]; this.element.append(next);
    setTimeout(() => old.forEach((o) => o.remove()), 900);
  }
}
