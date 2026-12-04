import type { CultureId } from './cultures';
import type { SkillId } from './skills';

/**
 * The five kinds of magic (0.5.0, MAGIC-0.5.0.md §2): high magic, studied;
 * divine, by blessing or strong faith; druidic, from nature; dark, from death
 * and sacrifice; and low, the folk magic anyone may try. Each has its own
 * skill. Holy and dark are opposites: nobody holds both.
 */
export const MAGIC_KINDS = ['high', 'divine', 'druidic', 'dark', 'low'] as const;
export type MagicKind = (typeof MAGIC_KINDS)[number];

export interface MagicKindDef {
  readonly id: MagicKind;
  /** "druidic magic". */
  readonly name: string;
  /** The skill its spells are cast and learned with. */
  readonly skill: SkillId;
  /** How it is come by (MAGIC-0.5.0.md §2). */
  readonly obtained: string;
  /** Whether it can be studied, as well as come by through a blessing. */
  readonly studied: boolean;
  /** How quickly it is learned, against high magic's slow study: below 1 harder, above easier. */
  readonly ease: number;
}

// prettier-ignore
export const MAGIC: Readonly<Record<MagicKind, MagicKindDef>> = {
  high: { id: 'high', name: 'high magic', skill: 'arcana', obtained: 'study, demanding logic and willpower', studied: true, ease: 0.8 },
  divine: { id: 'divine', name: 'divine magic', skill: 'divine', obtained: 'a blessing, or strong faith', studied: false, ease: 1 },
  druidic: { id: 'druidic', name: 'druidic magic', skill: 'druidic', obtained: 'a blessing, study, or a bond with nature', studied: true, ease: 1 },
  dark: { id: 'dark', name: 'dark magic', skill: 'dark', obtained: 'a dark blessing, or study', studied: true, ease: 1 },
  low: { id: 'low', name: 'low magic', skill: 'low', obtained: 'simple learning, or an affinity', studied: true, ease: 1.5 },
};

/** The skill a kind of magic is cast with. */
export function kindSkill(kind: MagicKind): SkillId {
  return MAGIC[kind].skill;
}

/** Whether two kinds can never be held together: holy and dark. */
export function opposed(a: MagicKind, b: MagicKind): boolean {
  return (a === 'divine' && b === 'dark') || (a === 'dark' && b === 'divine');
}

/**
 * Each culture's leanings toward each kind (MAGIC-0.5.0.md §4, "Affinities by
 * culture"), as weights: how likely its people are to be blessed in a kind,
 * to take it up, and how quickly they learn it. Dark magic is rare
 * everywhere but among the grave and infernal, who can never hold divine.
 */
// prettier-ignore
const AFFINITIES: Readonly<Record<string, Readonly<Record<MagicKind, number>>>> = {
  generic:  { high: 0.35, low: 0.35, divine: 0.25, druidic: 0.25, dark: 0.03 },
  sylvan:   { druidic: 1,   high: 0.25, low: 0.2,  divine: 0.2,  dark: 0.08 },
  deephold: { low: 0.6,     high: 0.6,  divine: 0.15, druidic: 0.1, dark: 0.03 },
  steppe:   { druidic: 0.6, high: 0.6,  low: 0.2,  divine: 0.2,  dark: 0.03 },
  japonic:  { druidic: 0.6, divine: 0.4, high: 0.3, low: 0.25,   dark: 0.03 },
  norse:    { low: 0.5,     divine: 0.5, high: 0.25, druidic: 0.2, dark: 0.1 },
  grave:    { dark: 1,      high: 0.05, low: 0.05, druidic: 0.02, divine: 0 },
  infernal: { dark: 1,      high: 0.05, low: 0.05, druidic: 0.02, divine: 0 },
};

/** A culture's leanings; a culture from a content pack without its own leans as the generic do. */
export function affinitiesOf(culture: CultureId | string): Readonly<Record<MagicKind, number>> {
  return AFFINITIES[culture] ?? AFFINITIES.generic!;
}

/**
 * How quickly someone of a culture learns a kind: its ease, swayed by the
 * culture's leaning (from 0.6 for none to 1.4 for the strongest).
 */
export function learnPace(culture: CultureId | string, kind: MagicKind): number {
  return MAGIC[kind].ease * (0.6 + 0.8 * affinitiesOf(culture)[kind]);
}

/** The kind a culture leans to most: what today's gifted become blessed in. */
export function strongestKind(culture: CultureId | string): MagicKind {
  const leanings = affinitiesOf(culture);
  return MAGIC_KINDS.reduce(
    (best, kind) => (leanings[kind] > leanings[best] ? kind : best),
    'high',
  );
}
