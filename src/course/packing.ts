// The published game carries each course's ground heights as the small differences between neighbours, which the host
// squeezes to about half the size. The files in public/assets stay as tools/fetch_course.py wrote them; vite.config.ts packs
// them into the build, and src/render/assets.ts takes them out again. Nothing is lost either way.

interface Sizes { grid: { nx: number; nz: number } }

/** Turns each height into what it adds to its neighbour above and to the left. Works in place; the rest of the file is left alone. */
export function packGround(data: Sizes, bin: ArrayBuffer): ArrayBuffer {
  const { nx, nz } = data.grid, h = new Uint16Array(bin, 0, nx * nz);
  // From the far corner back, so that every neighbour is still a height when it is read.
  for (let z = nz - 1; z >= 0; z--) for (let x = nx - 1; x >= 0; x--) {
    const i = z * nx + x;
    h[i] -= (x ? h[i - 1] : 0) + (z ? h[i - nx] : 0) - (x && z ? h[i - nx - 1] : 0);
  }
  return bin;
}

/** Undoes `packGround`, in place. */
export function unpackGround(data: Sizes, bin: ArrayBuffer): ArrayBuffer {
  const { nx, nz } = data.grid, h = new Uint16Array(bin, 0, nx * nz);
  for (let z = 0, i = 0; z < nz; z++) {
    // What this row has added up to so far, on top of the row above.
    for (let x = 0, along = 0; x < nx; x++, i++) { along = (along + h[i]) & 0xffff; h[i] = along + (z ? h[i - nx] : 0); }
  }
  return bin;
}
