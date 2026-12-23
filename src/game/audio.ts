import type { SurfaceId } from '../physics/types';

type Clip = [offset: number, length: number, rate: number];
interface Index { clips: Record<string, Clip[]>; loops: Record<string, [offset: number, bytes: number, seconds: number]> }
export interface SoundFile { index: Index; data: ArrayBuffer }
interface Play { gain?: number; rate?: number; delay?: number; pan?: number; at?: { x: number; z: number } }

const HARD: ReadonlySet<SurfaceId> = new Set<SurfaceId>(['path', 'roof', 'carpet', 'rock']), LOOSE: ReadonlySet<SurfaceId> = new Set<SurfaceId>(['sand', 'waste', 'native', 'straw']);

/** Plays the sounds built by tools/build-sounds.py, placed in the world and heard from the camera. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private readonly takes = new Map<string, AudioBuffer[]>();
  private readonly last = new Map<string, number>();
  private wind: GainNode | null = null;
  private motor: { hum: OscillatorNode; whine: OscillatorNode; whineGain: GainNode; tone: BiquadFilterNode; gain: GainNode; tyres: AudioBufferSourceNode | null; road: GainNode } | null = null;
  private nextBird = 0; private nextDove = 0;
  private ear = { x: 0, z: 0, rightX: 1, rightZ: 0 };
  muted = false;

  constructor(private readonly file: Promise<SoundFile>) {}

  /** Browsers only allow audio after a tap or key press. */
  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx, limit = c.createDynamicsCompressor();
    limit.threshold.value = -8; limit.ratio.value = 8; limit.attack.value = 0.002; limit.release.value = 0.12;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.85; this.master.connect(limit).connect(c.destination);
    this.file.then((f) => this.load(c, f)).catch((e: unknown) => { console.warn('Sound did not load', e); });
  }
  /** Silences everything while the menus are up; `unlock` brings it back. */
  pause(): void { void this.ctx?.suspend(); }
  setMuted(m: boolean): void { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05); }

  private async load(c: AudioContext, { index, data }: SoundFile): Promise<void> {
    const packed: Promise<void>[] = [];
    for (const [name, list] of Object.entries(index.clips)) {
      const out: AudioBuffer[] = []; this.takes.set(name, out);
      for (const [offset, length, rate] of list) {
        if (!rate) { packed.push(c.decodeAudioData(data.slice(offset, offset + length)).then((b) => { out.push(b); })); continue; }
        const pcm = new Int16Array(data, offset, length), b = c.createBuffer(1, length, rate), d = b.getChannelData(0);
        for (let i = 0; i < length; i++) d[i] = pcm[i] / 32768;
        out.push(b);
      }
    }
    for (const name of ['skid-road', 'skid-dirt', 'skid-grass', 'rustle', 'scrape']) { const l = index.loops[name]; if (l) packed.push(c.decodeAudioData(data.slice(l[0], l[0] + l[1])).then((sound) => { this.slides.set(name, { sound, seconds: l[2] }); })); }
    await Promise.all(packed);
    const decode = ([offset, bytes]: [number, number, number]) => c.decodeAudioData(data.slice(offset, offset + bytes));
    const [wind, tyres] = await Promise.all([decode(index.loops.wind), decode(index.loops.tyres)]);
    this.wind = c.createGain(); this.wind.gain.value = 0; this.wind.connect(this.master); this.loop(wind, this.wind);
    this.buildMotor(c, tyres);
  }
  private loop(b: AudioBuffer, to: AudioNode): AudioBufferSourceNode {
    // Skip the short silence MP3 adds at each end.
    const s = this.ctx!.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 0.06; s.loopEnd = b.duration - 0.06; s.connect(to); s.start(0, 0.06); return s;
  }
  private buildMotor(c: AudioContext, tyres: AudioBuffer): void {
    const gain = c.createGain(), tone = c.createBiquadFilter(), whineGain = c.createGain(), road = c.createGain();
    gain.gain.value = road.gain.value = 0; whineGain.gain.value = 0.16; tone.type = 'lowpass'; tone.frequency.value = 500;
    const hum = c.createOscillator(), whine = c.createOscillator(); hum.type = 'sawtooth'; whine.type = 'triangle';
    hum.connect(tone).connect(gain); whine.connect(whineGain).connect(gain); gain.connect(this.master); road.connect(this.master); hum.start(); whine.start();
    this.motor = { hum, whine, whineGain, tone, gain, tyres: this.loop(tyres, road), road };
  }

  /** Where the camera is and which way is its right. */
  listen(x: number, z: number, rightX: number, rightZ: number): void { this.ear = { x, z, rightX, rightZ }; }

  private play(name: string, p: Play = {}): void {
    const c = this.ctx, list = this.takes.get(name); if (!c || !list?.length || c.state !== 'running') return;
    // Never the same take twice in a row.
    let i = (Math.random() * list.length) | 0; if (list.length > 1 && i === this.last.get(name)) i = (i + 1) % list.length; this.last.set(name, i);
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = list[i]; s.playbackRate.value = p.rate ?? 1;
    let gain = p.gain ?? 1, pan = p.pan ?? 0, delay = p.delay ?? 0; let out: AudioNode = g;
    if (p.at) {
      const dx = p.at.x - this.ear.x, dz = p.at.z - this.ear.z, d = Math.hypot(dx, dz);
      gain *= 1 / (1 + (d / 9) ** 1.25); pan = d > 1 ? ((dx * this.ear.rightX + dz * this.ear.rightZ) / d) * 0.7 : 0; delay += d / 343;
      if (d > 12) { const air = c.createBiquadFilter(); air.type = 'lowpass'; air.frequency.value = Math.max(1400, 15000 - d * 90); g.connect(air); out = air; }
    }
    const side = c.createStereoPanner(); side.pan.value = pan; g.gain.value = gain;
    s.connect(g); out.connect(side).connect(this.master); s.start(c.currentTime + delay);
  }

  ambience(mph: number, time: number, dt: number): void {
    const c = this.ctx; if (!c || !this.wind) return;
    const gust = 0.75 + 0.25 * Math.sin(time * 0.37) * Math.sin(time * 0.19 + 1);
    this.wind.gain.setTargetAtTime((0.05 + Math.min(20, mph) * 0.017) * gust, c.currentTime, 0.5);
    // Birds keep their heads down in the wind.
    this.nextBird -= dt; this.nextDove -= dt;
    if (this.nextBird < 0) { this.nextBird = 4 + Math.random() * 11 + mph * 0.3; this.play('bird', { gain: 0.05 + Math.random() * 0.13, rate: 0.96 + Math.random() * 0.08, pan: Math.random() * 1.6 - 0.8 }); }
    if (this.nextDove < 0) { this.nextDove = 22 + Math.random() * 40; this.play('dove', { gain: 0.07 + Math.random() * 0.07, pan: Math.random() * 1.4 - 0.7 }); }
  }

  /** `flush` is how cleanly the ball was struck, 0 to 1. */
  strike(id: string, power: number, surface: SurfaceId, flush: number, at: { x: number; z: number }): void {
    const k = 0.3 + 0.7 * power;
    if (surface === 'sand') { this.play('blast', { gain: 0.95 * k, at }); this.play('wedge', { gain: 0.25 * k, at }); return; }
    const kind = id === 'dr' ? 'driver' : id === '3w' || id === '5w' || id === 'hy' ? 'wood' : ['pw', 'gw', 'sw', 'lw'].includes(id) ? 'wedge' : 'iron';
    this.play(kind, { gain: 1.15 * k * (0.75 + 0.25 * flush), rate: 0.93 + 0.07 * flush, at });
    if (surface === 'rough' || surface === 'straw' || surface === 'native' || surface === 'prairie') this.play('step-rough', { gain: 0.7 * k, rate: 0.9, at });
  }
  whoosh(back: number): void { this.play('whoosh', { gain: 0.1 + 0.8 * back ** 2.2, rate: 0.72 + 0.28 * back }); }
  putt(speed: number, at: { x: number; z: number }): void { this.play('putt', { gain: 0.22 + Math.min(0.6, speed * 0.1), at }); }
  bounce(speed: number, surface: SurfaceId, at: { x: number; z: number }): void {
    const k = Math.min(1, speed / 13) ** 1.3; if (k < 0.02) return;
    if (surface === 'rock') { this.play('trunk', { gain: 1.4 * k, rate: 1.55 + Math.random() * 0.25, at }); return; }
    const name = surface === 'sand' ? 'sand' : surface === 'green' || surface === 'fringe' ? 'green' : 'turf';
    this.play(name, { gain: 1.5 * k, rate: 1.12 - 0.15 * k, at });
  }
  leaves(at: { x: number; z: number }): void { this.play('leaves', { gain: 1.6, rate: 0.9 + Math.random() * 0.2, at }); }
  /** A ball cutting through tall grass. */
  brush(speed: number, at: { x: number; z: number }): void { this.play('step-rough', { gain: 0.5 + Math.min(1, speed / 30), rate: 1.25, at }); this.play('leaves', { gain: 0.5, rate: 1.3, at }); }
  trunk(at: { x: number; z: number }): void { this.play('trunk', { gain: 2, rate: 0.92 + Math.random() * 0.16, at }); }
  /** A putted ball meeting a kerb. */
  kerb(speed: number, at: { x: number; z: number }): void { this.play('trunk', { gain: Math.min(1, 0.15 + speed * 0.3), rate: 1.45 + Math.random() * 0.12, at }); }
  splash(at: { x: number; z: number }): void { this.play('splash', { gain: 2, at }); }
  pin(at: { x: number; z: number }): void { this.play('pin', { gain: 1, at }); }
  cup(at: { x: number; z: number }): void { this.play('cup', { gain: 1.1, at }); }
  private foot = 1;
  step(surface: SurfaceId, run: boolean): void {
    const name = surface === 'sand' ? 'step-sand' : surface === 'rough' || surface === 'straw' || surface === 'native' || surface === 'prairie' ? 'step-rough' : 'step-turf';
    // Left and right feet sit a little apart, and no two steps land equally hard.
    this.foot = -this.foot;
    this.play(name, { gain: (name === 'step-turf' ? 0.13 : 0.17) * (run ? 1.6 : 1) * (0.75 + Math.random() * 0.5), rate: (run ? 1.12 : 1) * (0.92 + Math.random() * 0.16), pan: this.foot * 0.07 });
  }
  latch(): void { this.play('latch', { gain: 0.5, rate: 0.8 }); }
  seat(): void { this.play('seat', { gain: 0.5, delay: 0.35 }); this.play('latch', { gain: 0.4, delay: 0.75 }); }
  bump(speed: number): void { this.play('shell', { gain: Math.min(0.8, 0.15 + speed * 0.1), rate: 1.1 }); this.play('latch', { gain: 0.4, rate: 0.7 }); this.rattle(Math.min(0.5, speed / 12)); }

  private noise: AudioBuffer | null = null;
  /** Hiss shaped by a filter that slides from one pitch to another: torn metal, tyres, water. */
  private hiss(gain: number, from: number, to: number, seconds: number, q: number, delay = 0, at?: { x: number; z: number }): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (!this.noise) { const b = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + delay, k = at ? 1 / (1 + (Math.hypot(at.x - this.ear.x, at.z - this.ear.z) / 9) ** 1.25) : 1;
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * k, t + 0.004); g.gain.exponentialRampToValueAtTime(1e-4, t + seconds); s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + seconds + 0.02);
  }
  /** A bell-like partial that dies away: panels, posts and glass. */
  private ring(gain: number, pitch: number, seconds: number, delay = 0, type: OscillatorType = 'triangle', to = pitch): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay; o.type = type; o.frequency.setValueAtTime(pitch, t); if (to !== pitch) o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.003); g.gain.exponentialRampToValueAtTime(1e-4, t + seconds); o.connect(g).connect(this.master); o.start(t); o.stop(t + seconds + 0.02);
  }
  /** The clubs knocking about in the bag after a jolt from 0 to 1. A cart that tumbles does not rattle twice at once. */
  private rattle(k: number, at?: { x: number; z: number }): void {
    const now = this.ctx?.currentTime ?? 0; if (now < this.rattleDue) return; this.rattleDue = now + 0.45;
    this.play('clubs', { gain: 0.25 + 0.6 * k, rate: 0.94 + Math.random() * 0.12, delay: 0.07, at }); if (k > 0.5) this.play('clubs', { gain: 0.5 * k, rate: 0.88 + Math.random() * 0.1, delay: 0.34, at });
  }
  private rattleDue = 0;
  /** The cart meeting something hard enough to bend, in layers that come in as the speed goes up. `glass` when the windscreen goes too. */
  crunch(speed: number, at: { x: number; z: number }, on: 'ground' | 'tree' | 'wall', glass: boolean): void {
    const k = Math.min(1, speed / 16), vary = 0.95 + Math.random() * 0.1, over = (from: number) => Math.max(0, Math.min(1, (speed - from) / (16 - from)));
    this.play('shell', { gain: 0.5 + 1.1 * k, rate: vary * (1.08 - 0.2 * k), at });
    if (on === 'tree') this.play('thump', { gain: 0.6 + 1.2 * k, rate: vary * (1.05 - 0.2 * k), at });
    else if (on === 'ground') this.play('thud', { gain: 0.6 + 1.2 * k, rate: vary * (1 - 0.2 * k), at });
    if (speed > (on === 'wall' ? 3 : 5)) this.play('clank', { gain: (on === 'wall' ? 0.3 : 0.15) + 0.6 * k, rate: vary, at });
    if (speed > 9) this.play('smash', { gain: 0.2 + 0.55 * over(9), rate: vary * 0.95, at });
    if (speed > 6) this.play('metal', { gain: 0.2 + 0.4 * over(6), rate: 0.85 + Math.random() * 0.2, delay: 0.09 + Math.random() * 0.12, at });
    if (glass) this.play('glass', { gain: 0.35 + 0.4 * k, rate: 0.92 + Math.random() * 0.16, delay: 0.03, at });
    this.rattle(k, at);
  }
  /** A ball off the cage of a ball collector. */
  cage(speed: number, at: { x: number; z: number }): void {
    const k = Math.min(1, 0.35 + speed / 26); this.play('cage', { gain: 2.4 * k, rate: 0.94 + Math.random() * 0.12, at }); this.play('clank', { gain: 0.5 * k, rate: 1.3, at });
  }
  /** A ball collector blowing up, and what it was made of coming down again. */
  explode(at: { x: number; z: number }): void {
    this.play('boom', { gain: 3.4, rate: 0.96 + Math.random() * 0.08, at }); this.play('glass', { gain: 0.9, rate: 0.9, delay: 0.12, at });
    this.play('rubble', { gain: 1.6, delay: 1.1, at }); this.play('fire', { gain: 1.6, delay: 0.6, at });
  }
  /** A piece of it landing. */
  scrap(at: { x: number; z: number }): void { this.play('metal', { gain: 0.8, rate: 0.75 + Math.random() * 0.5, at }); this.play('thud', { gain: 0.8, rate: 1.1 + Math.random() * 0.3, at }); }
  honk(at: { x: number; z: number }): void { this.play('horn', { gain: 1.1, delay: 0.55, at }); }
  /** Someone who has had enough, from 0 to 2. */
  shout(cross: number, at: { x: number; z: number }, voice: number): void { this.play(cross ? 'rant' : 'hey', { gain: 1.4 + cross * 0.4, rate: voice * (0.98 + Math.random() * 0.05), delay: cross ? 0.9 : 0.4, at }); }
  /** Something shouted without a recording: a buzz shaped by the two loudest pitches of each vowel. `path` is seconds, pitch, first and second formant. */
  private call(path: readonly (readonly [number, number, number, number])[], gain: number, at: { x: number; z: number }, breath: number, voice: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return; const d = Math.hypot(at.x - this.ear.x, at.z - this.ear.z), t = c.currentTime + d / 343, end = path[path.length - 1][0], g = c.createGain(), o = c.createOscillator(), side = c.createStereoPanner(); o.type = 'sawtooth'; side.pan.value = d > 1 ? (((at.x - this.ear.x) * this.ear.rightX + (at.z - this.ear.z) * this.ear.rightZ) / d) * 0.7 : 0;
    const loud = gain / (1 + (d / 26) ** 1.2); g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0, t + path[0][0]); g.gain.linearRampToValueAtTime(loud, t + path[0][0] + 0.05); g.gain.setValueAtTime(loud, t + end * 0.7); g.gain.linearRampToValueAtTime(0, t + end);
    for (const n of [2, 3] as const) { const f = c.createBiquadFilter(), k = c.createGain(); f.type = 'bandpass'; f.Q.value = n === 2 ? 5 : 8; k.gain.value = n === 2 ? 1 : 0.6; path.forEach((p, i) => { if (i) f.frequency.linearRampToValueAtTime(p[n] * (0.8 + 0.2 * voice), t + p[0]); else f.frequency.setValueAtTime(p[n] * (0.8 + 0.2 * voice), t); }); o.connect(f).connect(k).connect(g); }
    path.forEach((p, i) => { if (i) o.frequency.linearRampToValueAtTime(p[1] * voice, t + p[0]); else o.frequency.setValueAtTime(p[1] * voice, t); }); g.connect(side).connect(this.master); o.start(t); o.stop(t + end + 0.02); if (breath) this.hiss(breath * loud, 1800, 1100, path[0][0] + 0.06, 0.7, d / 343);
  }
  /** The warning. `voice` is 1 for a man and higher for a woman. It carries further than anything else. */
  fore(at: { x: number; z: number }, voice: number): void {
    const near = 1 + (Math.hypot(at.x - this.ear.x, at.z - this.ear.z) / 26) ** 1.2, far = 1 + (Math.hypot(at.x - this.ear.x, at.z - this.ear.z) / 9) ** 1.25; if (this.takes.has('fore')) { this.play('fore', { gain: (2.2 * far) / near, rate: voice, at }); return; }
    this.call([[0.09, 190, 480, 820], [0.25, 255, 520, 860], [0.6, 245, 500, 900], [0.85, 190, 460, 1250]], 1.5, at, 0.35, voice);
  }
  /** `voice` as for the warning. Women have recordings of their own, so theirs are not raised as far. */
  ow(at: { x: number; z: number }, voice: number): void { const woman = voice > 1.15; this.play(woman ? 'ow-woman' : 'ow', { gain: 1.8, rate: (woman ? voice / 1.3 : voice) * (0.95 + 0.1 * Math.random()), at }); }
  thanks(at: { x: number; z: number }, woman: boolean): void { this.play(woman ? 'thanks-woman' : 'thanks', { gain: 1.5, at }); }
  /** A till, a can or a bite: made here, since nothing was recorded for them. */
  till(): void { this.ring(0.05, 1860, 0.5, 0.05); this.ring(0.045, 2490, 0.7, 0.13); this.play('latch', { gain: 0.35, rate: 1.3 }); }
  sip(kind: string): void {
    if (kind === 'wrap' || kind === 'bag') { for (const [i, t] of [0.9, 1.35, 1.85].entries()) this.play('step-rough', { gain: 0.3 - i * 0.05, rate: 1.7 + i * 0.1, delay: t }); if (kind === 'bag') this.hiss(0.09, 5200, 3000, 0.35, 0.8, 0.2); return; }
    if (kind === 'can') { this.play('latch', { gain: 0.3, rate: 1.9, delay: 0.25 }); this.hiss(0.16, 5200, 7600, 0.4, 0.8, 0.28); } else if (kind !== 'cup') this.ring(0.03, 2900, 0.25, 0.3);
    for (const t of [1.05, 1.42, 1.8]) this.ring(0.09, 175, 0.12, t, 'sine', 330);
  }
  hiccup(at: { x: number; z: number }): void { this.call([[0.01, 230, 520, 1300], [0.05, 420, 560, 1500], [0.1, 300, 420, 1100]], 0.55, at, 0, 1); }
  /** A ball meeting somebody. */
  smack(speed: number, at: { x: number; z: number }): void { this.play('thump', { gain: 0.8 + Math.min(1, speed / 40), rate: 1.6, at }); this.play('turf', { gain: 1.2, rate: 1.3, at }); }
  /** A cart going into a pond. */
  plunge(speed: number, at: { x: number; z: number }): void { const k = 0.4 + Math.min(1, speed / 14) * 0.6; this.play('splash', { gain: 2.4 * k, rate: 0.55, at }); this.hiss(0.6 * k, 900, 260, 1.1, 0.7, 0.03, at); this.hiss(0.25 * k, 2600, 900, 1.6, 0.6, 0.15, at); }
  bubble(at: { x: number; z: number }): void { const d = Math.hypot(at.x - this.ear.x, at.z - this.ear.z), p = 170 + Math.random() * 260; this.ring(0.05 / (1 + d / 9), p, 0.09, 0, 'sine', p * 2.2); }
  /** Keeps a loop going at this loudness. It dies away by itself once the calls stop, however the slide ended. */
  private drag(name: string, gain: number, rate: number, at: { x: number; z: number }): void {
    const c = this.ctx, loop = this.slides.get(name); if (!c || !loop || c.state !== 'running' || gain < 0.02) return;
    let d = this.dragging.get(name); const t = c.currentTime;
    if (!d) {
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = loop.sound; s.loop = true; s.loopStart = 0.1; s.loopEnd = 0.1 + loop.seconds; g.gain.value = 0; s.connect(g).connect(this.master);
      d = { s, g }; this.dragging.set(name, d); s.onended = () => { this.dragging.delete(name); }; s.start(t, 0.1 + Math.random() * loop.seconds);
    }
    d.s.playbackRate.setTargetAtTime(rate, t, 0.05); d.g.gain.cancelScheduledValues(t);
    d.g.gain.setTargetAtTime(gain / (1 + (Math.hypot(at.x - this.ear.x, at.z - this.ear.z) / 9) ** 1.25), t, 0.04); d.g.gain.setTargetAtTime(0, t + 0.15, 0.07); d.s.stop(t + 0.7);
  }
  private readonly slides = new Map<string, { sound: AudioBuffer; seconds: number }>();
  private readonly dragging = new Map<string, { s: AudioBufferSourceNode; g: GainNode }>();
  /** Tyres that have had enough, from 0 to 1: rubber squeals on a path, and tears at grass or dirt anywhere else. Call it every frame. */
  skid(k: number, on: SurfaceId, at: { x: number; z: number }): void {
    const now = this.ctx?.currentTime ?? 0, hard = HARD.has(on);
    if (k > 0.05) { if (hard && now - this.skidded > 0.6) this.play('chirp', { gain: 0.25 + 0.3 * k, rate: 0.95 + Math.random() * 0.1, at }); this.skidded = now; }
    this.drag(hard ? 'skid-road' : LOOSE.has(on) ? 'skid-dirt' : 'skid-grass', (hard ? 0.55 : 0.8) * k, 0.92 + 0.14 * k, at);
  }
  private skidded = -9;
  /** Bodywork sliding along on its side at `speed`. */
  slide(speed: number, on: SurfaceId, at: { x: number; z: number }): void {
    const k = Math.min(1, Math.max(0, speed - 0.8) / 9), hard = HARD.has(on), rate = 0.85 + 0.25 * k;
    if (hard) this.drag('scrape', 0.9 * k, rate, at); else if (LOOSE.has(on)) this.drag('skid-dirt', 0.9 * k, rate, at); else { this.drag('rustle', 0.7 * k, rate, at); this.drag('skid-grass', 0.5 * k, rate * 0.9, at); }
  }
  // --------------------------------------------------------------- spectators

  private readonly hands = new Map<number, AudioBuffer>(); private room: { g: GainNode; tone: BiquadFilterNode } | null = null;
  /** A few seconds of so many people clapping, each at their own pace. Nothing suitable was recorded, so every clap is a short burst of filtered noise. */
  private clapping(people: number): AudioBuffer {
    const c = this.ctx!, had = this.hands.get(people); if (had) return had; const rate = c.sampleRate, seconds = 4, n = rate * seconds, out = c.createBuffer(2, n, rate), left = out.getChannelData(0), right = out.getChannelData(1);
    for (let i = 0; i < people; i++) {
      const every = 0.21 + Math.random() * 0.1, pan = Math.random(), loud = 0.35 + Math.random() * 0.65, w = (2 * Math.PI * (900 + Math.random() * 1500)) / rate, r = 0.955 + Math.random() * 0.02, a = 2 * r * Math.cos(w);
      for (let t = Math.random() * every; t < seconds; t += every * (0.9 + Math.random() * 0.2)) {
        let y1 = 0, y2 = 0; const from = Math.floor(t * rate), len = Math.floor(rate * 0.02);
        for (let k = 0; k < len; k++) { const y = (Math.random() * 2 - 1) * Math.exp(-k / (rate * 0.0026)) + a * y1 - r * r * y2; y2 = y1; y1 = y; const v = y * loud * 0.09, q = (from + k) % n; left[q] += v * (1 - pan); right[q] += v * pan; }
      }
    }
    const most = Math.max(...[left, right].map((d) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)), 1e-6); for (const d of [left, right]) for (let i = 0; i < n; i++) d[i] *= 0.9 / most; this.hands.set(people, out); return out;
  }
  /** Many voices on one vowel: noise through the loudest pitches of the throat, which slide from one shape to the other. */
  private voices(gain: number, from: readonly number[], to: readonly number[], rise: number, seconds: number, delay = 0): void {
    const c = this.ctx; if (!c || c.state !== 'running' || gain < 0.002) return; this.hiss(0.0001, 500, 500, 0.02, 1); if (!this.noise) return; const t = c.currentTime + delay, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.noise; s.loop = true;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + rise); g.gain.setTargetAtTime(0, t + rise + seconds * 0.3, seconds * 0.28);
    from.forEach((f0, i) => { const f = c.createBiquadFilter(), k = c.createGain(); f.type = 'bandpass'; f.Q.value = 3.2; f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(to[i], t + rise + seconds * 0.6); k.gain.value = [1, 0.7, 0.3][i]; s.connect(f).connect(k).connect(g); }); g.connect(this.master); s.start(t, Math.random()); s.stop(t + rise + seconds * 1.6);
  }
  /** Clapping from a crowd of a size from 0 to 1, for a shot as good as `fine` from 0 to 1. The best ones bring a roar. */
  applause(size: number, fine: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return; const s = c.createBufferSource(), g = c.createGain(), t = c.currentTime + 0.25, last = 2 + fine * 2.8; s.buffer = this.clapping(size > 0.35 ? 90 : size > 0.08 ? 26 : 7); s.loop = true;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((0.12 + 0.3 * size) * (0.45 + 0.55 * fine), t + 0.5); g.gain.setTargetAtTime(0, t + last * 0.55, last * 0.22); s.connect(g).connect(this.master); s.start(t, Math.random() * 3); s.stop(t + last * 2);
    if (fine > 0.6) { this.voices(0.75 * size * fine, [520, 1000, 2300], [760, 1250, 2500], 0.35, 1.6 + fine * 1.3, 0.1); if (size < 0.2) this.call([[0.02, 330, 350, 900], [0.18, 520, 420, 1000], [0.5, 400, 380, 800]], 0.35, { x: this.ear.x + 14, z: this.ear.z }, 0, 1); }
  }
  /** The sound of everybody wishing it had gone in. */
  groan(size: number, k: number): void { this.voices(0.55 * size * (0.5 + 0.5 * k), [640, 980, 2300], [330, 760, 2100], 0.18, 1.1, 0.15); }
  /** A crowd letting somebody hear about it, in good part. `k` is from 0 to 1. */
  boo(k: number): void { this.voices(0.9 * (0.4 + 0.6 * k), [330, 800, 2300], [280, 660, 2200], 0.35, 1.2 + k, 0.2); this.voices(0.4 * k, [380, 900, 2500], [300, 700, 2300], 0.5, 1.4, 0.45); }
  /** The hum of a waiting crowd, from 0 for none to 1. Call it every frame. */
  crowd(k: number, time: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return; if (!this.room) { if (k < 0.02) return; this.hiss(0.0001, 500, 500, 0.02, 1); if (!this.noise) return; const s = c.createBufferSource(), tone = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; tone.type = 'bandpass'; tone.Q.value = 1.4; g.gain.value = 0; s.connect(tone).connect(g).connect(this.master); s.start(); this.room = { g, tone }; }
    const talk = 0.7 + 0.18 * Math.sin(time * 2.1) * Math.sin(time * 0.83) + 0.12 * Math.sin(time * 5.3 + Math.sin(time)); this.room.g.gain.setTargetAtTime(k * 0.055 * talk, c.currentTime, 0.12); this.room.tone.frequency.setTargetAtTime(430 + 90 * Math.sin(time * 1.3), c.currentTime, 0.2);
  }

  /** One low toll and a sagging chord, for a golfer who will not be finishing. */
  wasted(): void { this.ring(0.5, 55, 3.2, 0, 'sine', 41); this.hiss(0.35, 240, 60, 1.4, 0.7); for (const [i, p] of [220, 261.6, 311.1].entries()) this.ring(0.06, p, 3.4, 0.08 + i * 0.05, 'triangle', p * 0.84); }

  /** The electric cart: null when nobody is driving. `pull` is how hard the pedal is pressed. */
  engine(speed: number | null, pull = 0, surface: SurfaceId = 'fairway'): void {
    const c = this.ctx, m = this.motor; if (!c || !m) return;
    const now = c.currentTime, v = (speed ?? 0) * 0.66, on = speed !== null && v > 0.05;
    m.hum.frequency.setTargetAtTime(38 + v * 21, now, 0.06); m.whine.frequency.setTargetAtTime(150 + v * 118, now, 0.06); m.tone.frequency.setTargetAtTime(240 + v * 60 + pull * 260, now, 0.1);
    m.gain.gain.setTargetAtTime(on ? 0.035 + 0.05 * pull + v * 0.004 : 0, now, 0.09);
    m.road.gain.setTargetAtTime(on ? Math.min(0.4, v * 0.042) * (surface === 'rough' ? 1.25 : surface === 'sand' ? 1.5 : 0.9) : 0, now, 0.1);
    if (m.tyres) m.tyres.playbackRate.setTargetAtTime(0.6 + v * 0.07, now, 0.1);
  }
}
