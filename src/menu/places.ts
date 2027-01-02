/**
 * Where the courses are, for the globe. Three fixed tiers, all named by hand: a part of the world, a region of it, and a
 * place to play. A course joins the nearest place within its reach, so most new ones need nothing here. A course in new
 * country gets a pin of its own from its card, and test/places.test.ts asks for a line in PLACES.
 */
export interface Place { name: string; lat: number; lon: number; ids: string[] }
export interface Region extends Place { places: Place[] }
export interface Part { name: string; regions: Region[] }
/** A course: its id, the `place` on its card, and its latitude and longitude. */
export interface Spot { id: string; place: string; at: readonly [number, number] }

type Named = readonly [name: string, lat: number, lon: number, reach?: number];
/** Part of the world, then region, then places. Reach is in kilometres. */
const WORLD: Record<string, Record<string, readonly Named[]>> = {
  'North America': {
    'West Coast': [['Bandon', 43.2, -124.39], ['Pebble Beach', 36.57, -121.94]],
    Southwest: [['Albuquerque', 35.15, -106.58, 90], ['Las Vegas', 36.14, -115.16], ['Scottsdale', 33.66, -111.88]],
    'Great Plains': [['Tulsa', 36.1, -95.98, 80], ['Wichita & Hutchinson', 37.75, -97.5, 80], ['Western Iowa', 42.07, -94.87]],
    Midwest: [['Northwest Indiana', 41.67, -87.5]],
    Texas: [['San Antonio', 29.6, -98.6, 80]],
    East: [['Cincinnati', 39.13, -84.36], ['Augusta', 33.5, -82.02], ['Carolinas', 35.19, -79.47], ['Ponte Vedra', 30.2, -81.39], ['Pittsburgh', 40.53, -79.83], ['Long Island', 40.75, -73.45], ['The Hamptons', 40.9, -72.44]],
  },
  Europe: {
    Scotland: [['St Andrews', 56.34, -2.81, 30]], England: [['Sunningdale', 51.38, -0.64, 40]], 'Northern Ireland': [['Newcastle', 54.22, -5.88], ['Portrush', 55.2, -6.64]], Iceland: [['Westman Islands', 63.44, -20.3]],
    Norway: [['Lofoten', 68.34, 14.14, 100]], Switzerland: [['Crans-Montana', 46.3, 7.46]],
  },
  'Asia Pacific': { Japan: [['Izu', 34.95, 139.14]], 'New Zealand': [['Hawke’s Bay', -39.65, 177.04]] },
  // Courses that are nowhere: real holes joined on invented land, set where the maps have only sea.
  'The Realm': { 'North Atlantic': [['Greatest Hits: Links', 54, -28], ['Greatest Hits: Parkland', 36.6, -38]] },
};
const REACH = 60;

export function kilometres(a: readonly [number, number], b: readonly [number, number]): number {
  const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** The world with its courses in it, without the places that have none, and the courses no place reaches. */
export function atlas(spots: readonly Spot[]): { parts: Part[]; unnamed: string[] } {
  const parts: Part[] = Object.entries(WORLD).map(([name, regions]) => ({ name, regions: Object.entries(regions).map(([region, places]) => ({ name: region, lat: 0, lon: 0, ids: [], places: places.map(([place, lat, lon]) => ({ name: place, lat, lon, ids: [] })) })) }));
  const known = parts.flatMap((part) => part.regions.flatMap((region) => region.places.map((place, i) => ({ part, region, place, reach: WORLD[part.name][region.name][i][3] ?? REACH })))), unnamed: string[] = [];
  for (const s of spots) {
    const by = known.map((k) => ({ ...k, km: kilometres(s.at, [k.place.lat, k.place.lon]) })).sort((a, b) => a.km - b.km), home = by.find((k) => k.km <= k.reach);
    if (home) { home.place.ids.push(s.id); continue; }
    // Its town, in the nearest region, or in a region named for its state or country when none is near.
    const words = s.place.split(',').map((w) => w.trim()), own: Place = { name: words[0], lat: s.at[0], lon: s.at[1], ids: [s.id] }; unnamed.push(s.id);
    if (by[0].km < 700) by[0].region.places.push(own); else by[0].part.regions.push({ name: words[words.length - 1], lat: 0, lon: 0, ids: [], places: [own] });
  }
  for (const part of parts) {
    for (const r of part.regions) {
      r.places = r.places.filter((p) => p.ids.length); r.ids = r.places.flatMap((p) => p.ids);
      // In the middle of its places, however many courses each has.
      r.lat = r.places.reduce((n, p) => n + p.lat, 0) / r.places.length; r.lon = r.places.reduce((n, p) => n + p.lon, 0) / r.places.length;
    }
    part.regions = part.regions.filter((r) => r.ids.length);
  }
  return { parts: parts.filter((p) => p.regions.length), unnamed };
}
