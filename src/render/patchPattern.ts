/** Deterministic phase and orientation for instanced vegetation patches.
 * A cell has its own variation regardless of the camera, draw order, or
 * whether it was just culled. The same geometry can be instanced without
 * placing the same blades in a visible repeating grid across a dune. */
const fractHash = (x: number, z: number, salt: number): number => {
  let h = (Math.imul(x ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(z ^ 0x7f4a7c15, 0xc2b2ae35) + Math.imul(salt, 0x27d4eb2f)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function writePatch(out: Float32Array, index: number, x: number, z: number, size: number): void {
  const cx = Math.floor(x / size), cz = Math.floor(z / size), i = index * 4;
  out[i] = x; out[i + 1] = z;
  // The signs encode a transpose and reflection. Nonzero phases shift the
  // pattern inside the same square, wrapping the occasional tuft over its edge.
  out[i + 2] = Math.max(1e-5, fractHash(cx, cz, 13) * size) * (fractHash(cx, cz, 31) < 0.5 ? -1 : 1);
  out[i + 3] = Math.max(1e-5, fractHash(cx, cz, 71) * size) * (fractHash(cx, cz, 47) < 0.5 ? -1 : 1);
}
