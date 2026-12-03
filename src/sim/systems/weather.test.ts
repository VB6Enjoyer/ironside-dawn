import { describe, expect, it } from 'vitest';

import { createRng } from '../core/rng';
import { HOUR } from '../core/time';
import type { CharacterId, FighterState, Location, RegionId } from '../model';
import { testCharacter, testContext, town } from '../test-support';
import { hawkSpots } from './allies';
import { fightRound } from './combat-core';
import {
  harvestFactor,
  localWeatherAt,
  setLocalWeather,
  stormAt,
  travelFactor,
  weatherDay,
} from './weather';

/** Puts a place in a region of its own, with the given weather. */
function inRegion(ctx: ReturnType<typeof testContext>, place: Location, weather: 'fair' | 'storm') {
  const id = 'r-test' as RegionId;
  ctx.world.regions.set(id, {
    id,
    name: 'Testmoor',
    biome: 'plains',
    culture: null,
    x: 0,
    y: 0,
    weather,
    weatherSince: 0,
  });
  Object.assign(place, { regionId: id });
}

describe('local weather', () => {
  it('slows the road for a while, and passes', () => {
    const ctx = testContext('local');
    const here = town(ctx);
    expect(travelFactor(ctx.world, here)).toBe(1);
    setLocalWeather(ctx, here, 'storm', 6 * HOUR, 'squall');
    expect(ctx.events.at(-1)).toMatchObject({ type: 'weather.local', data: { weather: 'storm' } });
    expect(travelFactor(ctx.world, here)).toBe(1.35);
    expect(stormAt(ctx.world, here)).toBe(true);
    ctx.world.time += 7 * HOUR;
    expect(localWeatherAt(ctx.world, here)).toBeNull();
    expect(travelFactor(ctx.world, here)).toBe(1);
  });

  it('clears the region’s storm where a calm lies', () => {
    const ctx = testContext('calm');
    const here = town(ctx);
    inRegion(ctx, here, 'storm');
    expect(stormAt(ctx.world, here)).toBe(true);
    expect(travelFactor(ctx.world, here)).toBe(1.35);
    setLocalWeather(ctx, here, 'calm', 6 * HOUR, 'squall');
    expect(stormAt(ctx.world, here)).toBe(false);
    expect(travelFactor(ctx.world, here)).toBe(1);
    expect(harvestFactor(ctx.world, here)).toBeGreaterThan(0);
  });

  it('lies as gloom over a lair while its master lives there', () => {
    const ctx = testContext('gloom');
    const lair = [...ctx.world.locations.values()].find((l) => l.dungeon)!;
    lair.dungeon!.masterId = 'c-dread' as CharacterId;
    weatherDay(ctx);
    expect(localWeatherAt(ctx.world, lair)).toBe('gloom');
    lair.dungeon!.masterId = null;
    weatherDay(ctx);
    expect(localWeatherAt(ctx.world, lair)).toBeNull();
  });

  it('hides travelers from a hawk in fog', () => {
    const ctx = testContext('fog');
    const c = testCharacter(ctx);
    const here = town(ctx);
    c.allies = [
      {
        name: 'Kestrel',
        species: 'hawk',
        since: 0,
        how: 'bought',
        hp: 5,
        maxHp: 5,
        fights: 40,
        owed: 0,
      },
    ];
    setLocalWeather(ctx, here, 'fog', 6 * HOUR, 'squall');
    for (let i = 0; i < 100; i++) {
      expect(hawkSpots(ctx, ctx.rng.outlaws, [c], here, 'ambush')).toBe(false);
    }
  });

  it('covers an escape in fog', () => {
    const escapes = (cover: number) => {
      const rng = createRng('cover');
      let fled = 0;
      for (let i = 0; i < 400; i++) {
        const runner: FighterState = {
          side: 0,
          attack: 0,
          damage: '1d2',
          damageBonus: 0,
          defense: 10,
          agility: 0,
          fleeBelow: 1,
          hp: 5,
          maxHp: 10,
          stamina: null,
          ward: 0,
          out: null,
        };
        const chaser: FighterState = { ...runner, side: 1, fleeBelow: 0, hp: 100, maxHp: 100 };
        fightRound(rng, [runner, chaser], { cover });
        if (runner.out === 'fled') fled++;
      }
      return fled;
    };
    expect(escapes(3)).toBeGreaterThan(escapes(0) + 30);
  });
});
