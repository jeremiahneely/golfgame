/**
 * Where the courses are, for the globe. Courses in the same town, or a short drive apart, share one destination, so a
 * new course finds its own place from its survey. A destination that spans several towns is named here.
 */
export interface Place { name: string; lat: number; lon: number; ids: string[] }
export interface Spot { id: string; town: string; at: readonly [number, number] }

/** Name, latitude, longitude and how far it reaches in kilometres. */
const NAMED: readonly (readonly [string, number, number, number])[] = [
  ['New Mexico', 35.3, -106.5, 120], ['Scottsdale', 33.65, -111.87, 60], ['Tulsa', 36.1, -96.02, 60], ['Cincinnati', 39.13, -84.36, 60], ['Ponte Vedra', 30.2, -81.39, 30],
];
/** Courses nearer than this to a destination belong to it. */
const NEAR = 30;

export function kilometres(a: readonly [number, number], b: readonly [number, number]): number {
  const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** `place` of a course card, without its state or country: "Bandon, Oregon" is Bandon. */
export const town = (place: string): string => place.split(',')[0].trim();

export function destinations(spots: readonly Spot[]): Place[] {
  const all: (Place & { named: boolean })[] = [];
  for (const s of spots) {
    const named = NAMED.find(([, lat, lon, reach]) => kilometres(s.at, [lat, lon]) <= reach);
    const p = named ? all.find((q) => q.named && q.name === named[0]) : all.find((q) => !q.named && kilometres(s.at, [q.lat, q.lon]) <= NEAR);
    if (p) { const n = p.ids.length; p.lat = (p.lat * n + s.at[0]) / (n + 1); p.lon = (p.lon * n + s.at[1]) / (n + 1); p.ids.push(s.id); }
    else all.push({ name: named?.[0] ?? s.town, named: !!named, lat: s.at[0], lon: s.at[1], ids: [s.id] });
  }
  return all.map(({ name, lat, lon, ids }) => ({ name, lat, lon, ids }));
}
