import type {
  CreatureId,
  CurseId,
  CurseSource,
  EffectId,
  EffectSource,
  Goods,
  LanguageId,
  LocalWeatherId,
  MagicKind,
  PastimeId,
  ShockId,
  SicknessId,
  SkillId,
  SpellId,
  StatId,
  TrapId,
  WeatherId,
} from '../../content';
import type { DeathCause, LootItem, Occupation } from './character';
import type { CreatureRef } from './encounter';
import type { CharacterId, EntityId, EventId, LocationId, RegionId } from './ids';
import type { Item } from './item';
import type { Motive } from './mind';
import type { OutlawReason } from './social';
import type { Charges, CrimeKind, ExecutionMethod, Standing } from './crime';

/**
 * Structured events: the single source of truth for "what happened"
 * (ARCHITECTURE.md §4.4). The simulation never builds display text; the
 * renderer in `src/text` turns these into prose.
 */

export const Importance = {
  Trivial: 0,
  Normal: 1,
  Notable: 2,
  Legendary: 3,
} as const;
export type Importance = (typeof Importance)[keyof typeof Importance];

/** Either side of a fight. */
export type Combatant =
  | { readonly kind: 'character'; readonly id: CharacterId }
  | { readonly kind: 'creature'; readonly ref: CreatureRef };

interface CharacterAt {
  readonly characterId: CharacterId;
  readonly locationId: LocationId;
}

type Body<T extends string, D> = { readonly type: T; readonly data: D };

/** A spell cast, however it went: `magic.cast`, `magic.backlash`, `magic.backfire`. */
interface CastData extends CharacterAt {
  readonly spell: SpellId;
  readonly outcome: 'success' | 'partial' | 'failure' | 'backlash' | 'backfire';
  /** The one it was cast on; null for the caster, or with `on`. */
  readonly target: Combatant | null;
  /** Cast over the caster's whole side, or at all their foes (0.5.0). */
  readonly on?: 'party' | 'foes';
  /** Damage dealt, hit points healed, or ward strength. 0 if nothing happened. */
  readonly amount: number;
  readonly paid: {
    readonly stamina: number;
    readonly health: number;
    readonly drained: StatId | null;
    readonly dizzy: boolean;
  };
}

interface WithOther {
  readonly otherId: CharacterId;
}

/** Decisions carry their reasons (ROADMAP.md Phase 4). */
interface Decided {
  readonly why: readonly Motive[];
}

