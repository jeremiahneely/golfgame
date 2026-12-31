import { Color, Vector3, Vector4, type IUniform } from 'three';
import { mistiness, sunAt, type Weather, type WeatherId } from '../course/weather';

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
const usual = (c: Pick<Place, 'look'>): Light => { if (c.look?.night) return NIGHT; const b = c.look?.balloons; return b === 'ascent' ? DAWN : b ? MORNING : AFTERNOON; };
/** Under lamps, and beside the balloons as they go up, the hour never changes. */
const still = (c: Pick<Place, 'look'>): boolean => !!c.look?.night || c.look?.balloons === 'ascent';
/** Height of the sun in each photograph, in degrees. */
const photographed = (c: Pick<Place, 'look'>): number => (c.look?.balloons === 'ascent' ? DAWN.elevation : AFTERNOON.elevation);

/**
 * What stands over a course at the moment: the light, and the numbers every shader that shows sky, air or weather reads. There is one for each course, which is
 * changed in place, so whatever holds on to the sun or a colour follows along.
 */
export interface Air {
  light: Light; sun: Vector3;
  /** Turn of the photographed sky, as a share of a full circle. */
  turn: IUniform<number>;
  /** Moves the photograph's sun to the height the real one stands at: its height as a share of a right angle, and the stretch below and above it. */
  lift: IUniform<Vector3>;
  /** How far the photograph gives way to a clear blue sky, how low the sun is, how much of its disc shows, and how deep the haze reaches up. */
  look: IUniform<Vector4>;
  /** Colour of a closed cover of cloud, and how closed it is. */
  veil: IUniform<Vector4>;
  /** Colour of thick air, and how far it replaces the colour of ordinary haze. */
  haze: IUniform<Vector4>;
  /** How many times thicker than ordinary the air is. */
  thick: IUniform<number>;
  /** Snow, frost and water lying on the ground, each from 0 to 1. */
  cover: IUniform<Vector4>;
  /** How far the light is staged (0 under lamps and at the balloons' ascent, which keep the light they were drawn for), mist lying in the low ground, and how golden the hour is. */
  mood: IUniform<Vector3>;
  /** How dark the shadows of drifting clouds are, beside an ordinary day's. */
  clouds: number }

const AIRS = new WeakMap<object, Air>(), v = <T>(value: T): IUniform<T> => ({ value });
export function airOf(c: Pick<Place, 'look'> & { heading?: number }): Air {
  let a = AIRS.get(c);
  if (!a) {
    const u = usual(c), light = { ...u, color: u.color.clone(), haze: u.haze.clone() };
    AIRS.set(c, a = { light, sun: new Vector3(), turn: v(0), lift: v(new Vector3()), look: v(new Vector4(0, 0, 1, 30)), veil: v(new Vector4(0.6, 0.63, 0.68, 0)), haze: v(new Vector4(0.6, 0.63, 0.68, 0)), thick: v(1), cover: v(new Vector4()), mood: v(new Vector3(still(c) ? 0 : 1, 0, 0)), clouds: u.sky === 'sky.webp' && !still(c) ? 1 : 0 });
    if (c.heading !== undefined) aim(c as Place, a);
  }
  return a;
}
export const lightOf = (c: Pick<Place, 'look'>): Light => airOf(c).light;

/** Points the sun and the sky the way the light says. */
function aim(c: Place, a: Air): void {
  a.turn.value = (c.heading + AZIMUTH - a.light.azimuth) / 360;
  const b = AZIMUTH * rad - a.turn.value * 2 * Math.PI, e = a.light.elevation * rad; a.sun.set(Math.sin(b) * Math.cos(e), Math.sin(e), -Math.cos(b) * Math.cos(e));
  const own = photographed(c), seen = still(c) ? own : Math.max(3, a.light.elevation); a.lift.value.set(seen / 90, own / seen, (90 - own) / (90 - seen));
}
const rad = Math.PI / 180, mix = (a: number, b: number, t: number): number => a + (b - a) * t, share = (lo: number, hi: number, x: number): number => Math.max(0, Math.min(1, (x - lo) / (hi - lo)));

