import {
  affinitiesOf,
  creatureDef,
  itemBase,
  EFFECTS,
  kindSkill,
  MAGIC_KINDS,
  opposed,
  SPELLS,
  spellDef,
  type Aspect,
  type CreatureFamily,
  type LastingCost,
  type MagicKind,
  type SpellCosts,
  type SpellDef,
  type SpellId,
} from '../../content';
import { addEffect, dizziness, drain, lastingCost } from './effects';
import type { SimContext } from '../context';
import { HOUR } from '../core/time';
import { Importance } from '../model';
import type {
  Character,
  CharacterId,
  Combatant,
  Effect,
  EventOfType,
  LocationId,
  World,
} from '../model';
import { WOUNDED_BELOW } from './combat-core';
import { isDizzy, isDrained, modifier } from './condition';
import { die } from './death';
import { carries, courageOf } from './effects-core';
import { averageRoll, gearTotals } from './items';
import { remember } from './mind';
import { firstMastery, honeByCasting, isClean, masteryOf, spellPower } from './mastery';
import { addDeed, gainXp, practice } from './progress';

/**
 * Magic (WORLD.md §4): a high-risk, high-reward tool. Every spell costs the
 * caster something, and the roll can succeed, half-work, fail, or backlash.
 */

type Outcome = EventOfType<'magic.cast'>['data']['outcome'];

/** A partial success comes within this much of the difficulty. */
const PARTIAL_MARGIN = 4;
/** Natural rolls up to this backlash; dizziness and drain widen the band. */
const BACKLASH_BAND = 1;
const DIZZY_BACKLASH = 2;
const DRAINED_BACKLASH = 2;
const BACKLASH_DAMAGE = '1d6';
/** Mastery shrinks costs down to this fraction. */
const MIN_COST_FACTOR = 0.4;
/** Skill in a spell's kind each cast practices; the spell's own mastery grows too (mastery.ts). */
const ARCANA_PER_CAST = 0.2;
/**
 * A spell that works may still backfire (0.5.0): this often at no mastery,
 * this much less at full mastery, more for the hexed and the ill-starred,
 * and always within these bounds.
 */
const BACKFIRE = 0.07;
const BACKFIRE_MASTERY = 0.05;
const BACKFIRE_HEXED = 0.02;
const BACKFIRE_ILL_STARRED = 0.03;
const BACKFIRE_MIN = 0.02;
const BACKFIRE_MAX = 0.15;
/**
 * A great spell, told in the chronicle (0.5.0): one of the mightiest cast in a
 * fight, or a blow or healing greater, by its caster's power, than the common
 * spells can roll at all (doubling on the undead and demons doesn't count).
 */
const GREAT_ARCANA = 55;
const GREAT_AMOUNT = 13;
/** A boon or bane cast for a fight lasts this many hours (0.5.0). */
const FIGHT_HOURS = 1 / 6;

/**
 * Faith and spirit enough to hold divine magic without a divine blessing
 * (0.5.0): most believe, but only the deeply devout and spiritual are called.
 */
export const DIVINE_FAITH = 0.9;
export const DIVINE_SPIRIT = 14;

/** Whether someone holds a kind already: blessed in it, or with any skill in it. */
export function holds(character: Character, kind: MagicKind): boolean {
  return character.blessing === kind || character.skills[kindSkill(kind)] > 0;
}

/**
 * Whether someone may hold a kind of magic (0.5.0): their culture must know
 * it at all (the grave and infernal never hold divine), nobody holds both
 * holy and dark, and divine magic needs a divine blessing, or strong faith
 * and a spiritual nature.
 */
export function mayHold(character: Character, kind: MagicKind): boolean {
  if (affinitiesOf(character.culture)[kind] <= 0) return false;
  if (MAGIC_KINDS.some((other) => opposed(kind, other) && holds(character, other))) return false;
  if (kind === 'divine') {
    return (
      character.blessing === 'divine' ||
      (character.faith >= DIVINE_FAITH && character.stats.spirit >= DIVINE_SPIRIT)
    );
  }
  return true;
}