export type EventBody =
  // World
  | Body<'world.created', { readonly seed: string }>
  | Body<'calendar.season', { readonly year: number; readonly season: number }>
  // Characters
  | Body<
      'character.introduced',
      {
        readonly characterId: CharacterId;
        readonly homeId: LocationId;
        /** True for adventurers who arrive after the world began. */
        readonly newcomer: boolean;
        /** Born with the gift for magic (0.3.2 to 0.4.2; kept for old saves' logs). */
        readonly gifted?: boolean;
        /** Born blessed in a kind of magic (0.5.0). */
        readonly blessing?: MagicKind;
      }
    >
  | Body<'character.pastime', CharacterAt & Decided & { readonly pastime: PastimeId }>
  | Body<
      'character.rest',
      CharacterAt & {
        readonly paid: boolean;
        /** Took the best room at the inn, or slept at home (0.4.0). */
        readonly comfort?: 'inn' | 'home';
      }
    >
  /** Plague breaks out in a town, reaches another along the roads, or burns itself out (0.4.0). */
  | Body<'plague.outbreak', { readonly locationId: LocationId; readonly severity: number }>
  | Body<
      'plague.spread',
      { readonly locationId: LocationId; readonly fromId: LocationId; readonly severity: number }
    >
  | Body<'plague.end', { readonly locationId: LocationId; readonly dead: number }>
  /** A curse is laid on someone, or lifted (0.4.0). */
  | Body<
      'character.cursed',
      CharacterAt & { readonly curse: CurseId; readonly source: CurseSource }
    >
  | Body<
      'character.uncursed',
      CharacterAt & { readonly curse: CurseId; readonly by: 'priest' | 'wise' | 'discard' }
    >
  /** Someone falls ill (0.4.0); `recovered` when they are well again. */
  | Body<'character.sick', CharacterAt & { readonly sickness: SicknessId }>
  | Body<'character.recover', CharacterAt & { readonly sickness: SicknessId }>
  /** A lasting effect taken on, and where from (0.4.0). */
  | Body<
      'character.effect',
      CharacterAt & {
        readonly effect: EffectId;
        readonly source: EffectSource;
        /** Stronger or weaker than usual: a blessing by faith. */
        readonly scale?: number;
      }
    >
  /**
   * Allies (0.4.1): one comes to someone, bought, tamed or inherited (from
   * `fromId`); falls in a fight; is lost, unpaid or run off at its owner's
   * death; is left at the inn before a dangerous place; or, a hawk, spots
   * danger ahead in time to steer clear of it.
   */
  | Body<
      'ally.gain',
      CharacterAt & {
        readonly ally: CreatureRef;
        readonly how: 'bought' | 'tamed' | 'inherited';
        readonly fromId?: CharacterId;
        readonly gold?: number;
      }
    >
  | Body<
      'ally.death',
      CharacterAt & {
        readonly ally: CreatureRef;
        /** Who killed it; none for one that died of old age. */
        readonly killer: Combatant | null;
        /** Fights it lived through. */
        readonly fights: number;
      }
    >
  | Body<
      'ally.lost',
      CharacterAt & { readonly ally: CreatureRef; readonly reason: 'unpaid' | 'ran-off' }
    >
  | Body<'ally.left', CharacterAt & { readonly ally: CreatureRef }>
  | Body<
      'ally.scout',
      CharacterAt & {
        readonly ally: CreatureRef;
        /** Outlaws lying in wait, or creatures roaming the place. */
        readonly danger: 'ambush' | 'creatures';
      }
    >
  /**
   * Lycanthropy (0.4.1): bitten by a werewolf, someone carries its curse;
   * under the full moon they turn, or spend the night locked away; a town
   * that learns whose the beast was holds them suspected; and a priest or
   * the wise folk may cure them.
   */
  | Body<'beast.afflicted', CharacterAt & { readonly byId?: CharacterId }>
  | Body<
      'beast.turn',
      CharacterAt & {
        /** Locked or chained away, harming no one. */
        readonly restrained: boolean;
        /** The first time: now they know. */
        readonly first?: boolean;
      }
    >
  | Body<
      'beast.suspected',
      CharacterAt & {
        /** Known killings so far. */
        readonly kills: number;
        readonly victimId: CharacterId;
      }
    >
  | Body<'beast.cured', CharacterAt & { readonly by: 'priest' | 'wise' }>
  /**
   * Souls (0.4.2): a named soul lingers where they died; enough souls at a
   * place raise its restless dead; souls are laid to rest; a lich grows from
   * the souls its horde takes.
   */
  | Body<'soul.linger', CharacterAt>
  | Body<
      'soul.haunt',
      { readonly locationId: LocationId; readonly creature: CreatureId; readonly souls: number }
    >
  | Body<
      'soul.rest',
      {
        readonly locationId: LocationId;
        readonly count: number;
        /** A priest's visit, a faithful passer-by, a killer's end, or the fall of one of the dread. */
        readonly by: 'priest' | 'faithful' | 'justice' | 'freed';
        /** The faithful one, or the named soul at rest now its killer is dead. */
        readonly characterId?: CharacterId;
      }
    >
  | Body<'dread.feed', CharacterAt & { readonly level: number; readonly souls: number }>
  /**
   * Kidnapping (0.4.2): `characterId` is the kidnapper throughout, `victimId`
   * the captive if named (else one of the nameless of `townId`). They take
   * someone; the ransom is paid (by `payerId`, or the town); the captive is
   * let go unpaid, killed, rescued (by `rescuerId`) or slips away.
   */
  | Body<
      'kidnap.take',
      CharacterAt & {
        readonly victimId?: CharacterId;
        readonly townId: LocationId;
        readonly ransom: number;
        /** Off the road, from their house in town, or beaten in a fight. */
        readonly from: 'road' | 'house' | 'fight';
      }
    >
  | Body<
      'kidnap.ransom',
      CharacterAt & {
        readonly victimId?: CharacterId;
        readonly townId: LocationId;
        readonly gold: number;
        readonly payerId?: CharacterId;
      }
    >
  | Body<
      'kidnap.release',
      CharacterAt & { readonly victimId?: CharacterId; readonly townId: LocationId }
    >
  | Body<
      'kidnap.death',
      CharacterAt & { readonly victimId?: CharacterId; readonly townId: LocationId }
    >
  | Body<
      'kidnap.rescue',
      CharacterAt & {
        readonly victimId?: CharacterId;
        readonly townId: LocationId;
        readonly rescuerId: CharacterId;
      }
    >
  | Body<
      'kidnap.escape',
      CharacterAt & { readonly victimId: CharacterId; readonly townId: LocationId }
    >
  | Body<'character.convalesce', CharacterAt & Decided>
  | Body<'character.levelup', CharacterAt & { readonly level: number }>
  | Body<'character.skill', CharacterAt & { readonly skill: SkillId; readonly rank: string }>
  | Body<'character.death', CharacterAt & { readonly cause: DeathCause; readonly kills: number }>
  // Travel
  | Body<
      'travel.depart',
      {
        readonly characterId: CharacterId;
        readonly fromId: LocationId;
        readonly destinationId: LocationId;
        /** Typical duration of the whole journey, in seconds. */
        readonly expectedDuration: number;
        readonly reason:
          'wander' | 'delve' | 'heal' | 'home' | 'hunt' | 'trade' | 'escort' | 'bounty';
        readonly why: readonly Motive[];
        /** Party members traveling along. */
        readonly companions: readonly CharacterId[];
      }
    >
  | Body<'travel.pass', CharacterAt & { readonly destinationId: LocationId }>
  | Body<'travel.arrive', CharacterAt>
  // Delves
  | Body<'delve.enter', CharacterAt & Decided & { readonly companions: readonly CharacterId[] }>
  | Body<'delve.quiet', CharacterAt & { readonly room: number }>
  | Body<
      'delve.treasure',
      CharacterAt & {
        readonly room: number;
        readonly gold: number;
        readonly items: readonly LootItem[];
        /** How the chest was opened. */
        readonly lock: 'none' | 'picked' | 'forced';
      }
    >
  | Body<
      'delve.trap',
      CharacterAt & {
        readonly trap: TrapId;
        readonly avoided: boolean;
        readonly damage: number;
        readonly dizzy: boolean;
      }
    >
  | Body<
      'delve.avoid',
      CharacterAt & {
        readonly foes: readonly CreatureRef[];
        /** False when the character tried to slip away but was spotted. */
        readonly success: boolean;
      }
    >
  | Body<
      'delve.exit',
      CharacterAt & {
        readonly rooms: number;
        readonly gold: number;
        readonly items: number;
        readonly fled: boolean;
      }
    >
  // Combat
  | Body<
      'combat.start',
      CharacterAt & {
        /** The side that was attacked or went in: the party, or the travelers. */
        readonly characterIds: readonly CharacterId[];
        readonly foes: readonly Combatant[];
        readonly kind: 'delve' | 'ambush' | 'hunt' | 'waylay' | 'raid' | 'patrol' | 'beast';
        /** Hounds, beasts and lent soldiers fighting beside them (0.4.1). */
        readonly allies?: readonly CreatureRef[];
      }
    >
  | Body<
      'combat.attack',
      {
        readonly attacker: Combatant;
        readonly target: Combatant;
        readonly hit: boolean;
        readonly critical: boolean;
        readonly damage: number;
        /** Damage soaked up by a magical ward. */
        readonly absorbed: number;
        readonly targetHp: number;
        readonly targetMaxHp: number;
        /** The attacker's other shape, if they are in one: a werewolf (0.4.1). */
        readonly form?: CreatureId;
      }
    >
  | Body<
      'combat.kill',
      CharacterAt & {
        readonly foe: CreatureRef;
        /** The spell that dealt the killing blow (0.3.2). */
        readonly spell?: SpellId;
        /**
         * The ally that dealt it, fighting at `characterId`'s side (0.4.1): the
         * kill isn't counted as theirs.
         */
        readonly ally?: CreatureRef;
      }
    >
  | Body<'combat.flee', { readonly who: Combatant; readonly success: boolean }>
  | Body<
      'combat.victory',
      CharacterAt & {
        readonly characterIds: readonly CharacterId[];
        readonly foes: readonly Combatant[];
        readonly hp: number;
        readonly maxHp: number;
        readonly gold: number;
        readonly items: readonly LootItem[];
      }
    >
  | Body<'combat.escape', CharacterAt & { readonly hp: number; readonly maxHp: number }>
  // Gear
  | Body<'item.equip', CharacterAt & { readonly item: Item; readonly replaced: Item | null }>
  | Body<
      'item.legend',
      CharacterAt & {
        readonly item: Item;
        /** Whose it was before, if it was lost with a fallen adventurer. */
        readonly previousOwner: CharacterId | null;
      }
    >
  // Magic
  | Body<'magic.learn', CharacterAt & { readonly spell: SpellId }>
  | Body<'magic.cast', CastData>
  /**
   * A spell that went badly wrong (0.3.2): no effect, the costs doubled and a
   * burn on top. Before 0.3.2 a backlash was a `magic.cast` with that outcome.
   */
  | Body<'magic.backlash', CastData>
  /**
   * A spell that worked, but the wrong way round (0.5.0): a bolt that strikes
   * its caster, healing that wounds, a ward laid on a foe.
   */
  | Body<'magic.backfire', CastData>
  /** A spell being cast over several rounds broken off by a blow (0.5.0). */
  | Body<
      'magic.interrupt',
      CharacterAt & { readonly spell: SpellId; readonly by: Combatant | null }
    >
  /**
   * A spell fells a strong creature (0.3.2), one of level 4 or more. Lesser
   * foes felled by a spell are a `combat.kill` with the spell; a character
   * killed by one dies of it in `character.death`.
   */
  | Body<'magic.kill', CharacterAt & { readonly spell: SpellId; readonly foe: CreatureRef }>
  // Bonds
  | Body<'social.meet', CharacterAt & WithOther & { readonly understood: boolean }>
  | Body<'social.friend', CharacterAt & WithOther>
  | Body<'social.rival', CharacterAt & WithOther>
  | Body<'social.quarrel', CharacterAt & WithOther>
  | Body<'social.mourn', CharacterAt & { readonly deceasedId: CharacterId }>
  | Body<
      'social.rumor',
      CharacterAt & WithOther & { readonly aboutId: LocationId; readonly warning: boolean }
    >
  | Body<
      'character.language',
      CharacterAt & { readonly language: LanguageId; readonly level: string }
    >
  // Parties (characterId is the leader unless said otherwise)
  | Body<'party.form', CharacterAt & { readonly memberIds: readonly CharacterId[] }>
  /** characterId joins leaderId's party. */
  | Body<'party.join', CharacterAt & { readonly leaderId: CharacterId }>
  /** characterId leaves leaderId's party. */
  | Body<
      'party.leave',
      CharacterAt & {
        readonly leaderId: CharacterId;
        readonly reason: 'quarrel' | 'outlaw' | 'retire' | 'captured';
      }
    >
  | Body<
      'party.disband',
      CharacterAt & { readonly reason: 'death' | 'quarrel' | 'outlaw' | 'retire' | 'captured' }
    >
  | Body<
      'party.share',
      CharacterAt & {
        readonly gold: number;
        readonly shares: readonly { readonly characterId: CharacterId; readonly gold: number }[];
        readonly fair: boolean;
      }
    >
  // Outlaws (characterId is the outlaw)
  /** `reason` is missing from events before 0.3.0, when only want turned anyone. */
  | Body<'outlaw.turn', CharacterAt & { readonly reason?: OutlawReason }>
  | Body<
      'outlaw.ambush',
      CharacterAt & {
        readonly outlawIds: readonly CharacterId[];
        readonly victimIds: readonly CharacterId[];
        /** Whether the victims could talk their way through, and chose to. */
        /** `attacked`: the outlaws struck without a demand (0.3.0). */
        readonly parley: 'surrendered' | 'refused' | 'misunderstood' | 'attacked';
      }
    >
  | Body<
      'crime.robbery',
      CharacterAt & {
        readonly victimId: CharacterId;
        readonly gold: number;
        /** A merchant's cargo, taken too. */
        readonly goods?: Goods;
        /** False when nobody could say who did it (0.3.0). */
        readonly known?: boolean;
      }
    >
  /**
   * A crime against the nameless (0.3.0): a caravan held up, a house burgled,
   * a shop robbed, farms extorted, stores spoiled. locationId is where it
   * happened; townId the town it was against. `caught`: seen at it, and
   * named; `foiled`: nothing taken. A fine paid on the spot is in `fine`.
   */
  | Body<
      'crime.commit',
      CharacterAt & {
        readonly crime: CrimeKind;
        readonly townId: LocationId | null;
        readonly gold: number;
        readonly goods?: Goods;
        readonly value: number;
        readonly known: boolean;
        readonly foiled: boolean;
        /** Hurt getting away. */
        readonly hurt?: boolean;
        readonly fine?: number;
      }
    >
  /** Stolen goods sold to a fence, far from where they were taken (0.3.0). */
  | Body<'crime.fence', CharacterAt & { readonly goods: Goods; readonly gold: number }>
  /**
   * Word of someone's crimes has made a town think worse of them (0.3.0).
   * `driven`: they were there, and the guards put them out.
   */
  | Body<
      'outlaw.notorious',
      CharacterAt & { readonly standing: Standing; readonly driven?: boolean }
    >
  /** Guards turn someone away at the gates of a town that has barred them (0.3.0). */
  | Body<'outlaw.barred', CharacterAt>
  /** locationId is the town posting it. */
  | Body<'bounty.post', CharacterAt & { readonly amount: number }>
  /**
   * characterId is the hunter, paid in the town at locationId. Since 0.3.0 a
   * claim is made with the outlaw's head, or the outlaw alive (`alive`), and
   * the reward is split with the party (`shares`, the hunter's included).
   */
  | Body<
      'bounty.claim',
      CharacterAt & {
        readonly outlawId: CharacterId;
        readonly amount: number;
        readonly alive?: boolean;
        readonly shares?: readonly { readonly characterId: CharacterId; readonly gold: number }[];
      }
    >
  /** A hunter takes the head of an outlaw they killed, to claim the bounty (0.3.0). */
  | Body<'bounty.head', CharacterAt & { readonly outlawId: CharacterId }>
  /** A carried head is lost, its bounty with it (0.3.0). */
  | Body<'bounty.lost', CharacterAt & { readonly outlawId: CharacterId }>
  /**
   * A try at taking an outlaw alive (0.3.0): a trap laid where they lurk, or
   * a takedown once they are badly hurt. characterId is the hunter. A failed
   * trap lets the outlaw slip away; a failed takedown may hurt or kill the
   * hunter (`hurt`, `killed`).
   */
  | Body<
      'capture.attempt',
      CharacterAt & {
        readonly outlawId: CharacterId;
        readonly how: 'trap' | 'takedown';
        readonly success: boolean;
        readonly hurt?: boolean;
        readonly killed?: boolean;
      }
    >
  /** A captive gets away from their escort, leaving their gold and gear behind (0.3.0). */
  | Body<'capture.escape', CharacterAt & { readonly captorId: CharacterId }>
  /**
   * Tried in the town they were brought to (0.3.0), on what is known of them:
   * years in prison, until `until`, or, for a known murderer, death on that
   * day. `freed` when they come out, to adventure again or settle down.
   */
  | Body<
      'outlaw.sentenced',
      CharacterAt & {
        readonly sentence: 'prison' | 'death';
        readonly until: number;
        readonly crimes: number;
        readonly murders: number;
        readonly charges?: Charges;
        readonly method?: ExecutionMethod;
      }
    >
  /** Handed over alive: locked up in the town's jail to await trial on `trialAt` (0.3.0). */
  | Body<'outlaw.held', CharacterAt & { readonly trialAt: number }>
  | Body<'outlaw.freed', CharacterAt>
  /** A murderer hides their victim's body: as far as anyone knows, the victim vanished (0.3.0). */
  | Body<'crime.conceal', CharacterAt & { readonly victimId: CharacterId }>
  /**
   * Word gets out of who did a crime nobody had pinned on anyone (0.3.0).
   * locationId is the town that hears first.
   */
  | Body<
      'crime.pinned',
      CharacterAt & {
        readonly crime: CrimeKind;
        readonly victimId?: CharacterId;
        readonly at: number;
      }
    >
  /** Gave up the outlaw life; since 0.3.0, by paying restitution (`paid`, with interest and fines). */
  | Body<'outlaw.reform', CharacterAt & { readonly paid?: number }>
  // Trade
  | Body<'trade.sell', CharacterAt & { readonly items: readonly LootItem[]; readonly gold: number }>
  /** An adventurer buys from the trading house: healing draughts, a weapon, armor. */
  | Body<
      'trade.shop',
      CharacterAt & {
        readonly potions: number;
        readonly item: Item | null;
        readonly gold: number;
        /** Tonics of vigor and calming draughts bought (0.4.0). */
        readonly draughts?: { readonly vigor: number; readonly calm: number };
      }
    >
  /** A merchant loads cargo, bound for another town. */
  | Body<
      'trade.load',
      CharacterAt & {
        readonly goods: Goods;
        readonly gold: number;
        readonly destinationId: LocationId;
      }
    >
  /** A merchant sells cargo. `profit` against what it cost, if known. */
  | Body<
      'trade.unload',
      CharacterAt & { readonly goods: Goods; readonly gold: number; readonly profit: number | null }
    >
  | Body<'item.potion', CharacterAt & { readonly hp: number; readonly maxHp: number }>
  // Lives and generations
  /** A character's years begin to tell. */
  | Body<'character.elder', CharacterAt & { readonly age: number }>
  | Body<
      'character.retire',
      CharacterAt & {
        readonly occupation: Occupation | null;
        readonly reason: 'age' | 'wealth' | 'family' | 'nerves' | 'prison';
        /** Retiring to trade instead. */
        readonly merchant: boolean;
      }
    >
  | Body<'family.marry', CharacterAt & WithOther>
  /** `characterId` is the child. */
  | Body<
      'family.birth',
      CharacterAt & {
        readonly parentIds: readonly CharacterId[];
        /** Born with the gift for magic (0.3.2 to 0.4.2; kept for old saves' logs). */
        readonly gifted?: boolean;
        /** Born blessed in a kind of magic (0.5.0). */
        readonly blessing?: MagicKind;
      }
    >
  /** Two people fall in love and become lovers (0.3.0). */
  | Body<'social.love', CharacterAt & WithOther>
  /** A couple are expecting a child, due at `dueAt` (0.3.0). */
  | Body<'family.expecting', CharacterAt & WithOther & { readonly dueAt: number }>
  | Body<
      'family.comeOfAge',
      CharacterAt & {
        readonly calling: 'adventurer' | 'townsfolk';
        readonly occupation: Occupation | null;
      }
    >
  /** `characterId` inherits from `fromId`. */
  | Body<
      'family.inherit',
      CharacterAt & {
        readonly fromId: CharacterId;
        readonly gold: number;
        readonly items: readonly Item[];
      }
    >
  /** A dead hero's deeds pass into legend. */
  | Body<'legend.hero', CharacterAt & { readonly renown: number }>
  /** `characterId` tells `otherId` of the deeds of `heroId`. */
  | Body<'social.tale', CharacterAt & WithOther & { readonly heroId: CharacterId }>
  /** A commoner takes up the sword, for a reason: to avenge `forId`, killed by `againstId`. */
  | Body<
      'character.avenger',
      CharacterAt & { readonly forId: CharacterId; readonly againstId: CharacterId }
    >
  // A living world
  /** Hard weather sets in over a region. */
  | Body<
      'weather.turn',
      { readonly regionId: RegionId; readonly region: string; readonly weather: WeatherId }
    >
  /** Weather sets in over one place for a while (0.4.1): a squall, fog, a calm, or the dread's gloom. */
  | Body<
      'weather.local',
      {
        readonly locationId: LocationId;
        readonly weather: LocalWeatherId;
        readonly source: 'squall' | 'lair' | 'raid';
        /** How long it will last, in seconds. */
        readonly duration: number;
      }
    >
  /** Creatures crowded out of `locationId` move to `toId`: into another dungeon, or loose on the roads. */
  | Body<
      'creature.migrate',
      {
        readonly locationId: LocationId;
        readonly toId: LocationId;
        readonly creature: CreatureId;
        readonly count: number;
        readonly roaming: boolean;
      }
    >
  /** Raiders overrun a town nobody could defend. `leaderId`, one of the dread, led them. */
  | Body<
      'raid.sack',
      {
        readonly locationId: LocationId;
        readonly creature: CreatureId | null;
        readonly count: number;
        readonly leaderId: CharacterId | null;
        readonly lost: number;
        readonly gold: number;
      }
    >
  /** The defenders of a town drive the raiders off. */
  | Body<
      'raid.repelled',
      CharacterAt & {
        readonly characterIds: readonly CharacterId[];
        readonly leaderId: CharacterId | null;
      }
    >
  /** A lord's patrol clears creatures from a road in their lands. */
  | Body<
      'patrol.clear',
      {
        readonly locationId: LocationId;
        readonly fortressId: LocationId;
        readonly creature: CreatureId;
        readonly count: number;
      }
    >
  /** Someone takes the seat of a fortress. */
  | Body<
      'lord.seat',
      CharacterAt & { readonly how: 'founded' | 'inherited' | 'claimed' | 'appointed' }
    >
  /** One of the dread makes its lair in a dungeon. */
  | Body<'dread.rise', CharacterAt>
  /** One of the dread is destroyed, by `slayerIds`, after killing `slain` people. */
  | Body<
      'dread.fall',
      CharacterAt & {
        readonly slayerIds: readonly CharacterId[];
        readonly slain: number;
        readonly since: number;
      }
    >
  /** Folk begin to tell of something that has killed people at a place. */
  | Body<
      'myth.born',
      {
        readonly locationId: LocationId;
        readonly mythId: number;
        readonly creature: CreatureId | null;
        readonly characterId: CharacterId | null;
        readonly deaths: number;
      }
    >
  /** The dread a myth tells of is destroyed: the tale gets its ending. */
  | Body<'myth.end', CharacterAt & { readonly mythId: number }>
  /** `characterId` tells `otherId` the local legend `mythId`. */
  | Body<
      'social.myth',
      CharacterAt &
        WithOther & {
          readonly mythId: number;
          /** Where the tale is set, and what it tells of. */
          readonly placeId: LocationId;
          readonly creature: CreatureId | null;
          readonly subjectId: CharacterId | null;
        }
    >
  /** A trouble begins: in a town, or on the road between `locationId` and `otherId`. */
  | Body<
      'market.shock',
      {
        readonly shock: ShockId;
        readonly locationId: LocationId;
        readonly otherId: LocationId | null;
        readonly days: number;
      }
    >
  | Body<
      'market.recover',
      {
        readonly shock: ShockId;
        readonly locationId: LocationId;
        readonly otherId: LocationId | null;
      }
    >;

