import { DurableObject } from 'cloudflare:workers';
import type { RunCard } from '../src/net/run';
import { pageOf, type Card, type Page, type Played, type Query } from '../src/net/card';

/** Far more rounds than friends will ever play, and far less than the free storage holds. */
const MOST = 20_000;
/** Rounds taken in a minute. A real group finishes a handful. */
const PACE = 30;

/** Every finished round, and every run over the cart paths, in one place. */
export class Board extends DurableObject {
  private since = 0; private taken = 0;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS rounds (id TEXT PRIMARY KEY, course TEXT NOT NULL, over INTEGER NOT NULL, at INTEGER NOT NULL, card TEXT NOT NULL)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS best ON rounds (course, over, at)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, course TEXT NOT NULL, done INTEGER NOT NULL, time INTEGER NOT NULL, at INTEGER NOT NULL, card TEXT NOT NULL)');
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS fastest ON runs (course, done DESC, time, at)');
  }

  /** Keeps a round. Sending the same one again changes nothing. */
  async add(c: Card): Promise<'kept' | 'busy' | 'full'> {
    const no = this.room('rounds', c.id); if (no) return no;
    this.ctx.storage.sql.exec('INSERT INTO rounds (id, course, over, at, card) VALUES (?, ?, ?, ?, ?)', c.id, c.course, c.strokes - c.par, c.at, JSON.stringify(c));
    return 'kept';
  }

  /** Keeps a run over the cart paths, in the same way. */
  async addRun(r: RunCard): Promise<'kept' | 'busy' | 'full'> {
    const no = this.room('runs', r.id); if (no) return no;
    this.ctx.storage.sql.exec('INSERT INTO runs (id, course, done, time, at, card) VALUES (?, ?, ?, ?, ?, ?)', r.id, r.course, r.done, r.time, r.at, JSON.stringify(r));
    return 'kept';
  }
  /** Why something new is not to be written down, or null when it is. What is there already counts as kept. */
  private room(table: 'rounds' | 'runs', id: string): 'kept' | 'busy' | 'full' | null {
    const sql = this.ctx.storage.sql, now = Date.now();
    if (sql.exec(`SELECT 1 FROM ${table} WHERE id = ?`, id).toArray().length) return 'kept';
    if (now - this.since > 60_000) { this.since = now; this.taken = 0; }
    if (++this.taken > PACE) return 'busy';
    return sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`).one().n >= MOST ? 'full' : null;
  }

  /** The runs on a course: finished ones by time, then the rest by how far they got. */
  async runs(course: string): Promise<RunCard[]> {
    return this.ctx.storage.sql.exec<{ card: string }>('SELECT card FROM runs WHERE course = ? ORDER BY done DESC, time, at LIMIT 200', course).toArray().map((r) => JSON.parse(r.card) as RunCard);
  }
  /** The last so many runs, on one course or on any, newest first. */
  async latest(last: number, course: string): Promise<RunCard[]> {
    return this.ctx.storage.sql.exec<{ card: string }>("SELECT card FROM runs WHERE ? IN ('', course) ORDER BY at DESC, id LIMIT ?", course, last).toArray().map((r) => JSON.parse(r.card) as RunCard);
  }
  async driven(): Promise<Played[]> { return this.played('runs'); }
  private played(table: 'rounds' | 'runs'): Played[] { return this.ctx.storage.sql.exec<{ course: string; rounds: number; last: number }>(`SELECT course, COUNT(*) AS rounds, MAX(at) AS last FROM ${table} GROUP BY course ORDER BY last DESC`).toArray(); }

  async list(course: string): Promise<Card[]> {
    return this.ctx.storage.sql.exec<{ card: string }>('SELECT card FROM rounds WHERE course = ? ORDER BY over, at LIMIT 1000', course).toArray().map((r) => JSON.parse(r.card) as Card);
  }

  /** A page of rounds from every course. There are few enough to sort them all each time. */
  async browse(q: Query): Promise<Page> {
    return pageOf(this.ctx.storage.sql.exec<{ card: string }>('SELECT card FROM rounds').toArray().map((r) => JSON.parse(r.card) as Card), q);
  }

  async courses(): Promise<Played[]> { return this.played('rounds'); }
}
