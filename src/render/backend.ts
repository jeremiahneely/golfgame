import type { Course } from '../course/course';
import { away } from './away';
import type { Assets } from './assets';
import type { Graphics, Settings } from './graphics';
import { engine } from './port';
import type { Backend, View } from './view';

/** The renderer to try: `?renderer=webgpu` or `?renderer=webgl` in the address, else the choice in the graphics menu. */
export function wanted(graphics: Pick<Graphics, 'renderer'>, search = location.search): Backend {
  const asked = new URLSearchParams(search).get('renderer');
  return asked === 'webgpu' || asked === 'webgl' ? asked : graphics.renderer;
}

/** Thrown when WebGPU started but could not carry the course. Its message is for the player. */
export class Unfit extends Error {
  /** Whether it went wrong while the player was away, which may come out only later, at the next step of loading. */
  excused = away();
}

/** What went wrong with WebGPU on this visit. While this is set the game draws with WebGL. */
let gaveUp: string | null = null;
/** Whether WebGPU has been given up on this visit. */
export const givenUp = (): boolean => gaveUp !== null;
export function giveUp(why: string): void { gaveUp = why; remember(why); console.warn(`WebGL takes over. ${why}`); }

const KEY = 'veeter-webgpu-failed', DAY = 864e5;
/** Keeps a failure for a day, so that a device which cannot carry WebGPU does not go through a long load and a restart on every visit. */
function remember(why: string): void { try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), why })); } catch { /* private windows */ } }
function remembered(): string | null {
  try { const { at, why } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { at?: number; why?: string }; return at && why && Date.now() - at < DAY ? `WebGPU failed here within the last day. ${why} Choose WebGPU again to give it another try.` : null; } catch { return null; }
}
/** How often the player has asked for WebGPU afresh, so that a course opened without it is not kept. */
let asks = 0;
export const asksSoFar = (): number => asks;
/** The player wants WebGPU, whatever happened before. */
export function tryAgain(): void { asks++; gaveUp = null; losses = 0; try { localStorage.removeItem(KEY); } catch { /* private windows */ } }

/** Losing the graphics device this often in one visit means it cannot carry WebGPU. */
const TRIES = 2;
/** Losing it this soon after a course starts to load, in milliseconds, means it was never up to the job. */
const SOON = 60000;
let losses = 0;

/** What stands in the way of WebGPU before anything is built, or null. */
export async function obstacle(gpu: Pick<GPU, 'requestAdapter'> | undefined = navigator.gpu, secure = isSecureContext, lost = losses): Promise<string | null> {
  if (gaveUp) return gaveUp;
  if (lost >= TRIES) return 'WebGPU stopped twice on this device, so the game went back to WebGL.';
  if (!secure) return 'WebGPU needs a secure (https) page.';
  if (!gpu) return 'This browser does not have WebGPU.';
  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (!adapter) return 'This device has no graphics chip that WebGPU can use.';
  const l = adapter.limits; if (l.maxStorageBuffersPerShaderStage < 4 || l.maxSampledTexturesPerShaderStage < 16 || l.maxTextureDimension2D < 4096) return 'This graphics chip is too limited for the WebGPU picture.';
  return null;
}

/** The same, and whether WebGPU let this device down lately. An address that names WebGPU overrides that. */
export async function hindrance(): Promise<string | null> {
  return (await obstacle()) ?? (new URLSearchParams(globalThis.location?.search).get('renderer') === 'webgpu' ? null : remembered());
}

/** A canvas can only ever hold one kind of context, so each attempt gets a fresh one. */
function freshCanvas(): HTMLCanvasElement { const old = document.getElementById('view')!, canvas = document.createElement('canvas'); canvas.id = 'view'; old.replaceWith(canvas); return canvas; }

/** Opens the course with the renderer asked for. Where WebGPU cannot run it opens with WebGL instead, and says why. `news` is true when something went wrong just now, not when this device simply has no WebGPU. */
export async function openView(asked: Backend, course: Course, assets: Assets, settings: Settings): Promise<{ view: View; canvas: HTMLCanvasElement; why?: string; news?: boolean }> {
  let why: string | undefined, news = gaveUp !== null || losses > 0;
  if (asked === 'webgpu') {
    why = (await hindrance()) ?? undefined;
    if (!why) {
      const canvas = freshCanvas();
      try {
        engine.gpu = true; const { GpuWorldView } = await import('./gpu/world'), view = await GpuWorldView.open(canvas, course, assets, settings);
        const since = performance.now(); view.lost = (what) => { if (!away()) { losses++; if (performance.now() - since < SOON) giveUp(what); } canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); };
        return { view, canvas };
      } catch (e) { console.warn('WebGPU could not start, so WebGL draws instead.', e); why = `WebGPU could not start (${e instanceof Error ? e.message : 'unknown reason'}).`; news = true; if (!away()) remember(why); }
    } else console.info(`WebGL draws instead of WebGPU. ${why}`);
  }
  engine.gpu = false;
  const canvas = freshCanvas(), { WorldView } = await import('./world');
  return { view: new WorldView(canvas, course, assets, settings), canvas, why, news };
}
