import { PARTS, QUALITIES, levels, type Graphics, type Part, type Quality, type Sharp } from '../render/graphics';
import { buttons, el, segment } from './hud';

/** What the menu needs from whoever draws the game. */
export interface Display {
  readonly graphics: Graphics;
  /** The level this device gets on Auto. */
  readonly auto: Quality;
  /** Puts changed settings on screen at once, and remembers them. */
  apply(): void;
  /** Frames a second over the last moment. */
  readonly fps: number;
}

const NAMES: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
const PART_NAMES: Record<Part, string> = { shadows: 'Shadows', grass: 'Grass', trees: 'Trees', water: 'Water', effects: 'Light and lens' };
const HINTS: Record<Quality, string> = {
  low: 'Smoothest, and easiest on the battery.', medium: 'Made for phones: the full look with shorter grass range.',
  high: 'Thicker grass, more detailed trees and lens blur.', ultra: 'Everything on. For a computer with a strong graphics card.',
};

/** The graphics page. Every change shows behind the panel straight away. */
export function graphicsMenu(display: Display, done: () => void): Node[] {
  const g = display.graphics, box = el('div', '', 'graphics'), rate = el('p', '', 'num');
  const quality = QUALITIES.map((q) => [q, NAMES[q]] as [Quality, string]);
  const draw = () => {
    const now = levels(g, display.auto), top = segment<Graphics['preset']>('Quality', [['auto', 'Auto'], ...quality, ['custom', 'Custom']], g.preset, (v) => { if (v === 'custom') g.parts = { ...levels(g, display.auto) }; g.preset = v; change(true); });
    top.classList.add('levels');
    box.replaceChildren(top,
      el('p', g.preset === 'custom' ? 'Set each part yourself.' : g.preset === 'auto' ? `This device gets ${NAMES[display.auto]}. ${HINTS[display.auto]}` : HINTS[g.preset]),
      ...(g.preset === 'custom' ? PARTS.map((p) => segment(PART_NAMES[p], quality, now[p], (v) => { g.parts[p] = v; change(false); })) : []),
      segment<Sharp>('Sharpness', [['auto', 'Auto'], ['soft', 'Soft'], ['normal', 'Normal'], ['sharp', 'Sharpest']], g.sharp, (v) => { g.sharp = v; change(false); }),
      segment('Show frame rate', [['off', 'Off'], ['on', 'On']], g.meter ? 'on' : 'off', (v) => { g.meter = v === 'on'; change(false); }), rate);
  };
  const change = (redraw: boolean) => { display.apply(); if (redraw) draw(); };
  const watch = () => { if (!box.isConnected) { clearInterval(timer); return; } rate.textContent = display.fps ? `Running at ${Math.round(display.fps)} frames a second. If it feels jerky, go down a level.` : ''; };
  const timer = setInterval(watch, 500);
  draw();
  return [el('h2', 'Graphics'), box, buttons([{ label: 'Done', go: true, act: done }])];
}
