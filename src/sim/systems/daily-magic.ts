import { spellDef, type Aspect, type SpellDef, type SpellId } from '../../content';
import type { SimContext } from '../context';
import type { Character, Combatant, LocationId } from '../model';
import { addEffect } from './effects';
import { carries } from './effects-core';
import { averageRoll } from './items';
import {
  affordable,
  cast,
  costsFor,
  HEAL_WORTH,
  modsWorth,
  scaleMods,
  spellCost,
  spellEffect,
  successChance,
} from './magic';

/**
 * Magic in daily life (0.5.0, ROADMAP.md step 6): spells cast out of a fight.
 * Not a pass of its own: at the moments a character or their party already
 * decides something, a caster may choose a spell as one more option, by the
 * same weighing of good done against cost and risk as in a fight. A party
 * about to delve takes a boon that lasts hours; after a won fight the hurt are
 * healed; on the road, the weary are eased; and anyone hurt or spent, choosing
 * what to do next, may cast on themselves or their companions rather than
 * wait for rest to do it.
 */

/** When a spell may be cast out of a fight: what it is worth depends on what comes next. */
export type Moment = 'delve' | 'aftermath' | 'road' | 'rest';

/** A boon's worth to each of those it reaches, per point of what it does (`modsWorth`). */
const BOON_WORTH = 0.5;
/** Breath given back to the spent is worth this much at none left. */
const STAMINA_WORTH = 2;
/** Out of a fight a spell is cast if it is worth this much, after its costs. */
const DAILY_VALUE = 0.2;
/** Spells one caster casts at one moment, at most: each is chosen afresh. */
const CASTS_AT_ONCE = 3;
/** The most a backlash burns, on top of twice the health a spell costs (`magic.ts`). */
const WORST_BURN = 6;
/** Casting out of a fight, choosing what to do next, takes this long. */
export const CASTING_MINUTES = 15;

/**
 * How much each aspect of a boon matters at a moment: before a delve, all of
 * it; on the road, mostly breath and mending; at rest, mending.
 */
function relevance(moment: Moment, aspect: string): number {
  if (moment === 'delve') return 1;
  if (aspect === 'recovery') return 1;
  if (aspect === 'stamina') return moment === 'road' ? 1 : 0.5;
  return moment === 'road' ? 0.3 : 0;
}

/** What a boon's mods are worth at a moment. */
function boonWorth(mods: Partial<Record<Aspect, number>>, moment: Moment): number {
  let worth = 0;
  for (const [aspect, n] of Object.entries(mods)) {
    worth += modsWorth({ [aspect]: n }) * relevance(moment, aspect);
  }
  return worth;
}

/** What a spell would do for one person out of a fight, before its odds and costs. */
function worthFor(spell: SpellDef, person: Character, moment: Moment, now: number): number {
  const effect = spell.effect;
  switch (effect.kind) {
    case 'heal': {
      const hurt = person.maxHp - person.hp;
      if (hurt <= 0) return 0;
      const heals = averageRoll(effect.dice);
      return HEAL_WORTH * (hurt / person.maxHp) * (0.5 + 0.5 * Math.min(1, heals / hurt));
    }
    case 'stamina': {
      const spent = person.maxStamina - person.stamina;
      if (spent <= 0) return 0;
      const gives = averageRoll(effect.dice);
      return STAMINA_WORTH * (spent / person.maxStamina) * (0.5 + 0.5 * Math.min(1, gives / spent));
    }
    case 'buff':
      // A boon for hours; one for a fight only is cast in one.
      if (typeof spell.lasts !== 'number' || carries(person, 'boon', now)) return 0;
      return BOON_WORTH * boonWorth(effect.mods, moment);
    default:
      // Harm, wards and quickening are for fights.
      return 0;
  }
}

export interface DailyChoice {
  readonly spell: SpellId;
  /** One of those at hand to cast on; null for the caster, or for all of them. */
  readonly target: Character | null;
  readonly party: boolean;
  /** Worth after odds and costs: cast if above `DAILY_VALUE`. */
  readonly value: number;
}

