import { describe, expect, it } from 'vitest';

import { YEAR } from '../core/time';
import type { Ally, Character, CharacterId, Location } from '../model';
import { testCharacter, testContext, town } from '../test-support';
import {
  alliesBreakOff,
  alliesDay,
  alliesOnDeath,
  buyAllies,
  fighterOf,
  hawkOf,
  hawkSpots,
  loyaltyOf,
} from './allies';
import { runRound, startCreatureFight } from './combat';

function someone(seed = 'allies') {
  const ctx = testContext(seed);
  const c = testCharacter(ctx);
  return { ctx, c };
}

function hound(now: number, extra: Partial<Ally> = {}): Ally {
  return {
    name: 'Grip',
    species: 'war-hound',
    since: now,
    how: 'bought',
    hp: 14,
    maxHp: 14,
    fights: 0,
    owed: 0,
    ...extra,
  };
}

function wild(ctx: ReturnType<typeof testContext>): Location {
  return [...ctx.world.locations.values()].find((l) => l.kind !== 'town' && !l.dungeon)!;
}

describe('allies', () => {
  it('are bought at the trading house by adventurers doing well, one of each kind', () => {
    let hounds = 0;
    let hawks = 0;
    for (let i = 0; i < 40; i++) {
      const { ctx, c } = someone(`buy-${i}`);
      const here = town(ctx);
      const market = ctx.world.markets.get(here.id)!;
      c.level = 4;
      c.gold = 2000;
      for (let visit = 0; visit < 250; visit++) buyAllies(ctx, market, c, here);
      expect(c.allies.filter((a) => a.species === 'war-hound').length).toBeLessThanOrEqual(1);
      expect(c.allies.filter((a) => a.species === 'hawk').length).toBeLessThanOrEqual(1);
      if (fighterOf(c)) hounds++;
      if (hawkOf(c)) hawks++;
      expect(ctx.events.filter((e) => e.type === 'ally.gain')).toHaveLength(c.allies.length);
    }
    expect(hounds).toBeGreaterThan(20);
    expect(hawks).toBeGreaterThan(10);
  });

  it('are not bought by the poor or the green', () => {
    const { ctx, c } = someone();
    const here = town(ctx);
    const market = ctx.world.markets.get(here.id)!;
    c.gold = 2000;
    c.level = 1;
    for (let visit = 0; visit < 200; visit++) buyAllies(ctx, market, c, here);
    c.level = 5;
    c.gold = 100;
    for (let visit = 0; visit < 200; visit++) buyAllies(ctx, market, c, here);
    expect(c.allies).toHaveLength(0);
  });

  it('eat, paid for in town, and are given up when a month and a half goes unpaid', () => {
    const { ctx, c } = someone();
    c.allies = [hound(ctx.world.time, { hp: 3 })];
    c.gold = 100;
    for (let day = 0; day < 10; day++) alliesDay(ctx, c);
    expect(c.gold).toBeLessThan(100);
    expect(c.allies[0]!.owed).toBeLessThan(1);
    // It mends meanwhile.
    expect(c.allies[0]!.hp).toBe(14);
    // Broke: a month and a half on, it is gone.
    c.gold = 0;
    for (let day = 0; day < 60; day++) alliesDay(ctx, c);
    expect(c.allies).toHaveLength(0);
    expect(ctx.events.at(-1)).toMatchObject({ type: 'ally.lost', data: { reason: 'unpaid' } });
  });

  it('die of old age after long service, and are mourned', () => {
    const { ctx, c } = someone('old');
    ctx.world.time = 20 * YEAR;
    c.allies = [hound(ctx.world.time - 9 * YEAR)];
    c.gold = 100_000;
    for (let day = 0; day < 3000 && c.allies.length > 0; day++) alliesDay(ctx, c);
    expect(c.allies).toHaveLength(0);
    expect(ctx.events.find((e) => e.type === 'ally.death')).toMatchObject({
      data: { killer: null },
    });
    expect(c.memories.some((m) => m.kind === 'loss')).toBe(true);
  });

  it('grow more loyal the longer they last', () => {
    const now = 10 * YEAR;
    expect(loyaltyOf(hound(now), now)).toBeCloseTo(0.3);
    expect(loyaltyOf(hound(now - 2 * YEAR, { fights: 6 }), now)).toBeCloseTo(0.9);
    expect(loyaltyOf(hound(now - 5 * YEAR, { fights: 20 }), now)).toBe(1);
  });

  it('go to a spouse at their owner’s death, or run off; a tamed beast goes back to the wild', () => {
    const { ctx, c } = someone();
    const spouse = testCharacter(ctx);
    c.spouseId = spouse.id;
    c.allies = [
      hound(ctx.world.time),
      { ...hound(ctx.world.time), name: 'Kestrel', species: 'hawk', hp: 5, maxHp: 5 },
    ];
    alliesOnDeath(ctx, c, false);
    expect(c.allies).toHaveLength(0);
    expect(spouse.allies.map((a) => [a.name, a.how])).toEqual([
      ['Grip', 'inherited'],
      ['Kestrel', 'inherited'],
    ]);

    const loner = testCharacter(ctx);
    loner.allies = [{ ...hound(ctx.world.time), name: 'Greyback', species: 'wolf', how: 'tamed' }];
    alliesOnDeath(ctx, loner, false);
    expect(ctx.events.at(-1)).toMatchObject({ type: 'ally.lost', data: { reason: 'ran-off' } });
  });

  it('fight at their owner’s side, and their kills are not their owner’s', () => {
    let houndKills = 0;
    let fell = 0;
    for (let i = 0; i < 30; i++) {
      const { ctx, c } = someone(`fight-${i}`);
      c.allies = [hound(ctx.world.time)];
      startCreatureFight(ctx, 'waylay', [c], wild(ctx), [{ species: 'wolf', count: 3 }], null);
      const encounter = [...ctx.world.encounters.values()][0]!;
      expect(encounter.sides[0].creatures.map((f) => f.ref.name)).toEqual(['Grip']);
      expect(ctx.events.find((e) => e.type === 'combat.start')).toMatchObject({
        data: { allies: [{ name: 'Grip', ownerId: c.id }] },
      });
      for (let round = 0; round < 60 && ctx.world.encounters.has(encounter.id); round++) {
        runRound(ctx, encounter);
      }
      const byHound = ctx.events.filter((e) => e.type === 'combat.kill' && e.data.ally).length;
      const own = ctx.events.filter((e) => e.type === 'combat.kill' && !e.data.ally).length;
      houndKills += byHound;
      expect(Object.values(c.kills).reduce((s, n) => s + n, 0)).toBe(own);
      if (ctx.events.some((e) => e.type === 'ally.death')) {
        fell++;
        expect(c.allies).toHaveLength(0);
      } else if (c.death === null && encounter.out[c.id] === undefined) {
        // It lived through it, and carries its wounds.
        expect(c.allies[0]!.fights).toBe(1);
      }
    }
    expect(houndKills).toBeGreaterThan(5);
    expect(fell).toBeLessThan(30);
  });

  it('break off when their owner is out of the fight', () => {
    const { ctx, c } = someone();
    c.allies = [hound(ctx.world.time)];
    startCreatureFight(ctx, 'waylay', [c], wild(ctx), [{ species: 'wolf', count: 1 }], null);
    const encounter = [...ctx.world.encounters.values()][0]!;
    encounter.out[c.id as CharacterId] = 'fled';
    alliesBreakOff(encounter);
    expect(encounter.sides[0].creatures[0]!.fighter.out).toBe('fled');
  });

  it('stay behind when badly hurt or left at the inn', () => {
    const { ctx, c } = someone();
    c.allies = [hound(ctx.world.time, { hp: 2 })];
    startCreatureFight(ctx, 'waylay', [c], wild(ctx), [{ species: 'wolf', count: 1 }], null);
    expect([...ctx.world.encounters.values()][0]!.sides[0].creatures).toHaveLength(0);
  });

  it('include hawks that spot danger ahead, the keener the more loyal', () => {
    const spotted = (fights: number, since: number) => {
      const { ctx, c } = someone('hawk');
      const party: Character[] = [c];
      c.allies = [
        { ...hound(ctx.world.time - since, { fights }), name: 'Kestrel', species: 'hawk' },
      ];
      let n = 0;
      for (let i = 0; i < 400; i++) {
        if (hawkSpots(ctx, ctx.rng.outlaws, party, town(ctx), 'ambush')) n++;
      }
      return n;
    };
    const green = spotted(0, 0);
    const old = spotted(20, 3 * YEAR);
    expect(green).toBeGreaterThan(20);
    expect(old).toBeGreaterThan(green * 2);
    expect(old).toBeLessThan(250);
  });
});
