import { describe, expect, it } from 'vitest';

import type { CharacterId, DeathCause, Location } from '../model';
import { testCharacter, testContext, town } from '../test-support';
import {
  feedLich,
  freeLair,
  ghostOf,
  GHOST_SOULS,
  hordeGrowth,
  isHaunted,
  soulOnDeath,
  soulsDay,
} from './souls';

const wilds = (ctx: ReturnType<typeof testContext>): Location =>
  [...ctx.world.locations.values()].find((l) => l.kind === 'wilderness')!;
const dungeonOf = (ctx: ReturnType<typeof testContext>): Location =>
  [...ctx.world.locations.values()].find((l) => l.dungeon)!;

const murderBy = (id: CharacterId): DeathCause => ({
  kind: 'character',
  characterId: id,
  murder: true,
});
const wolf: DeathCause = {
  kind: 'creature',
  creature: { species: 'wolf', affix: null, ordinal: 0 },
};

describe('souls', () => {
  it('linger where the murdered fell, by name, until their killer is dead', () => {
    const ctx = testContext('murder');
    const victim = testCharacter(ctx);
    const killer = testCharacter(ctx);
    const place = wilds(ctx);
    soulOnDeath(ctx, victim, murderBy(killer.id), place);
    expect(place.souls).toBe(1);
    expect(ctx.world.namedSouls).toEqual([
      expect.objectContaining({ characterId: victim.id, killerId: killer.id }),
    ]);
    expect(ctx.events.at(-1)!.type).toBe('soul.linger');
    // Still haunting while the killer lives.
    soulsDay(ctx);
    expect(place.souls).toBe(1);
    killer.death = { at: ctx.world.time, locationId: place.id, cause: wolf };
    soulsDay(ctx);
    expect(place.souls).toBe(0);
    expect(ctx.world.namedSouls).toEqual([]);
    expect(ctx.events.at(-1)).toMatchObject({ type: 'soul.rest', data: { by: 'justice' } });
  });

  it('pass on for those who die in town, unless murdered', () => {
    const ctx = testContext('town');
    const here = town(ctx);
    soulOnDeath(ctx, testCharacter(ctx), wolf, here);
    soulOnDeath(ctx, testCharacter(ctx), { kind: 'age', age: 80 }, here);
    expect(here.souls).toBe(0);
    const killer = testCharacter(ctx);
    soulOnDeath(ctx, testCharacter(ctx), murderBy(killer.id), here);
    expect(here.souls).toBe(1);
  });

  it('linger about half the time for those who die in the wilds, less for the devout', () => {
    const lingering = (faith: number) => {
      const ctx = testContext(`faith-${faith}`);
      const place = wilds(ctx);
      for (let i = 0; i < 300; i++) {
        const c = testCharacter(ctx);
        c.faith = faith;
        soulOnDeath(ctx, c, wolf, place);
      }
      return place.souls;
    };
    const devout = lingering(1);
    const doubter = lingering(0.5);
    const faithless = lingering(0);
    expect(doubter).toBeGreaterThan(110);
    expect(doubter).toBeLessThan(190);
    expect(devout).toBeLessThan(doubter);
    expect(faithless).toBeGreaterThan(doubter);
  });

  it('raise the restless dead where enough gather, by the land’s tales', () => {
    const ctx = testContext('ghosts');
    const place = wilds(ctx);
    place.souls = GHOST_SOULS * 2;
    place.haunted = true;
    for (let day = 0; day < 60; day++) soulsDay(ctx);
    const ghost = ghostOf(place);
    expect(place.roaming[ghost] ?? 0).toBeGreaterThan(0);
    expect(ghostOf({ ...place, culture: 'japonic' })).toBe('yurei');
    expect(ghostOf({ ...place, culture: 'norse' })).toBe('draugr');
  });

  it('keep a place haunted once its dead have risen, until every soul is laid', () => {
    const ctx = testContext('linger');
    const place = wilds(ctx);
    const killer = testCharacter(ctx);
    for (let i = 0; i < GHOST_SOULS; i++) {
      soulOnDeath(ctx, testCharacter(ctx), murderBy(killer.id), place);
    }
    expect(isHaunted(place)).toBe(true);
    expect(ctx.events.some((e) => e.type === 'soul.haunt')).toBe(true);
    // Laid down to a few, it stays haunted; laid to the last, it is quiet.
    place.souls = 2;
    expect(isHaunted(place)).toBe(true);
    freeLair(ctx, place);
    expect(isHaunted(place)).toBe(false);
  });

  it('raise a haunted dungeon’s dead within it, among its chambers', () => {
    const ctx = testContext('deep');
    const lair = dungeonOf(ctx);
    lair.souls = GHOST_SOULS;
    lair.haunted = true;
    for (let day = 0; day < 60; day++) soulsDay(ctx);
    const ghost = ghostOf(lair);
    expect(lair.dungeon!.population[ghost] ?? 0).toBeGreaterThan(0);
    expect(lair.roaming[ghost] ?? 0).toBe(0);
  });

  it('fade from a sacked town as its dead are buried', () => {
    const ctx = testContext('sack');
    const here = town(ctx);
    here.souls = 100;
    for (let day = 0; day < 120; day++) soulsDay(ctx);
    expect(here.souls).toBe(0);
  });

  it('feed a lich, which grows stronger up to a cap, and are freed when it falls', () => {
    const ctx = testContext('lich');
    const lair = dungeonOf(ctx);
    const lich = testCharacter(ctx);
    Object.assign(lich, { species: 'lich', calling: 'dread' });
    lich.level = 20;
    lair.dungeon!.masterId = lich.id;
    expect(feedLich(ctx, lich, 85, lair)).toBe(true);
    expect(lich.level).toBe(22);
    expect(ctx.events.at(-1)).toMatchObject({ type: 'dread.feed', data: { level: 22 } });
    expect(hordeGrowth(ctx.world, lair.dungeon!)).toBeCloseTo(1.06);
    feedLich(ctx, lich, 10_000, lair);
    expect(lich.level).toBe(30);
    // Its horde's victims feed it rather than linger.
    soulOnDeath(ctx, testCharacter(ctx), wolf, lair);
    expect(lair.souls).toBe(0);
    // Others of the dread take no souls.
    const revenant = testCharacter(ctx);
    Object.assign(revenant, { species: 'revenant', calling: 'dread' });
    expect(feedLich(ctx, revenant, 100, lair)).toBe(false);
    lair.souls = 9;
    freeLair(ctx, lair);
    expect(lair.souls).toBe(0);
    expect(ctx.events.at(-1)).toMatchObject({ type: 'soul.rest', data: { by: 'freed', count: 9 } });
  });
});
