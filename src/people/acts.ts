import { trunk, type Pose, type Rig } from '../actors/rig';
import type { Short } from '../actors/finesse';
import { CLUBS } from '../physics/shot';

/** Everything the other golfers can be seen doing. */
export type Act = 'stand' | 'walk' | 'jog' | 'drive' | 'iron' | 'chip' | 'putt' | 'rant' | 'wave' | 'duck' | 'fall' | 'rise' | 'swipe' | 'ride';
export type Stroke = Extract<Act, 'drive' | 'iron' | 'chip' | 'putt'>;

const loft = (id: string): number => CLUBS.find((c) => c.id === id)!.loft;
/** How each stroke is played: the club, how far back it goes and, for a chip, the setup. */
export const STROKES: Record<Stroke, { id: string; loft: number; length: number; short?: Short }> = {
  drive: { id: 'dr', loft: loft('dr'), length: 1 }, iron: { id: '7i', loft: loft('7i'), length: 1 },
  chip: { id: 'pw', loft: loft('pw'), length: 0.6, short: { kind: 'chip', ball: -1.5, hands: 1, face: 0 } }, putt: { id: 'pt', loft: loft('pt'), length: 0.5 },
};
export const isStroke = (a: Act): a is Stroke => a in STROKES;
/** Speeds the two gaits are drawn at. */
export const WALK = 1.5, JOG = 3.6;
/** Seconds it takes to go down, and to get to one knee again. */
export const FALL = 1.9, RISE = 1;
/** Seconds into a swing at somebody when the club gets there, and when it is over. */
export const CLOUT = 0.4, SWIPE = 0.85;

const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Arms and head for anything done standing still. `t` is seconds since it began. Near and far golfers share it. */
export function gesture(p: Pose, rig: Rig, act: Act, t: number): void {
  if (act !== 'rant' && act !== 'wave' && act !== 'duck') return;
  const k = smooth(0, 0.35, t), made = rig.pose().copy(p), arm = (i: number, forward: number, out: number, bend: number, curl: number) => {
    rig.swingArm(made, i, forward, out, bend); const h = p.hands[i], w = made.hands[i]; w.curl = curl;
    h.at.lerp(w.at, k); h.turn.slerp(w.turn, k); h.elbow.lerp(w.elbow, k); h.curl += (w.curl - h.curl) * k; h.collar.lerp(w.collar, k);
  };
  if (act === 'rant') {
    // Both arms up and shaking, chest out over the toes.
    const pump = Math.sin(t * Math.PI * 4); made.chest.copy(trunk(0.13 + 0.05 * pump, Math.sin(t * Math.PI) * 0.2)); p.chest.slerp(made.chest, k); p.head.slerp(trunk(-0.05, Math.sin(t * Math.PI * 2) * 0.28), k);
    arm(0, 2.1 + pump * 0.16, 0.4, 1 + pump * 0.4, 0.95); arm(1, 1.2, 0.8, 0.5 + pump * 0.25, 0.2);
  } else if (act === 'wave') {
    // A long sweep of one arm: come on through.
    const sweep = Math.sin(t * Math.PI); p.head.slerp(trunk(0, 0.2), k); arm(0, 1.35 + 0.2 * sweep, 0.55 - 0.5 * sweep, 0.35 + 0.5 * Math.max(0, sweep), 0.1);
  } else {
    p.hip.y -= 0.24 * k; p.hip.z -= 0.1 * k; made.hip.copy(p.hip); made.pelvis.copy(trunk(0.45, 0)); made.chest.copy(trunk(0.75, 0)); p.pelvis.slerp(made.pelvis, k); p.chest.slerp(made.chest, k); p.head.slerp(trunk(1.05, 0), k);
    for (const i of [0, 1]) arm(i, 2.35, 0.3, 2.15, 0.3);
  }
}
