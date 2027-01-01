import { afterEach, expect, test, vi } from 'vitest';
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.resetModules(); });
test('a loss counts as the phone\'s own doing while the game is out of sight and just after', async () => {
  vi.useFakeTimers(); const page = Object.assign(new EventTarget(), { hidden: false }); vi.stubGlobal('document', page); const turn = (hidden: boolean): void => { page.hidden = hidden; page.dispatchEvent(new Event('visibilitychange')); };
  const { away, awaySince, back } = await import('../src/render/away'); vi.advanceTimersByTime(9000); const from = performance.now(); vi.advanceTimersByTime(10);
  expect(away()).toBe(false); expect(awaySince(from)).toBe(false); turn(true); vi.advanceTimersByTime(60000); expect(away()).toBe(true);
  let here = false; const wait = back().then(() => { here = true; }); await Promise.resolve(); expect(here).toBe(false); turn(false); await wait; expect(here).toBe(true);
  vi.advanceTimersByTime(4900); expect(away()).toBe(true); vi.advanceTimersByTime(200); expect(away()).toBe(false); expect(awaySince(from)).toBe(true);
});
