import { describe, expect, it } from 'vitest';

import { DAY, HOUR } from '../core/time';
import { testCharacter, testContext, town } from '../test-support';
import { adventurerFighter } from './condition';
import { afflict, beastKilled, inForm, lycanthropyDay, moonRise, seekCure } from './lycanthropy';
import type { Encounter } from '../model';

function someone(seed = 'moon') {
  const ctx = testContext(seed);
  const c = testCharacter(ctx);
  return { ctx, c };
}

/** The night of the 15th day of the first moon. */
const FULL_MOON = 14 * DAY + 21 * HOUR;

describe('lycanthropy', () => {
  it('turns the afflicted under the full moon, until dawn, into a werewolf’s shape', () => {
    const { ctx, c } = someone();
    afflict(ctx, c, c.homeId);
    expect(ctx.events.at(-1)!.type).toBe('beast.afflicted');
    ctx.world.time = FULL_MOON;
    moonRise(ctx);
    expect(c.lycanthropy!.moons).toBe(1);
    expect(ctx.events.find((e) => e.type === 'beast.turn')).toMatchObject({
      data: { restrained: false, first: true },
    });
    expect(inForm(c, ctx.world.time)).toBe(true);
    const fighter = adventurerFighter(
      c,
      ctx.world.time,
      { quickened: {}, wards: {} } as unknown as Encounter,
      1,
      1,
    );
    expect(fighter.stamina).toBeNull();
    expect(fighter.damage).toBe('1d8+1');
    // Dawn: themselves again.
    ctx.world.time = 15 * DAY + 7 * HOUR;
    expect(inForm(c, ctx.world.time)).toBe(false);
    lycanthropyDay(ctx, c);
    expect(c.form).toBeNull();
  });

  it('leaves the compassionate and faithful, once they know, locking themselves away', () => {
    let locked = 0;
    for (let i = 0; i < 40; i++) {
      const { ctx, c } = someone(`kind-${i}`);
      c.traits = { ...c.traits, compassion: 0.95 };
      c.faith = 0.9;
      afflict(ctx, c, c.homeId);
      c.lycanthropy!.moons = 1;
      ctx.world.time = FULL_MOON;
      moonRise(ctx);
      if (!c.form) locked++;
    }
    expect(locked).toBeGreaterThan(20);
  });

  it('makes a killing the beast’s: suspicion first, then a bounty, never a murder', () => {
    const { ctx, c } = someone();
    afflict(ctx, c, c.homeId);
    const here = town(ctx);
    for (let i = 0; i < 2; i++) {
      const victim = testCharacter(ctx);
      beastKilled(ctx, c, victim, here.id, { witnesses: 50, familiarity: 1 });
    }
    expect(c.lycanthropy!.kills).toBe(2);
    expect(c.crimes).toHaveLength(0);
    expect(c.outlaw).toBeNull();
    expect(c.lycanthropy!.hunted).toBe(true);
    expect(ctx.world.bounties.get(c.id)?.amount).toBeGreaterThan(0);
    expect(ctx.events.filter((e) => e.type === 'beast.suspected')).toHaveLength(2);
  });

  it('can be cured by a priest, while the curse is young, likelier for the faithful', () => {
    let early = 0;
    let late = 0;
    for (let i = 0; i < 60; i++) {
      for (const age of [10 * DAY, 400 * DAY]) {
        const { ctx, c } = someone(`cure-${i}`);
        const here = town(ctx);
        c.gold = 1000;
        c.faith = 1;
        ctx.world.time = 500 * DAY;
        afflict(ctx, c, here.id);
        c.lycanthropy = { ...c.lycanthropy!, since: ctx.world.time - age, moons: 1 };
        seekCure(ctx, c, here.id);
        if (c.lycanthropy === null) {
          if (age < 100 * DAY) early++;
          else late++;
        }
      }
    }
    expect(early).toBeGreaterThan(30);
    expect(late).toBe(0);
  });

  it('is not sought to be cured before they know', () => {
    const { ctx, c } = someone();
    const here = town(ctx);
    c.gold = 1000;
    afflict(ctx, c, here.id);
    for (let i = 0; i < 50; i++) seekCure(ctx, c, here.id);
    expect(c.lycanthropy).not.toBeNull();
    expect(c.gold).toBe(1000);
  });
});
