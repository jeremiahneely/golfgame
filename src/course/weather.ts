import CLIMATE from './climate.json';

export type WeatherId = 'sunny' | 'cloudy' | 'overcast' | 'windy' | 'hot' | 'cold' | 'frost' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'snow' | 'dust';
/** When a round starts. The day moves on from there, a quarter of an hour or so a hole. */
export type TimeId = 'dawn' | 'morning' | 'midday' | 'afternoon' | 'evening';
/** What it is like at one moment. `from` is the bearing the wind comes from, `windX, windZ` the way it blows across the course in metres a second, `f` the temperature and `hour` the time by the sun. */
export interface Weather { id: WeatherId; hour: number; mph: number; from: number; windX: number; windZ: number; f: number;
  /** How much of its fog or frost is left, from 1 down to 0. Always 1 for the rest. */
  much: number }
/** A whole day as it was drawn, from which the weather follows at every hole. */
export interface Day { id: WeatherId; /** Hour of the first shot by the sun, and hours from one hole to the next. */ start: number; pace: number; /** Four numbers from 0 to 1: where the wind comes from, twice, then its strength and the warmth. */ luck: number[];
  /** A wind that never changes, in rounds saved before the day moved on. */
  fixed?: { mph: number; windX: number; windZ: number } }
/** A kind of weather by name, or whatever the place's own climate brings. */
export type WeatherChoice = WeatherId | 'forecast';

/** What the weather does to the ground and the greens, on top of how the course was set up, and how much it adds to an ordinary hole. */
interface Kind { name: string; /** Greens faster or slower, in feet of stimp. */ stimp?: number; /** Ground firmer or softer. */ firm?: number; hard?: number; wet?: number; snow?: number }
export const WEATHER: Record<WeatherId, Kind> = {
  sunny: { name: 'Sunny' }, cloudy: { name: 'Partly cloudy' }, overcast: { name: 'Overcast' },
  windy: { name: 'Windy', stimp: 0.3, firm: 0.05 }, hot: { name: 'Hot', firm: 0.05 }, cold: { name: 'Cold', hard: 0.02 },
  // Frozen ground throws the ball on, and ice on the grass holds it back on the greens, until both thaw.
  frost: { name: 'Frost', stimp: -1.2, firm: 0.4, hard: 0.06 },
  fog: { name: 'Fog', stimp: -0.2, hard: 0.02, wet: 0.25 }, drizzle: { name: 'Light rain', stimp: -0.4, firm: -0.07, hard: 0.015, wet: 0.6 }, rain: { name: 'Rain', stimp: -0.8, firm: -0.15, hard: 0.03, wet: 1 }, storm: { name: 'Wind and rain', stimp: -0.8, firm: -0.15, hard: 0.05, wet: 1 },
  snow: { name: 'Snow', stimp: -2.5, firm: -0.2, hard: 0.12, snow: 1 }, dust: { name: 'Blowing dust', firm: 0.05, hard: 0.04 },
};
export const isWeather = (v: unknown): v is WeatherId => typeof v === 'string' && Object.hasOwn(WEATHER, v);
export const TIMES: Record<TimeId, string> = { dawn: 'First light', morning: 'Morning', midday: 'Midday', afternoon: 'Afternoon', evening: 'Evening' };
const PARTS = Object.keys(TIMES) as TimeId[];
export const isTime = (v: unknown): v is TimeId => PARTS.includes(v as TimeId);

/** One kind of weather as a station has measured it: its share of the hours in each part of the day, 16 winds from north round by east before and after noon, and the usual run of wind and temperature. */
interface Measured { share: number[]; am: string; pm?: string; mph: number[]; f: number[] }
/** A place's weather. `warmer` and `windier` are how each hour from six in the morning differs from the day as a whole. */
interface Climate { warmer: number[]; windier: number[]; kinds: Partial<Record<WeatherId, Measured>> }
const CLIMATES = CLIMATE as unknown as Record<string, Climate>;

