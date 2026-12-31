import { describe, expect, it } from 'vitest';
import { packGround, unpackGround } from '../src/course/packing';

describe('the packed ground of a built course', () => {
  it('comes out as it went in, over the whole range of heights', () => {
    const grid = { nx: 37, nz: 23 }, n = grid.nx * grid.nz;
    const before = new Int16Array(n + 5);
    for (let i = 0; i < before.length; i++) before[i] = i % 7 ? ((i * 7919) % 65536) - 32768 : i % 2 ? 32767 : -32768;
    const bin = before.slice().buffer;
    packGround({ grid }, bin);
    expect(new Int16Array(bin)).not.toEqual(before);
    // What follows the heights is not touched.
    expect(new Int16Array(bin, n * 2)).toEqual(before.subarray(n));
    unpackGround({ grid }, bin);
    expect(new Int16Array(bin)).toEqual(before);
  });
});
