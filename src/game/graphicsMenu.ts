import { PARTS, QUALITIES, levels, type Graphics, type Part, type Quality, type Sharp } from '../render/graphics';
import { tryAgain } from '../render/backend';
import type { Backend } from '../render/view';
import { el, segment } from '../menu/parts';

/** What the menu needs from whoever draws the game. */
export interface Display {
  readonly graphics: Graphics;
  /** The level this device gets on Auto. */
  auto: Quality;
  /** Remembers changed settings, and puts them on screen at once if a course is loaded. */
  apply: () => void;
  /** Frames a second over the last moment of play, or 0. */
  fps: number;
  /** What is drawing the course at this moment, and why it is not what was asked for. Null until a course is loaded. */
  drawn: { backend: Backend; why?: string } | null;
}

const NAMES: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
const PART_NAMES: Record<Part, string> = { shadows: 'Shadows', grass: 'Grass', trees: 'Trees', water: 'Water', effects: 'Light and lens' };
const HINTS: Record<Quality, string> = {
  low: 'Smoothest, and easiest on the battery.', medium: 'Made for phones: the full look with shorter grass range.',
  high: 'Thicker grass, more detailed trees and lens blur.', ultra: 'Everything on. For a computer with a strong graphics card.',
};

export const BACKENDS: Record<Backend, string> = { webgl: 'WebGL', webgpu: 'WebGPU' };
/** Says what is really on screen, never just what was asked for. */
export function drawnBy({ graphics: g, drawn }: Pick<Display, 'graphics' | 'drawn'>): string {
  if (!drawn) return g.renderer === 'webgpu' ? 'WebGPU draws every course, or WebGL where it cannot.' : 'WebGL draws every course.';
  if (drawn.why) return `Drawing with ${BACKENDS[drawn.backend]}. ${drawn.why}`;
  return drawn.backend === g.renderer ? `Drawing with ${BACKENDS[drawn.backend]}.` : `Drawing with ${BACKENDS[drawn.backend]}. ${BACKENDS[g.renderer]} takes over when you next start a round.`;
}

/** The graphics page. During play every change shows behind the panel straight away. */
export function graphicsMenu(display: Display): HTMLElement {
  const g = display.graphics, box = el('div', '', 'graphics'), rate = el('p', '', 'num');
  const quality = QUALITIES.map((q) => [q, NAMES[q]] as [Quality, string]);
  const draw = () => {
    const now = levels(g, display.auto), top = segment<Graphics['preset']>('Quality', [['auto', 'Auto'], ...quality, ['custom', 'Custom']], g.preset, (v) => { if (v === 'custom') g.parts = { ...levels(g, display.auto) }; g.preset = v; change(true); });
    top.classList.add('levels');
    box.replaceChildren(top,
      el('p', g.preset === 'custom' ? 'Set each part yourself.' : g.preset === 'auto' ? `This device gets ${NAMES[display.auto]}. ${HINTS[display.auto]}` : HINTS[g.preset]),
      ...(g.preset === 'custom' ? PARTS.map((p) => segment(PART_NAMES[p], quality, now[p], (v) => { g.parts[p] = v; change(false); })) : []),
      segment<Sharp>('Sharpness', [['auto', 'Auto'], ['soft', 'Soft'], ['normal', 'Normal'], ['sharp', 'Sharpest']], g.sharp, (v) => { g.sharp = v; change(false); }),
      segment<Backend>('Renderer', [['webgpu', 'WebGPU'], ['webgl', 'WebGL']], g.renderer, (v) => { g.renderer = v; if (v === 'webgpu') tryAgain(); change(true); }), el('p', drawnBy(display)),
      ...(g.renderer === 'webgpu' ? [segment('Frame blending', [['off', 'Off'], ['on', 'On']], g.blend ? 'on' : 'off', (v) => { g.blend = v === 'on'; change(false); }), el('p', 'Evens out grain in shadows and leaves over several frames.')] : []),
      segment('Battery saver', [['off', 'Off'], ['on', 'On']], g.saver ? 'on' : 'off', (v) => { g.saver = v === 'on'; change(true); }),
      ...(g.saver ? [el('p', 'Holds the game to 30 frames a second.')] : []),
      segment('Show frame rate', [['off', 'Off'], ['on', 'On']], g.meter ? 'on' : 'off', (v) => { g.meter = v === 'on'; change(false); }), rate);
  };
  const change = (redraw: boolean) => { display.apply(); if (redraw) draw(); };
  const watch = () => { if (!box.isConnected) { clearInterval(timer); return; } rate.textContent = display.fps ? `Running at ${Math.round(display.fps)} frames a second. If it feels jerky, go down a level.` : ''; };
  const timer = setInterval(watch, 500);
  draw();
  return box;
}
