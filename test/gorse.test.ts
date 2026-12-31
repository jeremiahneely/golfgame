import type { InstancedMesh } from 'three';
import { Matrix4, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Gorse } from '../src/render/gorse';
import { needsBrush, Scrub } from '../src/render/scrub';
import { courseData, loadCourse } from './helpers';

describe('gorse', () => {
  const course = loadCourse('bandon-dunes'), gorse = new Gorse(course, new Texture()), [close, whole, far] = gorse.group.children as InstancedMesh[];
  const at = new Matrix4(), p = new Vector3(), [x, z] = course.data.shrubs![0];
  it('fills the thickets round the eye, in more detail the closer they are', () => {
    gorse.update({ x, z }, 100); expect(close.count).toBeGreaterThan(20); expect(whole.count).toBeGreaterThan(20); expect(far.count).toBeGreaterThan(20);
    expect(close.geometry.index!.count).toBeGreaterThan(whole.geometry.index!.count); expect(far.geometry.index!.count).toBeLessThan(100);
  });
  it('stands on the ground and keeps off greens, tees and fairways', () => {
    for (const m of [close, whole, far]) for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, at); p.setFromMatrixPosition(at); expect(Math.abs(p.y - course.height(p.x, p.z))).toBeLessThan(0.4);
      if (m !== close) for (const k of ['green', 'fairway', 'tee'] as const) expect(course.fields[k].bilinear(p.x, p.z)).toBeLessThan(0.1);
    }
  });
});

describe('gorse of the Scottish links', () => {
  const course = loadCourse('st-andrews'), gorse = new Gorse(course, new Texture()), meshes = gorse.group.children as InstancedMesh[], [x, z] = course.data.shrubs![0];
  it('stands green and in flower, each kind in three shapes', () => {
    expect(meshes).toHaveLength(6); gorse.update({ x, z }, 100);
    const green = meshes.slice(0, 3).reduce((n, m) => n + m.count, 0), gold = meshes.slice(3).reduce((n, m) => n + m.count, 0);
    expect(green).toBeGreaterThan(50); expect(gold).toBeGreaterThan(50);
  });
  it('takes every face from one square of the picture, three across and two down', () => {
    for (const m of meshes) {
      const uv = m.geometry.attributes.uv, index = m.geometry.index!;
      for (let i = 0; i < index.count; i += 3) {
        const at = [0, 1, 2].map((k) => index.getX(i + k)), mean = (f: (j: number) => number) => at.reduce((s, j) => s + f(j), 0) / 3, across = Math.floor(mean((j) => uv.getX(j)) * 3), down = Math.floor(mean((j) => uv.getY(j)) * 2);
        for (const j of at) { expect(uv.getX(j) * 3).toBeGreaterThan(across); expect(uv.getX(j) * 3).toBeLessThan(across + 1); expect(uv.getY(j) * 2).toBeGreaterThan(down); expect(uv.getY(j) * 2).toBeLessThan(down + 1); }
      }
    }
  });
  it('grows only where it is let', () => {
    const none = new Gorse(course, new Texture(), 50, () => false); expect(none.group.children).toHaveLength(0);
  });
});

describe('thickets of the prairie', () => {
  const course = loadCourse('prairie-dunes'), gorse = new Gorse(course, new Texture()), meshes = gorse.group.children as InstancedMesh[], [x, z] = course.data.shrubs![0];
  it('stands plum and sumac only where the survey found bushes, leaving the deep grass to the grass', () => {
    expect(meshes).toHaveLength(6); gorse.update({ x, z }, 100);
    const bushes = [1, 2, 4, 5].reduce((n, i) => n + meshes[i].count, 0);
    expect(bushes).toBeGreaterThan(0); expect(bushes).toBeLessThanOrEqual(course.data.shrubs!.length);
    expect(meshes[0].count).toBeGreaterThan(0); expect(meshes[3].count).toBeGreaterThan(0);
  });
});

describe('brush of the desert', () => {
  const course = loadCourse('unm-championship'), scrub = new Scrub(course, 25, undefined, new Texture()), meshes = scrub.group.children as InstancedMesh[], [x, z] = course.data.shrubs![0];
  it('is cards from the picture of leaves, never bare triangles for leaves', () => {
    scrub.update({ x, z });
    const bushes = meshes.filter((m) => m.geometry.attributes.uv && !m.geometry.attributes.color && m.geometry.index);
    // Sage and chamisa scattered, then three shapes of each where the photograph shows them.
    expect(bushes).toHaveLength(8); expect(bushes.every((m) => (m.material as { map?: Texture }).map)).toBe(true);
    expect(bushes.reduce((n, m) => n + m.count, 0)).toBeGreaterThan(20);
  });
  it('loads the picture only where brush is drawn from it', () => {
    expect(needsBrush(course.data.look)).toBe(true); expect(needsBrush(courseData('pebble-beach').data.look)).toBe(true);
    for (const id of ['prairie-dunes', 'bandon-dunes', 'st-andrews', 'augusta']) expect(needsBrush(courseData(id).data.look), id).toBe(false);
  });
});
