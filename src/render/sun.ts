import { Color, Vector3 } from 'three';

/** A low winter-afternoon sun from the south-southwest, over the player's left shoulder line, matched to the photographed sky (tools/photo-assets.py). */
const AZIMUTH = 200, ELEVATION = 25;

/** Direction toward the sun in the hole frame, for a hole played on `heading`. */
export function sunDirection(heading: number): Vector3 {
  const a = ((AZIMUTH - heading) * Math.PI) / 180, e = (ELEVATION * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
export const SUN_COLOR = new Color(1, 0.84, 0.64);
export const SUN_INTENSITY = 7;
/** Distance haze, picked to match the baked sky just above the horizon. */
export const HAZE = new Color(0.50, 0.55, 0.62);
export const HAZE_DENSITY = 1 / 16000;
