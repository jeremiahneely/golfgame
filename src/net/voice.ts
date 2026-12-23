import type { Call, Ice, Talker, Up, View } from './protocol';

/** The part of the line to the room that calls are set up over. */
export interface Line { readonly you: number; readonly view: View | null; readonly on: boolean; send(m: Up): void }
/** Off, hearing the others with the microphone closed, or talking too. */
export type Mode = 'off' | 'listen' | 'talk';

/** Finds its own address, for a server that hands out nothing better. */
const PLAIN: Ice[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
/** Seconds muted before the microphone is let go. Until then talking again is instant; after it, an iPhone gives the game its full sound back. */
const LET_GO = 12;
/** Milliseconds a call may take to connect, or to come back by itself, before it is made again. */
const SETTLE = 14_000, LOST = 5000;
/** Bits a second for one voice. */
const RATE = 32_000;

/** How loud a voice is from `d` metres away: plain for a group on a tee, faint across a fairway, and gone by 160 m. */
export function carry(d: number): number { const far = Math.max(0, d - 8); return d >= 160 ? 0 : (1 / (1 + (far / 25) ** 1.6)) * Math.min(1, (160 - d) / 40); }

interface Peer { id: string; n: number; pc: RTCPeerConnection; /** This end makes the calls. */ lead: boolean; since: number; bad: number; early: RTCIceCandidateInit[]; out: RTCIceCandidateInit[]; timer: number; stop: () => void }
interface Seat { gain: GainNode; dull: BiquadFilterNode; pan: StereoPannerNode; meter: AnalyserNode; heard: number; was: string }

/** Talking with the friends in a room. Voices go straight from device to device, one connection for each friend; the room only passes on how to connect. */
export class Voice {
  mode: Mode = 'off';
  /** Waiting for the player to allow the microphone. */
  asking = false;
  /** Why the microphone is not working, in words for the player. */
  trouble = '';
  /** Something the screen shows has changed. */
  onChange: () => void = () => {};
  /** Friends the player does not want to hear, by seat. */
  readonly silenced = new Set<number>();
  private id = ''; private ice: Ice[] = PLAIN;
  private ctx: AudioContext | null = null; private bus: AudioNode | null = null; private readonly seats = new Map<number, Seat>(); private readonly peers = new Map<number, Peer>();
  private mic: MediaStreamTrack | null = null; private own: { meter: AnalyserNode; from: AudioNode } | null = null; private ownHeard = -1e9;
  private letGo = 0; private beat = 0;
  private readonly wake = (): void => { if (this.ctx && this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume(); };

  constructor(private readonly line: Line) {}

  /** What the room should know, or null while this player is not in the call. */
  get card(): Talker | null { return this.id ? { id: this.id, mic: this.mode === 'talk' && !!this.mic } : null; }
  /** True for a friend who is in the call. */
  joined(seat: number): boolean { return !!this.line.view?.members.find((m) => m.seat === seat)?.voice; }

  /** Call it from a tap: browsers want one before they play sound or open the microphone. */
  async set(mode: Mode): Promise<void> {
    if (mode === this.mode && !(mode === 'talk' && !this.mic)) return; this.mode = mode; this.trouble = ''; clearTimeout(this.letGo);
    if (mode === 'off') { this.close(); return; }
    this.open(); if (mode === 'talk') { if (this.mic) this.mic.enabled = true; else { this.tell(); await this.listenIn(); return; } }
    else if (this.mic) { this.mic.enabled = false; this.letGo = window.setTimeout(() => this.release(), LET_GO * 1000); }
    this.tell();
  }
  /** The microphone button: into the call, then muted and back. */
  toggle(): void { void this.set(this.mode === 'talk' && !this.asking ? 'listen' : 'talk'); }

  /** Everybody at the same loudness, for the menus where nobody stands anywhere. */
  gather(): void { for (const seat of this.seats.keys()) this.place(seat, 1, 0, false); }
  /** Where a friend is heard from: loudness from 0 to 1, left to right from -1 to 1, and dulled when there is a wall between. */
  place(seat: number, gain: number, pan: number, walled: boolean): void {
    const c = this.ctx; if (!c) return; const s = this.seat(seat), g = this.silenced.has(seat) ? 0 : gain, key = `${g.toFixed(2)} ${pan.toFixed(1)} ${walled}`; if (key === s.was) return; s.was = key;
    const t = c.currentTime; s.gain.gain.setTargetAtTime(g, t, 0.12); s.pan.pan.setTargetAtTime(pan, t, 0.12); s.dull.frequency.setTargetAtTime(walled ? 700 : 3000 + 17_000 * g, t, 0.12);
  }
  /** True while somebody is saying something. No seat means the player. */
  talking(seat?: number): boolean {
    const now = performance.now(); if (seat === undefined) { if (this.own && this.mode === 'talk' && loud(this.own.meter)) this.ownHeard = now; return this.mode === 'talk' && now - this.ownHeard < 350; }
    const s = this.seats.get(seat); if (!s || !this.peers.has(seat)) return false; if (loud(s.meter)) s.heard = now; return now - s.heard < 350;
  }

  // -------------------------------------------------------------- microphone

  private async listenIn(): Promise<void> {
    if (this.asking) return; this.asking = true; this.onChange(); let track: MediaStreamTrack | null = null, why = '';
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotSupportedError'); session('play-and-record');
      track = (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })).getAudioTracks()[0];
    } catch (e) {
      const name = (e as Error).name; why = name === 'NotAllowedError' ? 'The microphone is not allowed. Turn it on for this site in your browser’s settings, then tap the microphone again.' : name === 'NotFoundError' ? 'No microphone was found.' : name === 'NotSupportedError' ? 'This browser gives games no microphone. Try Safari or Chrome.' : 'The microphone could not be opened. Another app may be using it.';
    }
    this.asking = false;
    if (track && this.mode === 'off') { track.stop(); track = null; session('auto'); }
    if (track) {
      this.mic = track; track.enabled = this.mode === 'talk'; if (this.mode !== 'talk') this.letGo = window.setTimeout(() => this.release(), LET_GO * 1000);
      // A phone call, or a headset being unplugged, can take it away.
      track.onended = () => { if (this.mic !== track) return; this.release(); if (this.mode === 'talk') { this.mode = 'listen'; this.trouble = 'The microphone was switched off. Tap it to talk again.'; } this.tell(); };
      const c = this.ctx!, from = c.createMediaStreamSource(new MediaStream([track])), meter = c.createAnalyser(); meter.fftSize = 512; from.connect(meter); this.own = { from, meter }; for (const p of this.peers.values()) this.feed(p);
    } else if (this.mode === 'talk') { this.mode = 'listen'; this.trouble = why; session('playback'); }
    this.wake(); this.tell();
  }
  /** Closes the microphone, and its light with it. */
  private release(): void { clearTimeout(this.letGo); const m = this.mic; this.mic = null; if (!m) return; m.onended = null; m.stop(); this.own?.from.disconnect(); this.own = null; for (const p of this.peers.values()) this.feed(p); session(this.mode === 'off' ? 'auto' : 'playback'); }
  private feed(p: Peer): void { const s = p.pc.getTransceivers()[0]?.sender; if (s) s.replaceTrack(this.mic).catch(() => { /* already closed */ }); }

  // ------------------------------------------------------------------ the call

  private open(): void {
    if (this.ctx) { this.wake(); return; }
    const c = this.ctx = new AudioContext(), limit = c.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 6; limit.connect(c.destination); this.bus = limit; void c.resume();
    this.id = crypto.randomUUID().slice(0, 8); this.beat = window.setInterval(() => this.check(), 1000); document.addEventListener('visibilitychange', this.wake); addEventListener('pointerdown', this.wake);
    if (!this.mic) session('playback');
  }
  private close(): void {
    clearInterval(this.beat); document.removeEventListener('visibilitychange', this.wake); removeEventListener('pointerdown', this.wake); this.release(); for (const seat of [...this.peers.keys()]) this.hang(seat);
    this.id = ''; this.seats.clear(); void this.ctx?.close(); this.ctx = this.bus = null; session('auto'); this.tell();
  }
  /** For when the room itself is over. */
  end(): void { this.onChange = () => {}; if (this.mode !== 'off') { this.mode = 'off'; clearTimeout(this.letGo); this.close(); } }
  private tell(): void { this.line.send({ k: 'voice', voice: this.card }); this.onChange(); }
  /** Servers that help two devices find each other, from the room. */
  servers(list: Ice[]): void { if (Array.isArray(list) && list.length) this.ice = list; }

  /** Calls whoever is in the call, and hangs up on whoever has left it. */
  sync(): void {
    const v = this.line.view; if (!v || !this.id) return; const me = v.members.find((m) => m.seat === this.line.you);
    for (const [seat, p] of [...this.peers]) if (v.members.find((m) => m.seat === seat)?.voice?.id !== p.id) this.hang(seat);
    // The room has to know this player is in before anybody can answer.
    if (me?.voice?.id === this.id) for (const m of v.members) if (m.seat > this.line.you && m.here && m.voice && !this.peers.has(m.seat)) this.call(m.seat, m.voice.id, Date.now());
  }
  /** Of two friends the one in the earlier seat calls, so that they never call each other at once. */
  private call(seat: number, id: string, n: number): void {
    const p = this.peer(seat, id, n, true); p.pc.addTransceiver('audio', { direction: 'sendrecv' }); this.feed(p);
    void (async () => { await p.pc.setLocalDescription(await p.pc.createOffer()); this.pass(seat, p, { sdp: p.pc.localDescription!.toJSON() }); })().catch(() => { p.bad ||= 1; });
  }
  /** Something from a friend about connecting. */
  async hear(from: number, d: Call): Promise<void> {
    if (!this.id || !d || d.to !== this.id || typeof d.from !== 'string' || !Number.isFinite(d.n)) return; let p = this.peers.get(from); const same = p?.id === d.from && p.n === d.n;
    try {
      if (d.again) { if (same && p!.lead) this.call(from, d.from, Date.now()); return; }
      if (d.sdp?.type === 'offer') {
        if (from > this.line.you || (p?.id === d.from && d.n <= p.n)) return; p = this.peer(from, d.from, d.n, false);
        await p.pc.setRemoteDescription(d.sdp); const t = p.pc.getTransceivers()[0]; t.direction = 'sendrecv'; this.feed(p); await p.pc.setLocalDescription(await p.pc.createAnswer()); this.pass(from, p, { sdp: p.pc.localDescription!.toJSON() }); await this.catchUp(p);
      } else if (same && d.sdp?.type === 'answer') { await p!.pc.setRemoteDescription(d.sdp); await this.catchUp(p!); }
      else if (same && Array.isArray(d.ice)) { p!.early.push(...d.ice); if (p!.pc.remoteDescription) await this.catchUp(p!); }
    } catch { /* The call was replaced halfway through, or makes no sense. Either way `check` tries again. */ }
  }
  private async catchUp(p: Peer): Promise<void> { limitRate(p.pc); for (const c of p.early.splice(0)) await p.pc.addIceCandidate(c); }
  private pass(seat: number, p: Peer, what: Pick<Call, 'sdp' | 'ice' | 'again'>): void { if (this.peers.get(seat) === p) this.line.send({ k: 'call', to: seat, call: { from: this.id, to: p.id, n: p.n, ...what } }); }

  private peer(seat: number, id: string, n: number, lead: boolean): Peer {
    this.hang(seat); const pc = new RTCPeerConnection({ iceServers: this.ice }), p: Peer = { id, n, pc, lead, since: performance.now(), bad: 0, early: [], out: [], timer: 0, stop: () => {} }; this.peers.set(seat, p);
    // Addresses come in a burst, and go out together.
    pc.onicecandidate = (e) => { if (!e.candidate) return; p.out.push(e.candidate.toJSON()); p.timer ||= window.setTimeout(() => { p.timer = 0; while (p.out.length) this.pass(seat, p, { ice: p.out.splice(0, 20) }); }, 120); };
    pc.onconnectionstatechange = () => { const s = pc.connectionState; p.bad = s === 'failed' ? 1 : s === 'disconnected' ? performance.now() : 0; this.onChange(); };
    pc.ontrack = (e) => {
      const c = this.ctx; if (!c || this.peers.get(seat) !== p) return; const stream = new MediaStream([e.track]), from = c.createMediaStreamSource(stream), s = this.seat(seat);
      // Chrome only decodes a voice that some player on the page is playing, so a silent one does.
      const idle = new Audio(); idle.muted = true; idle.srcObject = stream; idle.play().catch(() => { /* not needed elsewhere */ }); from.connect(s.meter); p.stop = () => { from.disconnect(); idle.srcObject = null; };
    };
    return p;
  }
  private hang(seat: number): void { const p = this.peers.get(seat); if (!p) return; this.peers.delete(seat); clearTimeout(p.timer); p.stop(); p.pc.onicecandidate = p.pc.onconnectionstatechange = p.pc.ontrack = null; p.pc.close(); }
  private seat(seat: number): Seat {
    let s = this.seats.get(seat); if (s) return s; const c = this.ctx!; s = { gain: c.createGain(), dull: c.createBiquadFilter(), pan: c.createStereoPanner(), meter: c.createAnalyser(), heard: -1e9, was: '' };
    s.meter.fftSize = 512; s.dull.type = 'lowpass'; s.dull.frequency.value = 20_000; s.gain.gain.value = this.silenced.has(seat) ? 0 : 1; s.meter.connect(s.dull).connect(s.gain).connect(s.pan).connect(this.bus!); this.seats.set(seat, s); return s;
  }
  /** Makes a call again when it has failed, as when a phone goes from Wi-Fi to the mobile network. */
  private check(): void {
    const now = performance.now(); if (!this.line.on) return;
    for (const [seat, p] of [...this.peers]) {
      const up = p.pc.connectionState === 'connected'; if (up || !(p.bad ? now - p.bad > LOST && now - p.since > LOST : now - p.since > SETTLE)) continue;
      if (p.lead) this.call(seat, p.id, Date.now()); else { p.since = now; p.bad = 0; this.pass(seat, p, { again: true }); }
    }
    this.sync();
  }
  /** How the connection to a friend is doing. */
  state(seat: number): 'none' | 'connecting' | 'on' { const p = this.peers.get(seat); return p ? (p.pc.connectionState === 'connected' ? 'on' : 'connecting') : this.id && this.joined(seat) ? 'connecting' : 'none'; }
}

const WAVE = new Float32Array(512);
function loud(a: AnalyserNode): boolean { a.getFloatTimeDomainData(WAVE); let sum = 0; for (const v of WAVE) sum += v * v; return Math.sqrt(sum / WAVE.length) > 0.012; }
function limitRate(pc: RTCPeerConnection): void { const s = pc.getTransceivers()[0]?.sender, p = s?.getParameters(); if (!p?.encodings?.length) return; p.encodings[0].maxBitrate = RATE; s!.setParameters(p).catch(() => { /* the usual rate will do */ }); }
/** Tells an iPhone what the sound is for. Without it the game can stay quiet after the microphone closes. */
function session(type: 'auto' | 'playback' | 'play-and-record'): void { const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession; try { if (s) s.type = type; } catch { /* only a hint */ } }
