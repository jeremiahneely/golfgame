import { trunk, type Pose, type Rig } from '../actors/rig';
import type { Short } from '../actors/finesse';
import { CLUBS } from '../physics/shot';

/** Everything the other golfers can be seen doing. */
export type Act = 'stand' | 'walk' | 'jog' | 'drive' | 'iron' | 'chip' | 'putt' | 'rant' | 'wave' | 'duck' | 'fall' | 'rise' | 'swipe' | 'ride' | Watching;
/** What people who have come to watch do. */
export type Watching = 'watch' | 'folded' | 'sit' | 'clap' | 'sitclap' | 'cheer';
export const WATCHING: readonly Watching[] = ['watch', 'folded', 'sit', 'clap', 'sitclap', 'cheer'];
/** Height of a seat, and seconds between claps and between waves of the arms. */
export const SEATED = 0.45, CLAP = 0.4, CHEER = 0.8;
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
  if ((WATCHING as readonly Act[]).includes(act)) { attend(p, rig, act as Watching, t); return; }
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
    p.hip.y -= 0.265 * k; p.hip.z -= 0.106 * k; made.hip.copy(p.hip); made.pelvis.copy(trunk(0.45, 0)); made.chest.copy(trunk(0.75, 0)); p.pelvis.slerp(made.pelvis, k); p.chest.slerp(made.chest, k); p.head.slerp(trunk(1.05, 0), k);
    for (const i of [0, 1]) arm(i, 2.35, 0.3, 2.15, 0.3);
  }
}

/** Somebody in the gallery, on their feet or in a seat. */
function attend(p: Pose, rig: Rig, act: Watching, t: number): void {
  const seated = act === 'sit' || act === 'sitclap', made = rig.pose().copy(p), arm = (i: number, forward: number, out: number, bend: number, curl = 0.3) => { rig.swingArm(made, i, forward, out, bend); const h = p.hands[i], w = made.hands[i]; h.at.copy(w.at); h.turn.copy(w.turn); h.elbow.copy(w.elbow); h.collar.copy(w.collar); h.curl = curl; h.joined = 0; };
  if (seated) {
    p.hip.y = SEATED + 0.1; p.hip.z = 0.018; p.pelvis.copy(trunk(-0.08, 0)); p.chest.copy(trunk(0.06, 0)); p.head.copy(trunk(0.02, 0));
    for (const i of [0, 1]) { const f = p.feet[i], s = i ? -1 : 1; f.at.x = s * 0.15; f.at.z += 0.42; f.knee.set(s * 0.12, 0.5, 1); }
  } else if (act !== 'cheer') { p.head.copy(trunk(0.05, 0)); }
  made.copy(p);
  if (act === 'watch') { arm(0, 0.08, 0.1, 0.25); arm(1, 0.06, 0.1, 0.3); }
  else if (act === 'folded') { arm(0, 0.42, -0.02, 1.62); arm(1, 0.5, -0.02, 1.5); p.hands[0].at.x -= 0.24; p.hands[1].at.x += 0.24; p.hands[1].at.z += 0.05; }
  else if (act === 'sit') { arm(0, 0.62, 0.06, 0.85); arm(1, 0.62, 0.06, 0.85); }
  else if (act === 'cheer') { const up = Math.abs(Math.sin((t / CHEER) * Math.PI)); p.hip.y += 0.05 * up; made.copy(p); arm(0, 2.75 + 0.2 * up, 0.28, 0.35, 0.8); arm(1, 2.6 + 0.25 * up, 0.3, 0.5, 0.8); p.head.copy(trunk(-0.12, 0)); }
  else { const open = 0.5 - 0.5 * Math.cos((t / CLAP) * Math.PI * 2); for (const i of [0, 1]) { arm(i, 0.75, 0.02, 1.35, 0.1); const s = i ? -1 : 1; p.hands[i].at.x = s * (0.03 + 0.17 * open); p.hands[i].at.y += i ? 0 : 0.03; } }
}
