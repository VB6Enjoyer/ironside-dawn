import { describe, expect, it } from 'vitest';

import { spellDef } from '../../content';
import { testCharacter, testContext } from '../test-support';
import { dizziness } from './effects';
import {
  backfireChance,
  cast,
  chooseSpell,
  costsFor,
  DIVINE_FAITH,
  isGreat,
  DIVINE_SPIRIT,
  learnSpells,
  mayHold,
  spellDamage,
  spellEffect,
  successChance,
  type Foe,
} from './magic';
import { Importance, type Combatant, type Location } from '../model';
import { HOUR } from '../core/time';
import { strengthAt } from './effects-core';
import { runRound, startCreatureFight } from './combat';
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
    expect([...outcomes.keys()].sort()).toEqual([
      'backfire',
      'backlash',
      'failure',
      'partial',
      'success',
    ]);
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
      if (
        event.type !== 'magic.cast' &&
        event.type !== 'magic.backlash' &&
        event.type !== 'magic.backfire'
      ) {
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
    expect(c.spells).toEqual(['ember-bolt', 'mend-flesh', 'enfeeble', 'quickening']);
    expect(ctx.events.filter((e) => e.type === 'magic.learn')).toHaveLength(4);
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
  it('teaches every spell, those cast out of a fight too', () => {
    const ctx = testContext();
    const c = testCharacter(ctx);
    (c as { culture: string }).culture = 'generic';
    c.spells = [];
    c.skills.arcana = 100;
    learnSpells(ctx, c, c.homeId);
    expect(c.spells).toContain('starfire-lance');
    expect(c.spells).toContain('arcane-bulwark');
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

describe('spells on others (0.5.0, step 5)', () => {
  it('backfire less the better mastered, more for the hexed, within bounds', () => {
    const { ctx, c } = mage();
    const now = ctx.world.time;
    c.mastery['ember-bolt'] = { level: 0, castAt: now };
    const novice = backfireChance(c, 'ember-bolt', now);
    c.mastery['ember-bolt'] = { level: 100, castAt: now };
    const master = backfireChance(c, 'ember-bolt', now);
    expect(master).toBeLessThan(novice);
    expect(master).toBeGreaterThanOrEqual(0.02);
    c.effects = [spellEffect('bane', spellDef('evil-eye'), { attack: -1 }, 2, c, now)];
    expect(backfireChance(c, 'ember-bolt', now)).toBeGreaterThan(master);
  });

  it('lay boons and banes half as strong on a partial success, fading later with mastery', () => {
    const { ctx, c } = mage();
    const now = ctx.world.time;
    const spell = spellDef('barkskin');
    c.mastery.barkskin = { level: 0, castAt: now };
    const green = spellEffect('boon', spell, { defense: 2 }, 1, c, now);
    expect(green.mods.defense).toBe(1);
    expect(green.until - now).toBe(2 * HOUR);
    c.mastery.barkskin = { level: 100, castAt: now };
    const sure = spellEffect('boon', spell, { defense: 2 }, 2, c, now);
    expect(sure.mods.defense).toBe(2);
    expect(sure.fadeFrom).toBeGreaterThan(green.fadeFrom);
    expect(strengthAt(sure, now + 1.5 * HOUR)).toBeGreaterThan(strengthAt(green, now + 1.5 * HOUR));
  });

  it('heal the worst hurt of the caster’s side', () => {
    const { ctx, c } = mage();
    const friend = testCharacter(ctx);
    const choice = chooseSpell(ctx, c, {
      round: 2,
      allies: [
        { id: c.id, hp: c.maxHp, maxHp: c.maxHp, warded: false, quickened: false, boon: false },
        { id: friend.id, hp: 3, maxHp: 30, warded: false, quickened: false, boon: false },
      ],
      enemies: [foeOf('wolf', 20, 2)],
    });
    expect(choice).toMatchObject({
      spell: 'mend-flesh',
      target: { kind: 'character', id: friend.id },
    });
  });

  it('strike a sturdy foe with a bolt that outdoes a swing, not only finish the weak', () => {
    const { ctx, c } = mage();
    c.mastery['ember-bolt'] = { level: 60, castAt: ctx.world.time };
    const me = {
      id: c.id,
      hp: c.maxHp,
      maxHp: c.maxHp,
      warded: false,
      quickened: false,
      boon: false,
    };
    const troll = foeOf('troll', 80, 6);
    let bolts = 0;
    for (let i = 0; i < 100; i++) {
      const choice = chooseSpell(ctx, c, { round: 1, allies: [me], enemies: [troll] });
      if (choice?.spell === 'ember-bolt') bolts++;
    }
    expect(bolts).toBeGreaterThan(80);
  });

  it('lay a bane on the strongest foe not already hexed', () => {
    const { ctx, c } = mage();
    c.spells = ['enfeeble'];
    c.mastery = { enfeeble: { level: 60, castAt: ctx.world.time } };
    const me = {
      id: c.id,
      hp: c.maxHp,
      maxHp: c.maxHp,
      warded: false,
      quickened: false,
      boon: false,
    };
    const troll = foeOf('troll', 40, 6);
    const rat = foeOf('giant-rat', 4, 1);
    expect(chooseSpell(ctx, c, { round: 0, allies: [me], enemies: [rat, troll] })).toMatchObject({
      spell: 'enfeeble',
      target: troll.target,
    });
    const hexed = { ...troll, hexed: true };
    expect(
      chooseSpell(ctx, c, { round: 0, allies: [me], enemies: [rat, hexed] })?.target,
    ).not.toEqual(troll.target);
  });

  it('are cast at all foes and over the party, take rounds to cast, and can be broken', () => {
    let atAll = 0;
    let overParty = 0;
    let broken = 0;
    let hexed = 0;
    for (let i = 0; i < 30; i++) {
      const ctx = testContext(`spells-${i}`);
      const mage = testCharacter(ctx);
      mage.skills.arcana = 60;
      mage.spells = ['chain-of-sparks', 'swarm'];
      mage.mastery = {
        'chain-of-sparks': { level: 40, castAt: ctx.world.time },
        swarm: { level: 40, castAt: ctx.world.time },
      };
      const priest = testCharacter(ctx);
      priest.skills.divine = 60;
      priest.spells = ['shield-of-faith'];
      priest.mastery = { 'shield-of-faith': { level: 40, castAt: ctx.world.time } };
      const place = [...ctx.world.locations.values()].find(
        (l): l is Location => l.kind !== 'town' && !l.dungeon,
      )!;
      startCreatureFight(
        ctx,
        'waylay',
        [mage, priest],
        place,
        [{ species: 'wolf', count: 5 }],
        null,
      );
      const encounter = [...ctx.world.encounters.values()][0]!;
      for (let round = 0; round < 60 && ctx.world.encounters.has(encounter.id); round++) {
        runRound(ctx, encounter);
        if (encounter.sides[1].creatures.some((w) => w.fighter.hex)) hexed++;
      }
      for (const e of ctx.events) {
        if (e.type === 'magic.cast' && e.data.on === 'foes') atAll++;
        if (e.type === 'magic.cast' && e.data.on === 'party') overParty++;
        if (e.type === 'magic.interrupt') broken++;
      }
    }
    expect(atAll).toBeGreaterThan(5);
    expect(overParty).toBeGreaterThan(5);
    expect(broken).toBeGreaterThan(0);
    expect(hexed).toBeGreaterThan(0);
  });
});

/** A creature foe, as a caster sees it. */
function foeOf(species: string, hp: number, level: number): Foe {
  return {
    target: { kind: 'creature', ref: { species, affix: null, ordinal: 0 } } as unknown as Combatant,
    hp,
    level,
    family: 'beast',
    hexed: false,
  };
}

describe('magic told (0.5.0, step 7)', () => {
  it('tells a smite as dealt, doubled on the undead, but a backfire at its plain strength', () => {
    const { ctx, c, rested } = mage();
    c.skills.divine = 40;
    c.spells.push('smite-the-unholy');
    c.mastery['smite-the-unholy'] = { level: 30, castAt: ctx.world.time };
    const skeleton = {
      kind: 'creature',
      ref: { species: 'skeleton', n: 1 },
    } as unknown as Combatant;
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      rested();
      const result = cast(ctx, c, 'smite-the-unholy', c.homeId, skeleton);
      const told = ctx.events.at(-1)!;
      if ((told.type !== 'magic.cast' && told.type !== 'magic.backfire') || result.amount <= 0) {
        continue;
      }
      seen.add(result.outcome);
      expect(told.data.amount).toBe(
        result.outcome === 'backfire' ? result.amount : 2 * result.amount,
      );
    }
    expect(seen).toContain('success');
    expect(seen).toContain('backfire');
  });

  it('chronicles great spells and backfires that hurt, and nothing else cast', () => {
    const { ctx, c, rested } = mage();
    c.spells.push('starfire-lance', 'arcane-bulwark');
    c.mastery['starfire-lance'] = { level: 30, castAt: ctx.world.time };
    c.mastery['arcane-bulwark'] = { level: 30, castAt: ctx.world.time };
    const wolf = { kind: 'creature', ref: { species: 'wolf', n: 1 } } as unknown as Combatant;
    const counts = { great: 0, backfire: 0, plain: 0 };
    for (const id of ['ember-bolt', 'starfire-lance', 'arcane-bulwark'] as const) {
      const spell = spellDef(id);
      for (let i = 0; i < 300; i++) {
        rested();
        cast(ctx, c, id, c.homeId, spell.target === 'foe' ? wolf : null);
        const told = ctx.events.at(-1)!;
        if (told.type !== 'magic.cast' && told.type !== 'magic.backfire') continue;
        const { outcome, amount } = told.data;
        // Against a wolf, the amount told is the amount rolled.
        const great = outcome === 'success' && isGreat(spell, amount);
        const hurts = outcome === 'backfire' && spell.effect.kind === 'damage';
        expect(told.importance, `${id} ${outcome} ${amount}`).toBe(
          great || hurts ? Importance.Notable : 1,
        );
        if (great) counts.great++;
        else if (hurts) counts.backfire++;
        else if (outcome === 'success') counts.plain++;
      }
    }
    expect(counts.great).toBeGreaterThan(0);
    expect(counts.backfire).toBeGreaterThan(0);
    expect(counts.plain).toBeGreaterThan(0);
  });
});