/** How far the photographed sky is turned on a course, as a share of a full circle. */
export const skyTurn = (c: Place): number => airOf(c).turn.value;
/** Direction toward the sun in the frame of a course. It moves with the day, so keep hold of it rather than of a copy. */
export const sunDirection = (c: Place): Vector3 => airOf(c).sun;
export const SUN_INTENSITY = 6.6;
export const HAZE_DENSITY = 1 / 16000;

/** How each kind of weather looks: blue instead of the photograph's clouds, a closed cover of cloud and its brightness, sunlight that gets through, shadows of clouds, and air that is thicker by some times. */
interface Look { blue?: number; veil?: number; grey?: number; sun: number; clouds: number; thick: number; tan?: boolean }
const LOOKS: Record<WeatherId, Look> = {
  sunny: { blue: 0.5, sun: 1, clouds: 0.35, thick: 1 }, cloudy: { sun: 0.97, clouds: 1.1, thick: 1 }, windy: { blue: 0.2, sun: 1, clouds: 1, thick: 0.8 },
  hot: { blue: 0.75, sun: 1.03, clouds: 0.15, thick: 2 }, cold: { blue: 0.85, sun: 0.97, clouds: 0.1, thick: 0.55 }, frost: { blue: 0.45, sun: 0.97, clouds: 0, thick: 1.3 },
  overcast: { veil: 0.94, grey: 0.7, sun: 0.1, clouds: 0, thick: 2 }, fog: { veil: 1, grey: 0.72, sun: 0.1, clouds: 0, thick: 26 },
  drizzle: { veil: 0.97, grey: 0.65, sun: 0.06, clouds: 0, thick: 4 }, rain: { veil: 1, grey: 0.58, sun: 0.03, clouds: 0, thick: 6 }, storm: { veil: 1, grey: 0.46, sun: 0.02, clouds: 0, thick: 7 },
  snow: { veil: 1, grey: 0.7, sun: 0.06, clouds: 0, thick: 10 }, dust: { veil: 0.72, grey: 0.6, sun: 0.55, clouds: 0, thick: 9, tan: true },
};
/** Water left on the ground by each kind of weather. */
const WET: Partial<Record<WeatherId, number>> = { drizzle: 0.55, rain: 1, storm: 1, fog: 0.3 };
const GREY = [0.88, 0.97, 1.1], TAN = [1.12, 0.86, 0.58];

/** Sets the sky, the light and the air over a course to the weather of the moment. Says whether the light is any different. */
export function setAir(c: Place & { id: string }, w: Weather): boolean {
  const a = airOf(c), l = a.light, k = LOOKS[w.id], fading = w.id === 'fog' ? w.much : 1, before = JSON.stringify([a.sun, a.look, a.veil, l.sun]);
  a.cover.value.set(w.id === 'snow' ? 1 : 0, w.id === 'frost' ? w.much : 0, (WET[w.id] ?? 0) * fading, 0);
  if (still(c)) return false;
  const { azimuth, elevation } = sunAt(c.id, w.id, w.hour), up = Math.max(2, elevation), veil = (k.veil ?? 0) * fading, low = share(34, 7, up), t = share(42, 10, up), dusk = share(11, 2, up);
  l.azimuth = azimuth; l.elevation = up; aim(c, a);
  // White from overhead, gold in the last hours, orange at the end. Eyes get used to weaker light, so a low sun is not drawn weaker until it is nearly down.
  if (up > 42) l.color.setRGB(1, mix(0.89, 0.93, share(42, 68, up)), mix(0.71, 0.81, share(42, 68, up))); else l.color.setRGB(1, mix(mix(0.89, 0.63, t), 0.45, dusk), mix(mix(0.71, 0.29, t), 0.15, dusk));
  const fair = 1 - veil; l.sun = mix(1, k.sun, fading) * mix(mix(1.08, 1.5, t), 0.95, dusk);
  // A strong key over a weak, cool fill is what gives land its shape. Cloud lights from everywhere, so there the fill stays.
  l.ambient = mix(1, mix(0.94, 0.96, t), fair); a.clouds = mix(1, k.clouds, fading) * (1 - 0.55 * low);
  // Mist gathers in still, clear nights and burns off as the sun climbs; a breath of it comes back at the end of the day.
  const calm = share(16, 5, w.mph), early = w.hour < 12; a.mood.value.set(1, (early ? share(36, 10, up) : 0.35 * share(12, 3, up)) * calm * fair * (0.12 + 0.88 * mistiness(c.id)), low * fair);
  // Under cloud a low sun leaves less light, but the eye opens up to most of it.
  const g = (k.grey ?? 0.6) * mix(1, 0.72, low), [r, gr, b] = k.tan ? TAN : GREY; a.veil.value.set(g * r, g * gr, g * b, veil);
  a.look.value.set((k.blue ?? 0) * (1 - veil), low * (1 - veil), 1 - veil, k.thick * fading > 4 ? mix(30, 5, fading) : 30);
  a.thick.value = k.thick ** fading; a.haze.value.set(g * r * 0.94, g * gr * 0.94, g * b * 0.94, veil);
  const warm = low * (1 - veil); l.haze.setRGB(mix(mix(0.43, 0.70, warm), g * r, veil), mix(mix(0.51, 0.54, warm), g * gr, veil), mix(mix(0.64, 0.46, warm), g * b, veil));
  return before !== JSON.stringify([a.sun, a.look, a.veil, l.sun]);
}

