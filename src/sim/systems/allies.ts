import {
  ALLIES,
  ALLY_NAMES,
  allyDef,
  creatureDef,
  type AllyDef,
  type AllyRole,
  type CreatureId,
} from '../../content';
import type { Rng } from '../core/rng';
import { YEAR } from '../core/time';
import type { SimContext } from '../context';
import type {
  Ally,
  Character,
  Combatant,
  CreatureRef,
  Encounter,
  EncounterSide,
  FighterState,
  Location,
  LocationId,
  Market,
  Side,
} from '../model';
import { remember } from './mind';
import { payHouse, priceIndex } from './market';
import { localWeatherAt } from './weather';

/**
 * Allies (0.4.1, ROADMAP.md "Body and Soul", step 2): named creatures that
 * fight or scout for a character. War hounds and hawks are bought at a
 * trading house; those who hunt with a keen eye may tame a beast; and a lord
 * lends soldiers to a band for one hunt or one raid. A hound or beast fights
 * as an ordinary fighter at its owner's side (fights already allow creatures
 * on either side); a hawk spots ambushes and roaming creatures in time to
 * steer clear. Each costs a little food money a day, grows better and more
 * loyal as it lasts, and is mourned when it falls.
 */

type Entry = EncounterSide['creatures'][number];

/** An adventurer buys an ally only with this many times its price in hand. */
const BUY_WEALTH = 6;
/** Nor before they have made something of themselves. */
const BUY_LEVEL = 2;
/** A visit's chance an adventurer who could buy one does. */
const BUY_CHANCE = { fighter: 0.006, scout: 0.002 } as const;
/** Nor within a year of losing one. */
const MOURNING = YEAR;
/** An hour's chance, at full awareness, that one out hunting tames a beast roaming there. */
const TAME_PER_HOUR = 0.015;
/** Days of food money owed before an ally is given up as unpaid. */
const UNPAID_DAYS = 45;
/** Years an ally serves before old age may take it, and its daily chance of dying of it then. */
const OLD_AGE = 8 * YEAR;
const OLD_AGE_DEATH = 1 / 360;
/** A day's healing, as a share of its health. */
const HEAL_SHARE = 0.25;
/** An ally this hurt stays behind rather than fight. */
const FIT_SHARE = 0.5;
/** Chance a hound is left at the inn before a dangerous place, at the most. */
const LEAVE_CHANCE = 0.5;
/** A hawk spots danger ahead this often, at the most loyal. */
const SPOT_CHANCE = 0.3;
/** Soldiers a lord lends for one fight, and the garrison they keep back. */
const LEND_MAX = 2;
const LEND_KEEP = 4;
/** How often a lord lends soldiers to hunters in their lands. */
const LEND_HUNT_CHANCE = 0.5;

const roleOf = (ally: Ally): AllyRole => allyDef(ally.species)?.role ?? 'fighter';

/** The hound or beast that fights for them, if any. */
export function fighterOf(c: Character): Ally | undefined {
  return c.allies.find((a) => roleOf(a) === 'fighter');
}

/** The hawk that scouts for them, if any. */
export function hawkOf(c: Character): Ally | undefined {
  return c.allies.find((a) => roleOf(a) === 'scout');
}

/** How loyal an ally is, 0 to 1: it grows with every fight and year it lasts. */
export function loyaltyOf(ally: Ally, now: number): number {
  return Math.min(1, 0.3 + 0.05 * ally.fights + (0.15 * (now - ally.since)) / YEAR);
}

/** How an ally is named in events: "Grip", a war hound, someone's own. */
export function allyRef(ally: Ally, ownerId: Character['id']): CreatureRef {
  return { species: ally.species, affix: null, ordinal: 0, name: ally.name, ownerId };
}

function newAlly(rng: Rng, species: CreatureId, how: Ally['how'], now: number): Ally {
  const kind = species === 'war-hound' ? 'hound' : species === 'hawk' ? 'hawk' : 'beast';
  const hp = Math.max(1, rng.roll(creatureDef(species).hp));
  return {
    name: rng.pick(ALLY_NAMES[kind]),
    species,
    since: now,
    how,
    hp,
    maxHp: hp,
    fights: 0,
    owed: 0,
  };
}

function gain(
  ctx: SimContext,
  c: Character,
  ally: Ally,
  at: LocationId,
  extra: { readonly fromId?: Character['id']; readonly gold?: number } = {},
): void {
  c.allies = [...c.allies, ally];
  ctx.emit(
    {
      type: 'ally.gain',
      data: {
        characterId: c.id,
        locationId: at,
        ally: allyRef(ally, c.id),
        how: ally.how,
        ...extra,
      },
    },
    [c.id],
    at,
  );
}

