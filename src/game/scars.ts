import type { Course } from '../course/course';
import type { Mark } from '../course/wear';
import type { ShotType, Club, Lie } from '../physics/shot';
import type { SurfaceId } from '../physics/types';
import type { View as WorldView } from '../render/view';

type Spot = { x: number; y: number; z: number };
const LOOSE: readonly SurfaceId[] = ['sand', 'waste'], TURF: readonly SurfaceId[] = ['tee', 'fairway', 'fringe', 'rough', 'native', 'prairie', 'straw'];

/** Turns what happens in play into marks on the ground and things thrown into the air. */
export class Scars {
  /** Marks made by the shot in the air, which cannot spoil its own lie. */
  private readonly fresh = new Set<Mark>();
  /** Pitch marks on greens, waiting to be repaired. */
  private readonly dents: Mark[] = [];
  private last: Spot | null = null;
  constructor(private readonly course: Course, private readonly view: WorldView) {}

  private mark(shape: Mark['shape'], x: number, z: number, angle: number, long: number, wide: number, deep: number, bare: number, press = 0): Mark {
    return this.course.wear.add({ shape, x, z, angle, long, wide, deep, bare, press, scar: 0, seed: Math.random() });
  }

  /** The club meeting the ground. `aim` is radians from -z. */
  strike(at: Spot, aim: number, club: Club, type: ShotType, power: number, surface: SurfaceId): void {
    this.fresh.clear(); this.last = null;
    const dx = Math.sin(aim), dz = -Math.cos(aim), angle = Math.atan2(dz, dx), d = this.view.debris, full = type.speed * Math.min(1, power), wood = club.loft < 21;
    const ahead = (m: number) => ({ x: at.x + dx * m, y: at.y - 0.02, z: at.z + dz * m }), scuff = (long: number, wide: number, deep: number, bare: number) => { const s = ahead(long * 0.75); this.fresh.add(this.mark('divot', s.x, s.z, angle, long, wide, deep, bare)); return s; };
    if (LOOSE.includes(surface)) {
      const stuff = surface === 'sand' ? 'sand' : 'soil', splash = type.id === 'splash' ? 1 : 0.55, k = 0.35 + 0.65 * power;
      const s = scuff(0.15 + 0.13 * splash * k, 0.065 + 0.05 * splash, surface === 'sand' ? 0.02 + 0.028 * splash : 0.012, 0.75);
      // What comes out lands in a fan ahead of the hole.
      for (let i = 0; i < 14 * splash; i++) { const far = 0.35 + Math.random() * 1.1, side = (Math.random() - 0.5) * far * 0.7; this.fresh.add(this.mark('crater', s.x + dx * far - dz * side, s.z + dz * far + dx * side, angle, 0.06 + 0.1 * Math.random(), 0.05 + 0.07 * Math.random(), 0.008, 0.35)); }
      d.spray('sand', s, dx, dz, 230 * splash, 5.5 * k + 1, 4.6 * k, 0.5, 0.0042);
      for (let i = 0; i < 12 * splash; i++) { const v = 1 + Math.random() * 3.4 * k; d.puff(stuff === 'sand' ? 'sand' : 'dust', ahead(0.1), dx * v + (Math.random() - 0.5), 0.8 + Math.random() * 1.9 * k, dz * v + (Math.random() - 0.5), 0.16, 0.42, 1.1); }
      return;
    }
    if (!TURF.includes(surface)) return;
    if (club.id === 'dr') { d.spray('grass', ahead(0), dx, dz, 8, 3, 1.6, 0.5, 0.004); return; }
    const long = surface === 'rough' || surface === 'native' || surface === 'prairie';
    if (full < 0.5) { if (type.id === 'chip' && !long) return; scuff(0.028, 0.02, 0.003, 0.4); d.spray('grass', ahead(0), dx, dz, 16, 2, 1.6, 0.6, 0.004); return; }
    const size = (wood ? 0.6 : club.loft > 44 ? 1.1 : 1) * (0.65 + 0.35 * full), s = scuff(0.082 * size, 0.04 * (0.8 + 0.2 * size), wood ? 0.005 : 0.013 * size, long ? 0.7 : 0.95);
    d.spray('soil', s, dx, dz, wood ? 14 : 46, 6 * full, 2.8, 0.4, 0.0045); d.spray('grass', s, dx, dz, long ? 60 : 26, 5 * full, 2.6, 0.5, 0.0048);
    if (!wood && !long) d.sod(s, dx, dz, 0.07 * size, 0.036 * size, 3.4 + 2.6 * full);
    if (!wood) d.puff('dust', s, dx * 1.6, 0.7, dz * 1.6, 0.1, 0.2, 0.7);
  }

