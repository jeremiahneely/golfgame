import type { Course } from '../course/course';

interface Spot { x: number; z: number }

/** For an unplayable ball: the first mown ground going straight back from the hole, or beside it within two club lengths, which is allowed to be no nearer. */
export function clearSpot(c: Course, b: Spot): { by: Spot | null; back: Spot | null } {
  const pin = c.pin, d = Math.hypot(b.x - pin.x, b.z - pin.z) || 1, ux = (b.x - pin.x) / d, uz = (b.z - pin.z) / d;
  const good = (x: number, z: number) => ['rough', 'fairway', 'native', 'tee'].includes(c.surface(x, z)) && !c.crag(x, z) && !c.outOfBounds(x, z) && c.fields.water.bilinear(x, z) < -1 && !c.structures.near(x, z) && !c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.6);
  let by: Spot | null = null, back: Spot | null = null;
  for (let r = 0.4; r <= 2.3 && !by; r += 0.3) for (let a = 0; a < 24; a++) { const x = b.x + Math.cos((a / 24) * 2 * Math.PI) * r, z = b.z + Math.sin((a / 24) * 2 * Math.PI) * r; if (good(x, z) && Math.hypot(x - pin.x, z - pin.z) >= d) { by = { x, z }; break; } }
  for (let r = 1; r < 160 && !back; r += 0.5) if (good(b.x + ux * r, b.z + uz * r)) back = { x: b.x + ux * r, z: b.z + uz * r };
  return { by, back };
}
