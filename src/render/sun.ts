import { Color, Vector3 } from 'three';

/** A mid-afternoon sun from the southwest, matched to the photographed sky (tools/photo-assets.py). */
const AZIMUTH = 214, ELEVATION = 38;
/** Balloons fly in the morning. The sun stands just as high at about 10:35 on a morning early in October in Albuquerque, in the southeast. */
const MORNING = 134;
interface Place { heading: number; look?: { balloons?: boolean } }
/** How far the photographed sky is turned on a course, as a share of a full circle. */
export const skyTurn = (c: Place): number => (c.heading + (c.look?.balloons ? AZIMUTH - MORNING : 0)) / 360;

/** Direction toward the sun in the frame of a course. */
export function sunDirection(c: Place): Vector3 {
  const a = AZIMUTH * Math.PI / 180 - skyTurn(c) * 2 * Math.PI, e = (ELEVATION * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
export const SUN_COLOR = new Color(1, 0.9, 0.76);
export const SUN_INTENSITY = 6.6;
/** Distance haze, picked to match the baked sky just above the horizon. */
export const HAZE = new Color(0.45, 0.52, 0.62);
export const HAZE_DENSITY = 1 / 16000;
