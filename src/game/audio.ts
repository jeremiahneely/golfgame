import type { SurfaceId } from '../physics/types';

type Clip = [offset: number, length: number, rate: number];
interface Index { clips: Record<string, Clip[]>; loops: Record<string, [offset: number, bytes: number, seconds: number]> }
export interface SoundFile { index: Index; data: ArrayBuffer }
interface Play { gain?: number; rate?: number; delay?: number; pan?: number; at?: { x: number; z: number } }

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
  seat(): void { this.play('seat', { gain: 0.5, delay: 0.35 }); this.play('latch', { gain: 0.4, delay: 0.75 }); }
  bump(speed: number): void { this.play('trunk', { gain: Math.min(0.9, 0.25 + speed * 0.12), rate: 0.6 }); this.play('latch', { gain: 0.5, rate: 0.7 }); }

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
