import {
  affinitiesOf,
  kindSkill,
  learnPace,
  MAGIC,
  MAGIC_KINDS,
  spellDef,
  type MagicKind,
  type SpellDef,
  type SpellId,
} from '../../content';
import { YEAR } from '../core/time';
import type { SimContext } from '../context';
import type { Character, LocationId } from '../model';
import { learnSpells, mayHold } from './magic';
import { effectiveSkill, practice } from './progress';

/**
 * Ways to learn magic, and mastery (0.5.0, ROADMAP.md step 3). Each kind is
 * come by its own way: high magic only by study at an academy, slow and
 * demanding wits and spirit; divine by devotion at a shrine, for the blessed
 * or the deeply faithful, and only while clean of crime and sin; druidic by
 * study or a bond with nature, time spent in the wilds; dark by study; low by
 * simple learning, picked up from the townsfolk at the tavern.
 *
 * Mastery is per spell, from 0 to 100. Study and devotion bring a spell up to
 * half of it at most; the rest comes only from casting it. Every spell known
 * slows the mastery of all of them, so breadth costs depth, and a spell left
 * uncast for a year starts to slip.
 */

/** How someone comes to learn a kind of magic. */
export type LearnWay = 'study' | 'devotion' | 'nature' | 'folk';

/** Skill in a kind per hour of each way, before the kind's pace and the learner's gifts. */
const WAY_PER_HOUR: Readonly<Record<LearnWay, number>> = {
  study: 0.25,
  devotion: 0.12,
  nature: 0.05,
  folk: 0.04,
};
/**
 * Skill in a kind folk learning and a bond with nature reach at most, short of
 * a blessing in it: going deeper takes study.
 */
const WAY_CAP: Readonly<Partial<Record<LearnWay, number>>> = { folk: 35, nature: 50 };
/** The blessed learn their blessing's kind this much faster. */
const BLESSED_PACE = 2;
/** A leaning this strong lets someone take up a kind by nature or folk learning unblessed. */
const NATURAL_LEANING = 0.5;
/** ... and only the curious among them take it up unprompted (0.5.0, step 4). */
const CURIOUS = 0.6;
/** How much a kind already begun draws a scholar on, and the skill past which it draws them less. */
const BEGUN = 1.5;
const DEEP = 60;
/** Sins below this still count as clean, for divine magic. */
const CLEAN_SINS = 0.05;

/** Mastery study, devotion and time can bring a spell to; beyond it only casting helps. */
export const PASSIVE_CAP = 50;
/** Mastery gained on a spell for each point of skill a passive way brought. */
const PASSIVE_PER_SKILL = 1;
/** Mastery a cast brings a spell, at none; less the more mastered. */
const CAST_GAIN = 0.25;
/** How much each spell known beyond the first slows mastery of all of them. */
const BREADTH = 0.15;
/** Mastery lost a year to a spell left uncast for longer than a year, never below this floor. */
const DISUSE_PER_YEAR = 15;
const DISUSE_FLOOR = 20;
/** Share of a spell's power from its mastery; the rest from skill in its kind. */
const MASTERY_SHARE = 0.7;

/** Mastery of a spell, 0 if not known. */
export function masteryOf(character: Character, spell: SpellId): number {
  return character.mastery[spell]?.level ?? 0;
}

/**
 * How well someone casts a spell, 0 to 100 or so: mostly their mastery of it,
 * and some of their skill in its kind (with what gear adds).
 */
export function spellPower(character: Character, spell: SpellDef): number {
  return (
    MASTERY_SHARE * masteryOf(character, spell.id as SpellId) +
    (1 - MASTERY_SHARE) * effectiveSkill(character, kindSkill(spell.kind))
  );
}

/** How much more slowly someone who knows many spells masters each. */
function breadth(character: Character): number {
  return 1 + BREADTH * Math.max(0, character.spells.length - 1);
}

/** A spell just learned: a start, from what they know of its kind. */
export function firstMastery(character: Character, spell: SpellDef, now: number): void {
  const skill = character.skills[kindSkill(spell.kind)];
  character.mastery[spell.id as SpellId] = {
    level: Math.min(PASSIVE_CAP, 5 + skill / 4),
    castAt: now,
  };
}

