import { afterEach, expect, it, vi } from 'vitest';
import { Sound } from '../src/game/audio';

afterEach(() => vi.unstubAllGlobals());

it('plays only the recorded motor in ordinary driving and fades it out on exit', async () => {
  const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
  const nodes: { gain: ReturnType<typeof param>; connect: ReturnType<typeof vi.fn> }[] = [];
  const sources: { buffer: { duration: number; tag: number } | null; playbackRate: ReturnType<typeof param>; connect: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn> }[] = [];
  const decoded: number[] = [];
  class Context {
    state = 'running'; currentTime = 0; destination = {};
    createDynamicsCompressor() {
      return { threshold: param(), ratio: param(), attack: param(), release: param(), connect: () => this.destination };
    }
    createGain() { const n = { gain: param(), connect: vi.fn((to: unknown) => to) }; nodes.push(n); return n; }
    createBiquadFilter() { return { type: '', frequency: param(), connect: vi.fn((to: unknown) => to) }; }
    async decodeAudioData(data: ArrayBuffer) { const tag = new Uint8Array(data)[0]; decoded.push(tag); return { duration: 2, tag }; }
    createBufferSource() {
      const s = { buffer: null, playbackRate: param(), connect: vi.fn(), start: vi.fn() }; sources.push(s); return s;
    }
  }
  vi.stubGlobal('AudioContext', Context);
  const sound = new Sound(Promise.resolve({
    index: { clips: {}, loops: { wind: [0, 1, 1], surf: [1, 1, 1], crowd: [2, 1, 1], motor: [3, 1, 1], tyres: [4, 1, 1], 'skid-road': [5, 1, 1] } },
    data: Uint8Array.of(1, 2, 3, 4, 5, 6).buffer,
  }));
  sound.unlock();
  await vi.waitFor(() => expect(sources).toHaveLength(4));
  expect(decoded).toContain(6); // actual skids remain available
  expect(decoded).not.toContain(5); // no footstep-derived rolling loop
  const motor = sources.find(s => s.buffer?.tag === 4)!;
  const motorGain = nodes[nodes.length - 1].gain;
  sound.engine(8, 1);
  expect(motorGain.setTargetAtTime.mock.calls.at(-1)?.[0]).toBeGreaterThan(0);
  expect(motor.playbackRate.setTargetAtTime).toHaveBeenCalled();
  sound.engine(null);
  expect(motorGain.setTargetAtTime.mock.calls.at(-1)?.[0]).toBe(0);
});
