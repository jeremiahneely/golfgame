import { Bone, Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { fold } from '../src/actors/creases';

const X = new Vector3(1, 0, 0), RAD = Math.PI / 180;
function bends(knee: number, hip: number): Vector4 {
  const names = ['lowerleg01.L', 'lowerleg01.R', 'upperleg01.L', 'upperleg01.R', 'spine05', 'spine03', 'spine01'], bones = Object.fromEntries(names.map((n) => [n, new Bone()])), legs = new Vector4();
  bones['lowerleg01.L'].quaternion.setFromAxisAngle(X, knee * RAD); bones['upperleg01.L'].quaternion.setFromAxisAngle(X, -hip * RAD);
  fold(bones, legs, new Vector4()); return legs;
}

describe('the folds of the trousers', () => {
  it('come with the bend of that leg only', () => {
    const { x, y, z, w } = bends(60, 45); expect(x).toBeCloseTo(1); expect(z).toBeCloseTo(1); expect(y).toBeCloseTo(0); expect(w).toBeCloseTo(0);
    expect(bends(30, 0).x).toBeCloseTo(0.5);
  });
  it('stay away from a hip stretched back, and never grow past what was draped', () => {
    expect(bends(0, -30).z).toBe(0); expect(bends(150, 120).x).toBeCloseTo(1.1); expect(bends(150, 120).z).toBeCloseTo(1.1);
  });
});
