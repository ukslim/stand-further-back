/** Everything the page claims comes out of these few functions. Lengths in metres, lenses in mm. */

export const SENSOR_W = 36;
export const SENSOR_H = 24;

/** Mean angular diameter of the moon, in radians (3,474.8 km wide at 384,400 km). */
export const MOON_ANGLE = 2 * Math.atan(3474.8 / 2 / 384400);
/** Stand this many times an object's height away and the moon looks exactly as tall as it. */
export const MOON_RATIO = 1 / (2 * Math.tan(MOON_ANGLE / 2));

/** Vertical field of view (radians) for a lens on a full-frame camera, cropped to a given aspect. */
export function fovV(f: number, aspect: number): number {
  const h = aspect >= 1.5 ? SENSOR_W / aspect : aspect >= 1 ? SENSOR_H : SENSOR_H / aspect;
  return 2 * Math.atan(h / 2 / f);
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const logLerp = (a: number, b: number, t: number) => Math.exp(lerp(Math.log(a), Math.log(b), t));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function fmtDist(m: number): string {
  if (m < 10) return `${m.toFixed(1)} m`;
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 9950 ? 2 : 1)} km`;
}
export const fmtLens = (f: number) => `${Math.round(f)} mm`;
export const fmtTimes = (r: number) => (r >= 9.95 ? r.toFixed(0) : r.toFixed(r < 1 ? 2 : 1)) + '×';
