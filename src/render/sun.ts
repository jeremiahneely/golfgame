import { Color, Vector3 } from 'three';

/** A mid-afternoon sun from the southwest, matched to the photographed sky (tools/photo-assets.py). */
const AZIMUTH = 214, ELEVATION = 38;

/** Direction toward the sun in the hole frame, for a hole played on `heading`. */
export function sunDirection(heading: number): Vector3 {
  const a = ((AZIMUTH - heading) * Math.PI) / 180, e = (ELEVATION * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
export const SUN_COLOR = new Color(1, 0.9, 0.76);
export const SUN_INTENSITY = 6.6;
/** Distance haze, picked to match the baked sky just above the horizon. */
export const HAZE = new Color(0.45, 0.52, 0.62);
export const HAZE_DENSITY = 1 / 16000;