/**
 * At the trading house, now and then, an adventurer doing well buys a war
 * hound, or a hawk to scout the roads. Returns the gold spent.
 */
export function buyAllies(ctx: SimContext, market: Market, c: Character, town: Location): number {
  if (c.calling !== 'adventurer' || c.level < BUY_LEVEL) return 0;
  const now = ctx.world.time;
  if (c.memories.some((m) => m.kind === 'loss' && now - m.at < MOURNING)) return 0;
  const rng = ctx.rng.behavior;
  let spent = 0;
  for (const def of ALLIES as readonly AllyDef[]) {
    if (def.price === null || c.allies.some((a) => roleOf(a) === def.role)) continue;
    const price = Math.max(1, Math.round(def.price * priceIndex(market)));
    if (c.gold < price * BUY_WEALTH || !rng.chance(BUY_CHANCE[def.role])) continue;
    payHouse(market, c, price);
    spent += price;
    gain(ctx, c, newAlly(rng, def.species, 'bought', ctx.world.time), town.id, { gold: price });
  }
  return spent;
}

/**
 * Hours out hunting: one with a keen eye, and no beast of their own yet, may
 * win over one of the wild creatures roaming the place, a wolf or a warg.
 */
export function tryTame(ctx: SimContext, c: Character, place: Location, hours: number): void {
  if (c.calling !== 'adventurer' || fighterOf(c) || place.kind === 'town') return;
  const tameable = (ALLIES as readonly AllyDef[]).filter(
    (def) => def.price === null && (place.roaming[def.species] ?? 0) > 0,
  );
  if (tameable.length === 0) return;
  const rng = ctx.rng.behavior;
  if (!rng.chance(TAME_PER_HOUR * hours * (c.skills.awareness / 100))) return;
  const species = rng.pick(tameable).species;
  const left = (place.roaming[species] ?? 0) - 1;
  if (left > 0) place.roaming[species] = left;
  else delete place.roaming[species];
  gain(ctx, c, newAlly(rng, species, 'tamed', ctx.world.time), place.id);
}

/**
 * An ally's day: it mends, and eats. Food money is paid in any town with a
 * trading house; an owner who runs a month behind loses it.
 */
export function alliesDay(ctx: SimContext, c: Character): void {
  if (c.allies.length === 0) return;
  const world = ctx.world;
  const market = c.locationId ? world.markets.get(c.locationId) : undefined;
  const lost: Ally[] = [];
  const now = world.time;
  // Old age, after long service.
  const aged = c.allies.find((a) => now - a.since > OLD_AGE);
  if (aged && ctx.rng.people.chance(OLD_AGE_DEATH)) {
    allyDied(ctx, c, aged, c.locationId ?? c.homeId, null);
    if (c.allies.length === 0) return;
  }
  // A hound left at the inn by one who came out some other way than the front door.
  const below = c.activity.kind === 'delving' || c.activity.kind === 'fighting';
  for (const ally of c.allies) {
    if (ally.waiting && !below && c.activity.kind !== 'accompanying') delete ally.waiting;
    ally.hp = Math.min(ally.maxHp, ally.hp + Math.max(1, Math.round(ally.maxHp * HEAL_SHARE)));
    const upkeep = allyDef(ally.species)?.upkeep ?? 0.5;
    ally.owed += upkeep;
    const due = Math.floor(ally.owed);
    if (market && c.activity.kind !== 'jailed' && due > 0 && c.gold >= due) {
      payHouse(market, c, due);
      ally.owed -= due;
    }
    if (ally.owed > UNPAID_DAYS * upkeep) lost.push(ally);
  }
  for (const ally of lost) loseAlly(ctx, c, ally, 'unpaid');
}

function loseAlly(ctx: SimContext, c: Character, ally: Ally, why: 'unpaid' | 'ran-off'): void {
  c.allies = c.allies.filter((a) => a !== ally);
  const at = c.locationId ?? c.homeId;
  ctx.emit(
    {
      type: 'ally.lost',
      data: { characterId: c.id, locationId: at, ally: allyRef(ally, c.id), reason: why },
    },
    [c.id],
    at,
  );
}

/**
 * At its owner's death a hound or hawk goes to a spouse, or a grown child,
 * who has none of their own; a tamed beast goes back to the wild, and an
 * ally nobody takes runs off. Those who leave for distant lands take theirs.
 */
