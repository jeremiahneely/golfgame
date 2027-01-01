/** Sums that take a phone's graphics chip some milliseconds and read nothing, so that only its own pace counts. */
const SUMS = /* wgsl */`
@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) at: vec3u) {
  var v = vec4f(f32(at.x), 1.0, 2.0, 3.0) * 0.001;
  for (var i = 0; i < 12288; i++) { v = fract(v.yzwx * 1.37 + v * v + 0.31); }
  out[at.x] = v.x + v.y + v.z + v.w;
}`;
const SPOTS = 65536;

/** Tells how fast the graphics chip runs just now. A phone slows its chip down as it warms up, and only a fixed piece of work shows by how much. */
export class Gauge {
  private readonly made: Promise<{ pipeline: GPUComputePipeline; group: GPUBindGroup }>;
  constructor(private readonly device: GPUDevice) {
    const out = device.createBuffer({ size: SPOTS * 4, usage: GPUBufferUsage.STORAGE });
    this.made = device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code: SUMS }), entryPoint: 'main' } }).then((pipeline) => ({ pipeline, group: device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: out } }] }) }));
  }
  /** Milliseconds for one round, the middle of five. The first wakes the chip up and does not count. */
  async time(): Promise<number> {
    const { device } = this, { pipeline, group } = await this.made, all: number[] = [];
    for (let i = 0; i < 6; i++) {
      const from = performance.now(), e = device.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipeline); p.setBindGroup(0, group); p.dispatchWorkgroups(SPOTS / 64); p.end(); device.queue.submit([e.finish()]);
      await device.queue.onSubmittedWorkDone(); if (i) all.push(performance.now() - from);
    }
    return all.sort((a, b) => a - b)[2];
  }
}
