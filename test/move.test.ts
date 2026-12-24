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
    expect(o).toMatchObject({ name: 'A', sound: 'off', bests: { a: 2, b: 1 }, cups: { c: { played: 4, wins: 1, best: 1 } } });
    expect(out['veeter-round-x']).toBeUndefined();
    expect(JSON.parse(out['veeter-board']).map((c: { id: string }) => c.id)).toEqual(['1', '2']);
  });
  it('leaves alone what has not changed at the old address since the last visit', () => {
    const last = { veeter: '{"cups":{"c":{"played":3,"wins":1,"best":1}}}', 'veeter-round-x': '{"at":10}', 'veeter-mini-x': '[2]', 'veeter-friend': 'f', 'veeter-room': '{"at":5}', 'veeter-board': '[{"id":"1"}]' };
    expect(merge({ veeter: '{}', 'veeter-friend': 'f' }, last, last)).toEqual({});
  });
  it('brings what was played at the old address after a first try of the new one', () => {
    const last = { veeter: '{"sound":"on","tee":"back","bests":{"a":4},"cups":{"c":{"played":3,"wins":1,"best":2}}}', 'veeter-mini-x': '[2]', 'veeter-graphics': '{"preset":"low"}', 'veeter-board': '[{"id":"1"}]' };
    const here = { ...last, veeter: '{"sound":"on","tee":"front","bests":{"a":3},"cups":{"c":{"played":4,"wins":1,"best":2}}}', 'veeter-board': '[]' };
    const there = { veeter: '{"sound":"off","tee":"back","bests":{"a":4,"b":1},"cups":{"c":{"played":5,"wins":2,"best":1}}}', 'veeter-mini-x': '[2,3]', 'veeter-graphics': '{"preset":"high"}', 'veeter-round-x': '{"at":200}', 'veeter-board': '[{"id":"1"},{"id":"2"}]' };
    const { veeter, ...rest } = merge(here, there, last);
    expect(JSON.parse(veeter)).toMatchObject({ sound: 'off', tee: 'front', bests: { a: 3, b: 1 }, cups: { c: { played: 6, wins: 2, best: 1 } } });
    expect(rest).toEqual({ 'veeter-mini-x': '[2,3]', 'veeter-graphics': '{"preset":"high"}', 'veeter-round-x': '{"at":200}', 'veeter-board': '[{"id":"2"}]' });
  });
  it('loses no record when the old address has been cleared', () => {
    const last = { veeter: '{"bests":{"a":4},"cups":{"c":{"played":3,"wins":1,"best":1}}}' };
    expect(JSON.parse(merge(last, { veeter: '{"bests":{},"cups":{"c":{"played":1,"wins":0,"best":9}}}' }, last).veeter)).toMatchObject({ bests: { a: 4 }, cups: { c: { played: 3, wins: 1, best: 1 } } });
  });
  it('keeps a seat in a room with the secret that took it', () => {
    const old = { 'veeter-friend': 'old', 'veeter-room': '{"code":"AAAAA","at":10}' };
    expect(merge({ 'veeter-friend': 'new', 'veeter-room': '{"code":"BBBBB","at":20}' }, old, null)).toEqual({});
    expect(merge({ 'veeter-friend': 'new', 'veeter-room': '{"code":"BBBBB","at":5}' }, old, null)).toEqual(old);
  });
  it('keeps a mini golf game begun here, and best scores from when the Dam 9 was the only course', () => {
    const out = merge({ veeter: '{"bests":{"a":1}}', 'veeter-mini-x': '[4]' }, { dam9: '{"bests":{"blue":7}}', 'veeter-mini-x': '[2]' }, null);
    expect(JSON.parse(out.veeter).bests).toEqual({ a: 1, 'dam9|all|blue|scratch': 7 }); expect(out['veeter-mini-x']).toBeUndefined();
  });
});