export function alliesOnDeath(ctx: SimContext, c: Character, departed: boolean): void {
  if (c.allies.length === 0) return;
  const allies = c.allies;
  c.allies = [];
  if (departed) return;
  const world = ctx.world;
  const living = (id: Character['id']) => {
    const k = world.characters.get(id);
    return k && !k.death && k.calling !== 'child' && k.calling !== 'dread' ? k : undefined;
  };
  const kin = [
    ...(c.spouseId ? [living(c.spouseId)] : []),
    ...c.children.map((id) => living(id)),
  ].filter((k): k is Character => k !== undefined);
  for (const ally of allies) {
    const heir =
      ally.how === 'tamed'
        ? undefined
        : kin.find((k) => !k.allies.some((a) => roleOf(a) === roleOf(ally)));
    if (!heir) {
      loseAlly(ctx, c, ally, 'ran-off');
      continue;
    }
    const passed: Ally = { ...ally, how: 'inherited', since: world.time, owed: 0 };
    delete passed.waiting;
    gain(ctx, heir, passed, heir.locationId ?? heir.homeId, { fromId: c.id });
  }
}

/**
 * Going into a place that frightens them, an owner may leave their hound at
 * the inn, the more likely the more they care for it; it rejoins them when
 * they come out.
 */
export function leaveAtInn(ctx: SimContext, party: readonly Character[], place: Location): void {
  const now = ctx.world.time;
  for (const c of party) {
    const ally = fighterOf(c);
    if (!ally || ally.waiting) continue;
    const daunting =
      (place.dungeon?.masterId ?? null) !== null ||
      (place.dungeon?.def.danger ?? 0) >= 4 ||
      (c.expectations[place.id]?.danger ?? 0) > 0.4;
    const care = 0.5 + 0.5 * c.traits.compassion;
    if (!daunting || !ctx.rng.behavior.chance(LEAVE_CHANCE * care * loyaltyOf(ally, now))) continue;
    ally.waiting = true;
    ctx.emit(
      {
        type: 'ally.left',
        data: { characterId: c.id, locationId: place.id, ally: allyRef(ally, c.id) },
      },
      [c.id],
      place.id,
    );
  }
}

/** Out of the dungeon: a hound left behind is theirs again. */
export function fetchFromInn(party: readonly Character[]): void {
  for (const c of party) {
    for (const ally of c.allies) if (ally.waiting) delete ally.waiting;
  }
}

/**
 * Whether a hawk among the travelers spots danger ahead in time to steer
 * clear: the more loyal it is, the keener. Tells of it if so.
 */
