import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/course/catalogue';
import { TIMES, choiceAt, clockAt, climateOf, dayFrom, flying, pointOf, rollDay, sunAt, timesAt, weatherAt, weatherHint, weatherName, weatherNow, weathersAt, type TimeId, type WeatherId } from '../src/course/weather';
import { GROUNDS, PIN_LEVELS, conditionsOn, dealPins } from '../src/game/rules';
import { rng } from '../src/physics/types';
import { loadCourse } from './helpers';

const north = (id: string) => ({ id, heading: 0 }), times = Object.keys(TIMES) as TimeId[];
/** The share of a course's days whose wind blows from within 50 degrees of a bearing when play starts. */
const share = (id: string, weather: WeatherId, time: TimeId, bearing: number) => { const r = rng(5), n = 400; let hit = 0; for (let i = 0; i < n; i++) { const w = weatherAt(north(id), rollDay(id, time, weather, 18, r)); if (Math.abs(((w.from - bearing + 540) % 360) - 180) < 50) hit++; } return hit / n; };

describe('weather', () => {
  it('knows the climate of every course, and what every kind of day there is like', () => {
    for (const { id } of CARDS) {
      expect(climateOf(id), `${id} needs a place in src/course/weather.ts`).toBeDefined();
      for (const time of times) for (const w of weathersAt(id, time)) {
        const day = rollDay(id, time, w, 18, rng(id.length * 7 + w.length)), at = weatherAt(north(id), day); expect(day.id).toBe(w); expect(dayFrom(JSON.parse(JSON.stringify(day)))).toEqual(day); expect(weatherHint(id, time, w)).not.toMatch(/NaN|undefined/); expect(weatherNow(at, id)).not.toMatch(/NaN|undefined/);
        for (let n = 0; n < 18; n++) { const now = weatherAt(north(id), day, n); expect(now.mph).toBeGreaterThanOrEqual(0); expect(now.mph).toBeLessThan(39); expect(now.f).toBeGreaterThan(-10); expect(now.f).toBeLessThan(118); expect(Math.hypot(now.windX, now.windZ) / 0.44704).toBeCloseTo(now.mph, 5); if (timesAt(id).length) expect(sunAt(id, w, now.hour).elevation, `${id} ${time} ${w} hole ${n + 1}`).toBeGreaterThan(0); }
      }
    }
  });
  it('offers only what a place really gets', () => {
    for (const id of ['dam9', 'crans-sur-sierre', 'lofoten-links', 'st-andrews', 'prairie-dunes']) expect(weathersAt(id, 'morning'), id).toContain('snow');
    for (const id of ['tpc-scottsdale', 'pebble-beach', 'tpc-sawgrass', 'augusta', 'cape-kidnappers', 'sandia']) expect(weathersAt(id, 'morning'), id).not.toContain('snow');
    expect(weathersAt('dam9', 'dawn')).toContain('frost'); expect(weathersAt('dam9', 'afternoon')).not.toContain('frost'); expect(weathersAt('dam9', 'afternoon')).toContain('hot'); expect(weathersAt('lofoten-links', 'afternoon')).not.toContain('hot'); expect(choiceAt('lofoten-links', 'afternoon', 'hot')).toBe('forecast');
    expect(weatherName('fog', 'st-andrews-eden')).toBe('Haar'); expect(weatherName('sunny', 'lafortune-par3')).toBe('Clear'); expect(timesAt('lafortune-par3')).toEqual([]); expect(weathersAt('balloon-fiesta-park', 'morning')).not.toContain('drizzle');
  });
  it('blows from where the wind really comes from', () => {
    expect(share('st-andrews', 'windy', 'afternoon', 248)).toBeGreaterThan(0.6); expect(share('st-andrews', 'fog', 'midday', 90)).toBeGreaterThan(0.6); expect(share('pebble-beach', 'sunny', 'afternoon', 290)).toBeGreaterThan(0.7);
    expect(share('bandon-dunes', 'windy', 'afternoon', 0)).toBeGreaterThan(0.8); expect(share('prairie-dunes', 'hot', 'afternoon', 190)).toBeGreaterThan(0.8);
    // Bandon's storms come out of the south, and so does its rain.
    expect(share('bandon-dunes', 'rain', 'afternoon', 180)).toBeGreaterThan(0.5); expect(pointOf(350)).toBe('north');
  });
  it('moves the day on: it warms and freshens, frost thaws and fog lifts', () => {
    const r = rng(8); let warmer = 0, windier = 0; for (let i = 0; i < 100; i++) { const d = rollDay('dam9', 'dawn', 'sunny', 18, r), a = weatherAt(north('dam9'), d), b = weatherAt(north('dam9'), d, 17); warmer += b.f - a.f; windier += b.mph - a.mph; } expect(warmer / 100).toBeGreaterThan(9); expect(windier).toBeGreaterThan(0);
    const { data } = loadCourse(), frost = rollDay('dam9', 'morning', 'frost', 18, rng(2)), play = (n: number) => conditionsOn(data, 'normal', weatherAt(data, frost, n)), much = Array.from({ length: 18 }, (_, n) => weatherAt(data, frost, n).much);
    expect(much[0]).toBe(1); for (let i = 1; i < 18; i++) expect(much[i]).toBeLessThanOrEqual(much[i - 1]); expect(much[8]).toBeGreaterThan(0.3); expect(much[17]).toBe(0);
    expect(play(0).firmness).toBeGreaterThan(play(9).firmness); expect(play(17).firmness).toBeCloseTo(GROUNDS.normal.firmness); expect(play(0).stimp).toBeLessThan(play(17).stimp); expect(weatherAt(data, frost, 0).f).toBeLessThan(37); expect(weatherAt(data, frost, 17).f).toBeGreaterThan(36);
    const fog = rollDay('pebble-beach', 'dawn', 'fog', 18, rng(3)); expect(weatherAt(north('pebble-beach'), fog, 0).much).toBe(1); expect(weatherAt(north('pebble-beach'), fog, 16).much).toBe(0);
  });
  it('changes how a course plays', () => {
    const { data } = loadCourse(), on = (w: WeatherId, time: TimeId = 'afternoon') => conditionsOn(data, 'normal', weatherAt(data, rollDay('dam9', time, w, 9, rng(4)))); expect(on('rain').stimp).toBeLessThan(on('sunny').stimp); expect(on('rain').firmness).toBeLessThan(on('sunny').firmness); expect(on('snow').snow).toBe(1); expect(on('hot').airDensity).toBeLessThan(on('snow', 'dawn').airDensity);
  });
  it('puts the sun where it stands, north of overhead in New Zealand', () => {
    expect(sunAt('dam9', 'sunny', 9).azimuth).toBeLessThan(150); expect(sunAt('dam9', 'sunny', 12).azimuth).toBeCloseTo(180, 0); expect(sunAt('dam9', 'sunny', 16).azimuth).toBeGreaterThan(230); const n = sunAt('cape-kidnappers', 'sunny', 12).azimuth; expect(Math.min(n, 360 - n)).toBeLessThan(1);
    expect(sunAt('dam9', 'frost', 12).elevation).toBeLessThan(sunAt('dam9', 'sunny', 12).elevation); expect(clockAt('dam9', 12)).toBe('1:10 PM'); expect(clockAt('st-andrews', 9)).toBe('10:10 AM');
  });
  it('flies balloons only on a fair morning', () => { const d = (t: TimeId, w: WeatherId) => flying(rollDay('sandia', t, w, 18, rng(1))); expect(d('morning', 'sunny')).toBe(true); expect(d('morning', 'windy')).toBe(false); expect(d('afternoon', 'sunny')).toBe(false); });
});

describe('pins', () => {
  it('are harder on every level, and never in one place on two days', () => {
    const { holes } = loadCourse(), days = PIN_LEVELS.map((l) => dealPins(holes, l, rng(11))), hard = days.map((d) => d.reduce((n, id, i) => n + holes[i].pins.find((p) => p.id === id)!.hard!, 0));
    for (let i = 1; i < 4; i++) expect(hard[i]).toBeGreaterThan(hard[i - 1]); holes.forEach((_, i) => expect(new Set(days.map((d) => d[i])).size).toBe(4)); expect(dealPins(holes, 'fair', rng(1))).not.toEqual(dealPins(holes, 'fair', rng(2)));
  });
});
