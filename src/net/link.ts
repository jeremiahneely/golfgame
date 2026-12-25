import { VERSION, blowFrom, type Blow, type Down, type Member, type Move, type Refusal, type Up, type View } from './protocol';
import { Voice } from './voice';

/** Who is asking to join. */
export interface Me { name: string; golfer: string }
export type Why = Refusal | 'unreachable';
/** What to tell somebody who could not get in. */
export const REASONS: Record<Why, string> = {
  missing: 'No room has that code. Check it with whoever sent it.', full: 'That room already has four players.', version: 'The game has been updated. Reload the page and try again.',
  moved: 'You are playing in another window now.', bad: 'The room did not let you in. Reload the page and try again.', unreachable: 'The game could not reach the room. Check your connection and try again.',
};

const rooms = (): URL => new URL('/api/rooms', location.href);
/** Something secret that says this is the same player coming back. It never leaves for anybody but the server. */
function token(): string {
  try { const old = localStorage.getItem('veeter-friend'); if (old && old.length >= 16) return old; } catch { /* private windows */ }
  const made = crypto.randomUUID(); try { localStorage.setItem('veeter-friend', made); } catch { /* private windows */ } return made;
}
/** The room last joined, so that a page closed by accident finds its way back. */
export function lastRoom(): string | null { try { const { code, at } = JSON.parse(localStorage.getItem('veeter-room') ?? '{}') as { code?: string; at?: number }; return code && at && Date.now() - at < 12 * 3600_000 ? code : null; } catch { return null; } }
function remember(code: string | null): void { try { if (code) localStorage.setItem('veeter-room', JSON.stringify({ code, at: Date.now() })); else localStorage.removeItem('veeter-room'); } catch { /* private windows */ } }

/** Opens a new room and gives its code. */
export async function openRoom(): Promise<string> { const r = await fetch(rooms(), { method: 'POST' }), { code } = await r.json() as { code?: string }; if (!r.ok || !code) throw new Error('No room'); return code; }

/** Seconds of silence after which the line is checked, and then how long an answer may take. */
const QUIET = 12, ANSWER = 6;

/** The line to a room. It comes back by itself after a phone has been in a pocket or a tunnel. */
export class Link {
  view: View | null = null; you = -1;
  /** On the line right now. */
  on = false;
  /** Set once there is no coming back. */
  over: Why | 'left' | null = null;
  onView: (v: View) => void = () => {}; onMove: (seat: number, m: Move) => void = () => {}; onBlow: (from: number, b: Blow) => void = () => {};
  /** The line has dropped, come back or ended. */
  onChange: () => void = () => {};
  readonly voice = new Voice(this);
  private ws: WebSocket | null = null; private tries = 0; private retry = 0; private heard = 0; private asked = 0; private readonly beat: number;
  private readonly wake = (): void => { if (document.hidden || this.over) return; if (!this.ws || this.ws.readyState > WebSocket.OPEN) { this.tries = 0; this.connect(); } else this.check(true); };

  constructor(readonly code: string, public me: Me) {
    this.beat = window.setInterval(() => this.check(), 2000); document.addEventListener('visibilitychange', this.wake); addEventListener('online', this.wake); this.connect();
  }
  get mine(): Member | null { return this.view?.members.find((m) => m.seat === this.you) ?? null; }
  get host(): boolean { return !!this.view && this.view.host === this.you; }
  /** Settles once the room has answered. */
  ready(): Promise<View> {
    return new Promise((yes, no) => { const was = this.onChange, done = () => { if (this.view) { this.onChange = was; yes(this.view); } else if (this.over || this.tries > 2) { this.onChange = was; const why = this.over; this.end('unreachable'); no(new Error(why && why !== 'left' ? why : 'unreachable')); } }; this.onChange = () => { was(); done(); }; done(); });
  }

  private connect(): void {
    clearTimeout(this.retry); this.ws?.close(); const at = rooms(); at.protocol = at.protocol.replace('http', 'ws'); at.pathname += `/${this.code}`;
    const ws = this.ws = new WebSocket(at); this.heard = Date.now(); this.asked = 0;
    ws.onopen = () => { if (ws === this.ws) this.send({ k: 'join', version: VERSION, token: token(), name: this.me.name, golfer: this.me.golfer, voice: this.voice.card }, true); };
    ws.onmessage = (e) => { if (ws === this.ws) this.hear(String(e.data)); };
    ws.onclose = () => {
      if (ws !== this.ws) return; this.ws = null; this.on = false; if (this.over) return;
      this.tries++; this.retry = window.setTimeout(() => this.connect(), Math.min(5000, 300 * 2 ** this.tries)); this.onChange();
    };
  }
  /** A phone that has changed network can hold a dead line open for minutes, so silence is looked into. */
  private check(now = false): void {
    const ws = this.ws, t = Date.now(); if (!ws || this.over) return; if (this.asked) { if (this.heard >= this.asked) this.asked = 0; else if (t - this.asked > ANSWER * 1000) this.drop(); return; }
    if (ws.readyState === WebSocket.CONNECTING) { if (t - this.heard > 10_000) this.drop(); return; }
    if (now || t - this.heard > QUIET * 1000) { this.asked = t; try { ws.send('ping'); } catch { this.drop(); } }
  }
  private drop(): void { const ws = this.ws; if (!ws) return; ws.onopen = ws.onmessage = null; const closed = ws.onclose; ws.onclose = null; ws.close(); closed?.call(ws, new CloseEvent('close')); }
  private hear(text: string): void {
    this.heard = Date.now(); if (text === 'pong') return;
    if (text[0] === 's') { try { this.onMove(Number(text[1]), JSON.parse(text.slice(2)) as Move); } catch { /* not for us */ } return; }
    let m: Down; try { m = JSON.parse(text) as Down; } catch { return; }
    if (m.k === 'view') { const first = !this.on; this.view = m.view; this.you = m.you; this.on = true; this.tries = 0; if (first) remember(this.code); this.voice.sync(); this.onView(m.view); if (first) this.onChange(); }
    else if (m.k === 'blow') { const b = blowFrom(m); if (b) this.onBlow(m.from, b); }
    else if (m.k === 'call') void this.voice.hear(m.from, m.call);
    else if (m.k === 'ice') this.voice.servers(m.servers);
    else if (m.k === 'no') { if (m.why === 'missing') remember(null); this.end(m.why); }
  }
  send(m: Up, joining = false): void { if (this.ws?.readyState === WebSocket.OPEN && (this.on || joining)) this.ws.send(JSON.stringify(m)); }
  move(m: Move): void { if (this.on && this.ws?.readyState === WebSocket.OPEN && this.ws.bufferedAmount < 4096) this.ws.send(`s${JSON.stringify(m)}`); }
  /** Says goodbye, so that nobody waits. */
  leave(): void { this.send({ k: 'leave' }); remember(null); this.end('left'); }
  private end(why: Why | 'left'): void { if (this.over) return; this.over = why; this.on = false; this.voice.end(); clearInterval(this.beat); clearTimeout(this.retry); document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake); const ws = this.ws; this.ws = null; if (ws) setTimeout(() => ws.close(), 200); this.onChange(); }
}
