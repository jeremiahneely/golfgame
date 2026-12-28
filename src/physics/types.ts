import type { Blight } from '../course/blight';

/**
 * Units are SI. Axes follow three.js: +x is right of the target line,
 * +y is up, and the hole plays toward -z.
 */
export interface V3 { x: number; y: number; z: number }

export type SurfaceId = 'tee' | 'green' | 'fringe' | 'fairway' | 'rough' | 'sand' | 'straw' | 'native' | 'prairie' | 'waste' | 'rock' | 'path' | 'carpet' | 'roof' | 'water';

export interface TreeCollider {
  x: number; z: number; base: number;
  trunkRadius: number;
  canopyBottom: number; canopyTop: number; canopyRadius: number;
  /** Where the trunk stops being one stem that a ball could hit, if short of the top, and how far the crown stands off the trunk. */
  trunkTop?: number; leanX?: number; leanZ?: number;
}

export interface Built {
  near(x: number, z: number): boolean;
  floor(x: number, z: number, y: number): { y: number; kind: 'roof' | 'path' | 'rough' } | null;
  ceiling(x: number, z: number, y: number): number;
  push(x: number, z: number, y: number, r: number, out: { x: number; z: number; depth: number; bounce?: number }): boolean;
}

/** What the ball simulation needs to know about the world. */
export interface World {
  height(x: number, z: number): number;
  /** Writes dh/dx to out.x and dh/dz to out.z. */
  gradient(x: number, z: number, out: V3): void;
  surface(x: number, z: number): SurfaceId;
  waterLevel(x: number, z: number): number;
  /** `bare` is a cup with no flagstick. */
  pin: { x: number; z: number; bare?: boolean };
  treesNear(x: number, z: number): readonly TreeCollider[];
  outOfBounds(x: number, z: number): boolean;
  /** Out of bounds where a ball is let run on until it stops. */
  loose?(x: number, z: number): boolean;
  /** True where the turf is a links, firm enough for the ball to run on. */
  links?: boolean;
  /** Stretches of a links that are ordinary turf all the same, on a course made up of holes from both. */
  parkland?(x: number, z: number): boolean;
  /** Depth of tall grass in metres, where the course has any. */
  tall?(x: number, z: number): number;
  /** What ails the short grass at a spot, for a day in poor condition. */
  blight?: { at(x: number, z: number, out: Blight): Blight; tilt(x: number, z: number, out: { x: number; z: number }): void };
  /** Buildings, bridges and tunnels, where the course has any. */
  /** Ruts that a rolling ball feels. */
  wear?: { tilt(x: number, z: number, out: { x: number; z: number }): void };
  structures?: Built;
}

export interface Conditions {
  /** Direction the wind blows toward, m/s as felt on the tee. */
  windX: number;
  windZ: number;
  /** Air density, kg/m³. */
  airDensity: number;
  /** Stimpmeter reading in feet. */
  stimp: number;
  /** 0 is soft and receptive, 1 is tournament firm. */
  firmness: number;
  /** How wet the ground is, and how far it lies under snow, 0 to 1. Dry and bare when left out. */
  wet?: number; snow?: number;
  /** True where the course is in poor condition: patchy, lumpy greens and turf that throws a ball about. */
  poor?: boolean;
  /** The Open championships grow dense, grabby rough and native grass. */
  deepRough?: boolean;
}

export const G = 9.81;
export const BALL_RADIUS = 0.021335;
export const BALL_MASS = 0.04593;
export const HOLE_RADIUS = 0.054;
export const HOLE_DEPTH = 0.105;
export const PIN_RADIUS = 0.0095;
export const PIN_HEIGHT = 2.13;
export const YARD = 0.9144;
export const FOOT = 0.3048;
export const MPH = 0.44704;

/** Standard atmosphere, adjusted for a given air temperature. */
export function airDensity(elevation: number, celsius: number): number {
  const pressure = 101325 * Math.pow(1 - 2.25577e-5 * elevation, 5.25588);
  return pressure / (287.05 * (celsius + 273.15));
}

/** Small seeded generator, so any shot can be replayed exactly. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}