export function castingBonus(character: Character, spell: SpellDef, now: number): number {
  return (
    Math.floor(spellPower(character, spell) / 10) +
    modifier(character, 'spirit') +
    (character.blessing === spell.kind ? 1 : 0) -
    (isDizzy(character, now) ? 3 : 0) -
    (isDrained(character, now) ? 2 : 0) -
    (character.hp < character.maxHp * WOUNDED_BELOW ? 1 : 0)
  );
}

/** Chance that the casting roll reaches the spell's difficulty. */
export function successChance(character: Character, spell: SpellDef, now: number): number {
  const needed = spell.difficulty - castingBonus(character, spell, now);
  return Math.min(0.95, Math.max(0.05, (21 - needed) / 20));
}

/** What casting costs this character now: skilled mages pay less. */
export function costsFor(character: Character, spell: SpellDef) {
  const factor = Math.max(MIN_COST_FACTOR, 1 - spellPower(character, spell) / 150);
  const { stamina = 0, health = 0, drain, dizzy = 0 } = spell.costs as SpellCosts;
  return {
    stamina: Math.ceil(stamina * factor),
    health: Math.ceil(health * factor),
    drain: drain ? { ...drain, hours: drain.hours * factor } : null,
    dizzyMinutes: Math.round(dizzy * factor),
    lasting: spell.costs.lasting
      ? { cost: spell.costs.lasting.cost, hours: spell.costs.lasting.hours * factor }
      : null,
  };
}

/** Chance a spell that works backfires (0.5.0): mastery makes it rarer. */
export function backfireChance(character: Character, spell: SpellId, now: number): number {
  const chance =
    BACKFIRE -
    (BACKFIRE_MASTERY * masteryOf(character, spell)) / 100 +
    (carries(character, 'bane', now) ? BACKFIRE_HEXED : 0) +
    (carries(character, 'ill-luck', now) ? BACKFIRE_ILL_STARRED : 0);
  return Math.min(BACKFIRE_MAX, Math.max(BACKFIRE_MIN, chance));
}

/** One of the mightiest spells cast in a fight, or a blow or healing great at once (0.5.0). */
export function isGreat(spell: SpellDef, amount: number): boolean {
  if (spell.used !== 'daily' && spell.arcana >= GREAT_ARCANA) return true;
  const told = spell.effect.kind === 'damage' || spell.effect.kind === 'heal';
  return told && amount >= GREAT_AMOUNT;
}

/** A backfire that wounds: a blow on the caster, healing that wounds, or one that falls on a whole side. */
export function hurtsByBackfire(spell: SpellDef, on: 'party' | 'foes' | undefined): boolean {
  return spell.effect.kind === 'damage' || spell.effect.kind === 'heal' || on !== undefined;
}

export interface CastResult {
  readonly outcome: Outcome;
  readonly amount: number;
  /** The caster died of it. */
  readonly fatal: boolean;
}

/**
 * Casts a spell: rolls, pays the costs (double on a backlash, plus a burn),
 * and returns how strong the effect was. The caller applies the effect.
 */