/**
 * The spell out of a fight most worth casting now on someone at hand (the
 * caster among them), or null if none is worth its cost. No dice: the same
 * question asked twice gets the same answer.
 */
export function chooseDailySpell(
  ctx: SimContext,
  caster: Character,
  atHand: readonly Character[],
  moment: Moment,
): DailyChoice | null {
  if (caster.spells.length === 0) return null;
  const now = ctx.world.time;
  const people = (atHand.includes(caster) ? atHand : [caster, ...atHand]).filter(
    (p) => p.death === null,
  );
  let best: DailyChoice | null = null;
  for (const id of caster.spells) {
    const spell = spellDef(id);
    if (spell.used === 'battle' || !affordable(caster, spell)) continue;
    // Nobody risks their life on a spell out of a fight: not even a backlash may kill them.
    if (caster.hp <= 2 * costsFor(caster, spell).health + WORST_BURN) continue;
    let benefit = 0;
    let target: Character | null = null;
    switch (spell.target) {
      case 'self':
        benefit = worthFor(spell, caster, moment, now);
        break;
      case 'party':
        for (const p of people) benefit += worthFor(spell, p, moment, now);
        break;
      case 'ally':
        for (const p of people) {
          const b = worthFor(spell, p, moment, now);
          if (b > benefit) [benefit, target] = [b, p];
        }
        break;
      default:
        continue;
    }
    if (benefit <= 0) continue;
    const value = successChance(caster, spell, now) * benefit - spellCost(caster, spell, now);
    if (value > DAILY_VALUE && (!best || value > best.value)) {
      best = {
        spell: id,
        target: target === caster ? null : target,
        party: spell.target === 'party',
        value,
      };
    }
  }
  return best;
}

/**
 * Casts a chosen spell out of a fight and lays what it does on those it
 * reaches; a backfire does the opposite (healing wounds, a boon turns to a
 * bane). Says whether the caster lived through it, as they always do: a
 * spell that might kill them is never chosen.
 */
export function castDaily(
  ctx: SimContext,
  caster: Character,
  choice: DailyChoice,
  atHand: readonly Character[],
  locationId: LocationId,
): boolean {
  const spell = spellDef(choice.spell);
  const target: Combatant | null = choice.target
    ? { kind: 'character', id: choice.target.id }
    : null;
  const result = cast(
    ctx,
    caster,
    choice.spell,
    locationId,
    target,
    choice.party ? 'party' : undefined,
  );
  if (result.fatal) return false;
  if (result.amount <= 0) return true;
  const people = atHand.includes(caster) ? atHand : [caster, ...atHand];
  const reached = choice.party ? people : [choice.target ?? caster];
  const backfired = result.outcome === 'backfire';
  const amount = result.amount;
  const now = ctx.world.time;
  const effect = spell.effect;
  for (const p of reached) {
    switch (effect.kind) {
      case 'heal':
        p.hp = backfired ? Math.max(1, p.hp - amount) : Math.min(p.maxHp, p.hp + amount);
        break;
      case 'stamina':
        p.stamina = backfired
          ? Math.max(0, p.stamina - amount)
          : Math.min(p.maxStamina, p.stamina + amount);
        break;
      case 'buff':
        addEffect(
          p,
          backfired
            ? spellEffect('bane', spell, scaleMods(effect.mods, -1), amount, caster, now)
            : spellEffect('boon', spell, effect.mods, amount, caster, now),
          now,
        );
        break;
      default:
        break;
    }
  }
  return true;
}

/**
 * At a moment the party shares (going into a delve, after a won fight, a stop
 * on the road), each caster among them may cast a few spells on the others,
 * each chosen afresh as the last changes things.
 */
export function tendParty(
  ctx: SimContext,
  party: readonly Character[],
  moment: Moment,
  locationId: LocationId,
): void {
  for (const caster of party) {
    if (caster.spells.length === 0) continue;
    for (let i = 0; i < CASTS_AT_ONCE; i++) {
      const choice = chooseDailySpell(ctx, caster, party, moment);
      if (!choice) break;
      if (!castDaily(ctx, caster, choice, party, locationId)) break;
    }
  }
}