/** A place with weather of its own (tools/climate.py): where it is, what its clocks say in hours ahead of London's winter ones, how far north the sun stands in its season, and its courses. */
interface Place { lat: number; lon: number; clock: number; sun: number; courses: string[] }
const place = (lat: number, lon: number, clock: number, courses: string[], sun = 9): Place => ({ lat, lon, clock, sun, courses });
const PLACES: Record<string, Place> = {
  albuquerque: place(35.15, -106.6, -6, ['dam9', 'arroyo-del-oso', 'ladera', 'ladera-executive', 'paradise-hills', 'los-altos', 'los-altos-short', 'puerto-del-sol', 'unm-north', 'paako-ridge']),
  fiesta: place(35.15, -106.6, -6, ['sandia', 'unm-championship'], -5), launch: place(35.19, -106.6, -6, ['balloon-fiesta-park'], -5), 'santa-fe': place(35.65, -106.35, -6, ['cochiti']),
  'las-vegas': place(36.13, -115.16, -7, ['wynn', 'shadow-creek']),
  'las-vegas-night': place(36.13, -115.16, -7, ['shadow-creek-night']),
  scottsdale: place(33.64, -111.9, -7, ['tpc-scottsdale', 'bad-little-nine']), tulsa: place(36.1, -95.9, -5, ['bailey-ranch', 'blackjack-ridge', 'lafortune', 'south-lakes', 'southern-hills']), 'tulsa-night': place(36.1, -95.9, -5, ['lafortune-par3']),
  wichita: place(37.7, -97.3, -5, ['arthur-b-sim', 'auburn-hills', 'macdonald', 'tex-consolver']), hutchinson: place(38.1, -97.9, -5, ['prairie-dunes']), 'san-antonio': place(29.7, -98.5, -5, ['canyon-springs', 'tapatio-springs']),
  hammond: place(41.7, -87.5, -5, ['lost-marsh']), carroll: place(42.1, -94.9, -5, ['carroll-national']), cincinnati: place(39.2, -84.3, -4, ['little-miami']), augusta: place(33.5, -82, -4, ['augusta']), pinehurst: place(35.2, -79.5, -4, ['pinehurst-2', 'tobacco-road']), 'ponte-vedra': place(30.2, -81.4, -4, ['tpc-sawgrass']), southampton: place(40.9, -72.4, -4, ['shinnecock']),
  pittsburgh: place(40.53, -79.83, -4, ['oakmont']),
  mamaroneck: place(40.96, -73.75, -4, ['winged-foot-west']),
  farmingdale: place(40.75, -73.45, -4, ['bethpage-black']),
  monterey: place(36.57, -121.95, -7, ['pebble-beach']), bandon: place(43.2, -124.4, -7, ['bandon-dunes', 'bandon-preserve', 'bandon-trails', 'old-macdonald', 'pacific-dunes', 'sheep-ranch', 'shortys']),
  'st-andrews': place(56.35, -2.8, 1, ['st-andrews', 'st-andrews-balgove', 'st-andrews-castle', 'st-andrews-craigtoun', 'st-andrews-eden', 'st-andrews-jubilee', 'st-andrews-new', 'st-andrews-strathtyrum']), sunningdale: place(51.4, -0.6, 1, ['sunningdale-old']),
  portrush: place(55.2, -6.64, 1, ['royal-portrush', 'royal-portrush-valley', 'fantasy-links']),  // Greatest Hits: Links lies in the open Atlantic, where no station stands: it has Portrush's weather
  newcastle: place(54.22, -5.88, 1, ['royal-county-down']),
  lofoten: place(68.3, 14, 2, ['lofoten-links'], 14), heimaey: place(63.4, -20.3, 0, ['westman-islands']), 'crans-montana': place(46.3, 7.5, 2, ['crans-sur-sierre']), izu: place(34.9, 139.1, 9, ['kawana-fuji']), 'mid-atlantic': place(36.6, -38, -2, ['fantasy-parkland']), 'hawkes-bay': place(-39.6, 177, 13, ['cape-kidnappers'], -9),
};
/** How misty the first hours of a fair day are, from 0 to 1, by how often fog is reported there then. */
export const mistiness = (course: string): number => { const k = climate(course).kinds.fog; return clamp((k?.share[0] ?? 0) / 0.08, 0, 1); };
const HOME = new Map(Object.entries(PLACES).flatMap(([at, { courses }]) => courses.map((id) => [id, at] as const)));
export const climateOf = (course: string): string | undefined => HOME.get(course);
const at = (course: string): Place => PLACES[climateOf(course) ?? 'albuquerque'], climate = (course: string): Climate => CLIMATES[climateOf(course) ?? 'albuquerque'];