export function cast(
  ctx: SimContext,
  character: Character,
  spellId: SpellId,
  locationId: LocationId,
  target: Combatant | null,
  /** Cast over the caster's side or at all their foes (0.5.0). */
  on?: 'party' | 'foes',
): CastResult {
  const rng = ctx.rng.magic;
  const now = ctx.world.time;
  const spell = spellDef(spellId);

  const roll = rng.int(1, 20);
  const band =
    BACKLASH_BAND +
    (isDizzy(character, now) ? DIZZY_BACKLASH : 0) +
    (isDrained(character, now) ? DRAINED_BACKLASH : 0);
  const total = roll + castingBonus(character, spell, now);
  let outcome: Outcome =
    roll <= band
      ? 'backlash'
      : total >= spell.difficulty
        ? 'success'
        : total >= spell.difficulty - PARTIAL_MARGIN
          ? 'partial'
          : 'failure';

  // Costs are paid whatever happens; a backlash doubles them and burns.
  const costs = costsFor(character, spell);
  const multiplier = outcome === 'backlash' ? 2 : 1;
  const health =
    costs.health * multiplier + (outcome === 'backlash' ? rng.roll(BACKLASH_DAMAGE) : 0);
  const stamina = Math.min(character.stamina, costs.stamina * multiplier);
  character.stamina -= stamina;
  character.hp = Math.max(0, character.hp - health);
  if (costs.drain) {
    addEffect(
      character,
      drain(costs.drain.stat, costs.drain.amount * multiplier, now, costs.drain.hours),
      now,
    );
  }
  // A kind's lasting cost (0.5.0), carried as long as the effect; twice over on a backlash.
  if (costs.lasting) {
    for (let i = 0; i < multiplier; i++) {
      addEffect(character, lastingCost(costs.lasting.cost, now, costs.lasting.hours), now);
    }
  }
  const dizzy = costs.dizzyMinutes > 0 || outcome === 'backlash';
  if (dizzy) {
    const minutes = Math.max(costs.dizzyMinutes, 10) * multiplier;
    addEffect(character, dizziness(now, minutes), now);
  }

  let amount = 0;
  if (outcome === 'success' || outcome === 'partial') {
    const effect = spell.effect;
    const bonus = Math.floor(spellPower(character, spell) / 15);
    if ('dice' in effect) {
      amount = rng.roll(effect.dice) + bonus;
      if (outcome === 'partial') amount = Math.ceil(amount / 2);
    } else {
      // Quickening, buffs and debuffs: in full, or half as strong.
      amount = outcome === 'partial' ? 1 : 2;
    }
    // It works, but the wrong way round (0.5.0): the caller turns it on them.
    if (rng.chance(backfireChance(character, spellId, now))) outcome = 'backfire';
  }

  // What it does as told: a blow on one foe as dealt, doubled against the families it is the
  // bane of; a backfire strikes the caster at its plain strength.
  const shown =
    spell.effect.kind === 'damage' && target && !on && outcome !== 'backfire'
      ? spellDamage(ctx.world, spell, target, amount)
      : amount;
  practice(ctx, character, kindSkill(spell.kind), ARCANA_PER_CAST, locationId);
  honeByCasting(character, spellId, now);
  if (outcome === 'success') gainXp(ctx, character, 2, locationId);

  ctx.emit(
    {
      // A backlash is its own event (0.3.2), told apart from everyday casts; so is a backfire (0.5.0).
      type:
        outcome === 'backlash'
          ? 'magic.backlash'
          : outcome === 'backfire'
            ? 'magic.backfire'
            : 'magic.cast',
      data: {
        characterId: character.id,
        locationId,
        spell: spellId,
        outcome,
        target,
        ...(on ? { on } : {}),
        amount: shown,
        paid: { stamina, health, drained: costs.drain?.stat ?? null, dizzy },
      },
    },
    [character.id],
    locationId,
    // Great spells and backfires that hurt are told in the chronicle (0.5.0).
    (outcome === 'success' && isGreat(spell, amount)) ||
      (outcome === 'backfire' && hurtsByBackfire(spell, on))
      ? Importance.Notable
      : undefined,
  );

  if (outcome === 'backlash') {
    remember(character, now, { kind: 'backlash', locationId, spell: spellId }, 0.7);
  }
  const fatal = character.hp <= 0;
  if (fatal) die(ctx, character, { kind: 'magic', spell: spellId });
  return { outcome, amount, fatal };
}

/** A spell's mods at a strength: half for a partial success (0.5.0). */
export function scaleMods(
  mods: Partial<Record<Aspect, number>>,
  scale: number,
): Partial<Record<Aspect, number>> {
  return Object.fromEntries(Object.entries(mods).map(([aspect, n]) => [aspect, (n ?? 0) * scale]));
}

/**
 * A spell's boon or bane on someone (0.5.0): for the fight or the spell's
 * hours, fading from a point that comes later the better it is mastered.
 * `amount` is 2 in full, 1 for a partial success.
 */
export function spellEffect(
  kind: 'boon' | 'bane',
  spell: SpellDef,
  mods: Partial<Record<Aspect, number>>,
  amount: number,
  caster: Character,
  now: number,
): Effect {
  const hours = typeof spell.lasts === 'number' ? spell.lasts : FIGHT_HOURS;
  const mastery = masteryOf(caster, spell.id as SpellId);
  const by: CharacterId = caster.id;
  return {
    kind,
    mods: scaleMods(mods, amount / 2),
    since: now,
    fadeFrom: now + Math.round(hours * HOUR * (1 / 3 + (0.5 * mastery) / 100)),
    until: now + Math.round(hours * HOUR),
    spell: spell.id as SpellId,
    by,
  };
}

