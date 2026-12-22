import { Color, Vector3 } from 'three';

/** Late-morning sun, where it stands in the photographed sky (tools/photo-assets.py). */
const AZIMUTH = 128, ELEVATION = 48;

/** Direction toward the sun in the hole frame, for a hole played on `heading`. */
export function sunDirection(heading: number): Vector3 {
  const a = ((AZIMUTH - heading) * Math.PI) / 180, e = (ELEVATION * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
export const SUN_COLOR = new Color(1, 0.93, 0.82);
export const SUN_INTENSITY = 4.2;
/** Distance haze, picked to match the baked sky just above the horizon. */
export const HAZE = new Color(0.45, 0.53, 0.64);
export const HAZE_DENSITY = 1 / 30000;
