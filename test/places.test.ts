import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/course/catalogue';
import type { MenuData } from '../src/menu/data';
import json from '../src/menu/menu-data.json';
import { atlas, type Spot } from '../src/menu/places';

const data = json as unknown as MenuData;
const spots: Spot[] = CARDS.map((c) => ({ id: c.id, place: c.place, at: data.courses[c.id].at }));
const { parts, unnamed } = atlas(spots), regions = parts.flatMap((p) => p.regions), places = regions.flatMap((r) => r.places);
const trail = (id: string, from = parts) => { for (const p of from) for (const r of p.regions) for (const q of r.places) if (q.ids.includes(id)) return [p.name, r.name, q.name]; return null; };

describe('the tiers of the globe', () => {
  it('has every course in one place', () => {
    expect(places.flatMap((p) => p.ids).sort()).toEqual(CARDS.map((c) => c.id).sort());
    expect(regions.flatMap((r) => r.ids).sort()).toEqual(CARDS.map((c) => c.id).sort());
  });
  it('names the place of every course by hand (if not, add its place to WORLD in src/menu/places.ts)', () => { expect(unnamed).toEqual([]); });
  it('files courses where people would look for them', () => {
    expect(trail('dam9')).toEqual(['North America', 'Southwest', 'Albuquerque']); expect(trail('cochiti')).toEqual(trail('dam9'));
    expect(trail('southern-hills')).toEqual(['North America', 'Great Plains', 'Tulsa']); expect(trail('bailey-ranch')).toEqual(trail('southern-hills'));
    expect(trail('prairie-dunes')).toEqual(['North America', 'Great Plains', 'Wichita & Hutchinson']);
    expect(trail('st-andrews')).toEqual(['Europe', 'Scotland', 'St Andrews']);
  });
  it('takes in new courses', () => {
    const more = atlas([...spots, { id: 'owasso', place: 'Owasso, Oklahoma', at: [36.3, -95.83] }, { id: 'denver', place: 'Denver, Colorado', at: [39.74, -104.99] }, { id: 'perth', place: 'Perth, Australia', at: [-31.95, 115.86] }]);
    expect(trail('owasso', more.parts)).toEqual(['North America', 'Great Plains', 'Tulsa']);
    expect(trail('denver', more.parts)).toEqual(['North America', 'Southwest', 'Denver']);
    expect(trail('perth', more.parts)).toEqual(['Asia Pacific', 'Australia', 'Perth']);
    expect(more.unnamed).toEqual(['denver', 'perth']);
  });
});
