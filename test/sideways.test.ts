import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { sideways } from '../src/game/hud';

afterEach(() => vi.unstubAllGlobals());
const screen = (w: number, h: number) => { vi.stubGlobal('innerWidth', w); vi.stubGlobal('innerHeight', h); return sideways(); };

describe('a phone held sideways', () => {
  it('is told from one held upright, a tablet and a computer', () => {
    expect(screen(874, 340)).toBe(true); expect(screen(640, 300)).toBe(true); expect(screen(932, 430)).toBe(true);
    expect(screen(402, 780)).toBe(false); expect(screen(1133, 744)).toBe(false); expect(screen(1280, 800)).toBe(false);
  });
  it('has the same limit in the style sheet', () => {
    expect(readFileSync('src/style.css', 'utf8')).toContain('@media (max-height: 480px) and (orientation: landscape) {');
  });
});