  /** The ball landing, with the velocity it arrived with. */
  bounce(at: Spot, v: { x: number; z: number }, speed: number, surface: SurfaceId): void {
    const l = Math.hypot(v.x, v.z) || 1, dx = v.x / l, dz = v.z / l, angle = Math.atan2(dz, dx), d = this.view.debris;
    if (surface === 'sand' || surface === 'waste') {
      if (speed < 1.2) return;
      const k = surface === 'sand' ? 1 : 0.55; this.fresh.add(this.mark('crater', at.x, at.z, angle, (0.07 + 0.006 * speed) * k, (0.062 + 0.0045 * speed) * k, (0.009 + 0.0011 * speed) * k, 0.5));
      d.spray('sand', at, dx, dz, 8 * speed * k, 0.14 * speed + 0.5, 0.2 * speed + 0.6, 1.8, 0.0042); if (speed > 5) d.puff(surface === 'sand' ? 'sand' : 'dust', at, dx, 0.8, dz, 0.18, 0.4);
    } else if (surface === 'green' || surface === 'fringe') {
      if (speed < 4.5) return;
      const m = this.mark('pitch', at.x, at.z, angle, Math.min(0.036, 0.016 + 0.0011 * speed), Math.min(0.028, 0.014 + 0.0008 * speed), 0.004 + 0.0006 * speed, 0.45, 0.4); this.fresh.add(m); if (surface === 'green') this.dents.push(m);
      d.spray('soil', at, dx, dz, 6, 0.8, 1.2, 1.5);
    } else if ((surface === 'fairway' || surface === 'tee') && speed > 7) this.fresh.add(this.mark('pitch', at.x, at.z, angle, 0.024, 0.02, 0.006, 0.4, 0.4));
  }
  /** The line a ball leaves as it runs through sand. */
  roll(at: Spot, surface: SurfaceId): void {
    if (surface !== 'sand') { this.last = null; return; }
    const p = this.last; if (!p) { this.last = { ...at }; return; }
    const d = Math.hypot(at.x - p.x, at.z - p.z); if (d < 0.07) return;
    this.fresh.add(this.mark('track', (at.x + p.x) / 2, (at.z + p.z) / 2, Math.atan2(at.z - p.z, at.x - p.x), d, 0.017, 0.005, 0.25)); this.last = { ...at };
  }

