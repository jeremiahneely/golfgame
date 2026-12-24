import { Color, Vector3 } from 'three';

interface Place { heading: number; look?: { balloons?: boolean | 'ascent'; night?: boolean } }
/** The light a course is seen in. `azimuth` and `elevation` are the sun's, in degrees, and `sky` is the photograph that goes with it. */
export interface Light { azimuth: number; elevation: number; sky: string; color: Color;
  /** How strong the sun and the sky are beside an ordinary afternoon's. */
  sun: number; ambient: number;
  /** Distance haze, picked to match the baked sky just above the horizon. */
  haze: Color }

/** Bearing of the sun in every photographed sky (tools/photo-assets.py). */
const AZIMUTH = 214;
/** A mid-afternoon sun from the southwest, matched to the photographed sky. */
const AFTERNOON: Light = { azimuth: AZIMUTH, elevation: 38, sky: 'sky.webp', color: new Color(1, 0.9, 0.76), sun: 1, ambient: 1, haze: new Color(0.45, 0.52, 0.62) };
/** Balloons fly in the morning. The sun stands just as high at about 10:35 on a morning early in October in Albuquerque, in the southeast. */
const MORNING: Light = { ...AFTERNOON, azimuth: 134, sky: 'sky-clear.webp' };
/** The mass ascension goes up as the sun clears the Sandias, a little after eight o'clock. Eyes get used to the weaker light, so it is not drawn much weaker. */
const DAWN: Light = { azimuth: 106, elevation: 11, sky: 'sky-dawn.webp', color: new Color(1, 0.66, 0.34), sun: 1.5, ambient: 0.92, haze: new Color(0.66, 0.55, 0.5) };
/** Floodlights, stood in for by one high white light; the last pass over the picture shades off where they do not reach (lamps.ts). */
const NIGHT: Light = { ...AFTERNOON, elevation: 66, color: new Color(0.93, 0.96, 1), sun: 0.95, ambient: 0.5, haze: new Color(0.028, 0.045, 0.095) };
export const lightOf = (c: Pick<Place, 'look'>): Light => { if (c.look?.night) return NIGHT; const b = c.look?.balloons; return b === 'ascent' ? DAWN : b ? MORNING : AFTERNOON; };

/** How far the photographed sky is turned on a course, as a share of a full circle. */
export const skyTurn = (c: Place): number => (c.heading + AZIMUTH - lightOf(c).azimuth) / 360;

/** Direction toward the sun in the frame of a course. */
export function sunDirection(c: Place): Vector3 {
  const a = AZIMUTH * Math.PI / 180 - skyTurn(c) * 2 * Math.PI, e = (lightOf(c).elevation * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
export const SUN_INTENSITY = 6.6;
export const HAZE_DENSITY = 1 / 16000;