/** Places that are only played after dark, under lights. */
const NIGHTS: readonly (string | undefined)[] = ['tulsa-night', 'las-vegas-night'];
/** These courses belong to one time of day: those under lights, and the one beside the balloons as they go up. */
const FIXED: Record<string, { start: number; part: number }> = { 'tulsa-night': { start: 21, part: 4 }, 'las-vegas-night': { start: 19, part: 4 }, launch: { start: 7.2, part: 0 } };
export const timesAt = (course: string): TimeId[] => (FIXED[climateOf(course) ?? ''] ? [] : PARTS);
/** Balloons only fly in weather like this, and only in the first hours of the day. */
const FLYABLE: readonly WeatherId[] = ['sunny', 'cloudy', 'overcast', 'cold'];
export const flying = (d: Day): boolean => FLYABLE.includes(d.id) && d.start < 11;

const partOf = (course: string, time: TimeId): number => FIXED[climateOf(course) ?? '']?.part ?? PARTS.indexOf(time);
/** The weather a course really gets at a time of day, the commonest first. */
export function weathersAt(course: string, time: TimeId): WeatherId[] {
  const { kinds } = climate(course), part = partOf(course, time), share = (k: WeatherId): number => kinds[k]!.share[part];
  // Snow and frost are offered where winter brings them, even if the season the course is drawn in does not.
  const ids = (Object.keys(kinds) as WeatherId[]).filter((k) => (k === 'snow' ? true : k === 'frost' ? part < 2 : share(k) > 0.0004)).sort((a, b) => share(b) - share(a));
  return climateOf(course) === 'launch' ? ids.filter((k) => FLYABLE.includes(k)) : ids;
}
/** The choice if this course ever gets it then, or else its forecast. */
export const choiceAt = (course: string, time: TimeId, wanted: unknown): WeatherChoice => (isWeather(wanted) && weathersAt(course, time).includes(wanted) ? wanted : 'forecast');

/** What the weather is called on a course. The sun does not shine at night, and Fife has its own word for fog off the sea. */
export function weatherName(id: WeatherId, course = ''): string { const p = climateOf(course); return id === 'sunny' && NIGHTS.includes(p) ? 'Clear' : id === 'fog' && p === 'st-andrews' ? 'Haar' : WEATHER[id].name; }

const rad = Math.PI / 180, clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v)), ease = (lo: number, hi: number, v: number): number => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
/** Degrees the sun stands north of the equator. It is lower in the season of snow and frost. */
const season = (p: Place, id: WeatherId): number => (id === 'snow' || id === 'frost' ? -14 * Math.sign(p.lat) : p.sun);
/** Where the sun is: its bearing and its height over the horizon, in degrees. */
export function sunAt(course: string, id: WeatherId, hour: number): { azimuth: number; elevation: number } {
  const p = at(course), d = season(p, id) * rad, l = p.lat * rad, h = (hour - 12) * 15 * rad, up = Math.sin(l) * Math.sin(d) + Math.cos(l) * Math.cos(d) * Math.cos(h);
  return { azimuth: (Math.atan2(-Math.cos(d) * Math.sin(h), Math.sin(d) * Math.cos(l) - Math.cos(d) * Math.sin(l) * Math.cos(h)) / rad + 360) % 360, elevation: Math.asin(up) / rad };
}
/** The hour the sun goes down, by the sun. It comes up as long before noon. */
const sunset = (p: Place, id: WeatherId): number => 12 + Math.acos(clamp(-Math.tan(p.lat * rad) * Math.tan(season(p, id) * rad), -0.94, 0.94)) / rad / 15;
/** When a round at some time of day starts, and how long it takes over a hole. The last putt always drops before dark. */
function schedule(course: string, id: WeatherId, start: TimeId | number, holes: number): { start: number; pace: number } {
  const fixed = FIXED[climateOf(course) ?? '']; if (fixed) return { start: fixed.start, pace: 0 };
  const down = sunset(at(course), id), evening = down - 2.6, hour = typeof start === 'number' ? start : { dawn: Math.max(24 - down + 0.35, 5), morning: Math.max(7.4, 24 - down + 1.2), midday: 11.7, afternoon: Math.min(14.7, evening - 0.7), evening }[start];
  return { start: hour, pace: clamp((down - 0.35 - hour) / Math.max(1, holes), 0, 0.25) };
}
/** The time on the course's own clocks. */
export function clockHour(course: string, hour: number): number { const p = at(course); return (((hour - p.lon / 15 + p.clock) % 24) + 24) % 24; }
export function clockAt(course: string, hour: number): string { const t = Math.round(clockHour(course, hour) * 6) % 144, h = Math.floor(t / 6); return `${h % 12 || 12}:${t % 6}0 ${h < 12 ? 'AM' : 'PM'}`; }

