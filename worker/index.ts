import { DurableObject } from 'cloudflare:workers';
import { CODE, LETTERS, type Down, type Up } from '../src/net/protocol';
import { Room, type RoomData } from './room';

interface Env { ROOMS: DurableObjectNamespace<GameRoom> }

/** The longest message a game has reason to send, and how many of them in a second. */
const LONGEST = 2048, MOST = 45;
/** A room nobody has touched for this long is forgotten. */
const STALE = 24 * 3600_000;
const letters = (): string => Array.from(crypto.getRandomValues(new Uint8Array(CODE)), (b) => LETTERS[b % LETTERS.length]).join('');

/** Only /api comes here. Everything else is a file, which costs no request. */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url), path = /^\/api\/rooms(?:\/([A-Z]{5}))?$/.exec(url.pathname); if (!path) return new Response('Not found', { status: 404 });
    // Other sites have no business opening rooms here.
    const from = request.headers.get('Origin'); if (from && new URL(from).host !== url.host) return new Response('Forbidden', { status: 403 });
    if (!path[1]) {
      if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
      for (let k = 0; k < 6; k++) { const code = letters(); if (await env.ROOMS.getByName(code).open(code)) return Response.json({ code }); }
      return new Response('No free code', { status: 503 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    return env.ROOMS.getByName(path[1]).fetch(request);
  },
} satisfies ExportedHandler<Env>;

/** One room. It sleeps while nobody says anything, so whatever must last is kept in storage and on the sockets. */
export class GameRoom extends DurableObject<Env> {
  private room: Room | null = null;
  private readonly pace = new WeakMap<WebSocket, { since: number; n: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => { const d = await ctx.storage.get<RoomData>('room'); if (d) this.room = new Room(d); });
  }

  /** Claims this code for a new group. False when it is taken. */
  async open(code: string): Promise<boolean> { if (this.room) return false; this.room = Room.open(code, Date.now()); await this.keep(); return true; }

  async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(server);
    if (!this.room) { this.say(server, { k: 'no', why: 'missing' }); server.close(4004, 'missing'); }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, text: string | ArrayBuffer): Promise<void> {
    if (typeof text !== 'string' || text.length > LONGEST || !this.fair(ws)) { ws.close(4008, 'too much'); return; }
    const seat = seatOf(ws);
    if (text[0] === 's') { if (seat !== null) this.others(ws, `s${seat}${text.slice(1)}`); return; }
    let m: Up; try { m = JSON.parse(text) as Up; } catch { return; } if (!m || typeof m !== 'object' || !this.room) return; const now = Date.now();
    if (m.k === 'join') {
      const got = this.room.join(m, now); if ('why' in got) { this.say(ws, { k: 'no', why: got.why }); ws.close(4003, got.why); return; }
      // The same player from a second window, or back before the old connection was missed.
      for (const w of this.ctx.getWebSockets()) if (w !== ws && seatOf(w) === got.seat) { w.serializeAttachment(null); this.say(w, { k: 'no', why: 'moved' }); w.close(4001, 'moved'); }
      ws.serializeAttachment({ seat: got.seat }); await this.changed(now); return;
    }
    if (seat === null) return;
    if (m.k === 'blow') { const { to, what, vx, vz, v } = m; if ([to, vx, vz, v].every(Number.isFinite)) for (const w of this.ctx.getWebSockets()) if (seatOf(w) === to && to !== seat) this.say(w, { k: 'blow', from: seat, to, what, vx, vz, v }); return; }
    if (this.room.take(seat, m, now)) await this.changed(now);
    if (m.k === 'leave') { ws.serializeAttachment(null); ws.close(1000, 'bye'); }
  }
  async webSocketClose(ws: WebSocket): Promise<void> { await this.lost(ws); }
  async webSocketError(ws: WebSocket): Promise<void> { await this.lost(ws); }
  private async lost(ws: WebSocket): Promise<void> { const seat = seatOf(ws), now = Date.now(); if (seat !== null && this.room?.drop(seat, now)) await this.changed(now, ws); }

  async alarm(): Promise<void> {
    const now = Date.now(), r = this.room; if (!r) return;
    if (!this.ctx.getWebSockets().length && now - r.data.used >= STALE) { this.room = null; await this.ctx.storage.deleteAll(); return; }
    if (r.tick(now)) await this.changed(now); else await this.wake(now);
  }

  private fair(ws: WebSocket): boolean { const now = Date.now(); let p = this.pace.get(ws); if (!p || now - p.since > 1000) this.pace.set(ws, p = { since: now, n: 0 }); return ++p.n <= MOST; }
  private say(ws: WebSocket, m: Down): void { try { ws.send(JSON.stringify(m)); } catch { /* already gone */ } }
  private others(from: WebSocket, text: string): void { for (const w of this.ctx.getWebSockets()) if (w !== from && seatOf(w) !== null) try { w.send(text); } catch { /* already gone */ } }
  private async keep(): Promise<void> { await this.ctx.storage.put('room', this.room!.data); await this.wake(Date.now()); }
  private async wake(now: number): Promise<void> { await this.ctx.storage.setAlarm(this.room!.due(now) ?? now + STALE); }
  /** Keeps what happened and tells everybody. */
  private async changed(now: number, gone?: WebSocket): Promise<void> {
    await this.keep(); const view = this.room!.view(now);
    for (const w of this.ctx.getWebSockets()) { const you = seatOf(w); if (you !== null && w !== gone) this.say(w, { k: 'view', you, view }); }
  }
}
function seatOf(ws: WebSocket): number | null { return (ws.deserializeAttachment() as { seat: number } | null)?.seat ?? null; }
