import { describe, expect, it } from 'vitest';

import { spellDef } from '../../content';
import { testCharacter, testContext } from '../test-support';
import { dizziness } from './effects';
import {
  cast,
  castable,
  costsFor,
  DIVINE_FAITH,
  DIVINE_SPIRIT,
  learnSpells,
  mayHold,
  spellDamage,
  successChance,
} from './magic';
import type { Combatant } from '../model';
import { studyKind } from './mastery';
import { refreshMaxima, xpForLevel } from './progress';

/** A practiced caster, high enough level that test casts can't level them up. */
function mage(seed = 'magic') {
  const ctx = testContext(seed);
  const c = testCharacter(ctx);
  c.skills.arcana = 30;
  c.spells = ['ember-bolt', 'mend-flesh'];
  c.mastery = {
    'ember-bolt': { level: 30, castAt: ctx.world.time },
    'mend-flesh': { level: 30, castAt: ctx.world.time },
  };
  c.level = 50;
  c.xp = xpForLevel(50);
  refreshMaxima(c);
  const rested = () => {
    c.effects = [];
    c.hp = c.maxHp;
    c.stamina = c.maxStamina;
  };
  rested();
  return { ctx, c, rested };
}

describe('casting', () => {
  it('produces every outcome, mostly successes for a practiced caster', () => {
    const { ctx, c, rested } = mage();
    const outcomes = new Map<string, number>();
    for (let i = 0; i < 2000; i++) {
      rested();
      const { outcome } = cast(ctx, c, 'mend-flesh', c.homeId, null);
      outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
    }
    expect([...outcomes.keys()].sort()).toEqual(['backlash', 'failure', 'partial', 'success']);
    expect(outcomes.get('success')!).toBeGreaterThan(1000);
  });

  it('backlashes more often while dizzy', () => {
    const backlashRate = (dizzy: boolean) => {
      const { ctx, c, rested } = mage(`dizzy-${dizzy}`);
      let backlashes = 0;
      for (let i = 0; i < 2000; i++) {
        rested();
        if (dizzy) c.effects = [dizziness(ctx.world.time, 1)];
        if (cast(ctx, c, 'ember-bolt', c.homeId, null).outcome === 'backlash') backlashes++;
      }
      return backlashes / 2000;
    };
    expect(backlashRate(true)).toBeGreaterThan(backlashRate(false) * 2);
  });

  it('always costs something, and a backlash costs double plus a burn', () => {
    const { ctx, c, rested } = mage();
    for (let i = 0; i < 300; i++) {
      rested();
      // Casting practices arcana, which lowers later costs, so check each cast's own.
      const costs = costsFor(c, spellDef('mend-flesh'));
      const before = c.hp;
      const { outcome, amount } = cast(ctx, c, 'mend-flesh', c.homeId, null);
      const event = ctx.events.at(-1)!;
      if (event.type !== 'magic.cast' && event.type !== 'magic.backlash') {
        throw new Error('expected a cast event');
      }
      const health = event.data.paid.health;
      if (outcome === 'backlash') expect(health).toBeGreaterThan(costs.health * 2);
      else expect(health).toBe(costs.health);
      expect(c.hp).toBe(before - health);
      if (outcome === 'failure' || outcome === 'backlash') expect(amount).toBe(0);
    }
  });

  it('shrinks costs with mastery', () => {
    const { c } = mage();
    c.skills.arcana = 0;
    const novice = costsFor(c, spellDef('ward-of-ash')).stamina;
    c.skills.arcana = 90;
    const master = costsFor(c, spellDef('ward-of-ash')).stamina;
    expect(master).toBeLessThan(novice);
  });

  it('can kill a caster with nothing left to give', () => {
    const ctx = testContext('fatal');
    const c = testCharacter(ctx);
    c.skills.arcana = 30;
    c.spells = ['mend-flesh'];
    let died = false;
    for (let i = 0; i < 200 && !died; i++) {
      c.hp = 3;
      c.effects = [];
      died = cast(ctx, c, 'mend-flesh', c.homeId, null).fatal;
    }
    expect(died).toBe(true);
    expect(c.death?.cause).toEqual({ kind: 'magic', spell: 'mend-flesh' });
  });

  it('gives better odds to the more skilled', () => {
    const { ctx, c } = mage();
    c.skills.arcana = 0;
    const novice = successChance(c, spellDef('quickening'), ctx.world.time);
    c.skills.arcana = 80;
    expect(successChance(c, spellDef('quickening'), ctx.world.time)).toBeGreaterThan(novice);
  });
});

describe('learnSpells', () => {
  it('teaches every spell the arcana allows, once', () => {
    const ctx = testContext();
    const c = testCharacter(ctx);
    c.spells = [];
    c.skills.arcana = 36;
    learnSpells(ctx, c, c.homeId);
    learnSpells(ctx, c, c.homeId);
    expect(c.spells).toEqual(['ember-bolt', 'mend-flesh', 'quickening']);
    expect(ctx.events.filter((e) => e.type === 'magic.learn')).toHaveLength(3);
  });
});