export type EventType = EventBody['type'];

export type SimEvent = EventBody & {
  readonly id: EventId;
  /** World time, in seconds. */
  readonly t: number;
  readonly importance: Importance;
  /** Who was involved, for filtering, following and (later) memory. */
  readonly actors: readonly EntityId[];
  readonly locationId: LocationId | null;
};

export type EventOfType<T extends EventType> = Extract<SimEvent, { readonly type: T }>;

/** How much each kind of event matters. Decided here, not at each emit site. */
export const EVENT_IMPORTANCE: Record<EventType, Importance> = {
  'world.created': Importance.Notable,
  'calendar.season': Importance.Notable,
  'character.introduced': Importance.Normal,
  'character.pastime': Importance.Trivial,
  'character.rest': Importance.Trivial,
  'character.effect': Importance.Trivial,
  'character.sick': Importance.Trivial,
  'character.cursed': Importance.Normal,
  'character.uncursed': Importance.Normal,
  'plague.outbreak': Importance.Notable,
  'plague.spread': Importance.Notable,
  'plague.end': Importance.Notable,
  'character.recover': Importance.Trivial,
  'character.convalesce': Importance.Trivial,
  'ally.gain': Importance.Normal,
  'ally.death': Importance.Normal,
  'ally.lost': Importance.Normal,
  'ally.left': Importance.Trivial,
  'ally.scout': Importance.Normal,
  'beast.afflicted': Importance.Normal,
  'soul.linger': Importance.Normal,
  'kidnap.take': Importance.Notable,
  'kidnap.ransom': Importance.Notable,
  'kidnap.release': Importance.Normal,
  'kidnap.death': Importance.Notable,
  'kidnap.rescue': Importance.Notable,
  'kidnap.escape': Importance.Notable,
  'soul.haunt': Importance.Notable,
  'soul.rest': Importance.Normal,
  'dread.feed': Importance.Notable,
  'beast.turn': Importance.Normal,
  'beast.suspected': Importance.Notable,
  'beast.cured': Importance.Notable,
  'character.levelup': Importance.Normal,
  'character.skill': Importance.Normal,
  'character.death': Importance.Notable,
  'travel.depart': Importance.Normal,
  'travel.pass': Importance.Trivial,
  'travel.arrive': Importance.Normal,
  'delve.enter': Importance.Normal,
  'delve.quiet': Importance.Trivial,
  'delve.treasure': Importance.Normal,
  'delve.trap': Importance.Normal,
  'delve.avoid': Importance.Normal,
  'delve.exit': Importance.Normal,
  'combat.start': Importance.Normal,
  'combat.attack': Importance.Trivial,
  'combat.kill': Importance.Normal,
  'combat.flee': Importance.Trivial,
  'combat.victory': Importance.Normal,
  'combat.escape': Importance.Normal,
  'item.equip': Importance.Normal,
  'item.legend': Importance.Notable,
  'magic.learn': Importance.Notable,
  'magic.cast': Importance.Normal,
  'magic.backlash': Importance.Normal,
  'magic.backfire': Importance.Normal,
  'magic.interrupt': Importance.Normal,
  'magic.kill': Importance.Notable,
  'social.meet': Importance.Trivial,
  'social.friend': Importance.Normal,
  'social.rival': Importance.Normal,
  'social.quarrel': Importance.Normal,
  'social.mourn': Importance.Normal,
  'social.rumor': Importance.Trivial,
  'character.language': Importance.Normal,
  'party.form': Importance.Normal,
  'party.join': Importance.Normal,
  'party.leave': Importance.Normal,
  'party.disband': Importance.Normal,
  'party.share': Importance.Normal,
  'outlaw.turn': Importance.Notable,
  'outlaw.ambush': Importance.Normal,
  'crime.robbery': Importance.Notable,
  'crime.commit': Importance.Normal,
  'crime.fence': Importance.Normal,
  'outlaw.notorious': Importance.Normal,
  'outlaw.barred': Importance.Normal,
  'bounty.head': Importance.Notable,
  'bounty.lost': Importance.Normal,
  'capture.attempt': Importance.Notable,
  'capture.escape': Importance.Notable,
  'outlaw.sentenced': Importance.Notable,
  'crime.conceal': Importance.Notable,
  'crime.pinned': Importance.Notable,
  'outlaw.held': Importance.Normal,
  'outlaw.freed': Importance.Normal,
  'bounty.post': Importance.Normal,
  'bounty.claim': Importance.Notable,
  'outlaw.reform': Importance.Notable,
  'trade.sell': Importance.Normal,
  'trade.shop': Importance.Normal,
  'trade.load': Importance.Normal,
  'trade.unload': Importance.Normal,
  'item.potion': Importance.Normal,
  'character.elder': Importance.Normal,
  'character.retire': Importance.Notable,
  'family.marry': Importance.Notable,
  'family.birth': Importance.Notable,
  'social.love': Importance.Notable,
  'family.expecting': Importance.Notable,
  'family.comeOfAge': Importance.Notable,
  'family.inherit': Importance.Normal,
  'legend.hero': Importance.Legendary,
  'social.tale': Importance.Trivial,
  'character.avenger': Importance.Notable,
  'market.shock': Importance.Notable,
  'weather.turn': Importance.Normal,
  'weather.local': Importance.Normal,
  'creature.migrate': Importance.Normal,
  'raid.sack': Importance.Notable,
  'raid.repelled': Importance.Notable,
  'patrol.clear': Importance.Normal,
  'lord.seat': Importance.Notable,
  'dread.rise': Importance.Notable,
  'dread.fall': Importance.Legendary,
  'myth.born': Importance.Notable,
  'myth.end': Importance.Notable,
  'social.myth': Importance.Trivial,
  'market.recover': Importance.Normal,
};
