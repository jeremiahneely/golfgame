import type { Answer, Job, Plan, Stage } from './helper';

/** Three clears its lists out after use, so they are copied, two levels down. */
const copy = <T extends object>(from: T, deep = true): T => Object.fromEntries(Object.entries(from).map(([k, v]) => [k, Array.isArray(v) ? v.map((o) => (o && typeof o === 'object' ? { ...o } : o)) : deep && v && typeof v === 'object' && !Object.prototype.toString.call(v).startsWith('[object GPU') ? copy(v as object, false) : v])) as T;

/**
 * Safari builds the shaders of one graphics device strictly one after another, about a second each on a phone, and the course needs a hundred. So a few background helpers, each with
 * a device of its own, build them side by side first. The phone keeps every shader it has built, so the real device then gets the same one at once.
 *
 * Whether the phone does share them cannot be asked, only timed. The crew watches its first few shaders and goes home if they bring nothing, and the same if a helper fails or
 * goes quiet. The real device then builds by itself, as it would have done.
 */
export class Crew {
  private readonly hands: { worker: Worker; busy: number }[] = [];
  private readonly waiting = new Map<number, (took: number) => void>(); private readonly known = new Map<string, Promise<number>>();
  private n = 0; private built = 0; private judged = 0; private helped = 0; private direct = 0; private at = 0; private since = 0; private why = ''; private silence: ReturnType<typeof setTimeout> | undefined;
  /** Called as each shader is finished. */
  done: () => void = () => {};

  /** With `keep`, the helpers stay even if they bring nothing. */
  constructor(device: GPUDevice, size: number, private readonly keep: boolean) {
    const codes = new WeakMap<GPUShaderModule, string>(), groups = new WeakMap<GPUBindGroupLayout, object>(), layouts = new WeakMap<GPUPipelineLayout, object[]>();
    const module = device.createShaderModule.bind(device), group = device.createBindGroupLayout.bind(device), layout = device.createPipelineLayout.bind(device), pipeline = device.createRenderPipelineAsync.bind(device);
    device.createShaderModule = (d) => { const m = module(d); codes.set(m, d.code); return m; };
    // The lists belong to Three, which uses them again, so what is kept is a copy.
    device.createBindGroupLayout = (d) => { const g = group(d); groups.set(g, plain({ entries: [...d.entries] })); return g; };
    device.createPipelineLayout = (d) => { const l = layout(d), all = [...d.bindGroupLayouts].map((g) => g && groups.get(g)); if (all.every((g) => g)) layouts.set(l, all as object[]); return l; };
    const plan = (d: GPURenderPipelineDescriptor): string | null => {
      const { layout, vertex, fragment, ...rest } = d, all = layout === 'auto' ? undefined : layouts.get(layout);
      const stage = <T extends GPUProgrammableStage>({ module, ...rest }: T): Stage | null => { const code = codes.get(module); return code === undefined ? null : { code, rest }; };
      const v = stage(vertex), f = fragment && stage(fragment); if (!all || !v || f === null) return null;
      return JSON.stringify({ layouts: all as GPUBindGroupLayoutDescriptor[], vertex: v, fragment: f, rest } satisfies Plan);
    };
    device.createRenderPipelineAsync = async (d) => {
      const text = this.hands.length ? plan(d) : null; if (!text) return pipeline(d).finally(() => this.done());
      const own = copy(d), took = await this.first(text), from = performance.now(); if (!this.at++) this.since = from;
      // The real device's calls overlap while they wait for one another, so only the time in which there are any counts.
      try { return await pipeline(own); } finally { const now = performance.now(), spent = now - this.since; this.since = now; this.at--; this.judge(took, spent); this.done(); }
    };
    try {
      for (let i = 0; i < size; i++) {
        const worker = new Worker(new URL('./helper.ts', import.meta.url), { type: 'module' }); this.hands.push({ worker, busy: 0 });
        worker.onmessage = ({ data }: MessageEvent<Answer>) => { if (data.wrong) this.leave(data.wrong); else { this.built++; this.waiting.get(data.n)?.(data.took); } };
        worker.onerror = (e) => { e.preventDefault(); this.leave(e.message || 'a helper did not start'); };
        worker.postMessage({ features: [...device.features] });
      }
    } catch (e) { this.leave(e instanceof Error ? e.message : String(e)); }
  }

  get working(): boolean { return this.hands.length > 0; }