  /** A foot coming down. `side` is 1 for the left. */
  step(at: { x: number; z: number }, yaw: number, side: number, surface: SurfaceId, run: boolean): void {
    if (!LOOSE.includes(surface)) return;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), x = at.x + fz * side * 0.1, z = at.z - fx * side * 0.1;
    this.mark('print', x, z, Math.atan2(fz, fx) - side * 0.12, 0.148, 0.05, surface === 'sand' ? (run ? 0.017 : 0.012) : 0.005, 0.45, 0.4);
    if (surface === 'sand') this.view.debris.spray('sand', { x, y: this.course.height(x, z), z }, fx, fz, run ? 14 : 4, 0.9, 0.7, 1.2, 0.0035);
  }
  /** One wheel rolling on a short way. `slip` is how hard it is sliding or spinning, 0 to 1. */
  wheel(x: number, z: number, angle: number, step: number, surface: SurfaceId, slip: number, speed: number): void {
    const put = (deep: number, bare: number, press: number) => this.mark('track', x, z, angle, step, 0.095, deep, Math.min(1, bare), press), d = this.view.debris, back = { x, y: this.course.height(x, z), z };
    const fly = (n: number, stuff: 'sand' | 'soil' | 'dust' | 'water') => { d.spray(stuff, back, -Math.cos(angle), -Math.sin(angle), n, 0.6 + speed * 0.35, 0.8 + speed * 0.18, 0.7, 0.0045); };
    switch (surface) {
      case 'sand': put(0.034 + 0.02 * slip, 0.5, 0.3); fly(5 + 14 * slip, 'sand'); if (speed > 2.5) d.puff('sand', back, 0, 0.5, 0, 0.25, 0.22); break;
      case 'waste': put(0.009 + 0.008 * slip, 0.35, 0.3); if (speed > 4) { d.puff('dust', back, (Math.random() - 0.5) * 0.8, 0.7, (Math.random() - 0.5) * 0.8, 0.3 + speed * 0.02, Math.min(0.34, 0.06 + speed * 0.018), 1.9); if (slip > 0.3) fly(5, 'sand'); } break;
      case 'green': case 'fringe': put(0.013 + 0.012 * slip, 0.22 + 0.85 * slip, 0.9); if (slip > 0.25) fly(7 * slip, 'soil'); break;
      case 'tee': case 'fairway': put(0.002 + 0.01 * slip, slip > 0.4 ? slip * 0.8 : 0, 0.42); if (slip > 0.45) fly(4, 'soil'); break;
      case 'rough': case 'native': case 'straw': put(0.003 + 0.009 * slip, slip > 0.5 ? slip * 0.6 : 0, 0.6); break;
      case 'prairie': put(0.003, 0, 1); break;
      case 'water': back.y = Math.max(back.y, this.course.waterLevel(x, z)); fly(6 + speed, 'water'); break;
      default: break;
    }
  }

  /** Mends any pitch mark the golfer is standing by. True when one was. */
  repair(at: { x: number; z: number }, reach: number): boolean {
    let done = false;
    for (let i = this.dents.length - 1; i >= 0; i--) {
      const m = this.dents[i]; if (Math.hypot(m.x - at.x, m.z - at.z) > reach) continue;
      this.course.wear.remove(m); this.course.wear.add({ ...m, deep: 0.0008, bare: 0, press: 0.2, scar: 0.3 }); this.dents.splice(i, 1); done = true;
    }
    return done;
  }

  /** Worsens a lie that is inside somebody's mark, the player's own earlier ones included. */
  spoil(lie: Lie, at: { x: number; z: number }): Lie {
    const m = this.course.wear.under(at.x, at.z, this.fresh); if (!m || lie.surface === 'green' || lie.quality === 'plugged') return lie;
    if (lie.surface === 'sand' || lie.surface === 'waste') return { ...lie, quality: 'buried', label: `${lie.surface === 'sand' ? 'Sand' : 'Desert'}, in a ${m.shape === 'print' ? 'footprint' : m.shape === 'track' ? 'wheel rut' : 'hollow'}`, speed: lie.speed * 0.86, spin: lie.spin * 0.7, launch: lie.launch - 1, spread: lie.spread * 1.25 };
    if (m.shape === 'divot' || (m.shape === 'track' && m.bare > 0.3)) return { ...lie, quality: 'buried', label: m.shape === 'divot' ? 'In a divot' : 'In a wheel rut', speed: lie.speed * 0.94, spin: lie.spin * 0.8, launch: lie.launch - 2.5, spread: lie.spread * 1.3 };
    return lie;
  }
  /** A new round finds the course as the greenkeepers left it. */
  clear(): void { this.course.wear.clear(); this.dents.length = 0; this.fresh.clear(); }
}