export function hawkSpots(
  ctx: SimContext,
  rng: Rng,
  party: readonly Character[],
  place: Location,
  danger: 'ambush' | 'creatures',
): boolean {
  const now = ctx.world.time;
  // Nothing can be seen from above in fog (0.4.1).
  if (localWeatherAt(ctx.world, place) === 'fog') return false;
  for (const c of party) {
    const hawk = hawkOf(c);
    if (!hawk || !rng.chance(SPOT_CHANCE * loyaltyOf(hawk, now))) continue;
    ctx.emit(
      {
        type: 'ally.scout',
        data: { characterId: c.id, locationId: place.id, ally: allyRef(hawk, c.id), danger },
      },
      party.map((p) => p.id),
      place.id,
    );
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// In a fight

/** An ally's numbers in a fight: its creature's, a little better for each fight it lived through. */
function allyFighter(ally: Ally, side: Side, now: number): FighterState {
  const def = creatureDef(ally.species);
  const grown = Math.min(3, Math.floor(ally.fights / 4));
  return {
    side,
    attack: def.attack + grown,
    damage: def.damage,
    damageBonus: grown >= 2 ? 1 : 0,
    defense: def.defense + (grown >= 3 ? 1 : 0),
    agility: def.agility,
    // The loyal stand longer.
    fleeBelow: def.fleeBelow * (1 - 0.5 * loyaltyOf(ally, now)),
    hp: ally.hp,
    maxHp: ally.maxHp,
    stamina: null,
    ward: 0,
    out: null,
  };
}

/** The hounds and beasts fit to fight beside these characters. */
export function alliesFor(ctx: SimContext, characters: readonly Character[], side: Side): Entry[] {
  const now = ctx.world.time;
  const entries: Entry[] = [];
  for (const c of characters) {
    const ally = fighterOf(c);
    if (!ally || ally.waiting || c.captive || ally.hp < ally.maxHp * FIT_SHARE) continue;
    entries.push({
      ref: allyRef(ally, c.id),
      fighter: allyFighter(ally, side, now),
      tie: { kind: 'ally', ownerId: c.id, name: ally.name },
    });
  }
  return entries;
}

/** A lord's soldiers lent for one fight: whose, and how many. */
export interface Lent {
  readonly fortressId: LocationId;
  readonly count: number;
}

/**
 * Soldiers the lord whose lands these are lends: to defenders against a raid
 * always, to hunters after an outlaw now and then, as long as the garrison
 * can spare them.
 */
export function soldiersFor(
  ctx: SimContext,
  placeId: LocationId,
  why: 'raid' | 'hunt',
): Lent | null {
  const world = ctx.world;
  let holder: Location | undefined;
  for (const l of world.locations.values()) {
    if (l.fortress?.territory.includes(placeId)) {
      holder = l;
      break;
    }
  }
  const fortress = holder?.fortress;
  if (!holder || !fortress || fortress.lordId === null) return null;
  const count = Math.min(LEND_MAX, fortress.garrison - LEND_KEEP);
  if (count <= 0) return null;
  if (why === 'hunt' && !ctx.rng.combat.chance(LEND_HUNT_CHANCE)) return null;
  return { fortressId: holder.id, count };
}

/** Lent soldiers as fighters on a side. */
export function lentSoldiers(ctx: SimContext, lent: Lent | null, side: Side): Entry[] {
  if (!lent) return [];
  const def = creatureDef('soldier');
  return Array.from({ length: lent.count }, (_, i): Entry => {
    const hp = Math.max(1, ctx.rng.combat.roll(def.hp));
    return {
      ref: { species: 'soldier', affix: null, ordinal: lent.count > 1 ? i + 1 : 0 },
      fighter: {
        side,
        attack: def.attack,
        damage: def.damage,
        damageBonus: 0,
        defense: def.defense,
        agility: def.agility,
        fleeBelow: def.fleeBelow,
        hp,
        maxHp: hp,
        stamina: null,
        ward: 0,
        out: null,
      },
      tie: { kind: 'lent', fortressId: lent.fortressId },
    };
  });
}

/**
 * An ally falls: a lent soldier is one fewer in the garrison; someone's own
 * is taken from them, and mourned.
 */
export function allyFell(
  ctx: SimContext,
  encounter: Encounter,
  entry: Entry,
  killer: Combatant | null,
): void {
  const tie = entry.tie;
  if (!tie) return;
  const world = ctx.world;
  if (tie.kind === 'lent') {
    const fortress = world.locations.get(tie.fortressId)?.fortress;
    if (fortress) fortress.garrison = Math.max(0, fortress.garrison - 1);
    return;
  }
  const owner = world.characters.get(tie.ownerId);
  const ally = owner?.allies.find((a) => a.name === tie.name && roleOf(a) === 'fighter');
  if (!owner || !ally) return; // passed on already, its owner dead
  allyDied(ctx, owner, ally, encounter.locationId, killer);
}

/** Someone's ally dies, in a fight or of old age (no killer), and they mourn it. */
function allyDied(
  ctx: SimContext,
  owner: Character,
  ally: Ally,
  at: LocationId,
  killer: Combatant | null,
): void {
  owner.allies = owner.allies.filter((a) => a !== ally);
  const ref = allyRef(ally, owner.id);
  ctx.emit(
    {
      type: 'ally.death',
      data: { characterId: owner.id, locationId: at, ally: ref, killer, fights: ally.fights },
    },
    [owner.id],
    at,
  );
  if (!owner.death) {
    const now = ctx.world.time;
    remember(owner, now, { kind: 'loss', ally: ref }, 0.4 + 0.4 * loyaltyOf(ally, now));
  }
}

/**
 * Allies whose owner is out of the fight (fallen, fled, taken) break off and
 * follow; lent soldiers go when nobody they rode with is left.
 */
export function alliesBreakOff(encounter: Encounter): void {
  for (const side of encounter.sides) {
    const anyoneIn = side.characters.some((id) => !encounter.out[id]);
    for (const entry of side.creatures) {
      if (!entry.tie || entry.fighter.out !== null) continue;
      const gone =
        entry.tie.kind === 'ally' ? Boolean(encounter.out[entry.tie.ownerId]) : !anyoneIn;
      if (gone) entry.fighter.out = 'fled';
    }
  }
}

/** After a fight: allies who lived through it carry its wounds, and grow from it. */
export function alliesAfterFight(ctx: SimContext, encounter: Encounter): void {
  for (const side of encounter.sides) {
    for (const entry of side.creatures) {
      const tie = entry.tie;
      if (tie?.kind !== 'ally' || entry.fighter.out === 'dead') continue;
      const owner = ctx.world.characters.get(tie.ownerId);
      const ally = owner?.allies.find((a) => a.name === tie.name && roleOf(a) === 'fighter');
      if (!ally) continue;
      ally.hp = Math.max(1, Math.round(entry.fighter.hp));
      ally.fights++;
      // Tougher with every few fights, up to a point.
      if (ally.fights % 3 === 0 && ally.fights <= 24) ally.maxHp++;
    }
  }
}
