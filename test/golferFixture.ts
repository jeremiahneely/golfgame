import { readFileSync } from 'node:fs';
import { Texture } from 'three';
import type { GolferAssets } from '../src/actors/body';

/** The game's actual skeleton, meshes and weights. No image decoding or GL context needed. */
export function golferAssets(): GolferAssets {
  const file = (suffix: string) => readFileSync(new URL(`../public/assets/golfer.${suffix}`, import.meta.url), 'utf8');
  const bin = Buffer.from(file('b64.txt'), 'base64');
  return {
    data: JSON.parse(file('json')),
    bin: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer,
    tex: {
      skin: new Texture(), shoes: new Texture(), hair: new Texture(),
      eyes: new Texture(), brows: new Texture(), lashes: new Texture(),
      cloth: new Texture(), clothNormal: new Texture(), folds: new Texture(), knit: new Texture(),
    },
  };
}
