import { DataTexture, DataUtils, HalfFloatType, Matrix4, NearestFilter, RGBAFormat, Vector3 } from 'three';
import { Gait } from '../actors/gait';
import { Golfer } from '../actors/golfer';
import type { Obstacles } from '../actors/ragdoll';
import { BALL_RADIUS } from '../physics/types';
import { CHEER, CLAP, FALL, JOG, RISE, STROKES, SWIPE, WALK, WATCHING, gesture, isStroke, type Act } from './acts';

/** Bones that still show from a distance. Fingers go with the hand. */
const SIDE = ['clavicle', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', 'upperleg01', 'lowerleg01', 'foot', 'toe1-1'];
export const BONES = ['root', 'spine05', 'spine03', 'spine01', 'neck01', 'head', ...SIDE.map((b) => `${b}.L`), ...SIDE.map((b) => `${b}.R`)];
/** The clubs are bones too. One that is not in use has shrunk to nothing. */
export const CLUBS_HELD = ['dr', '7i', 'pt'];
const WIDTH = (BONES.length + CLUBS_HELD.length) * 3;

interface Clip { from: number; at: number[]; loop: boolean }
const every = (seconds: number, n: number): number[] => Array.from({ length: n }, (_, i) => (i / (n - 1)) * seconds);
/** A swing is quickest around the ball, so that is where most of its pictures are. */
const swing = (hit: number, end: number): number[] => [...every(hit - 0.36, 8), ...every(0.66, 17).map((t) => hit - 0.32 + t), ...every(end - hit - 0.5, 9).map((t) => hit + 0.5 + t)];

/** Every pose the far golfers need, taken once from a real golfer and kept in a small texture: a row a pose, three texels a bone. */
export class Poses {
  readonly texture: DataTexture;
  readonly rows: number;
  private readonly clips = {} as Record<Act, Clip>;
  /** Where the hips end up after a fall, in the golfer's own space. */
  readonly fell = new Vector3();

  /** `golfer` must be standing on level ground at height 0. */
  constructor(golfer: Golfer) {
    const rows: Float32Array[] = [], inverse = new Matrix4(), m = new Matrix4(), rest = golfer.figure.body.rest, bones = golfer.figure.body.bones;
    const take = (own = true) => {
      golfer.group.updateMatrixWorld(true); if (own) inverse.copy(golfer.group.matrixWorld).invert(); else inverse.identity(); const row = new Float32Array(WIDTH * 4), put = (i: number) => { const e = m.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) row[(i * 3 + r) * 4 + c] = e[c * 4 + r]; };
      BONES.forEach((name, i) => { const h = rest[name].head; m.makeTranslation(-h.x, -h.y, -h.z).premultiply(bones[name].matrixWorld).premultiply(inverse); put(i); });
      const { held, club } = golfer.figure, i = held === 'pt' ? 2 : held === 'dr' ? 0 : held ? 1 : -1; if (club && i >= 0) { m.copy(club.matrixWorld).premultiply(inverse); put(BONES.length + i); } rows.push(row);
    };
    const clip = (act: Act, at: number[], loop: boolean, pose: (t: number, was: number) => boolean | void) => { const from = rows.length; at.forEach((t, i) => { const world = pose(t, i ? at[i - 1] : 0); take(!world); }); this.clips[act] = { from, at, loop }; };
    const still = { speed: 0, lean: 0, bank: 0 }, move = (dt: number, speed = 0, club: string | null = '7i') => golfer.move(dt, 0, 0, 0, { ...still, speed }, club);
    for (const s of Object.values(STROKES)) golfer.setup(s.id, s.loft);
    golfer.gesture = null; golfer.cut();
    clip('stand', every(Math.PI * 4 / 3, 7), true, (t, was) => { move(t - was); });
    for (const [act, v, n] of [['walk', WALK, 17], ['jog', JOG, 17]] as const) { golfer.gait.phase = 0; golfer.cut(); clip(act, every(Gait.cycle(v) / v, n), true, (t, was) => { move(t - was, v); }); }
    for (const act of ['rant', 'wave', 'duck'] as const) { golfer.gait.phase = 0; golfer.cut(); let now = 0; golfer.gesture = (p, rig) => gesture(p, rig, act, now + 1); clip(act, act === 'duck' ? [0, 1] : every(2, 17), true, (t, was) => { now = t; move(t - was, 0, null); }); }
    for (const act of WATCHING) { golfer.gait.phase = 0; golfer.cut(); let now = 0; golfer.gesture = (p, rig) => gesture(p, rig, act, now); clip(act, act === 'cheer' ? every(CHEER, 9) : act === 'clap' || act === 'sitclap' ? every(CLAP, 7) : every(Math.PI * 4 / 3, 4), true, (t, was) => { now = t; move(t - was, 0, null); }); }
    golfer.gesture = null;
    for (const [act, s] of Object.entries(STROKES) as [keyof typeof STROKES, (typeof STROKES)['drive']][]) {
      const hit = Golfer.impact(act === 'putt', s.length, s.short), end = hit + (act === 'putt' ? 1.7 : act === 'chip' ? 1.9 : 3); golfer.cut();
      clip(act, act === 'putt' || act === 'chip' ? [...every(hit, 9), ...every(end - hit - 0.05, 9).map((t) => hit + 0.05 + t)] : swing(hit, end), false, (t) => { golfer.play(0.01, s.id, s.loft, { x: 0, y: BALL_RADIUS, z: 0 }, 0, s.length, t, 0, s.short); });
    }
    golfer.cut(); move(0.01); const flat: Obstacles = { floor: () => 0, side: () => null, depth: () => 0 }, body = golfer.fling(flat, new Vector3(0.2, 2, -1.5), new Vector3(-1.4, 0.5, 0.2));
    golfer.cut(); clip('fall', every(FALL, 24), false, (t, was) => { for (let s = was; s < t - 1e-6; s += 1 / 120) body.step(1 / 120); golfer.flop(0.2, body); return true; }); this.fell.copy(body.hips).setY(0);
    golfer.cut(); golfer.rise(1, 0, 0, 0, 0); clip('rise', every(RISE, 9), false, (t, was) => { if (t < 0.5) golfer.rise(t - was + 0.01, 0, 0, 0, 0); else move((t - was) * 1.7, 0, null); });
    golfer.cut(); clip('swipe', every(SWIPE, 14), false, (t, was) => { golfer.swipe(t ? t - was : 0.01, 0, 0, 0, still, '7i', t); }); golfer.cut(); clip('ride', [0, 1], true, () => { golfer.drive(0.01, new Matrix4(), 0, 0, 0); });
    golfer.cut();

    this.rows = rows.length; const data = new Uint16Array(WIDTH * 4 * rows.length); rows.forEach((r, y) => { for (let i = 0; i < r.length; i++) data[y * WIDTH * 4 + i] = DataUtils.toHalfFloat(r[i]); });
    const t = this.texture = new DataTexture(data, WIDTH, rows.length, RGBAFormat, HalfFloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true;
  }
  /** How long an act lasts, or how long until it repeats. */
  length(act: Act): number { const a = this.clips[act].at; return a[a.length - 1]; }
  /** The rows of an act for a shader that works the frames out by itself: the first, how many steps, and seconds for all of them. */
  span(act: Act): [number, number, number] { const { from, at } = this.clips[act]; return [from, at.length - 1, at[at.length - 1]]; }
  /** Where a stride has got to, from 0 to 1, and the time that belongs to it. A golfer who takes over from a far one steps on the same foot. */
  phase(act: Act, t: number): number { return act === 'walk' || act === 'jog' ? (((t / this.length(act)) % 1) + 1) % 1 : 0; }
  time(act: Act, phase: number): number { return phase * this.length(act); }
  /** The two rows an act is between at `t` seconds, and how far along. */
  frame(act: Act, t: number, out: [number, number, number]): void {
    const { from, at, loop } = this.clips[act], end = at[at.length - 1]; if (loop) t = ((t % end) + end) % end;
    let i = 0; while (i < at.length - 2 && at[i + 1] < t) i++;
    out[0] = from + i; out[1] = from + i + 1; out[2] = Math.max(0, Math.min(1, (t - at[i]) / (at[i + 1] - at[i]))); if (isStroke(act) && t <= 0) out[2] = 0;
  }
}
