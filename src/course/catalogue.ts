/** What the course picker shows. tools/fetch_course.py writes one card per course into src/courses. */
export interface Card { id: string; name: string; place: string; blurb: string; holes: number; par: number; yards: number; order: number }
export const CARDS: readonly Card[] = Object.values(import.meta.glob<Card>('../courses/*.json', { eager: true, import: 'default' })).sort((a, b) => a.order - b.order);