/**
 * What a boon's or bane's mods are worth, in points to hit or defend: shares
 * of health or nerve count for more.
 */
export function modsWorth(mods: Partial<Record<Aspect, number>>): number {
  let worth = 0;
  for (const [aspect, n] of Object.entries(mods)) {
    const v = Math.abs(n ?? 0);
    worth +=
      aspect === 'attack' || aspect === 'defense' || aspect === 'recovery'
        ? v
        : aspect === 'health' || aspect === 'stamina' || aspect === 'nerve'
          ? 5 * v
          : v / 2;
  }
  return worth;
}

/** What a foe is, for spells that strike some kinds harder: the dread are undead or demons too. */
export function familyOf(world: World, target: Combatant): CreatureFamily {
  if (target.kind === 'creature') return creatureDef(target.ref.species).family;
  const culture = world.characters.get(target.id)?.culture;
  return culture === 'grave' ? 'undead' : culture === 'infernal' ? 'demon' : 'mortal';
}

/** Damage a spell does to a foe: doubled against the families it is the bane of. */
export function spellDamage(world: World, spell: SpellDef, target: Combatant, amount: number) {
  const effect = spell.effect;
  if (effect.kind !== 'damage') return 0;
  const family = familyOf(world, target);
  if (effect.only && !effect.only.includes(family)) return 0;
  return effect.vs?.includes(family) ? amount * 2 : amount;
}

/**
 * Learns any spell the character's skill in its kind now allows, of a kind
 * they may hold (0.5.0). Only the blessed or the studied learn. Spells someone already knows as they enter the world are
 * learned `quietly` (0.3.2): no news, though their life story lists them.
 */
export function learnSpells(
  ctx: SimContext,
  character: Character,
  locationId: LocationId,
  quietly = false,
): void {
  for (const spell of SPELLS) {
    if (character.spells.includes(spell.id)) continue;
    // Common lore, or the tradition they were raised in.
    if (spell.culture !== 'generic' && spell.culture !== character.culture) continue;
    if (character.skills[kindSkill(spell.kind)] < spell.arcana) continue;
    if (!mayHold(character, spell.kind)) continue;
    // Divine magic is learned only by the clean of crime and sin (0.5.0).
    if (spell.kind === 'divine' && !isClean(character)) continue;
    character.spells.push(spell.id);
    firstMastery(character, spell, ctx.world.time);
    addDeed(character, { kind: 'spell', at: ctx.world.time, spell: spell.id });
    if (quietly) continue;
    ctx.emit(
      { type: 'magic.learn', data: { characterId: character.id, locationId, spell: spell.id } },
      [character.id],
      locationId,
    );
  }
}

/** Spells a character could cast right now without the cost alone killing or felling them. */
export function affordable(character: Character, spell: SpellDef): boolean {
  const costs = costsFor(character, spell);
  return character.stamina >= costs.stamina + 1 && character.hp > costs.health + 3;
}

export interface SpellChoice {
  readonly spell: SpellId;
  /** The one it is cast on, a foe or one of the caster's side; null for the caster, or with `on`. */
  readonly target: Combatant | null;
  /** Cast over the caster's whole side, or at all their foes (0.5.0). */
  readonly on?: 'party' | 'foes';
}

/** What a plain swing of the weapon is worth, against which spells are weighed. */
const SWING_VALUE = 0.25;
/** About how often a swing lands, against the foes adventurers meet (0.5.0). */
const SWING_LANDS = 0.6;
const SPELL_NOISE = 0.1;
/** Healing someone at death's door is worth this much, less the less hurt they are (0.5.0). */
export const HEAL_WORTH = 4;
/** Each round of casting time makes a spell worth this much less: the fight moves on (0.5.0). */
const CASTING_DELAY = 0.5;
/**
 * A cost carried for hours weighs this much on choosing a spell, and up to
 * this much more as the caster nears its cap (0.5.0): nobody spends
 * themselves down to nothing on one spell, round after round.
 */
const LASTING_WEIGHT = 0.25;
const LASTING_CARRIED = 1;

/**
 * What casting a spell would cost someone now, in the same units as what it
 * does: health and stamina spent, the risk of backlash and backfire, and a
 * lasting cost, weighing more the nearer its cap they already are (0.5.0).
 */
