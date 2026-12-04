import type { AffixId, CreatureId, SpellId } from '../../content';
import type { Combatant } from './events';
import type { DelveProgress, LootItem } from './character';
import type { CharacterId, EncounterId, LocationId } from './ids';

/**
 * Names a creature in a fight. Creatures only exist while fighting; afterwards
 * they are counts in a dungeon's population again, so events carry this
 * description rather than an ID.
 */
export interface CreatureRef {
  readonly species: CreatureId;
  readonly affix: AffixId | null;
  /** 1, 2, 3… among foes of the same species in the fight; 0 if it is the only one. */
  readonly ordinal: number;
  /** An ally's name, and whose it is (0.4.1): "Grip", a war hound. */
  readonly name?: string;
  readonly ownerId?: CharacterId;
}

/**
 * Whose a creature fighting on someone's side is (0.4.1): a character's own
 * ally, or a soldier a lord lent for this one fight, who goes back to the
 * garrison after.
 */
export type AllyTie =
  | { readonly kind: 'ally'; readonly ownerId: CharacterId; readonly name: string }
  | { readonly kind: 'lent'; readonly fortressId: LocationId };

export type Side = 0 | 1;

/** One combatant's numbers in a fight (ARCHITECTURE.md §4.3: plain data). */
export interface FighterState {
  readonly side: Side;
  readonly attack: number;
  readonly damage: string;
  readonly damageBonus: number;
  readonly defense: number;
  readonly agility: number;
  /** Tries to flee below this fraction of hit points. */
  readonly fleeBelow: number;
  hp: number;
  readonly maxHp: number;
  /** Null for creatures, which never tire. */
  stamina: number | null;
  /** Magical protection that absorbs damage until spent. */
  ward: number;
  out: null | 'dead' | 'fled';
  /** A spell's bane on a creature for the rest of the fight (0.5.0): characters carry theirs as effects. */
  hex?: Hex;
}

/** What a bane does to a creature in a fight (0.5.0): to hit, to defend, and how soon it runs. */
export interface Hex {
  readonly attack: number;
  readonly defense: number;
  /** Added to the share of hit points below which it flees. */
  readonly flee: number;
}

/** A spell being cast over several rounds (0.5.0): high magic takes time, and a blow can break it. */
export interface Casting {
  readonly spell: SpellId;
  readonly target: Combatant | null;
  readonly on?: 'party' | 'foes';
  /** Rounds still to go, counting the one in which it goes off. */
  rounds: number;
}

export interface EncounterSide {
  readonly characters: CharacterId[];
  readonly creatures: {
    readonly ref: CreatureRef;
    readonly fighter: FighterState;
    /** Set for allies: a character's own, or a lord's soldier lent (0.4.1). */
    readonly tie?: AllyTie;
  }[];
}

/**
 * A fight between two sides (ROADMAP.md Phase 5): a party against a dungeon's
 * creatures, outlaws against travelers, bounty hunters against an outlaw.
 */
export interface Encounter {
  readonly id: EncounterId;
  /**
   * A delve; outlaws' ambush; a hunt for an outlaw; creatures roaming the
   * roads falling on travelers (`waylay`); a raid on a town; a lord's patrol
   * catching outlaws; one of the afflicted, turned beast under the full
   * moon, falling on whoever is about (0.4.1).
   */
  readonly kind: 'delve' | 'ambush' | 'hunt' | 'waylay' | 'raid' | 'patrol' | 'beast';
  readonly locationId: LocationId;
  readonly sides: readonly [EncounterSide, EncounterSide];
  round: number;
  readonly startedAt: number;
  /** Characters who have left the fight: dead, fled, or taken alive by hunters (0.3.0). */
  out: Partial<Record<CharacterId, 'dead' | 'fled' | 'captured'>>;
  /** Hunters who have already tried to take someone alive in this fight (0.3.0). */
  tried?: CharacterId[];
  /** Those a werewolf's bite has wounded in this fight, who may carry its curse (0.4.1). */
  bitten?: CharacterId[];
  /** Captives taken alive in an ambush, by whom: carried off if the outlaws win (0.4.2). */
  taken?: Partial<Record<CharacterId, CharacterId>>;
  /** Spells in effect for each character in this fight. */
  quickened: Partial<Record<CharacterId, { readonly attack: number; readonly defense: number }>>;
  wards: Partial<Record<CharacterId, number>>;
  /** Spells being cast over several rounds (0.5.0; absent in fights saved before). */
  casting?: Partial<Record<CharacterId, Casting>>;
  /** For a delve: whose delve to continue after a won fight. */
  readonly delve: { readonly leaderId: CharacterId; readonly progress: DelveProgress } | null;
  /** Coins and items dropped by slain creatures, claimed by the winners. */
  spoils: { gold: number; items: LootItem[] };
  /**
   * Where the creatures came from, and so whose numbers fall when they die: a
   * dungeon's population, a band roaming a place, or a fortress's garrison.
   */
  readonly herd: Herd | null;
}

export interface Herd {
  readonly locationId: LocationId;
  readonly pool: 'dungeon' | 'roaming' | 'garrison';
}
