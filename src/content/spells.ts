import type { CreatureFamily } from './creatures';
import type { CultureId } from './cultures';
import type { Aspect } from './effects';
import type { MagicKind } from './magic';
import type { StatId } from './stats';

/**
 * Spells (WORLD.md §4; the 0.5.0 list is in docs/SPELLS-0.5.0.md). Magic is a
 * gamble: every spell has a cost, and the casting roll can succeed,
 * half-work, fail, or backlash.
 */

/** A cost that lasts as long as the spell's effect, by kind (0.5.0): `effects.ts`. */
export type LastingCost = 'weary' | 'sapped' | 'withered';

export interface SpellCosts {
  readonly stamina?: number;
  readonly health?: number;
  /** A temporary loss to an attribute, for some hours. */
  readonly drain?: { readonly stat: StatId; readonly amount: number; readonly hours: number };
  /** Minutes of dizziness. */
  readonly dizzy?: number;
  /** A cost carried for some hours, by kind (0.5.0). */
  readonly lasting?: { readonly cost: LastingCost; readonly hours: number };
}

export type SpellEffect =
  /**
   * Damage: doubled against the families in `vs`, none to any but `only`,
   * the caster healed as much for `leech`, and `mods` laid on the foe for
   * the fight.
   */
  | {
      readonly kind: 'damage';
      readonly dice: string;
      readonly vs?: readonly CreatureFamily[];
      readonly only?: readonly CreatureFamily[];
      readonly leech?: boolean;
      readonly mods?: Partial<Record<Aspect, number>>;
    }
  /** Heals. */
  | { readonly kind: 'heal'; readonly dice: string }
  /** Bonus to hit and defense for the rest of the fight. */
  | { readonly kind: 'quicken'; readonly attack: number; readonly defense: number }
  /** Absorbs incoming damage until spent. */
  | { readonly kind: 'ward'; readonly dice: string }
  /** A boon on allies (0.5.0). */
  | { readonly kind: 'buff'; readonly mods: Partial<Record<Aspect, number>> }
  /** A bane on foes (0.5.0), doing to `only` those families if given. */
  | {
      readonly kind: 'debuff';
      readonly mods: Partial<Record<Aspect, number>>;
      readonly only?: readonly CreatureFamily[];
    }
  /** Breath back (0.5.0). */
  | { readonly kind: 'stamina'; readonly dice: string };

/** Whom a spell is cast on (0.5.0): the caster, one of their side, all of it, one foe, all foes. */
export type SpellTarget = 'self' | 'ally' | 'party' | 'foe' | 'foes';

export interface SpellDef {
  readonly id: string;
  /** Its kind of magic (0.5.0): cast and learned with that kind's skill. */
  readonly kind: MagicKind;
  readonly culture: CultureId;
  readonly name: string;
  readonly target: SpellTarget;
  readonly effect: SpellEffect;
  /** How long its effect lasts: at once, for the fight, or hours. */
  readonly lasts: 'now' | 'fight' | number;
  /** The casting roll must reach this. */
  readonly difficulty: number;
  readonly costs: SpellCosts;
  /** Skill in its kind needed to learn it (named for arcana, high magic's skill). */
  readonly arcana: number;
  /** High magic: rounds of casting before it goes off (0.5.0). */
  readonly castTime?: number;
  /** Cast in a fight, out of one, or either. */
  readonly used: 'battle' | 'daily' | 'both';
}

/** A lasting cost "for the fight" is carried this many hours after it. */
const FIGHT = 0.25;

