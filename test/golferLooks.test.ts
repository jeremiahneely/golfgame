import { existsSync, readFileSync } from 'node:fs';
import type { BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { Body } from '../src/actors/body';
import { GOLFER_LOOKS } from '../src/people/golfers';
import { CAST, HECKLER, rowOf } from '../src/people/look';
import { PLAYERS } from '../src/physics/player';
import { golferAssets } from './golferFixture';

describe('how the golfers look', () => {
  it('gives everybody a look and a picture of their own', () => {
    expect(Object.keys(GOLFER_LOOKS).sort()).toEqual(PLAYERS.map((p) => p.id).sort());
    const rows = PLAYERS.map((p) => rowOf(p.id)); expect(new Set([...rows, HECKLER]).size).toBe(PLAYERS.length + 1);
    for (const p of PLAYERS) {
      const l = CAST[rowOf(p.id)]; expect(l).toBe(GOLFER_LOOKS[p.id]); expect(l.tall).toBeGreaterThanOrEqual(0.93); expect(l.tall).toBeLessThanOrEqual(1.07);
      for (const f of ['', '-face']) expect(existsSync(new URL(`../public/menu/golfers/${p.id}${f}.webp`, import.meta.url)), p.id).toBe(true);
    }
  });
  it('gives each golfer a head and a face of their own, not the shared one in another colour', () => {
    const body = new Body(golferAssets()), heads = PLAYERS.map((p) => {
      body.dress({ ...GOLFER_LOOKS[p.id], hat: 'none', belly: 0 }); const at = body.meshes.find((m) => m.name === 'skin')!.geometry.attributes.position; return { id: p.id, at: Float32Array.from({ length: at.count * 3 }, (_, i) => at.getComponent(Math.floor(i / 3), i % 3)) };
    });
    const face = Array.from({ length: heads[0].at.length / 3 }, (_, i) => i).filter((i) => heads.every(({ at }) => at[i * 3 + 1] > 1.62 && at[i * 3 + 2] > 0.06));
    expect(face.length).toBeGreaterThan(500);
    for (let a = 0; a < heads.length; a++) for (let b = 0; b < a; b++) {
      let sum = 0; for (const i of face) for (let c = 0; c < 3; c++) sum += (heads[a].at[i * 3 + c] - heads[b].at[i * 3 + c]) ** 2;
      expect(Math.sqrt(sum / face.length) * 1000, `${heads[a].id} and ${heads[b].id}, millimetres apart`).toBeGreaterThan(2.5);
    }
  });
  it('never shows how fast anybody runs', () => {
    for (const f of ['menu', 'board', 'parts']) expect(readFileSync(new URL(`../src/menu/${f}.ts`, import.meta.url), 'utf8')).not.toMatch(/\.run\b/);
  });
  it('leaves the far shapes whole when a golfer who is far off is let go', () => {
    const assets = golferAssets(), [first, second, third] = [0, 1, 2].map(() => new Body(assets, undefined, CAST[HECKLER]));
    first.far(true); second.far(true); first.dispose(); third.far(true);
    for (const body of [second, third]) for (const m of body.meshes) expect(m.geometry.attributes.position?.count, m.name).toBeGreaterThan(0);
  });
  it('dresses one body as each golfer in turn, and leaves nothing of the last one behind', () => {
    const body = new Body(golferAssets()), pieces = () => { let n = 0; body.group.traverse(() => { n++; }); return n; };
    body.dress(GOLFER_LOOKS.jerry); const before = pieces(), materials = body.meshes.map((m) => m.material);
    for (const p of PLAYERS) {
      body.dress(GOLFER_LOOKS[p.id]);
      for (const m of body.meshes) for (const k of ['position', 'normal']) expect((m.geometry.attributes[k] as BufferAttribute).array.every(Number.isFinite), `${p.id} ${m.name} ${k}`).toBe(true);
    }
    body.dress(GOLFER_LOOKS.jerry); expect(pieces()).toBe(before); expect(body.meshes.map((m) => m.material)).toEqual(materials);
  });
});