export function spellCost(character: Character, spell: SpellDef, now: number): number {
  const costs = costsFor(character, spell);
  const backlashOdds =
    (1 + (isDizzy(character, now) ? 2 : 0) + (isDrained(character, now) ? 2 : 0)) / 20;
  return (
    (2 * costs.health) / Math.max(1, character.hp) +
    (0.5 * costs.stamina) / Math.max(1, character.stamina) +
    1.5 * backlashOdds +
    backfireChance(character, spell.id as SpellId, now) +
    (costs.lasting
      ? LASTING_WEIGHT + LASTING_CARRIED * carriedShare(character, costs.lasting.cost, now)
      : 0)
  );
}

/** How near someone is to the cap of a lasting cost they carry, 0 to 1. */
function carriedShare(character: Character, cost: LastingCost, now: number): number {
  const def = EFFECTS[cost];
  const each = Math.abs(Object.values(def.mods)[0] ?? 0);
  const count = character.effects.filter((e) => e.kind === cost && e.until > now).length;
  return Math.min(1, (count * each) / def.cap);
}

/** The damage a swing of someone's weapon does on average, counting misses (0.5.0). */
function swingDamage(character: Character, now: number): number {
  const weapon = itemBase(character.equipment.weapon.base);
  const dice = weapon.slot === 'weapon' ? weapon.damage : '1d3';
  const dealt =
    averageRoll(dice) + modifier(character, 'might', now) + gearTotals(character).damage;
  return Math.max(1, SWING_LANDS * dealt);
}

/**
 * Utility choice of spell (ROADMAP.md Phase 4): each affordable spell is
 * worth its odds times what it would do now, minus its costs and the risk of
 * backlash and backfire; the brave weigh that risk less. Healing matters more
 * the more hurt the one healed; wards, quickening and boons against a
 * frightening fight, early; bolts to finish the weak; banes on the strongest
 * foes not already hexed. Spells on a whole side or all foes are worth their
 * sum (0.5.0), and spells that take rounds to cast are worth less. Cast if
 * the best spell beats a plain swing.
 */
