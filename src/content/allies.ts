import type { CreatureId } from './creatures';

/**
 * Allies (0.4.1, ROADMAP.md "Body and Soul", step 2): creatures that fight or
 * scout for a character. War hounds and hawks are bought as a service at a
 * trading house (not traded as goods); beasts are tamed by those who hunt and
 * track. Each fights with its creature's numbers (`creatures.ts`).
 */

/** A hound or tamed beast fights at its owner's side; a hawk scouts ahead. */
export type AllyRole = 'fighter' | 'scout';

export interface AllyDef {
  readonly species: CreatureId;
  readonly role: AllyRole;
  /** What a trading house asks for one; null for those only tamed. */
  readonly price: number | null;
  /** Food money a day. */
  readonly upkeep: number;
}

// prettier-ignore
export const ALLIES = [
  { species: 'war-hound', role: 'fighter', price: 120, upkeep: 0.5 },
  { species: 'hawk', role: 'scout', price: 90, upkeep: 0.3 },
  // Tamed: they hunt for much of their own food.
  { species: 'wolf', role: 'fighter', price: null, upkeep: 0.3 },
  { species: 'warg', role: 'fighter', price: null, upkeep: 0.4 },
] as const satisfies readonly AllyDef[];

export function allyDef(species: CreatureId): AllyDef | undefined {
  return (ALLIES as readonly AllyDef[]).find((a) => a.species === species);
}

/** Names allies are given, by kind. */
// prettier-ignore
export const ALLY_NAMES: Readonly<Record<'hound' | 'hawk' | 'beast', readonly string[]>> = {
  hound: [
    'Grip', 'Fang', 'Brindle', 'Rook', 'Bran', 'Tess', 'Hob', 'Duke', 'Ash', 'Bolt',
    'Moss', 'Scar', 'Juno', 'Rust', 'Bear', 'Pike', 'Wren', 'Flint', 'Sable', 'Thorn',
  ],
  hawk: [
    'Kestrel', 'Swift', 'Talon', 'Sky', 'Arrow', 'Gale', 'Dusk', 'Feather', 'Shrike', 'Merle',
    'Storm', 'Quill',
  ],
  beast: [
    'Greyback', 'Shadow', 'Ember', 'Howl', 'Frost', 'Old Tooth', 'Smoke', 'Ghost', 'Cinder',
    'Bramble', 'Nightpaw', 'Ruin',
  ],
};
