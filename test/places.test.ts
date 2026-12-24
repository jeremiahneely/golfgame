import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/course/catalogue';
import type { MenuData } from '../src/menu/data';
import json from '../src/menu/menu-data.json';
import { destinations, town } from '../src/menu/places';

const data = json as unknown as MenuData;
const places = destinations(CARDS.map((c) => ({ id: c.id, town: town(c.place), at: data.courses[c.id].at })));
const at = (id: string) => places.find((p) => p.ids.includes(id))!;

describe('the destinations on the globe', () => {
  it('has every course in one of them', () => {
    expect(places.flatMap((p) => p.ids).sort()).toEqual(CARDS.map((c) => c.id).sort());
    for (const c of CARDS) { const [lat, lon] = data.courses[c.id].at; expect(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0), c.id).toBe(true); }
  });
  it('gathers the courses of one trip together', () => {
    expect(at('dam9').name).toBe('New Mexico'); expect(at('cochiti')).toBe(at('dam9'));
    expect(at('southern-hills')).toBe(at('blackjack-ridge')); expect(at('bailey-ranch')).toBe(at('southern-hills')); expect(at('bailey-ranch').name).toBe('Tulsa');
    expect(at('st-andrews').name).toBe('St Andrews');
  });
  it('gives a new course beside an old one the same pin, and one elsewhere its own', () => {
    const spots = [{ id: 'a', town: 'Bandon', at: [43.19, -124.39] as const }, { id: 'b', town: 'Bandon', at: [43.2, -124.41] as const }, { id: 'c', town: 'Kingsbarns', at: [56.3, -2.65] as const }];
    expect(destinations(spots).map((p) => [p.name, p.ids])).toEqual([['Bandon', ['a', 'b']], ['Kingsbarns', ['c']]]);
  });
});
