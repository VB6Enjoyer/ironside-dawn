import { describe, expect, it } from 'vitest';

import { testCharacter, testContext } from '../test-support';
import { castDaily, chooseDailySpell, tendParty } from './daily-magic';
import { refreshMaxima, xpForLevel } from './progress';

/** A practiced caster of the given spells, rested. */
function caster(spells: string[], skill: 'arcana' | 'divine' | 'druidic' | 'low', seed = 'daily') {
  const ctx = testContext(seed);
  const c = testCharacter(ctx);
  c.skills[skill] = 60;
  c.spells = spells as typeof c.spells;
  c.mastery = Object.fromEntries(spells.map((s) => [s, { level: 50, castAt: ctx.world.time }]));
  c.level = 50;
  c.xp = xpForLevel(50);
  refreshMaxima(c);
  c.hp = c.maxHp;
  c.stamina = c.maxStamina;
  c.effects = [];
  return { ctx, c };
}

describe('magic in daily life (0.5.0, step 6)', () => {
  it('heals the worst hurt at hand, and leaves the whole alone', () => {
    const { ctx, c } = caster(['verdant-mending'], 'druidic');
    const friend = testCharacter(ctx);
    expect(chooseDailySpell(ctx, c, [friend], 'rest')).toBeNull();
    friend.hp = Math.round(friend.maxHp * 0.3);
    const choice = chooseDailySpell(ctx, c, [friend], 'rest');
    expect(choice).toMatchObject({ spell: 'verdant-mending', target: friend, party: false });
  });

  it('lays a party boon before a delve, worth more there than at rest', () => {
    const { ctx, c } = caster(['benediction'], 'divine');
    const party = [c, testCharacter(ctx), testCharacter(ctx)];
    const before = chooseDailySpell(ctx, c, party, 'delve');
    expect(before).toMatchObject({ spell: 'benediction', party: true });
    const rest = chooseDailySpell(ctx, c, party, 'rest');
    expect(rest === null || rest.value < before!.value).toBe(true);
    tendParty(ctx, party, 'delve', c.homeId);
    const blessed = party.filter((p) => p.effects.some((e) => e.kind === 'boon'));
    // Unless the casting went wrong, everyone carries it, and the caster pays for it.
    if (ctx.events.some((e) => e.type === 'magic.cast' && e.data.outcome !== 'failure')) {
      expect(blessed).toHaveLength(3);
      expect(c.effects.some((e) => e.kind === 'weary')).toBe(true);
    }
    // One boon each: once all carry it, nobody casts it again.
    if (blessed.length === 3) expect(chooseDailySpell(ctx, c, party, 'delve')).toBeNull();
  });

  it('eases the weary on the road', () => {
    const { ctx, c } = caster(['wild-vigor'], 'druidic');
    const party = [c, testCharacter(ctx)];
    c.stamina = Math.round(c.maxStamina / 2);
    party[1]!.stamina = 1;
    expect(chooseDailySpell(ctx, c, party, 'road')).toMatchObject({ spell: 'wild-vigor' });
  });

  it('never chooses a spell that could kill its caster', () => {
    const { ctx, c } = caster(['knot-of-breath'], 'low');
    c.stamina = 0;
    c.hp = 8;
    expect(chooseDailySpell(ctx, c, [], 'rest')).toBeNull();
  });

  it('turns a backfired boon into a bane', () => {
    let banes = 0;
    for (let i = 0; i < 200 && banes === 0; i++) {
      const { ctx, c } = caster(['barkskin'], 'druidic', `backfire-${i}`);
      c.mastery = { barkskin: { level: 0, castAt: ctx.world.time } };
      castDaily(ctx, c, { spell: 'barkskin', target: null, party: false, value: 1 }, [c], c.homeId);
      if (c.effects.some((e) => e.kind === 'bane' && (e.mods.defense ?? 0) < 0)) banes++;
    }
    expect(banes).toBe(1);
  });
});
