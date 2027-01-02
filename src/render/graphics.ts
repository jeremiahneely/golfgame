import type { Backend } from './view';

/** Picture settings: what the player chose, and what that means for the renderer. */
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type Part = 'shadows' | 'grass' | 'trees' | 'water' | 'effects';
export type Sharp = 'auto' | 'soft' | 'normal' | 'sharp';
export interface Graphics {
  /** `auto` follows the device. `custom` uses `parts`. */
  preset: 'auto' | Quality | 'custom';
  parts: Record<Part, Quality>;
  /** `auto` lowers the size of the drawn picture when frames run slow. */
  sharp: Sharp;
  meter: boolean;
  /** Draws 30 frames a second at most. */
  saver: boolean;
  /** Which renderer draws the course from the next one loaded. WebGPU falls back to WebGL where it cannot run. */
  renderer: Backend;
}

export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high', 'ultra'];
export const PARTS: readonly Part[] = ['shadows', 'grass', 'trees', 'water', 'effects'];

/** `canvas` and `pixelRatio` are screen pixels per point: the size of the final picture, and of the scene drawn for it. */
export interface Settings {
  canvas: number; pixelRatio: number;
  /** With WebGPU on a phone: screen pixels per point of the picture, and the share of its width and height that the scene is drawn at. Frame blending makes up the rest. */
  picture: number; share: number;
  /** How much such a picture is sharpened. */
  crisp: number;
  /** The most pixels the scene is drawn with, however large the window. See `drawRatio`. */
  pixels: number;
  shadow: number; actor: number;
  grass: number; terrain: number;
  treeRange: number; card: number;
  mirror: number;
  /** Samples of soft shading a pixel, 0 for none, and whether close views blur what lies behind them. */
  occlusion: number; lens: boolean;
  /** Holds the picture's colours in half the memory. */
  compact: boolean;
}

const SHADOWS: Record<Quality, Pick<Settings, 'shadow' | 'actor'>> = {
  low: { shadow: 2048, actor: 512 }, medium: { shadow: 4096, actor: 1024 }, high: { shadow: 4096, actor: 1024 }, ultra: { shadow: 4096, actor: 2048 },
};
const GRASS: Record<Quality, Pick<Settings, 'grass' | 'terrain'>> = {
  low: { grass: 0.3, terrain: 1 }, medium: { grass: 0.55, terrain: 1 }, high: { grass: 0.8, terrain: 0.6 }, ultra: { grass: 1.25, terrain: 0.5 },
};
const TREES: Record<Quality, Pick<Settings, 'treeRange' | 'card'>> = {
  low: { treeRange: 18, card: 384 }, medium: { treeRange: 30, card: 448 }, high: { treeRange: 50, card: 512 }, ultra: { treeRange: 85, card: 512 },
};
const WATER: Record<Quality, Pick<Settings, 'mirror'>> = { low: { mirror: 384 }, medium: { mirror: 768 }, high: { mirror: 1024 }, ultra: { mirror: 1280 } };
const EFFECTS: Record<Quality, Pick<Settings, 'occlusion' | 'lens'>> = {
  low: { occlusion: 0, lens: false }, medium: { occlusion: 7, lens: false }, high: { occlusion: 9, lens: true }, ultra: { occlusion: 14, lens: true },
};

const PHONE: Record<Quality, Pick<Settings, 'shadow' | 'actor'>> = {
  low: { shadow: 1536, actor: 512 }, medium: { shadow: 2048, actor: 768 }, high: { shadow: 3072, actor: 1024 }, ultra: { shadow: 4096, actor: 1024 },
};

/**
 * A laptop or an all-in-one has a large, dense screen and a graphics chip that shares a small cooler, or none, with the rest.
 * The most pixels it is asked to fill at each level: a 13 inch MacBook window at two to a point holds nearly five million.
 */
const LAPTOP: Record<Quality, number> = { low: 1.6e6, medium: 2.2e6, high: 3e6, ultra: 4.2e6 };
/** Chips that can fill such a screen. Safari names every Apple chip alike, so a Mac in Safari is never counted among them. */
const STRONG = /RTX|GTX \d|Radeon (RX|Pro)|Apple M\d+ (Pro|Max|Ultra)/i;

const touch = () => matchMedia('(pointer: coarse)').matches;

let named: string | undefined;
/** What the browser calls the graphics chip, or nothing. */
function chipName(): string {
  if (named !== undefined) return named;
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
  named = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return named;
}