/** Draws a day from a course's climate. The same numbers always give the same day. `start` is a part of the day, or an hour that has been given out. */
export function rollDay(course: string, start: TimeId | number, choice: WeatherChoice, holes: number, random: () => number, but: readonly WeatherId[] = []): Day {
  const time = typeof start === 'number' ? 'midday' : start, { kinds } = climate(course), part = partOf(course, time), ids = weathersAt(course, time).filter((k) => !but.includes(k)), pick = random(), luck = [random(), random(), random(), random()];
  let id = choiceAt(course, time, choice) as WeatherId;
  if ((id as WeatherChoice) === 'forecast') { let left = pick * ids.reduce((n, k) => n + kinds[k]!.share[part], 0); id = ids.find((k) => (left -= kinds[k]!.share[part]) < 0) ?? ids[0]; }
  return { id, ...schedule(course, id, start, holes), luck };
}

const GALE = 38, MPS = 0.44704;
/** Reads a value off a run of them given at 10%, 50% and 90%, going a little past either end. */
const along = ([lo, mid, hi]: number[], u: number): number => (u < 0.5 ? mid + ((lo - mid) * (0.5 - u)) / 0.4 : mid + ((hi - mid) * (u - 0.5)) / 0.4);
/** The mean direction of a rose as an angle clockwise from north, and how much its winds agree, from 0 to 1. */
function mean(rose: string): { angle: number; agree: number } {
  let x = 0, y = 0, n = 0; [...rose].forEach((v, i) => { const a = i * 22.5 * rad, w = Number(v); x += Math.sin(a) * w; y += Math.cos(a) * w; n += w; }); return { angle: (Math.atan2(x, y) / rad + 360) % 360, agree: n ? Math.hypot(x, y) / n : 0 };
}
/** A bearing out of a rose. Counted from the side the wind hardly ever comes from, so that the same number gives neighbouring winds from two roses that are alike. */
function bearing(rose: string, side: number, jitter: number): number {
  const first = Math.round((mean(rose).angle + 180) / 22.5), w = Array.from({ length: 16 }, (_, i) => Number(rose[(first + i) % 16])); let left = side * w.reduce((a, b) => a + b, 0), i = w.findIndex((n) => (left -= n) < 0); if (i < 0) i = 8;
  return ((first + i + jitter - 0.5) * 22.5) % 360;
}
/** How an hour differs from the day as a whole, in between the hours that were measured. */
const read = (hours: number[], hour: number): number => { const t = clamp(hour - 6, 0, hours.length - 1), i = Math.min(hours.length - 2, Math.floor(t)); return hours[i] + (hours[i + 1] - hours[i]) * (t - i); };
const FROST_LASTS = 3.6;

/**
 * The weather at one hole of a day, `n` holes into the round. The wind comes from where it really comes from in that kind of weather and at that hour,
 * because the people who laid out the holes had it in mind: a breeze off the sea sets in toward noon, and mornings are still. Fog lifts, and frost thaws.
 */
