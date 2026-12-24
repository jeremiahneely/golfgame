import { describe, expect, it } from 'vitest';
import { carried, merge, onward } from '../src/move';

const FROM = 'https://old.example', TO = 'https://new.example';
const go = (at: string, redirect: boolean, saves = {}) => onward(at, saves, redirect, FROM, TO);

describe('moving to the new address', () => {
  it('leaves only the old address, and only when asked or switched on', () => {
    expect(go(`${FROM}/?join=ABCDE`, false)).toBeNull();
    expect(go(`${FROM}/?move`, false)).toBe(`${TO}/`);
    expect(go(`${FROM}/?join=ABCDE`, true)).toBe(`${TO}/?join=ABCDE`);
    expect(go(`${TO}/?move`, true)).toBeNull();
  });
  it('carries saves whole, and nothing that is not the game’s', () => {
    const saves = { veeter: '{"name":"A & B #1 %"}', 'dam9-round': '{"at":1}' };
    expect(carried(new URL(go(`${FROM}/`, true, saves)!).hash)).toEqual(saves);
    expect(carried('#moved=' + encodeURIComponent('{"other":"x","veeter-moved":"1"}'))).toEqual({});
    expect(carried('#moved=%')).toBeNull();
  });
  it('takes everything into an empty browser', () => {
    const there = { veeter: '{"name":"A"}', 'veeter-friend': 'f', 'veeter-mini-x': '[2]', 'veeter-round-dam9': '{"scores":[3]}' };
    expect(merge({}, there, null)).toEqual(there);
  });
  it('keeps the better records and the later round when both have saves', () => {
    const here = { veeter: '{"name":"","sound":"on","bests":{"a":4,"b":1},"cups":{"c":{"played":1,"wins":0,"best":5}}}', 'veeter-round-x': '{"at":20}', 'veeter-board': '[{"id":"2"}]' };
    const there = { veeter: '{"name":"A","sound":"off","bests":{"a":2,"b":3},"cups":{"c":{"played":3,"wins":1,"best":1}}}', 'veeter-round-x': '{"at":10}', 'veeter-board': '[{"id":"1"}]' };
    const out = merge(here, there, null), o = JSON.parse(out.veeter);
    expect(o).toMatchObject({ name: 'A', sound: 'off', bests: { a: 2, b: 1 }, cups: { c: { played: 3, wins: 1, best: 1 } } });
    expect(out['veeter-round-x']).toBeUndefined();
    expect(JSON.parse(out['veeter-board']).map((c: { id: string }) => c.id)).toEqual(['1', '2']);
  });
  it('does not bring back a finished round on a later visit', () => {
    expect(merge({ veeter: '{"sound":"on"}' }, { 'veeter-round-x': '{"at":10}', 'veeter-mini-x': '[2]' }, 100)).toEqual({});
    expect(merge({}, { 'veeter-round-x': '{"at":200}' }, 100)).toEqual({ 'veeter-round-x': '{"at":200}' });
    expect(JSON.parse(merge({ veeter: '{"sound":"on"}' }, { veeter: '{"sound":"off"}' }, 100).veeter).sound).toBe('on');
  });
});