/** A first guess from what the browser tells about the device. */
export function detect(): Quality {
  if (touch()) return Math.min(screen.width, screen.height) >= 700 ? 'high' : 'medium';
  const chip = chipName();
  if (/RTX|Radeon RX|Apple M\d+ (Pro|Max|Ultra)/i.test(chip)) return 'ultra';
  // A plain M chip is as often in a MacBook Air, which has no fan, as anywhere.
  if (/Apple M\d/i.test(chip)) return 'high';
  return /SwiftShader|llvmpipe|UHD|HD Graphics/i.test(chip) || (navigator.hardwareConcurrency ?? 4) < 8 ? 'medium' : 'high';
}

const every = (q: Quality): Record<Part, Quality> => ({ shadows: q, grass: q, trees: q, water: q, effects: q });
/** The level each part of the picture runs at. */
export function levels(g: Graphics, auto: Quality): Record<Part, Quality> { return g.preset === 'custom' ? g.parts : every(g.preset === 'auto' ? auto : g.preset); }

export function resolve(g: Graphics, auto: Quality): Settings {
  const p = levels(g, auto), phone = touch(), low = g.preset === 'low' || (g.preset === 'auto' && auto === 'low');
  // Phones have three or more pixels to a point. Filling them all costs a lot and shows little.
  // At Sharpest a screen of three pixels to a point gets two and a half, sharpened a little more: a third fewer to work out, and hard to tell apart at reading distance.
  const dense = (globalThis.devicePixelRatio ?? 3) >= 2.5;
  const ratio = { auto: low ? 1.35 : phone && p.effects === 'medium' ? 1.7 : 2, soft: 1.25, normal: low ? 1.5 : 2, sharp: phone ? 2.5 : 2 }[g.sharp];
  const laptop = !phone && !STRONG.test(chipName());
  // Asking for the sharpest picture lifts the limit.
  const pixels = laptop && g.sharp !== 'sharp' ? LAPTOP[p.effects] : Infinity;
  const canvas = Math.max(phone && low ? 1.5 : 2, ratio), share = phone ? { auto: low ? 0.8 : 0.7, soft: 0.6, normal: 0.8, sharp: dense ? 0.61 : 0.51 }[g.sharp] : 1;
  const s: Settings = { canvas, pixelRatio: ratio, picture: phone ? canvas : ratio, share, crisp: phone && dense && g.sharp === 'sharp' ? 2.05 : 1.9, pixels, ...SHADOWS[p.shadows], ...GRASS[p.grass], ...TREES[p.trees], ...WATER[p.water], ...EFFECTS[p.effects], compact: phone };
  // A phone browser closes a page that holds about a gigabyte, so the biggest pictures are smaller there, and its small screen hides it.
  if (phone) return { ...s, ...PHONE[p.shadows], card: Math.min(s.card, p.trees === 'low' ? 256 : 352), mirror: s.mirror * 0.66 | 0, grass: s.grass * 0.75 };
  // A laptop draws the same grass and reflections as a phone at its level. Its shadows are drawn once and kept, so they stay.
  return laptop ? { ...s, mirror: s.mirror * 0.66 | 0, grass: s.grass * 0.75 } : s;
}

/** Scene pixels to a point for a window of this size. Never less than one on account of the limit, which would blur an ordinary screen. */
export function drawRatio(q: Pick<Settings, 'pixelRatio' | 'pixels'>, device: number, width: number, height: number): number {
  return Math.min(device, q.pixelRatio, Math.max(1, Math.sqrt(q.pixels / Math.max(1, width * height))));
}

/** Marks what was saved since WebGPU became the default. */
const KEY = 'veeter-graphics', SINCE = 2;
export function loadGraphics(): Graphics {
  const g: Graphics = { preset: 'auto', parts: every('high'), sharp: 'auto', meter: false, saver: false, renderer: 'webgpu' };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Graphics> & { since?: number };
    if (s.preset && ['auto', 'custom', ...QUALITIES].includes(s.preset)) g.preset = s.preset;
    if (s.sharp && ['auto', 'soft', 'normal', 'sharp'].includes(s.sharp)) g.sharp = s.sharp;
    for (const p of PARTS) if (s.parts && QUALITIES.includes(s.parts[p])) g.parts[p] = s.parts[p];
    g.meter = s.meter === true; g.saver = s.saver === true;
    // Saves from before WebGPU was the default hold `webgl` whether or not anybody chose it.
    if (s.renderer === 'webgl' && s.since === SINCE) g.renderer = 'webgl';
  } catch { /* private windows, or an older save */ }
  return g;
}
export function saveGraphics(g: Graphics): void { try { localStorage.setItem(KEY, JSON.stringify({ ...g, since: SINCE })); } catch { /* private windows */ } }