/** A cast hones the spell: the less mastered, the more it teaches. */
export function honeByCasting(character: Character, spell: SpellId, now: number): void {
  const m = (character.mastery[spell] ??= { level: 0, castAt: now });
  m.level = Math.min(100, m.level + (CAST_GAIN * (1 - m.level / 100)) / breadth(character));
  m.castAt = now;
}

/** Study and devotion bring a kind's known spells along, up to half their mastery. */
function honePassively(character: Character, kind: MagicKind, skill: number): void {
  const gain = (skill * PASSIVE_PER_SKILL) / breadth(character);
  for (const id of character.spells) {
    if (spellDef(id).kind !== kind) continue;
    const m = character.mastery[id];
    if (m && m.level < PASSIVE_CAP) m.level = Math.min(PASSIVE_CAP, m.level + gain);
  }
}

/** Free of crime and sin, as divine magic asks. */
export function isClean(character: Character): boolean {
  return character.outlaw === null && character.sins < CLEAN_SINS;
}

/**
 * The kind someone studies at an academy: of the kinds that can be studied
 * and they may hold, the one their culture leans to, their blessing above
 * all, and one already begun before a new one; but once deep in a kind, a
 * long-lived scholar may turn to a second.
 */
export function studyKind(character: Character): MagicKind | null {
  const leanings = affinitiesOf(character.culture);
  let best: MagicKind | null = null;
  let bestScore = 0;
  for (const kind of MAGIC_KINDS) {
    if (!MAGIC[kind].studied || !mayHold(character, kind)) continue;
    const skill = character.skills[kindSkill(kind)];
    const score =
      leanings[kind] *
      (character.blessing === kind ? 3 : 1) *
      (skill > 0 ? BEGUN : 1) *
      (skill > DEEP ? Math.max(0.1, 1 - (skill - DEEP) / 50) : 1);
    if (score > bestScore) {
      best = kind;
      bestScore = score;
    }
  }
  return best;
}

/** Whether someone takes up a kind by nature or folk learning: blessed in it, already in it, or curious and leaning to it. */
function drawnTo(character: Character, kind: MagicKind): boolean {
  if (!mayHold(character, kind)) return false;
  return (
    character.blessing === kind ||
    character.skills[kindSkill(kind)] > 0 ||
    (affinitiesOf(character.culture)[kind] >= NATURAL_LEANING &&
      character.traits.curiosity >= CURIOUS)
  );
}

/** The kind a way teaches someone, or null if it teaches them nothing. */
export function kindByWay(character: Character, way: LearnWay): MagicKind | null {
  switch (way) {
    case 'study':
      return studyKind(character);
    case 'devotion':
      return mayHold(character, 'divine') && isClean(character) ? 'divine' : null;
    case 'nature':
      return drawnTo(character, 'druidic') ? 'druidic' : null;
    case 'folk':
      return drawnTo(character, 'low') ? 'low' : null;
  }
}

/**
 * Hours spent one way teach a kind of magic: skill in it, its known spells'
 * mastery up to half, and any spell the skill now allows.
 */
export function learnByWay(
  ctx: SimContext,
  character: Character,
  way: LearnWay,
  hours: number,
  locationId: LocationId,
): void {
  const kind = kindByWay(character, way);
  if (!kind) return;
  let rate =
    WAY_PER_HOUR[way] *
    learnPace(character.culture, kind) *
    (character.blessing === kind ? BLESSED_PACE : 1);
  // High magic demands logic and willpower; devotion is as deep as faith.
  if (kind === 'high') {
    rate *= Math.max(0.4, Math.min(1.5, (character.stats.wits + character.stats.spirit) / 24));
  }
  if (way === 'devotion') rate *= character.blessing === 'divine' ? 1 : character.faith;
  const skill = kindSkill(kind);
  const before = character.skills[skill];
  const cap = character.blessing === kind ? undefined : WAY_CAP[way];
  if (cap !== undefined && before >= cap) return;
  practice(ctx, character, skill, rate * hours, locationId);
  honePassively(character, kind, character.skills[skill] - before);
  learnSpells(ctx, character, locationId);
}

/** A day's wear on spells left uncast for over a year. */
export function wearDisused(character: Character, now: number): void {
  for (const id of character.spells) {
    const m = character.mastery[id];
    if (!m || m.level <= DISUSE_FLOOR || now - m.castAt <= YEAR) continue;
    m.level = Math.max(DISUSE_FLOOR, m.level - DISUSE_PER_YEAR / 360);
  }
}
