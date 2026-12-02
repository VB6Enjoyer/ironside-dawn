import type { LocalWeatherId } from '../content';
import { isFullMoon, isNight, moonPhase, type MoonPhase } from '../sim';

/**
 * The sky in words (0.4.1): the moon by the date, and the weather lying over
 * one place.
 */

const MOON_GLYPHS: Record<MoonPhase, string> = {
  new: '🌑',
  'waxing crescent': '🌒',
  'first quarter': '🌓',
  'waxing gibbous': '🌔',
  full: '🌕',
  'waning gibbous': '🌖',
  'last quarter': '🌗',
  'waning crescent': '🌘',
};

/** The moon at a moment: its glyph and phase, and whether a full moon is up tonight. */
export function moonAt(time: number): {
  readonly glyph: string;
  readonly phase: MoonPhase;
  /** A full moon in the sky now: only by night. */
  readonly fullTonight: boolean;
} {
  const phase = moonPhase(time);
  return { glyph: MOON_GLYPHS[phase], phase, fullTonight: isFullMoon(time) && isNight(time) };
}

/** "fog lies over it": local weather, said of a place. */
export const LOCAL_WEATHER_PHRASES: Record<LocalWeatherId, string> = {
  storm: 'a storm rages over it',
  downpour: 'a downpour drenches it',
  fog: 'fog lies over it',
  calm: 'the skies are calm above it',
  gloom: 'an unnatural gloom hangs over it',
};

/** Short names, for the map's legend: "fog", "the dread's gloom". */
export const LOCAL_WEATHER_NAMES: Record<LocalWeatherId, string> = {
  storm: 'a passing storm',
  downpour: 'a downpour',
  fog: 'fog',
  calm: 'a calm in foul weather',
  gloom: "the dread's gloom",
};
