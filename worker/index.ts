import { DurableObject } from 'cloudflare:workers';
import { CODE, LETTERS, blowFrom, type Down, type Ice, type Up } from '../src/net/protocol';
import { Room, type RoomData } from './room';
import { Board } from './board';
import { LASTS, cardFrom, queryFrom } from '../src/net/card';
import { runFrom } from '../src/net/run';

export { Board };

interface Env { ROOMS: DurableObjectNamespace<GameRoom>; BOARD: DurableObjectNamespace<Board>;
  /** A Cloudflare Realtime TURN key, kept as secrets. Without it voices only go straight between devices. */
  TURN_KEY_ID?: string; TURN_KEY_API_TOKEN?: string }

/** The longest message a game has reason to send, and how many of them in a second. */
const LONGEST = 2048, MOST = 45;
/** Describing a voice connection takes more room. */
const LONGEST_CALL = 16_384;
/** Seconds a pass for the voice relay lasts, and milliseconds the room hands out the same one. */
const PASS = 24 * 3600, FRESH = 3600_000;
const STUN: Ice = { urls: 'stun:stun.cloudflare.com:3478' };
/** A room nobody has touched for this long is forgotten. */
const STALE = 24 * 3600_000;
const letters = (): string => Array.from(crypto.getRandomValues(new Uint8Array(CODE)), (b) => LETTERS[b % LETTERS.length]).join('');

/** Whether another site is asking. A page that hides its address counts as one, and only a browser says anything at all. */
const foreign = (request: Request, url: URL): boolean => { const from = request.headers.get('Origin'); if (!from) return false; try { return new URL(from).host !== url.host; } catch { return true; } };

/** Gets a pass for Cloudflare's relay. Fails with a reason that is safe to show. */
async function mint(id: string, key: string, seconds = PASS): Promise<Ice[]> {
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: seconds }), signal: AbortSignal.timeout(3000) });
  if (!r.ok) throw new Error(`Cloudflare answered ${r.status}`); const { iceServers } = await r.json() as { iceServers?: Ice[] };
  if (!Array.isArray(iceServers) || !iceServers.some((s) => [s.urls].flat().some((u) => u.startsWith('turn')))) throw new Error('Cloudflare sent no relay'); return iceServers;
}
/** Whether the voice relay is ready, in one line. It never shows the key or a pass, and asks Cloudflare at most once a minute. */
let known: { at: number; said: string } | null = null;
async function relayStatus({ TURN_KEY_ID: id, TURN_KEY_API_TOKEN: key }: Env): Promise<string> {
  if (!id || !key) return 'Voice relay: off. This site has no relay key.'; if (known && Date.now() - known.at < 60_000) return known.said;
  const said = await mint(id, key, 60).then(() => 'Voice relay: ready. Cloudflare accepts the key.', (e: unknown) => `Voice relay: not working. ${e instanceof Error && e.message.startsWith('Cloudflare') ? e.message : 'Cloudflare could not be reached'}.`); known = { at: Date.now(), said }; return said;
}

/** The friends' leaderboard: reading it, and adding a finished round. */
async function rounds(request: Request, url: URL, env: Env): Promise<Response> {
  const board = env.BOARD.getByName('all'), fresh = { headers: { 'Cache-Control': 'no-store' } };
  if (request.method === 'GET') {
    if (url.searchParams.get('view') === 'page') return Response.json(await board.browse(queryFrom((k) => url.searchParams.get(k))), fresh);
    const course = url.searchParams.get('course');
    return course ? Response.json({ rounds: await board.list(course.slice(0, 24)) }, fresh) : Response.json({ courses: await board.courses() }, fresh);
  }
  return post(request, url, 'round', cardFrom, (c) => board.add(c));
}
/** The runs over the cart paths, which are ranked by themselves. */
async function runs(request: Request, url: URL, env: Env): Promise<Response> {
  const board = env.BOARD.getByName('all'), fresh = { headers: { 'Cache-Control': 'no-store' } };
  if (request.method !== 'GET') return post(request, url, 'run', runFrom, (r) => board.addRun(r));
  const course = (url.searchParams.get('course') ?? '').slice(0, 24), last = Number(url.searchParams.get('last'));
  if ((LASTS as readonly number[]).includes(last)) return Response.json({ runs: await board.latest(last, course) }, fresh);
  return course ? Response.json({ runs: await board.runs(course) }, fresh) : Response.json({ courses: await board.driven() }, fresh);
}
/** Takes one thing for the board, once it has been looked over. */
async function post<T>(request: Request, url: URL, what: string, check: (v: unknown, now: number) => T | null, add: (c: T) => Promise<'kept' | 'busy' | 'full'>): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (foreign(request, url)) return new Response('Forbidden', { status: 403 });
  if (Number(request.headers.get('Content-Length') ?? 0) > LONGEST) return new Response('Too long', { status: 413 });
  const text = await request.text(); let card: T | null = null; if (text.length <= LONGEST) try { card = check(JSON.parse(text), Date.now()); } catch { /* not a card */ }
  if (!card) return new Response(`Not a ${what}`, { status: 400 });
  const got = await add(card); return got === 'kept' ? new Response('Kept', { status: 201 }) : new Response(got === 'busy' ? 'Try again shortly' : 'The board is full', { status: got === 'busy' ? 429 : 507 });
}