export function weatherAt(course: { id: string; heading: number }, d: Day, n = 0): Weather {
  const c = climate(course.id), m = c.kinds[d.id] ?? c.kinds.sunny!, hour = d.start + d.pace * n, [side, jitter, force, warmth] = d.luck, early = d.start < 11.5;
  const much = d.id === 'frost' ? 1 - clamp((hour - d.start) / FROST_LASTS, 0, 1) : d.id === 'fog' && early ? 1 - ease(d.start + 0.5, d.start + 3, hour) : 1;
  const f = Math.round(along([m.f[0], (m.f[0] + m.f[1]) / 2, m.f[1]], warmth) + (NIGHTS.includes(climateOf(course.id)) ? 0 : read(c.warmer, hour)));
  if (d.fixed) return { id: d.id, hour, ...d.fixed, from: 0, f: 72, much };
  const a = bearing(m.am, side, jitter), b = bearing(m.pm ?? m.am, side, jitter), turn = ((b - a + 540) % 360) - 180, wander = Math.sin(n * 1.7 + jitter * 40), from = (a + turn * ease(10.5, 13.5, hour) + 7 * wander + 360) % 360;
  const strong = d.id === 'windy' ? 15 : d.id === 'storm' ? 20 : d.id === 'dust' ? 18 : 0, mph = clamp(along(m.mph, force) * read(c.windier, hour) ** (strong ? 0.4 : 0.7) * (1 + 0.07 * Math.sin(n * 2.3 + force * 30)), strong, GALE);
  return { id: d.id, hour, mph, from, ...blowing(mph, from, course.heading), f: d.id === 'frost' ? Math.min(f, 33 + Math.round(16 * (1 - much))) : d.id === 'snow' ? Math.min(f, 34) : f, much };
}
/** A wind from a compass bearing, as it blows over a course that is turned `heading` from north. */
export function blowing(mph: number, from: number, heading: number): { windX: number; windZ: number } { const toward = (from + 180 - heading) * rad, v = mph * MPS; return { windX: v * Math.sin(toward), windZ: -v * Math.cos(toward) }; }

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const pointOf = (from: number): string => POINTS[Math.round(from / 45) % 8];
/** What to expect from a choice of weather on a course, for the menus. */
export function weatherHint(course: string, time: TimeId, choice: WeatherChoice): string {
  const c = climate(course), ids = weathersAt(course, time), id = choiceAt(course, time, choice), hour = schedule(course, 'sunny', time, 18).start, usual = (m: Measured): string => { const { angle, agree } = mean(hour < 12 ? m.am : m.pm ?? m.am); return agree > 0.4 ? pointOf(angle) : ''; };
  if (id === 'forecast') { const [a, b] = ids, wind = usual(c.kinds[a]!); return `As it comes here: mostly ${weatherName(a, course).toLowerCase()} or ${weatherName(b, course).toLowerCase()}${wind ? `, wind usually from the ${wind}` : ''}.`; }
  const m = c.kinds[id]!, wind = usual(m), [lo, , hi] = m.mph, warm = NIGHTS.includes(climateOf(course)) ? 0 : read(c.warmer, hour);
  const change = id === 'frost' ? ' It thaws as you play.' : id === 'fog' && hour < 11.5 ? ' It lifts as the morning goes on.' : '';
  return `Wind ${lo} to ${hi} mph, ${wind ? `usually from the ${wind}` : 'from any side'}.${id === 'frost' ? '' : ` ${Math.round(m.f[0] + warm)} to ${Math.round(m.f[1] + warm)}°F to start.`}${change}`;
}
/** The weather of the moment in a few words, with or without the wind. */
export function weatherNow(w: Weather, course: string, wind = true): string {
  const name = w.id === 'fog' && w.much < 0.4 ? 'Fog lifting' : w.id === 'frost' && w.much < 0.7 ? (w.much > 0.05 ? 'Frost thawing' : 'Frost gone') : weatherName(w.id, course);
  return `${name}, ${w.f}°F${!wind ? '' : w.mph < 1.5 ? ', no wind' : `, ${Math.round(w.mph)} mph from the ${pointOf(w.from)}`}`;
}

/** A saved day with everything in order, or null. */
export function dayFrom(v: unknown): Day | null {
  const d = v as Day; if (!d || typeof d !== 'object' || !isWeather(d.id) || ![d.start, d.pace].every(Number.isFinite) || d.start < 0 || d.start > 24 || d.pace < 0 || d.pace > 1 || !Array.isArray(d.luck) || d.luck.length !== 4 || !d.luck.every((n) => typeof n === 'number' && n >= 0 && n <= 1)) return null;
  const f = d.fixed; if (f && !([f.mph, f.windX, f.windZ].every(Number.isFinite) && Math.hypot(f.windX, f.windZ) < 30)) return null;
  return { id: d.id, start: d.start, pace: d.pace, luck: [...d.luck], ...(f ? { fixed: { mph: f.mph, windX: f.windX, windZ: f.windZ } } : {}) };
}