/** Reads the photographed sky and lays the weather over it. The bake gives the horizon more rows, which is undone here. */
export const SKY_GLSL = /* glsl */`
uniform sampler2D uSky; uniform float uHeading; uniform vec3 uLift, uSun, uMood; uniform vec4 uLook, uVeil, uHaze;
float skyRow(float y) { float e = asin(clamp(y, 0.0, 1.0)) / 1.5707963; e = e < uLift.x ? e * uLift.y : 1.0 - (1.0 - e) * uLift.z; return clamp(sqrt(e), 0.002, 0.998); }
vec3 skyPhoto(float bearing, float y) { vec3 s = textureLod(uSky, vec2(bearing + uHeading, skyRow(y)), 0.0).rgb; s *= s; return min(s / max(1.0 - s, 0.004), 40.0); }
float skyHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float skyNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x), mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + 1.0), f.x), f.y); }
vec3 skyWeather(vec3 c, vec3 d) {
  float h = max(d.y, 0.0), m = max(dot(d, uSun), 0.0);
  c = mix(c, mix(vec3(0.07, 0.15, 0.34), vec3(0.56, 0.72, 0.92), exp(-h * 5.5)) + vec3(0.5, 0.44, 0.34) * pow(m, 14.0) * 0.5, uLook.x);
  // Deep overhead and away from the sun, as through a polarizing filter.
  c *= mix(vec3(1.0), vec3(0.56, 0.72, 0.90), uMood.x * smoothstep(0.02, 0.75, h) * (1.0 - 0.8 * m * m));
  // Gold round a low sun, violet and rose across from it, and clouds that catch the light.
  float round_ = dot(d, uSun) * 0.5 + 0.5, bright = smoothstep(0.35, 1.1, dot(c, vec3(0.33)));
  c = c * mix(vec3(1.0), mix(vec3(0.66, 0.72, 0.86), mix(vec3(1.10, 0.80, 0.78), vec3(1.45, 0.95, 0.60), round_ * round_), bright), uLook.y)
    + uLook.y * exp(-h * 5.0) * (vec3(1.0, 0.45, 0.14) * (0.14 + 0.95 * m * m * m) + vec3(0.26, 0.13, 0.15) * (1.0 - round_));
  if (uVeil.a > 0.0) {
    vec2 q = d.xz / (h + 0.16) * 1.7; float n = skyNoise(q + 40.0) * 0.55 + skyNoise(q * 2.3 + 71.0) * 0.28 + skyNoise(q * 5.1 + 13.0) * 0.17;
    c = mix(c, uVeil.rgb * (0.86 + 0.26 * h) * (1.0 + (n - 0.5) * 0.62 * smoothstep(0.02, 0.3, h)) * (1.0 + 0.35 * pow(m, 5.0)), uVeil.a);
  }
  return mix(c, uHaze.rgb, uHaze.a * exp(-h * uLook.w));
}`;
export const skyUniforms = (c: Place): Record<string, IUniform> => { const a = airOf(c); return { uHeading: a.turn, uLift: a.lift, uSun: v(a.sun), uLook: a.look, uMood: a.mood, uVeil: a.veil, uHaze: a.haze }; };