  /** Has the least busy helper build a shader, and settles when that is done or no longer to be expected, with the time it took. */
  private first(plan: string): Promise<number> {
    const before = this.known.get(plan); if (before) return before;
    const hand = this.hands.reduce((a, b) => (b.busy < a.busy ? b : a)), n = this.n++; hand.busy++;
    const done = new Promise<number>((settle) => {
      if (!this.waiting.size) this.listen();
      this.waiting.set(n, (took) => { this.waiting.delete(n); this.listen(); hand.busy--; settle(took); });
    });
    this.known.set(plan, done); hand.worker.postMessage({ n, plan } satisfies Job); return done;
  }

  /** Starts the wait for the next answer over again. */
  private listen(): void { clearTimeout(this.silence); this.silence = setTimeout(() => { if (this.waiting.size) this.leave('a helper went quiet'); }, QUIET); }

  /** Shaders that the phone had kept from an earlier visit are quick for everybody and say nothing. */
  private judge(helped: number, direct: number): void {
    if (!this.hands.length || helped < 150) return; this.helped += helped; this.direct += direct;
    if (++this.judged === TRIALS && !this.keep && this.direct > this.helped / 2) this.leave('no faster');
  }

  /** What became of the helpers, for `?bench`. */
  report(): string { return `${this.built} shaders built by helpers${this.why ? `, then stopped: ${this.why}` : ''}. ${this.judged} of them took ${(this.helped / 1000).toFixed(1)} s there and ${(this.direct / 1000).toFixed(1)} s more here`; }

  private leave(why: string): void { if (!this.hands.length) return; this.why = why; console.info(`Shader helpers stopped: ${why}`); this.end(); }
  end(): void {
    for (const { worker } of this.hands) { worker.onmessage = worker.onerror = null; worker.postMessage('end'); } this.hands.length = 0;
    for (const go of [...this.waiting.values()]) go(0); clearTimeout(this.silence); this.known.clear();
  }
}

/** Longest silence while there is work out, in milliseconds, and how many are timed before the crew is judged. */
const QUIET = 15000, TRIALS = 6;
const plain = (o: object): object => JSON.parse(JSON.stringify(o)) as object;

const KEY = 'veeter-golf-helpers-failed', WEEK = 7 * 864e5;
/** How many helpers start, after no failure within a week, one, and more than that. */
const SIZES = [4, 2, 0];
/** When the graphics process last died while helpers were at work, and how often within a week of each other. Earlier versions kept the time alone. */
function failures(): { at: number; n: number } {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '0') as number | { at?: number; n?: number } | null, { at, n } = typeof kept === 'number' ? { at: kept, n: 1 } : { at: Number(kept?.at) || 0, n: Number(kept?.n) || 1 };
    return Date.now() - at < WEEK ? { at, n } : { at: 0, n: 0 };
  } catch { return { at: 0, n: 0 }; }
}
/** How many helpers to use: only Safari gains from them. `?helpers=0` goes without, for comparison, and any other number keeps that many at work. */
export const crewAsked = (): string | null => new URLSearchParams(location.search).get('helpers');
export function crewSize(): number {
  const asked = crewAsked(); if (asked !== null) return Math.min(8, Math.max(0, Math.floor(Number(asked)) || 0));
  return navigator.vendor.startsWith('Apple') ? SIZES[Math.min(failures().n, SIZES.length - 1)] : 0;
}
/** Why fewer helpers start than could, for `?bench`. */
export function crewCut(): string { const { at, n } = failures(); return n && crewAsked() === null ? `${crewSize()} shader helpers instead of ${SIZES[0]}: the graphics stopped ${n === 1 ? 'once' : `${n} times`} while they worked, last on ${new Date(at).toLocaleString()}` : ''; }

/** When the page last went out of sight or came back. */
let turned = -Infinity; if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { turned = performance.now(); });
/**
 * The graphics process died while the helpers were at work. They may have been too much for it, so the next visits start fewer, and after a second time none.
 * A phone also ends it to save memory once the game is out of sight, which is no fault of theirs.
 */
export function crewFailed(): void {
  if (document.hidden || performance.now() - turned < AWAY) return;
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), n: failures().n + 1 })); } catch { /* no storage, no memory of it */ }
}
/** How long after the page has come back a loss still counts as the phone's own doing, in milliseconds. */
const AWAY = 5000;
