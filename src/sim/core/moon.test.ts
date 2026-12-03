import { describe, expect, it } from 'vitest';

import { isFullMoon, isNight, moonDay, moonPhase, nextDawn } from './moon';
import { DAY, HOUR, YEAR } from './time';

describe('the moon', () => {
  it('runs a 30-day cycle, twelve moons a year, the same for every year', () => {
    expect(moonDay(12 * HOUR)).toBe(1);
    expect(moonDay(29 * DAY + 12 * HOUR)).toBe(30);
    expect(moonDay(30 * DAY + 12 * HOUR)).toBe(1);
    const fullNights = Array.from({ length: 360 }, (_, d) => d * DAY + 22 * HOUR).filter(
      isFullMoon,
    );
    expect(fullNights).toHaveLength(36);
    expect(moonDay(YEAR + 12 * HOUR)).toBe(1);
  });

  it('is full for three nights, from dusk until dawn', () => {
    const night15 = 14 * DAY + 22 * HOUR;
    expect(isFullMoon(night15)).toBe(true);
    // Before dawn the next morning, it is still that night.
    expect(isFullMoon(16 * DAY + 5 * HOUR)).toBe(true);
    expect(isFullMoon(16 * DAY + 22 * HOUR)).toBe(false);
    expect(isFullMoon(12 * DAY + 22 * HOUR)).toBe(false);
    expect(moonPhase(night15)).toBe('full');
    expect(moonPhase(12 * HOUR)).toBe('new');
    expect(moonPhase(7 * DAY + 12 * HOUR)).toBe('first quarter');
  });

  it('tells night from day and the coming dawn', () => {
    expect(isNight(22 * HOUR)).toBe(true);
    expect(isNight(5 * HOUR)).toBe(true);
    expect(isNight(12 * HOUR)).toBe(false);
    expect(nextDawn(22 * HOUR)).toBe(DAY + 6 * HOUR);
    expect(nextDawn(3 * HOUR)).toBe(6 * HOUR);
  });
});
