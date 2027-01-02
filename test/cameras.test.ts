import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/game/camera';
import { Director, STANCES, sees, type Setting } from '../src/game/cameras';
import { Caddie } from '../src/game/caddie';
import { BallSim } from '../src/physics/ball';
import { PERFECT, PUTTER, SHOT_TYPES, judgeLie } from '../src/physics/shot';
import { conditions, held, loadCourse } from './helpers';

for (const aspect of [16 / 9, 9 / 19]) describe(`television cameras on a ${aspect > 1 ? 'wide' : 'upright'} screen`, () => {
  const it_ = held(() => { const course = loadCourse('dam9'), camera = new PerspectiveCamera(50, aspect, 0.1, 4000), rig = new CameraRig(camera, course); return { course, camera, director: new Director(course, rig), caddie: new Caddie(course, conditions(course)) }; });
  const seen = (p: { x: number; y: number; z: number }) => { it_.camera.updateMatrixWorld(); const v = new Vector3(p.x, p.y, p.z).project(it_.camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; };
  /** Plays one shot on film, and returns what was used and how much of the flight the ball was in the picture. */
  const shoot = (number: number, from: { x: number; z: number }, putting = false, seed = number) => {
    const { course: c, director, caddie } = it_; c.play(number); const lie = judgeLie(putting ? 'green' : 'tee', 0, () => 0.6), guess = caddie.firstGuess(from, lie), plan = putting ? { ...guess, club: PUTTER, type: SHOT_TYPES[0] } : guess;
    const start = () => { const s = new BallSim(c, caddie.cond, 7); s.place(from.x, from.z); caddie.strike(s, plan, from, lie, PERFECT); return s; }, still = new BallSim(c, caddie.cond, 7); still.place(from.x, from.z);
    const set: Setting = { ball: { ...still.pos }, aim: (plan.aim * Math.PI) / 180, left: false, putting, tee: !putting, par: c.hole.par, seed, things: [] }, filmed = director.stepUp('tv', set); if (filmed) { director.address(1 / 60); expect(seen({ ...set.ball, y: set.ball.y + 1 }), `${number} golfer`).toBe(true); }
    const pre = start(), path = [{ ...pre.pos }]; let hang = 0; while (pre.moving && path.length < 900) { pre.advance(1 / 30); path.push({ ...pre.pos }); if (pre.firstLanding && !hang) hang = path.length / 30; }
    const t0 = path.length / 30; director.launch({ path, landing: pre.firstLanding ?? { ...pre.pos }, hang: hang || t0 }); const near = director.on, ball = start(); let t = 0, n = 0, most = 0, far: string | null = null; while (ball.moving && t < 30) { ball.advance(1 / 60); t += 1 / 60; expect(director.film(1 / 60, ball.pos, t, ball.moving)).toBe(true); far = director.on; if (near !== 'face' || far !== 'face') { most++; if (seen(ball.pos)) n++; } }
    return { near, far, share: n / most, filmed };
  };
  it('show the golfer, then keep the ball in the picture on every hole, from more than one place', () => {
    const used = new Set<string>(); for (const h of it_.course.holes) { const r = shoot(h.number, h.tee('middle')); expect(r.filmed, `${h.number}`).toBe(true); expect(r.share, `${h.number} ${r.near} ${r.far}`).toBeGreaterThan(0.9); used.add(r.far!); } expect(used.size).toBeGreaterThan(2);
  });
  it('keep a putt in the picture', () => { for (const h of it_.course.holes) { it_.course.play(h.number); const pin = it_.course.pin, a = h.number, r = shoot(h.number, { x: pin.x + Math.sin(a) * 6, z: pin.z + Math.cos(a) * 6 }, true); expect(r.share, `${h.number} ${r.near}`).toBeGreaterThan(0.95); } });
  it('stand still at address, wherever the player asks for them, and leave the player alone when told to', () => {
    const { course: c, director, camera } = it_, t = c.holes[2].tee('middle'), ball = { ...t, y: c.height(t.x, t.z) }, set: Setting = { ball, aim: c.holes[2].heading(t), left: false, putting: false, tee: true, par: 5, seed: 1, things: [] }; c.play(3);
    for (const [want] of STANCES) { const on = director.stepUp(want, set); expect(on).toBe(want !== 'own'); if (!on) { expect(director.address(0.016)).toBe(false); continue; } director.address(0.016); const at = camera.position.clone(), q = camera.quaternion.clone(); for (let i = 0; i < 60; i++) director.address(0.016); expect(camera.position.distanceTo(at)).toBeLessThan(1e-6); expect(camera.quaternion.angleTo(q)).toBeLessThan(1e-6); expect(sees(c, camera.position, { ...ball, y: ball.y + 1 })).toBe(true); }
  });
});
