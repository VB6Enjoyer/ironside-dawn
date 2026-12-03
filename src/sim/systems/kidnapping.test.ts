import { describe, expect, it } from 'vitest';

import { DAY } from '../core/time';
import type { Character, Encounter } from '../model';
import { testCharacter, testContext, town } from '../test-support';
import { turnOutlaw } from './outlaws';
import { fitToKidnap, kidnap, kidnapDay, rescueAfterHunt } from './kidnapping';

function setting(seed = 'kidnap') {
  const ctx = testContext(seed);
  const here = town(ctx);
  const hideout = [...ctx.world.locations.values()].find((l) => l.kind === 'wilderness')!;
  const outlaw = testCharacter(ctx);
  turnOutlaw(ctx, outlaw, 'ambition');
  outlaw.traits = { ...outlaw.traits, compassion: 0.1, greed: 0.9 };
  return { ctx, here, hideout, outlaw };
}

const days = (ctx: ReturnType<typeof testContext>, n: number) => {
  for (let i = 0; i < n; i++) {
    ctx.world.time += DAY;
    kidnapDay(ctx);
  }
};

describe('kidnapping', () => {
  it('is for the greedy and hard-hearted, one captive at a time', () => {
    const { ctx, here, hideout, outlaw } = setting();
    expect(fitToKidnap(ctx.world, outlaw)).toBe(true);
    kidnap(ctx, outlaw, null, here.id, hideout, 'road');
    expect(fitToKidnap(ctx.world, outlaw)).toBe(false);
    const kind = testCharacter(ctx);
    turnOutlaw(ctx, kind, 'want');
    kind.traits = { ...kind.traits, compassion: 0.8, greed: 0.9 };
    expect(fitToKidnap(ctx.world, kind)).toBe(false);
  });

  it('holds one of the nameless at a hideout, the kidnapper keeping watch, until the town pays', () => {
    const { ctx, here, hideout, outlaw } = setting();
    ctx.world.markets.get(here.id)!.house.gold = 100_000;
    kidnap(ctx, outlaw, null, here.id, hideout, 'house');
    const [k] = ctx.world.kidnappings;
    expect(k).toMatchObject({ kidnapperId: outlaw.id, victimId: null, hideoutId: hideout.id });
    expect(outlaw.locationId).toBe(hideout.id);
    expect(outlaw.activity).toMatchObject({ kind: 'pastime', pastime: 'lurk' });
    expect(outlaw.crimes.at(-1)?.kind).toBe('kidnapping');
    const before = outlaw.gold;
    days(ctx, 13);
    expect(ctx.world.kidnappings).toHaveLength(0);
    expect(outlaw.gold).toBe(before + k!.ransom);
    expect(ctx.events.some((e) => e.type === 'kidnap.ransom')).toBe(true);
  });

  it('lets an unransomed captive go broken by it, or kills them', () => {
    let broken = 0;
    for (let i = 0; i < 20; i++) {
      const { ctx, here, hideout, outlaw } = setting(`unpaid-${i}`);
      outlaw.traits = { ...outlaw.traits, compassion: 0.3 };
      const victim = testCharacter(ctx);
      kidnap(ctx, outlaw, victim, here.id, hideout, 'fight');
      expect(victim.activity.kind).toBe('held');
      days(ctx, 15);
      if (victim.death) {
        expect(victim.death.cause).toMatchObject({ kind: 'character', murder: true });
        continue;
      }
      if (ctx.events.some((e) => e.type === 'kidnap.escape')) continue;
      broken++;
      expect(victim.activity.kind).toBe('idle');
      expect(victim.effects.some((e) => e.kind === 'broken')).toBe(true);
      expect(victim.hp).toBeLessThanOrEqual(Math.round(victim.maxHp * 0.25));
    }
    expect(broken).toBeGreaterThan(8);
  });

  it('frees the captive when the kidnapper is killed, credited to the killer', () => {
    const { ctx, here, hideout, outlaw } = setting();
    const victim = testCharacter(ctx);
    const hunter = testCharacter(ctx);
    kidnap(ctx, outlaw, victim, here.id, hideout, 'fight');
    outlaw.death = {
      at: ctx.world.time,
      locationId: hideout.id,
      cause: { kind: 'character', characterId: hunter.id },
    };
    days(ctx, 1);
    expect(victim.activity.kind).toBe('idle');
    expect(ctx.events.at(-1)).toMatchObject({
      type: 'kidnap.rescue',
      data: { rescuerId: hunter.id },
    });
  });

  it('raises the bounty on a kidnapper who flees a rescue', () => {
    const { ctx, here, hideout, outlaw } = setting();
    const hunter: Character = testCharacter(ctx);
    kidnap(ctx, outlaw, null, here.id, hideout, 'road');
    const before = ctx.world.bounties.get(outlaw.id)?.amount ?? 0;
    const encounter = {
      kind: 'hunt',
      sides: [
        { characters: [hunter.id], creatures: [] },
        { characters: [outlaw.id], creatures: [] },
      ],
      out: { [outlaw.id]: 'fled' },
    } as unknown as Encounter;
    rescueAfterHunt(ctx, encounter, 0);
    expect(ctx.world.kidnappings).toHaveLength(0);
    expect(ctx.world.bounties.get(outlaw.id)!.amount).toBeGreaterThan(before);
    expect(ctx.events.at(-1)).toMatchObject({ type: 'kidnap.rescue' });
  });
});
