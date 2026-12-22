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
}

export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high', 'ultra'];
export const PARTS: readonly Part[] = ['shadows', 'grass', 'trees', 'water', 'effects'];

/** `canvas` and `pixelRatio` are screen pixels per point: the size of the final picture, and of the scene drawn for it. */
export interface Settings {
  canvas: number; pixelRatio: number;
  shadow: number; actor: number;
  grass: number; terrain: number;
  treeRange: number; card: number;
  mirror: number;
  /** Samples of soft shading a pixel, 0 for none, and whether close views blur what lies behind them. */
  occlusion: number; lens: boolean;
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

const touch = () => matchMedia('(pointer: coarse)').matches;

/** A first guess from what the browser tells about the device. */
export function detect(): Quality {
  if (touch()) return Math.min(screen.width, screen.height) >= 700 ? 'high' : 'medium';
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
  const chip = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  if (/RTX|Radeon RX|Apple M\d/i.test(chip)) return 'ultra';
  return /SwiftShader|llvmpipe|UHD|HD Graphics/i.test(chip) || (navigator.hardwareConcurrency ?? 4) < 8 ? 'medium' : 'high';
}

const every = (q: Quality): Record<Part, Quality> => ({ shadows: q, grass: q, trees: q, water: q, effects: q });
/** The level each part of the picture runs at. */
export function levels(g: Graphics, auto: Quality): Record<Part, Quality> { return g.preset === 'custom' ? g.parts : every(g.preset === 'auto' ? auto : g.preset); }

export function resolve(g: Graphics, auto: Quality): Settings {
  const p = levels(g, auto), dense = touch() ? 3 : 2, low = g.preset === 'low';
  const ratio = { auto: low ? 1.5 : 2, soft: 1.25, normal: low ? 1.5 : 2, sharp: dense }[g.sharp];
  return { canvas: dense, pixelRatio: ratio, ...SHADOWS[p.shadows], ...GRASS[p.grass], ...TREES[p.trees], ...WATER[p.water], ...EFFECTS[p.effects] };
}

const KEY = 'veeter-graphics';
export function loadGraphics(): Graphics {
  const g: Graphics = { preset: 'auto', parts: every('high'), sharp: 'auto', meter: false };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Graphics>;
    if (s.preset && ['auto', 'custom', ...QUALITIES].includes(s.preset)) g.preset = s.preset;
    if (s.sharp && ['auto', 'soft', 'normal', 'sharp'].includes(s.sharp)) g.sharp = s.sharp;
    for (const p of PARTS) if (s.parts && QUALITIES.includes(s.parts[p])) g.parts[p] = s.parts[p];
    g.meter = s.meter === true;
  } catch { /* private windows, or an older save */ }
  return g;
}
export function saveGraphics(g: Graphics): void { try { localStorage.setItem(KEY, JSON.stringify(g)); } catch { /* private windows */ } }
