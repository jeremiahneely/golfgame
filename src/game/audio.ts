import type { SurfaceId } from '../physics/types';

type Clip = [offset: number, length: number, rate: number];
type Loop = [offset: number, bytes: number, seconds: number, start?: number];
interface Index { clips: Record<string, Clip[]>; loops: Record<string, Loop> }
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
  private surf: GainNode | null = null;
  private room: GainNode | null = null;
  private motor: { hum: AudioBufferSourceNode; tone: BiquadFilterNode; gain: GainNode } | null = null;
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
    for (const name of ['skid-road', 'skid-dirt', 'skid-grass', 'rustle', 'scrape', 'motor']) { const l = index.loops[name]; if (l) packed.push(c.decodeAudioData(data.slice(l[0], l[0] + l[1])).then((sound) => { this.slides.set(name, { sound, seconds: l[2], from: l[3] ?? 0.1 }); })); }
    await Promise.all(packed);
    const decode = ([offset, bytes]: Loop) => c.decodeAudioData(data.slice(offset, offset + bytes));
    const start = async (name: string, g: AudioNode) => {
      const spec = index.loops[name]; if (!spec) return null;
      return this.loop(await decode(spec), g, spec);
    };
    const layer = () => { const g = c.createGain(); g.gain.value = 0; g.connect(this.master); return g; };
    this.wind = layer(); this.surf = layer(); this.room = layer();
    await Promise.all([start('wind', this.wind), start('surf', this.surf), start('crowd', this.room)]);
    const gain = layer(), tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 500; tone.connect(gain);
    // The old rolling layer was made from footsteps and grass rustle, not tyres.
    // It sounded wet even on a dry path. Free rolling uses the recorded motor
    // alone; the separate slip/scrape sounds still play when the wheels skid.
    const hum = await start('motor', tone);
    if (hum) this.motor = { hum, tone, gain };
  }
  private loop(b: AudioBuffer, to: AudioNode, spec: Loop): AudioBufferSourceNode {
    // The recorded layers are crossfaded before encoding with real audio on either side of the loop.
    const s = this.ctx!.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = spec[3] ?? 0.06; s.loopEnd = Math.min(b.duration, spec[3] === undefined ? b.duration - 0.06 : spec[3] + spec[2]); s.connect(to); s.start(0, s.loopStart); return s;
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

  ambience(mph: number, time: number, dt: number, shore = 0, rain = 0): void {
    const c = this.ctx; if (!c || !this.wind) return;
    const gust = 0.75 + 0.25 * Math.sin(time * 0.37) * Math.sin(time * 0.19 + 1);
    this.wind.gain.setTargetAtTime((0.05 + Math.min(20, mph) * 0.017) * gust, c.currentTime, 0.5);
    this.surf?.gain.setTargetAtTime(0.30 * shore, c.currentTime, 1.2);
    if (rain && !this.rain) this.rain = this.shower(c); this.rain?.gain.setTargetAtTime(rain * (0.9 + 0.1 * gust), c.currentTime, 0.4);
    // Birds keep their heads down in the wind, and out of the rain.
    this.nextBird -= dt * (1 - 0.85 * Math.min(1, rain * 4)); this.nextDove -= dt * (1 - rain);
    if (this.nextBird < 0) { this.nextBird = 4 + Math.random() * 11 + mph * 0.3; this.play('bird', { gain: 0.05 + Math.random() * 0.13, rate: 0.96 + Math.random() * 0.08, pan: Math.random() * 1.6 - 0.8 }); }
    if (this.nextDove < 0) { this.nextDove = 22 + Math.random() * 40; this.play('bird', { gain: 0.07 + Math.random() * 0.07, pan: Math.random() * 1.4 - 0.7 }); }
  }

  /** Falling rain, made on the spot the first time it is needed: a soft hiss, with single drops landing close by. */
  private rain: GainNode | null = null;
  private shower(c: AudioContext): GainNode {
    const rate = c.sampleRate, n = rate * 5, b = c.createBuffer(2, n, rate), out = c.createGain();
    for (let side = 0; side < 2; side++) {
      const d = b.getChannelData(side); let low = 0; for (let i = 0; i < n; i++) { const v = Math.random() * 2 - 1; low += (v - low) * 0.35; d[i] = low * 0.16; }
      for (let k = 0; k < 900; k++) { const at = (Math.random() * n) | 0, loud = 0.05 + 0.3 * Math.random() ** 4, pitch = 900 + 2600 * Math.random(), long = (rate * (0.004 + 0.012 * Math.random())) | 0; for (let i = 0; i < long; i++) d[(at + i) % n] += loud * Math.sin((2 * Math.PI * pitch * i) / rate) * Math.exp((-5 * i) / long); }
    }
    const from = c.createBufferSource(), cut = c.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 350; from.buffer = b; from.loop = true; out.gain.value = 0; from.connect(cut).connect(out).connect(this.master); from.start(); return out;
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
  /** A balloon giving way, loud enough to hear from the tee, and the crash when it comes down. */
  pop(at: { x: number; z: number }): void { const far = this.reach(at, 60); this.play('pop', { gain: 2.6 * far, rate: 0.62 + Math.random() * 0.1, at }); this.play('boom', { gain: 0.5 * far, rate: 1.7, at }); this.play('leaves', { gain: 0.9 * far, rate: 0.7, delay: 0.15, at }); }
  crash(at: { x: number; z: number }): void { const far = this.reach(at, 45); this.play('thud', { gain: 1.8 * far, rate: 0.7, at }); this.play('smash', { gain: 0.5 * far, rate: 0.8, at }); this.play('leaves', { gain: 1.1 * far, rate: 0.6, delay: 0.25, at }); }
  burner(at: { x: number; z: number }): void { this.play('burner', { gain: 0.5 * this.reach(at, 40), rate: 0.92 + Math.random() * 0.14, at }); }
  /** Makes up for the usual fading with distance, for things heard from `clear` metres as others are from a few. */
  private reach(at: { x: number; z: number }, clear: number): number { const d = Math.hypot(at.x - this.ear.x, at.z - this.ear.z); return (1 + (d / 9) ** 1.25) / (1 + (d / clear) ** 1.6); }
  /** A piece of it landing. */
  scrap(at: { x: number; z: number }): void { this.play('metal', { gain: 0.8, rate: 0.75 + Math.random() * 0.5, at }); this.play('thud', { gain: 0.8, rate: 1.1 + Math.random() * 0.3, at }); }
  /** Somebody else's car, heard from further off than a cart. Call it every frame. */
  motorcar(speed: number, at: { x: number; z: number }): void { const far = this.reach(at, 45), v = Math.abs(speed), gear = v < 7 ? v / 7 : v < 13 ? (v - 4) / 9 : (v - 7) / 13; this.drag('motor', (0.5 + 0.045 * v) * far, 0.42 + 0.62 * gear, at); if (v > 5) this.drag('skid-dirt', 0.022 * v * far, 0.7 + v * 0.012, at); }
  /** A garden fence giving way. */
  splinter(at: { x: number; z: number }): void { const far = this.reach(at, 60); this.play('trunk', { gain: 1.8 * far, rate: 0.8, at }); this.play('smash', { gain: 0.8 * far, rate: 0.9, at }); this.play('rubble', { gain: 0.8 * far, delay: 0.15, rate: 1.3, at }); }
  /** A car's horn, held down. */
  blare(at: { x: number; z: number }): void { const far = this.reach(at, 50); this.play('horn', { gain: 1.3 * far, rate: 0.82, at }); this.play('horn', { gain: 1.1 * far, rate: 0.82, delay: 0.42, at }); }
  honk(at: { x: number; z: number }): void { this.play('horn', { gain: 1.1, delay: 0.55, at }); }
  /** Someone who has had enough, from 0 to 2. */
  shout(cross: number, at: { x: number; z: number }, voice: number): void { this.play(cross ? 'rant' : 'hey', { gain: 1.4 + cross * 0.4, rate: voice * (0.98 + Math.random() * 0.05), delay: cross ? 0.9 : 0.4, at }); }
  /** The recorded warning carries farther than other sounds. */
  fore(at: { x: number; z: number }, voice: number): void {
    const near = 1 + (Math.hypot(at.x - this.ear.x, at.z - this.ear.z) / 26) ** 1.2, far = 1 + (Math.hypot(at.x - this.ear.x, at.z - this.ear.z) / 9) ** 1.25;
    this.play('fore', { gain: (2.2 * far) / near, rate: voice, at });
  }
  /** `voice` as for the warning. Women have recordings of their own, so theirs are not raised as far. */
  ow(at: { x: number; z: number }, voice: number): void { const woman = voice > 1.15; this.play(woman ? 'ow-woman' : 'ow', { gain: 1.8, rate: (woman ? voice / 1.3 : voice) * (0.95 + 0.1 * Math.random()), at }); }
  thanks(at: { x: number; z: number }, woman: boolean): void { this.play(woman ? 'thanks-woman' : 'thanks', { gain: 1.5, at }); }
  /** A recorded till, can, sip and bites, timed to the animation. */
  /** Through a gate of a time trial: a short note, or a rising pair at the start and the finish. */
  gate(big: boolean): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    (big ? [660, 990] : [880]).forEach((hz, i) => { const o = c.createOscillator(), g = c.createGain(), at = c.currentTime + i * 0.13; o.type = 'triangle'; o.frequency.value = hz; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.16, at + 0.008); g.gain.exponentialRampToValueAtTime(0.001, at + 0.28); o.connect(g).connect(this.master); o.start(at); o.stop(at + 0.3); });
  }
  till(): void { this.play('till', { gain: 0.6, delay: 0.05 }); }
  sip(kind: string): void {
    if (kind === 'wrap' || kind === 'bag') { this.play('bag', { gain: 0.45, delay: 0.2 }); for (const [i, t] of [0.9, 1.35, 1.85].entries()) this.play('bite', { gain: 0.3 - i * 0.05, rate: 1 + i * 0.08, delay: t }); return; }
    if (kind === 'can') this.play('can', { gain: 0.55, delay: 0.25 });
    this.play('sip', { gain: 0.4, delay: 1.05 });
  }
  hiccup(at: { x: number; z: number }): void { this.play('hiccup', { gain: 0.65, at }); }
  /** A ball meeting somebody. */
  smack(speed: number, at: { x: number; z: number }): void { this.play('thump', { gain: 0.8 + Math.min(1, speed / 40), rate: 1.6, at }); this.play('turf', { gain: 1.2, rate: 1.3, at }); }
  /** A cart going into a pond. */
  plunge(speed: number, at: { x: number; z: number }): void { const k = 0.4 + Math.min(1, speed / 14) * 0.6; this.play('plunge', { gain: 2.4 * k, at }); }
  bubble(at: { x: number; z: number }): void { this.play('bubble', { gain: 0.2, rate: 0.9 + Math.random() * 0.25, at }); }
  /** Keeps a loop going at this loudness. It dies away by itself once the calls stop, however the slide ended. */
  private drag(name: string, gain: number, rate: number, at: { x: number; z: number }): void {
    const c = this.ctx, loop = this.slides.get(name); if (!c || !loop || c.state !== 'running' || gain < 0.02) return;
    let d = this.dragging.get(name); const t = c.currentTime;
    if (!d) {
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = loop.sound; s.loop = true; s.loopStart = loop.from; s.loopEnd = loop.from + loop.seconds; g.gain.value = 0; s.connect(g).connect(this.master);
      d = { s, g }; this.dragging.set(name, d); s.onended = () => { this.dragging.delete(name); }; s.start(t, loop.from + Math.random() * loop.seconds);
    }
    d.s.playbackRate.setTargetAtTime(rate, t, 0.05); d.g.gain.cancelScheduledValues(t);
    d.g.gain.setTargetAtTime(gain / (1 + (Math.hypot(at.x - this.ear.x, at.z - this.ear.z) / 9) ** 1.25), t, 0.04); d.g.gain.setTargetAtTime(0, t + 0.15, 0.07); d.s.stop(t + 0.7);
  }
  private readonly slides = new Map<string, { sound: AudioBuffer; seconds: number; from: number }>();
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

  /** Actual applause, with a larger and louder reaction for the finest shots. */
  applause(size: number, fine: number): void { this.play(fine > 0.6 ? 'cheer' : 'applause', { gain: (0.15 + 0.47 * size) * (0.45 + 0.55 * fine), delay: 0.25 }); }
  /** The sound of everybody wishing it had gone in. */
  groan(size: number, k: number): void { this.play('groan', { gain: 0.55 * size * (0.5 + 0.5 * k), delay: 0.15 }); }
  /** A crowd letting somebody hear about it, in good part. */
  boo(k: number): void { this.play('boo', { gain: 0.7 * (0.4 + 0.6 * k), delay: 0.2 }); }
  /** Distant recorded crowd murmur. */
  crowd(k: number, time: number): void {
    const c = this.ctx; if (!c || !this.room) return;
    const talk = 0.85 + 0.15 * Math.sin(time * 0.83); this.room.gain.setTargetAtTime(k * 0.12 * talk, c.currentTime, 0.12);
  }
  /** A recorded low bell toll for a golfer who will not be finishing. */
  wasted(): void { this.play('wasted', { gain: 0.6 }); }

  /** The electric cart: null when nobody is driving. `pull` is how hard the pedal is pressed. */
  engine(speed: number | null, pull = 0): void {
    const c = this.ctx, m = this.motor; if (!c || !m) return;
    const now = c.currentTime, v = (speed ?? 0) * 0.66, on = speed !== null && v > 0.05;
    m.hum.playbackRate.setTargetAtTime(0.55 + v * 0.12 + pull * 0.06, now, 0.09); m.tone.frequency.setTargetAtTime(400 + v * 280 + pull * 480, now, 0.1);
    m.gain.gain.setTargetAtTime(on ? 0.07 + 0.09 * pull + v * 0.007 : 0, now, 0.09);
  }
}
