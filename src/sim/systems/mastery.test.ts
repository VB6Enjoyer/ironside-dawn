import { describe, expect, it } from 'vitest';

import { spellDef } from '../../content';
import { YEAR } from '../core/time';
import { testCharacter, testContext } from '../test-support';
import { cast, DIVINE_FAITH, DIVINE_SPIRIT, learnSpells } from './magic';
import {
  honeByCasting,
  isClean,
  kindByWay,
  learnByWay,
  masteryOf,
  PASSIVE_CAP,
  spellPower,
  studyKind,
  wearDisused,
} from './mastery';
import { refreshMaxima, xpForLevel } from './progress';

function scholar(seed = 'mastery') {
  const ctx = testContext(seed);
  const c = testCharacter(ctx);
  (c as { culture: string }).culture = 'generic';
  (c as { blessing: string | null }).blessing = 'high';
  c.spells = [];
  c.mastery = {};
  c.skills.arcana = 20;
  c.traits = { ...c.traits, curiosity: 0.8 };
  c.level = 50;
  c.xp = xpForLevel(50);
  refreshMaxima(c);
  learnSpells(ctx, c, c.homeId);
  return { ctx, c };
}

describe('mastery (0.5.0)', () => {
  it('starts low when a spell is learned', () => {
    const { c } = scholar();
    expect(c.spells).toEqual(['ember-bolt']);
    expect(masteryOf(c, 'ember-bolt')).toBeGreaterThan(0);
    expect(masteryOf(c, 'ember-bolt')).toBeLessThan(20);
  });

  it('comes from study only up to half, and beyond only from casting', () => {
    const { ctx, c } = scholar();
    for (let i = 0; i < 2000; i++) learnByWay(ctx, c, 'study', 4, c.homeId);
    expect(masteryOf(c, 'ember-bolt')).toBe(PASSIVE_CAP);
    for (let i = 0; i < 3000; i++) honeByCasting(c, 'ember-bolt', ctx.world.time);
    expect(masteryOf(c, 'ember-bolt')).toBeGreaterThan(80);
  });

  it('grows more slowly the more spells someone knows', () => {
    const one = scholar('one').c;
    const many = scholar('many').c;
    many.spells.push('mend-flesh', 'quickening', 'ward-of-ash');
    for (let i = 0; i < 300; i++) {
      honeByCasting(one, 'ember-bolt', 0);
      honeByCasting(many, 'ember-bolt', 0);
    }
    expect(masteryOf(many, 'ember-bolt')).toBeLessThan(masteryOf(one, 'ember-bolt') - 5);
  });

  it('slips after a year uncast, down to a floor', () => {
    const { c } = scholar();
    c.mastery['ember-bolt'] = { level: 80, castAt: 0 };
    wearDisused(c, YEAR / 2);
    expect(masteryOf(c, 'ember-bolt')).toBe(80);
    for (let day = 0; day < 360 * 3; day++) wearDisused(c, YEAR + day * (YEAR / 360));
    expect(masteryOf(c, 'ember-bolt')).toBeLessThan(45);
    for (let day = 0; day < 360 * 20; day++) wearDisused(c, 5 * YEAR + day * (YEAR / 360));
    expect(masteryOf(c, 'ember-bolt')).toBe(20);
  });

  it('makes casting better: the mastered succeed more and pay less', () => {
    const { ctx, c } = scholar();
    const spell = spellDef('ember-bolt');
    const novice = spellPower(c, spell);
    c.mastery['ember-bolt']!.level = 90;
    expect(spellPower(c, spell)).toBeGreaterThan(novice + 50);
    // A cast hones the spell it casts.
    const before = masteryOf(c, 'ember-bolt');
    cast(ctx, c, 'ember-bolt', c.homeId, null);
    expect(masteryOf(c, 'ember-bolt')).toBeGreaterThan(before);
  });
});

describe('ways to learn (0.5.0)', () => {
  it('take folk learning only so far, short of a blessing', () => {
    const { ctx, c } = scholar();
    (c as { culture: string }).culture = 'deephold';
    for (let i = 0; i < 5000; i++) learnByWay(ctx, c, 'folk', 4, c.homeId);
    expect(c.skills.low).toBeGreaterThan(30);
    expect(c.skills.low).toBeLessThan(36);
  });

  it('teach each kind its own way', () => {
    const { c } = scholar();
    expect(kindByWay(c, 'study')).toBe('high');
    // Generic culture leans to nothing enough to take up druidic or low unblessed.
    expect(kindByWay(c, 'nature')).toBeNull();
    expect(kindByWay(c, 'folk')).toBeNull();
    (c as { culture: string }).culture = 'sylvan';
    expect(kindByWay(c, 'nature')).toBe('druidic');
    (c as { culture: string }).culture = 'deephold';
    expect(kindByWay(c, 'folk')).toBe('low');
    // Only the curious take it up unprompted.
    c.traits = { ...c.traits, curiosity: 0.3 };
    expect(kindByWay(c, 'folk')).toBeNull();
  });

  it('grow divine magic by devotion, only in the devout and the clean', () => {
    const { ctx, c } = scholar();
    (c as { blessing: string | null }).blessing = null;
    c.stats = { ...c.stats, spirit: DIVINE_SPIRIT };
    c.faith = 0.6;
    expect(kindByWay(c, 'devotion')).toBeNull();
    c.faith = DIVINE_FAITH;
    c.sins = 0;
    expect(isClean(c)).toBe(true);
    for (let i = 0; i < 50; i++) learnByWay(ctx, c, 'devotion', 1, c.homeId);
    expect(c.skills.divine).toBeGreaterThan(0);
    c.sins = 0.3;
    expect(kindByWay(c, 'devotion')).toBeNull();
  });

  it('turn a long-lived scholar to a second kind once the first is deep', () => {
    const { c } = scholar();
    (c as { blessing: string | null }).blessing = null;
    expect(studyKind(c)).toBe('high');
    c.skills.arcana = 95;
    expect(studyKind(c)).toBe('low');
  });
});