// prettier-ignore
export const SPELLS = [
  // High magic: studied, powerful, costly; the only kind with casting time.
  { id: 'ember-bolt', kind: 'high', culture: 'generic', name: 'Ember Bolt', target: 'foe', effect: { kind: 'damage', dice: '2d6' }, lasts: 'now', difficulty: 12, costs: { stamina: 3, dizzy: 15 }, arcana: 15, used: 'battle' },
  { id: 'mend-flesh', kind: 'high', culture: 'generic', name: 'Mend Flesh', target: 'ally', effect: { kind: 'heal', dice: '2d6+3' }, lasts: 'now', difficulty: 11, costs: { stamina: 4, health: 1 }, arcana: 25, castTime: 1, used: 'both' },
  { id: 'enfeeble', kind: 'high', culture: 'generic', name: 'Enfeeble', target: 'foe', effect: { kind: 'debuff', mods: { attack: -2, defense: -2 } }, lasts: 'fight', difficulty: 13, costs: { stamina: 3, drain: { stat: 'spirit', amount: 2, hours: FIGHT } }, arcana: 30, castTime: 1, used: 'battle' },
  { id: 'quickening', kind: 'high', culture: 'generic', name: 'Quickening', target: 'ally', effect: { kind: 'quicken', attack: 2, defense: 2 }, lasts: 'fight', difficulty: 13, costs: { stamina: 1, drain: { stat: 'agility', amount: 3, hours: 3 } }, arcana: 35, castTime: 1, used: 'battle' },
  { id: 'ward-of-ash', kind: 'high', culture: 'generic', name: 'Ward of Ash', target: 'ally', effect: { kind: 'ward', dice: '2d6+2' }, lasts: 'fight', difficulty: 12, costs: { stamina: 6 }, arcana: 45, castTime: 1, used: 'battle' },
  { id: 'chain-of-sparks', kind: 'high', culture: 'generic', name: 'Chain of Sparks', target: 'foes', effect: { kind: 'damage', dice: '1d6' }, lasts: 'now', difficulty: 14, costs: { stamina: 6, dizzy: 20, drain: { stat: 'wits', amount: 2, hours: 1 } }, arcana: 50, castTime: 1, used: 'battle' },
  { id: 'arcane-bulwark', kind: 'high', culture: 'generic', name: 'Arcane Bulwark', target: 'party', effect: { kind: 'buff', mods: { defense: 1, health: 0.1 } }, lasts: 4, difficulty: 15, costs: { stamina: 4, drain: { stat: 'wits', amount: 3, hours: 4 } }, arcana: 60, castTime: 2, used: 'daily' },
  { id: 'starfire-lance', kind: 'high', culture: 'generic', name: 'Starfire Lance', target: 'foe', effect: { kind: 'damage', dice: '6d6' }, lasts: 'now', difficulty: 16, costs: { stamina: 8, health: 2, dizzy: 30 }, arcana: 70, castTime: 1, used: 'battle' },
  // Divine magic: healing and protection, holy force against the undead and demons; cheap.
  { id: 'laying-on-of-hands', kind: 'divine', culture: 'generic', name: 'Laying On of Hands', target: 'ally', effect: { kind: 'heal', dice: '2d4+2' }, lasts: 'now', difficulty: 10, costs: { stamina: 2 }, arcana: 10, used: 'both' },
  { id: 'smite-the-unholy', kind: 'divine', culture: 'generic', name: 'Smite the Unholy', target: 'foe', effect: { kind: 'damage', dice: '2d6', vs: ['undead', 'demon'] }, lasts: 'now', difficulty: 12, costs: { stamina: 3 }, arcana: 20, used: 'battle' },
  { id: 'benediction', kind: 'divine', culture: 'generic', name: 'Benediction', target: 'party', effect: { kind: 'buff', mods: { nerve: 0.15, recovery: 0.2 } }, lasts: 6, difficulty: 11, costs: { stamina: 2, lasting: { cost: 'weary', hours: 6 } }, arcana: 25, used: 'daily' },
  { id: 'shield-of-faith', kind: 'divine', culture: 'generic', name: 'Shield of Faith', target: 'party', effect: { kind: 'ward', dice: '1d6+2' }, lasts: 'fight', difficulty: 13, costs: { stamina: 5, lasting: { cost: 'weary', hours: FIGHT } }, arcana: 40, used: 'battle' },
  { id: 'mercy', kind: 'divine', culture: 'generic', name: 'Mercy', target: 'party', effect: { kind: 'heal', dice: '1d6+2' }, lasts: 'now', difficulty: 14, costs: { stamina: 6, lasting: { cost: 'weary', hours: 2 } }, arcana: 50, used: 'both' },
  { id: 'purifying-light', kind: 'divine', culture: 'generic', name: 'Purifying Light', target: 'foes', effect: { kind: 'damage', dice: '1d8', only: ['undead', 'demon'] }, lasts: 'now', difficulty: 14, costs: { stamina: 6, dizzy: 10 }, arcana: 55, used: 'battle' },
  { id: 'thunder-rune', kind: 'divine', culture: 'norse', name: 'Thunder Rune', target: 'foe', effect: { kind: 'damage', dice: '2d8' }, lasts: 'now', difficulty: 13, costs: { stamina: 4, dizzy: 10 }, arcana: 30, used: 'battle' },
  { id: 'oath-rune', kind: 'divine', culture: 'norse', name: 'Oath Rune', target: 'party', effect: { kind: 'buff', mods: { attack: 1 } }, lasts: 'fight', difficulty: 13, costs: { stamina: 4, lasting: { cost: 'weary', hours: FIGHT } }, arcana: 45, used: 'battle' },
  { id: 'ofuda-ward', kind: 'divine', culture: 'japonic', name: 'Ofuda Ward', target: 'ally', effect: { kind: 'ward', dice: '2d6+3' }, lasts: 'fight', difficulty: 12, costs: { stamina: 5 }, arcana: 40, used: 'battle' },
  { id: 'harae', kind: 'divine', culture: 'japonic', name: 'Harae', target: 'foes', effect: { kind: 'debuff', mods: { attack: -1, nerve: -0.15 }, only: ['undead', 'demon'] }, lasts: 'fight', difficulty: 12, costs: { stamina: 3, lasting: { cost: 'weary', hours: FIGHT } }, arcana: 35, used: 'battle' },
  // Druidic magic: healing, binding and easing, from nature.
  { id: 'thornlash', kind: 'druidic', culture: 'generic', name: 'Thornlash', target: 'foe', effect: { kind: 'damage', dice: '1d6+1', mods: { defense: -1 } }, lasts: 'fight', difficulty: 11, costs: { stamina: 2, lasting: { cost: 'sapped', hours: FIGHT } }, arcana: 10, used: 'battle' },
  { id: 'verdant-mending', kind: 'druidic', culture: 'generic', name: 'Verdant Mending', target: 'ally', effect: { kind: 'heal', dice: '1d8+2' }, lasts: 'now', difficulty: 11, costs: { stamina: 3, lasting: { cost: 'sapped', hours: 2 } }, arcana: 20, used: 'both' },
  { id: 'barkskin', kind: 'druidic', culture: 'generic', name: 'Barkskin', target: 'ally', effect: { kind: 'buff', mods: { defense: 2 } }, lasts: 2, difficulty: 12, costs: { stamina: 3, lasting: { cost: 'sapped', hours: 2 } }, arcana: 30, used: 'both' },
  { id: 'wild-vigor', kind: 'druidic', culture: 'generic', name: 'Wild Vigor', target: 'party', effect: { kind: 'stamina', dice: '2d4' }, lasts: 'now', difficulty: 12, costs: { stamina: 3, lasting: { cost: 'sapped', hours: 3 } }, arcana: 35, used: 'daily' },
  { id: 'swarm', kind: 'druidic', culture: 'generic', name: 'Swarm', target: 'foes', effect: { kind: 'damage', dice: '1d4', mods: { attack: -1 } }, lasts: 'fight', difficulty: 13, costs: { stamina: 5, lasting: { cost: 'sapped', hours: FIGHT } }, arcana: 45, used: 'battle' },
  { id: 'foxfire', kind: 'druidic', culture: 'japonic', name: 'Foxfire', target: 'foe', effect: { kind: 'damage', dice: '2d6+1' }, lasts: 'now', difficulty: 12, costs: { stamina: 3, dizzy: 10 }, arcana: 20, used: 'battle' },
  { id: 'song-of-leaves', kind: 'druidic', culture: 'sylvan', name: 'Song of Leaves', target: 'party', effect: { kind: 'buff', mods: { agility: 1, nerve: 0.1 } }, lasts: 4, difficulty: 12, costs: { stamina: 3, lasting: { cost: 'sapped', hours: 4 } }, arcana: 25, used: 'daily' },
  { id: 'heartwood', kind: 'druidic', culture: 'sylvan', name: 'Heartwood', target: 'ally', effect: { kind: 'heal', dice: '3d6+2' }, lasts: 'now', difficulty: 13, costs: { stamina: 5, lasting: { cost: 'sapped', hours: 4 } }, arcana: 40, used: 'both' },
  { id: 'spirit-of-the-herd', kind: 'druidic', culture: 'steppe', name: 'Spirit of the Herd', target: 'party', effect: { kind: 'buff', mods: { stamina: 0.15, recovery: 0.2 } }, lasts: 6, difficulty: 12, costs: { stamina: 3, lasting: { cost: 'sapped', hours: 6 } }, arcana: 25, used: 'daily' },
  { id: 'hawks-eye', kind: 'druidic', culture: 'steppe', name: "Hawk's Eye", target: 'party', effect: { kind: 'buff', mods: { attack: 1 } }, lasts: 'fight', difficulty: 12, costs: { stamina: 3, lasting: { cost: 'sapped', hours: FIGHT } }, arcana: 35, used: 'battle' },
  // Dark magic: destruction, draining and dread, paid in blood.
  { id: 'grave-chill', kind: 'dark', culture: 'generic', name: 'Grave Chill', target: 'foe', effect: { kind: 'damage', dice: '2d4', mods: { attack: -1 } }, lasts: 'fight', difficulty: 11, costs: { health: 2 }, arcana: 10, used: 'battle' },
  { id: 'drain-life', kind: 'dark', culture: 'generic', name: 'Drain Life', target: 'foe', effect: { kind: 'damage', dice: '1d8', leech: true }, lasts: 'now', difficulty: 13, costs: { health: 1, lasting: { cost: 'withered', hours: 1 } }, arcana: 25, used: 'battle' },
  { id: 'wither', kind: 'dark', culture: 'generic', name: 'Wither', target: 'foe', effect: { kind: 'debuff', mods: { health: -0.2, attack: -1 } }, lasts: 'fight', difficulty: 13, costs: { health: 3, lasting: { cost: 'withered', hours: FIGHT } }, arcana: 35, used: 'battle' },
  { id: 'dread-aura', kind: 'dark', culture: 'generic', name: 'Dread Aura', target: 'foes', effect: { kind: 'debuff', mods: { nerve: -0.2, attack: -1 } }, lasts: 'fight', difficulty: 14, costs: { health: 4, lasting: { cost: 'withered', hours: FIGHT } }, arcana: 45, used: 'battle' },
  { id: 'black-flame', kind: 'dark', culture: 'generic', name: 'Black Flame', target: 'foe', effect: { kind: 'damage', dice: '3d6' }, lasts: 'now', difficulty: 15, costs: { health: 5, dizzy: 20 }, arcana: 60, used: 'battle' },
  { id: 'bone-ward', kind: 'dark', culture: 'grave', name: 'Bone Ward', target: 'self', effect: { kind: 'ward', dice: '2d6+2' }, lasts: 'fight', difficulty: 12, costs: { health: 3 }, arcana: 30, used: 'battle' },
  { id: 'hellfire', kind: 'dark', culture: 'infernal', name: 'Hellfire', target: 'foes', effect: { kind: 'damage', dice: '2d6' }, lasts: 'now', difficulty: 15, costs: { health: 6, dizzy: 20, lasting: { cost: 'withered', hours: 1 } }, arcana: 55, used: 'battle' },
  // Low magic: folk magic, cheap, unreliable and slight.
  { id: 'hedge-charm', kind: 'low', culture: 'generic', name: 'Hedge Charm', target: 'ally', effect: { kind: 'buff', mods: { nerve: 0.1, defense: 1 } }, lasts: 4, difficulty: 13, costs: { stamina: 1 }, arcana: 5, used: 'daily' },
  { id: 'poultice-chant', kind: 'low', culture: 'generic', name: 'Poultice Chant', target: 'ally', effect: { kind: 'heal', dice: '1d4+1' }, lasts: 'now', difficulty: 13, costs: { stamina: 2 }, arcana: 10, used: 'both' },
  { id: 'evil-eye', kind: 'low', culture: 'generic', name: 'Evil Eye', target: 'foe', effect: { kind: 'debuff', mods: { attack: -1 } }, lasts: 'fight', difficulty: 13, costs: { stamina: 1 }, arcana: 15, used: 'battle' },
  { id: 'knot-of-breath', kind: 'low', culture: 'generic', name: 'Knot of Breath', target: 'ally', effect: { kind: 'stamina', dice: '1d4+1' }, lasts: 'now', difficulty: 12, costs: { health: 1 }, arcana: 20, used: 'daily' },
  { id: 'forge-luck', kind: 'low', culture: 'deephold', name: 'Forge-Luck', target: 'ally', effect: { kind: 'buff', mods: { attack: 1 } }, lasts: 6, difficulty: 13, costs: { stamina: 2 }, arcana: 20, used: 'daily' },
  { id: 'rune-of-warding', kind: 'low', culture: 'norse', name: 'Rune of Warding', target: 'ally', effect: { kind: 'ward', dice: '2d6+3' }, lasts: 'fight', difficulty: 12, costs: { stamina: 5 }, arcana: 35, used: 'battle' },
] as const satisfies readonly SpellDef[];

export type SpellId = (typeof SPELLS)[number]['id'];

export function spellDef(id: SpellId): SpellDef {
  return SPELLS.find((s) => s.id === id)!;
}