describe('the five kinds (0.5.0)', () => {
  it('cast each spell with its own kind’s skill', () => {
    const { ctx, c } = mage();
    c.skills.arcana = 0;
    c.skills.divine = 0;
    const novice = successChance(c, spellDef('thunder-rune'), ctx.world.time);
    c.skills.arcana = 90;
    expect(successChance(c, spellDef('thunder-rune'), ctx.world.time)).toBe(novice);
    c.skills.divine = 90;
    expect(successChance(c, spellDef('thunder-rune'), ctx.world.time)).toBeGreaterThan(novice);
  });

  it('teach a spell only with skill in its kind, and divine only to the blessed or devout', () => {
    const ctx = testContext();
    const c = testCharacter(ctx);
    (c as { culture: string }).culture = 'norse';
    c.stats = { ...c.stats, spirit: DIVINE_SPIRIT };
    c.sins = 0;
    c.spells = [];
    c.skills.arcana = 60;
    learnSpells(ctx, c, c.homeId);
    expect(c.spells).not.toContain('thunder-rune');
    c.skills.divine = 60;
    c.faith = DIVINE_FAITH - 0.1;
    learnSpells(ctx, c, c.homeId);
    expect(c.spells).not.toContain('thunder-rune');
    c.faith = DIVINE_FAITH;
    c.stats = { ...c.stats, spirit: DIVINE_SPIRIT - 1 };
    learnSpells(ctx, c, c.homeId);
    expect(c.spells).not.toContain('thunder-rune');
    c.stats = { ...c.stats, spirit: DIVINE_SPIRIT };
    learnSpells(ctx, c, c.homeId);
    expect(c.spells).toContain('thunder-rune');
  });

  it('never let anyone hold both holy and dark, nor the grave and infernal divine', () => {
    const ctx = testContext();
    const c = testCharacter(ctx);
    c.faith = 1;
    c.stats = { ...c.stats, spirit: DIVINE_SPIRIT };
    (c as { blessing: string | null }).blessing = 'dark';
    expect(mayHold(c, 'divine')).toBe(false);
    (c as { blessing: string | null }).blessing = 'divine';
    expect(mayHold(c, 'dark')).toBe(false);
    (c as { blessing: string | null }).blessing = null;
    c.skills.dark = 5;
    expect(mayHold(c, 'divine')).toBe(false);
    c.skills.dark = 0;
    expect(mayHold(c, 'divine')).toBe(true);
    (c as { culture: string }).culture = 'grave';
    expect(mayHold(c, 'divine')).toBe(false);
  });

  it('have the blessed study their blessing, and others their culture’s leaning', () => {
    const ctx = testContext();
    const c = testCharacter(ctx);
    (c as { blessing: string | null }).blessing = 'low';
    expect(studyKind(c)).toBe('low');
    (c as { blessing: string | null }).blessing = null;
    (c as { culture: string }).culture = 'sylvan';
    expect(studyKind(c)).toBe('druidic');
    (c as { culture: string }).culture = 'norse';
    expect(studyKind(c)).toBe('low');
  });
});

describe('the spell list (0.5.0)', () => {
  it('teaches only what can be cast so far: no party, all-foe, debuff or daily spells', () => {
    expect(castable(spellDef('ember-bolt'))).toBe(true);
    expect(castable(spellDef('smite-the-unholy'))).toBe(true);
    expect(castable(spellDef('drain-life'))).toBe(true);
    expect(castable(spellDef('thornlash'))).toBe(false);
    expect(castable(spellDef('chain-of-sparks'))).toBe(false);
    expect(castable(spellDef('benediction'))).toBe(false);
    expect(castable(spellDef('hedge-charm'))).toBe(false);
    const ctx = testContext();
    const c = testCharacter(ctx);
    (c as { culture: string }).culture = 'generic';
    c.spells = [];
    c.skills.arcana = 100;
    learnSpells(ctx, c, c.homeId);
    expect(c.spells).toContain('starfire-lance');
    expect(c.spells).not.toContain('arcane-bulwark');
  });

  it('smites the undead and demons twice as hard, and nobody else', () => {
    const { ctx } = mage();
    const spell = spellDef('smite-the-unholy');
    const skeleton = {
      kind: 'creature',
      ref: { species: 'skeleton', n: 1 },
    } as unknown as Combatant;
    const wolf = { kind: 'creature', ref: { species: 'wolf', n: 1 } } as unknown as Combatant;
    expect(spellDamage(ctx.world, spell, skeleton, 7)).toBe(14);
    expect(spellDamage(ctx.world, spell, wolf, 7)).toBe(7);
  });

  it('leaves its kind’s lasting cost on the caster', () => {
    const { ctx, c, rested } = mage();
    c.skills.druidic = 40;
    c.spells.push('verdant-mending');
    c.mastery['verdant-mending'] = { level: 30, castAt: ctx.world.time };
    rested();
    cast(ctx, c, 'verdant-mending', c.homeId, null);
    expect(c.effects.some((e) => e.kind === 'sapped')).toBe(true);
  });
});
