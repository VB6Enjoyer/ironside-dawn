import { DAY, HOUR } from './time';

/**
 * The moon (0.4.1, ROADMAP.md "Body and Soul", step 3): one 30-day cycle for
 * the whole world, three moons a season and twelve a year, new on the first
 * day of each and full on the nights of the 14th, 15th and 16th. A night
 * belongs to the day it begins on: from dusk until dawn.
 */

export const MOON_DAYS = 30;
/** The days of the cycle, 1-based, whose nights are a full moon. */
const FULL_FROM = 14;
const FULL_TO = 16;
/** Night runs from dusk to dawn. */
export const DUSK = 20 * HOUR;
export const DAWN = 6 * HOUR;

export type MoonPhase =
  | 'new'
  | 'waxing crescent'
  | 'first quarter'
  | 'waxing gibbous'
  | 'full'
  | 'waning gibbous'
  | 'last quarter'
  | 'waning crescent';

/** The day of the moon's cycle, 1 to 30, for the night that `time` falls in. */
export function moonDay(time: number): number {
  // Before dawn, it is still the night of the day before.
  const nightOf = Math.floor((time - DAWN) / DAY);
  return (((nightOf % MOON_DAYS) + MOON_DAYS) % MOON_DAYS) + 1;
}

/** Whether `time` is night: dusk to dawn. */
export function isNight(time: number): boolean {
  const t = time % DAY;
  return t >= DUSK || t < DAWN;
}

/** Whether the night `time` falls in (or the coming night, by day) is lit by a full moon. */
export function isFullMoon(time: number): boolean {
  const day = moonDay(time);
  return day >= FULL_FROM && day <= FULL_TO;
}

/** The moon's phase for the night `time` falls in. */
export function moonPhase(time: number): MoonPhase {
  const day = moonDay(time);
  if (day >= FULL_FROM && day <= FULL_TO) return 'full';
  if (day <= 1 || day >= 30) return 'new';
  if (day < 7) return 'waxing crescent';
  if (day < 9) return 'first quarter';
  if (day < FULL_FROM) return 'waxing gibbous';
  if (day < 22) return 'waning gibbous';
  if (day < 24) return 'last quarter';
  return 'waning crescent';
}

/** The next dawn strictly after `time`. */
export function nextDawn(time: number): number {
  const today = Math.floor(time / DAY) * DAY + DAWN;
  return today > time ? today : today + DAY;
}