export function chooseSpell(
  ctx: SimContext,
  character: Character,
  fight: SpellContext,
): SpellChoice | null {
  if (character.spells.length === 0 || fight.enemies.length === 0) return null;
  const rng = ctx.rng.magic;
  const now = ctx.world.time;

  const me = fight.allies.find((a) => a.id === character.id) ?? {
    id: character.id,
    hp: character.hp,
    maxHp: character.maxHp,
    warded: false,
    quickened: false,
    boon: false,
  };
  const allies = fight.allies.length > 0 ? fight.allies : [me];
  const hpFraction = character.hp / character.maxHp;
  const threat = fight.enemies.reduce((sum, e) => sum + e.level, 0);
  // Foes spread their blows: each of a larger side faces less of the threat.
  const share = (threat * 2) / (1 + allies.length);
  const riskWeight = 1.5 - courageOf(character, now);
  const early = fight.round === 0;
  const swing = swingDamage(character, now);

  let best: { choice: SpellChoice; value: number } | null = null;
  for (const spell of character.spells.map(spellDef)) {
    // Spells cast only out of a fight are chosen in `daily-magic.ts` (step 6).
    if (spell.used === 'daily' || !affordable(character, spell)) continue;
    const effect = spell.effect;
    // What it would do for one of the caster's side, or against one foe.
    let forAlly: (a: Ally) => number = () => 0;
    let forFoe: (f: Foe) => number = () => 0;
    switch (effect.kind) {
      case 'heal': {
        const heals = averageRoll(effect.dice);
        forAlly = (a) => {
          const hurt = a.maxHp - a.hp;
          if (hurt <= 0) return 0;
          return HEAL_WORTH * (hurt / a.maxHp) * (0.5 + 0.5 * Math.min(1, heals / hurt));
        };
        break;
      }
      case 'damage': {
        // As cast, with the caster's power behind it (0.5.0).
        const rolled = averageRoll(effect.dice) + Math.floor(spellPower(character, spell) / 15);
        const mods = effect.mods;
        forFoe = (f) => {
          const dealt = spellDamage(ctx.world, spell, f.target, rolled);
          if (dealt <= 0) return 0;
          const hex = mods && !f.hexed && dealt < f.hp ? 0.05 * modsWorth(mods) * f.level : 0;
          // Finishing a foe, or against a sturdy one, as many swings' worth as it deals (0.5.0).
          const finish = Math.min(1, dealt / Math.max(1, f.hp));
          const swings = (SWING_VALUE * Math.min(dealt, f.hp)) / swing;
          return Math.max(finish, swings) + hex;
        };
        break;
      }
      case 'ward': {
        const absorbs = averageRoll(effect.dice) / 9;
        forAlly = (a) => (a.warded ? 0 : 0.25 * share * (early ? 1 : 0.5) * absorbs);
        break;
      }
      case 'quicken': {
        const strength = (effect.attack + effect.defense) / 4;
        forAlly = (a) => (a.quickened ? 0 : 0.2 * share * (early ? 1 : 0.4) * strength);
        break;
      }
      case 'buff': {
        const worth = modsWorth(effect.mods);
        forAlly = (a) => (a.boon ? 0 : 0.05 * worth * share * (early ? 1 : 0.4));
        break;
      }
      case 'debuff': {
        const worth = modsWorth(effect.mods);
        const only = effect.only;
        forFoe = (f) =>
          f.hexed || (only && !only.includes(f.family))
            ? 0
            : 0.07 * worth * f.level * (fight.round < 3 ? 1 : 0.6);
        break;
      }
      case 'stamina':
        // Breath is given out of a fight (step 6).
        continue;
    }

    let benefit = 0;
    let target: Combatant | null = null;
    let on: 'party' | 'foes' | undefined;
    switch (spell.target) {
      case 'self':
        benefit = forAlly(me);
        break;
      case 'party':
        on = 'party';
        for (const a of allies) benefit += forAlly(a);
        break;
      case 'ally': {
        // The one it would do most for, the caster first when it is even.
        let pick: Ally = me;
        benefit = forAlly(me);
        for (const a of allies) {
          const b = forAlly(a);
          if (b > benefit) [pick, benefit] = [a, b];
        }
        if (pick.id !== character.id) target = { kind: 'character', id: pick.id };
        break;
      }
      case 'foes':
        on = 'foes';
        for (const f of fight.enemies) benefit += forFoe(f);
        break;
      case 'foe': {
        // Bolts finish the weakest they can hurt; banes fall on the strongest.
        let pick: Foe | null = null;
        for (const f of fight.enemies) {
          const b = forFoe(f);
          if (b > benefit) [pick, benefit] = [f, b];
        }
        if (!pick) continue;
        target = pick.target;
        break;
      }
    }
    if (benefit <= 0) continue;
    // Drawing the foe's life heals the caster too (0.5.0).
    if (effect.kind === 'damage' && effect.leech) {
      benefit += 1.5 * (1 - hpFraction) * Math.min(1, averageRoll(effect.dice) / 10);
    }
    benefit /= 1 + CASTING_DELAY * (spell.castTime ?? 0);

    const odds = successChance(character, spell, now);
    const value =
      odds * benefit - spellCost(character, spell, now) * riskWeight + rng.gaussian(0, SPELL_NOISE);
    if (!best || value > best.value) {
      best = { choice: { spell: spell.id as SpellId, target, ...(on ? { on } : {}) }, value };
    }
  }
  return best && best.value > SWING_VALUE ? best.choice : null;
}

/** One of the caster's side, as the caster sees them when choosing a spell (0.5.0). */
export interface Ally {
  readonly id: CharacterId;
  readonly hp: number;
  readonly maxHp: number;
  readonly warded: boolean;
  readonly quickened: boolean;
  /** Under a spell's boon already. */
  readonly boon: boolean;
}

/** A foe still standing, with a rough level comparable to a creature's. */
export interface Foe {
  readonly target: Combatant;
  readonly hp: number;
  readonly level: number;
  readonly family: CreatureFamily;
  /** Under a spell's bane already (0.5.0). */
  readonly hexed: boolean;
}

/** What a caster can see of the fight when choosing a spell. */
export interface SpellContext {
  readonly round: number;
  /** Their own side's characters still in the fight, themselves among them (0.5.0). */
  readonly allies: readonly Ally[];
  readonly enemies: readonly Foe[];
}