/** Only /api comes here. Everything else is a file, which costs no request. */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url); if (url.pathname === '/api/voice' && request.method === 'GET') return new Response(await relayStatus(env), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (url.pathname === '/api/rounds') return rounds(request, url, env); if (url.pathname === '/api/runs') return runs(request, url, env);
    const path = /^\/api\/rooms(?:\/([A-Z]{5}))?$/.exec(url.pathname); if (!path) return new Response('Not found', { status: 404 });
    // Other sites have no business opening rooms here.
    if (foreign(request, url)) return new Response('Forbidden', { status: 403 });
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
    if (typeof text !== 'string' || text.length > (text.startsWith('{"k":"call"') ? LONGEST_CALL : LONGEST) || !this.fair(ws)) { ws.close(4008, 'too much'); return; }
    const seat = seatOf(ws);
    if (text[0] === 's') { if (seat !== null) this.others(ws, `s${seat}${text.slice(1)}`); return; }
    let m: Up; try { m = JSON.parse(text) as Up; } catch { return; } if (!m || typeof m !== 'object' || !this.room) return;
    // Whoever comes into the voice call hears how to connect before anybody calls them. Every change waits its turn, so none overtakes another.
    if (m.k === 'voice' || (m.k === 'join' && m.voice)) { const servers = await this.relay(); if (m.voice) this.say(ws, { k: 'ice', servers }); if (m.k === 'voice' && seatOf(ws) !== seat) return; }
    const now = Date.now();
    if (m.k === 'join') {
      const got = this.room.join(m, now); if ('why' in got) { this.say(ws, { k: 'no', why: got.why }); ws.close(4003, got.why); return; }
      // Somebody new on the same line: whoever had it is gone.
      if (seat !== null && seat !== got.seat) this.room.drop(seat, now);
      // The same player from a second window, or back before the old connection was missed.
      for (const w of this.ctx.getWebSockets()) if (w !== ws && seatOf(w) === got.seat) { w.serializeAttachment(null); this.say(w, { k: 'no', why: 'moved' }); w.close(4001, 'moved'); }
      ws.serializeAttachment({ seat: got.seat }); await this.changed(now); return;
    }
    if (seat === null) return;
    if (m.k === 'blow') { const b = blowFrom(m); if (b && b.to !== seat) for (const w of this.ctx.getWebSockets()) if (seatOf(w) === b.to) this.say(w, { k: 'blow', from: seat, ...b }); return; }
    if (m.k === 'call') { if (m.call && typeof m.call === 'object') for (const w of this.ctx.getWebSockets()) if (seatOf(w) === m.to && m.to !== seat) this.say(w, { k: 'call', from: seat, call: m.call }); return; }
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

  private pass: { at: number; servers: Promise<Ice[]> } | null = null;
  /** Servers that help two devices reach each other, with a pass for Cloudflare's relay when this site has a key for it. */
  private relay(): Promise<Ice[]> {
    const { TURN_KEY_ID: id, TURN_KEY_API_TOKEN: key } = this.env, now = Date.now(); if (!id || !key) return Promise.resolve([STUN]); if (this.pass && now - this.pass.at < FRESH) return this.pass.servers;
    const servers = mint(id, key).catch((e: unknown) => { console.error('Voice relay', e); this.pass = null; return [STUN]; });
    this.pass = { at: now, servers }; return servers;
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
