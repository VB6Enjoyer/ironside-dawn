import { DAY, MINUTE } from '../core/time';
import type { SimContext } from '../context';
import type { Character, CharacterId, Encounter, Kidnapping, Location, LocationId } from '../model';
import { isAlive } from './condition';
import { die } from './death';
import { grant } from './effects';
import { isHeld } from './justice';
import { recordCrime, nearestTown } from './notoriety';
import { onCharacterKilled } from './outlaws';
import { nearbyPlaces } from './roads';
import { leaveParty, partyOf } from './social';
import { cancelWake, wakeAt } from './wake';
import { moveTo } from './whereabouts';

/**
 * Kidnapping (0.4.2, ROADMAP.md "Body and Soul", step 3). Greedy,
 * hard-hearted outlaws, gangs above all, take people for ransom: mostly the
 * nameless (a traveler off the road, someone from their house in town), now
 * and then a named adventurer or merchant beaten in an ambush and taken alive
 * instead of killed; never children. The captive is held at a hideout in a
 * wild place near by, the kidnapper staying close, and a ransom is asked of
 * their family, or their town for the nameless, with about two weeks to pay.
 * Paid, they go home; unpaid, most are let go, broken by it, and a few are
 * killed. Hunters may rescue them, a rescue that leaves the kidnapper alive
 * raising the bounty on them; a named captive may slip away. In justice it
 * weighs near a murder.
 */

/** A day's chance an outlaw fit for it takes someone, a gang's twice that. */
const TAKE_DAY = 0.0002;
/** Who has it in them: hard of heart, and greedy. */
const MOST_COMPASSION = 0.4;
const LEAST_GREED = 0.55;
/** And who wants more: an outlaw this rich has no call to. */
const RICH = 1500;
/** Chance an outlaw fit for it takes a beaten named victim alive rather than kill them. */
const TAKE_NAMED = 0.25;
/** Days the family or town has to pay. */
const DEADLINE_DAYS = 14;
/** Hours of road within which a hideout is found. */
const HIDEOUT_HOURS = 24;
/** A day's chance kin who can afford it pay, and a town whose house can. */
const KIN_PAY = 0.25;
const TOWN_PAY = 0.12;
/** A town pays only with this many times the ransom in its coffers. */
const TOWN_RESERVE = 3;
/** Unpaid, the share of captives killed, by a kidnapper with no compassion at all. */
const KILLED = 0.2;
/** A day's chance a named captive slips away, and what each level adds. */
const ESCAPE = 0.01;
const ESCAPE_PER_LEVEL = 0.002;
/** What a rescue that leaves the kidnapper alive adds to the bounty on them. */
const RESCUE_BOUNTY = 150;

/** Whether an outlaw has it in them to take someone, and isn't holding anyone already. */
export function fitToKidnap(world: SimContext['world'], c: Character): boolean {
  return (
    c.outlaw !== null &&
    isAlive(c) &&
    !isHeld(c) &&
    c.traits.compassion < MOST_COMPASSION &&
    c.traits.greed > LEAST_GREED &&
    !world.kidnappings.some((k) => k.kidnapperId === c.id)
  );
}

/** A wild place near by to hold someone: here, if this is one, or the nearest within reach. */
function hideoutNear(ctx: SimContext, from: LocationId): Location | null {
  const world = ctx.world;
  const here = world.locations.get(from);
  if (here?.kind === 'wilderness') return here;
  for (const { id, duration } of nearbyPlaces(world, from)) {
    if (duration > HIDEOUT_HOURS * 3600) break;
    const place = world.locations.get(id);
    if (place?.kind === 'wilderness') return place;
  }
  return null;
}

/** What is asked for a captive: by the town's wealth for the nameless, by their own for the named. */
function ransomFor(ctx: SimContext, victim: Character | null, townId: LocationId): number {
  const rng = ctx.rng.outlaws;
  if (victim) return Math.max(60, Math.round(victim.level * 25 + victim.gold * 0.3));
  const house = ctx.world.markets.get(townId)?.house.gold ?? 0;
  return Math.round(Math.max(40, Math.min(250, house * 0.04)) * (0.7 + 0.6 * rng.next()));
}

/**
 * Once a day, an outlaw fit for it and short of gold may take someone of the
 * nameless: from their house in town, or off the road.
 */
export function considerKidnapping(ctx: SimContext, c: Character): void {
  if (c.gold >= RICH || !c.locationId || !fitToKidnap(ctx.world, c)) return;
  const kind = c.activity.kind;
  if (kind !== 'idle' && kind !== 'pastime' && kind !== 'resting') return;
  const gang = (partyOf(ctx, c)?.members.length ?? 1) > 1;
  if (!ctx.rng.outlaws.chance(TAKE_DAY * (gang ? 2 : 1))) return;
  const here = ctx.world.locations.get(c.locationId);
  const townId = here?.kind === 'town' ? here.id : nearestTown(ctx, c.locationId);
  const hideout = hideoutNear(ctx, c.locationId);
  if (!here || !townId || !hideout) return;
  kidnap(ctx, c, null, townId, hideout, here.kind === 'town' ? 'house' : 'road');
}

/** Takes someone to the hideout, asks the ransom, and records the crime. */
export function kidnap(
  ctx: SimContext,
  kidnapper: Character,
  victim: Character | null,
  townId: LocationId,
  hideout: Location,
  from: 'road' | 'house' | 'fight',
): void {
  const world = ctx.world;
  const now = world.time;
  const ransom = ransomFor(ctx, victim, townId);
  const deadline = now + DEADLINE_DAYS * DAY;
  world.kidnappings.push({
    kidnapperId: kidnapper.id,
    victimId: victim?.id ?? null,
    townId,
    hideoutId: hideout.id,
    since: now,
    deadline,
    ransom,
  });
  // The kidnapper keeps watch at the hideout until the day comes.
  moveTo(world, kidnapper, hideout.id);
  cancelWake(kidnapper);
  kidnapper.activity = { kind: 'pastime', pastime: 'lurk', since: now, until: deadline };
  wakeAt(ctx, kidnapper, deadline);
  if (victim) {
    if (victim.partyId) leaveParty(ctx, victim, 'captured');
    moveTo(world, victim, hideout.id);
    cancelWake(victim);
    victim.activity = { kind: 'held', kidnapperId: kidnapper.id, since: now, until: deadline };
  }
  ctx.emit(
    {
      type: 'kidnap.take',
      data: {
        characterId: kidnapper.id,
        locationId: hideout.id,
        ...(victim ? { victimId: victim.id } : {}),
        townId,
        ransom,
        from,
      },
    },
    [kidnapper.id, ...(victim ? [victim.id] : [])],
    hideout.id,
  );
  // Word gets out of who took them: always for the named, who saw them; often for the rest.
  recordCrime(ctx, kidnapper, {
    kind: 'kidnapping',
    at: now,
    locationId: hideout.id,
    townId,
    ...(victim ? { victimId: victim.id } : {}),
    value: ransom,
    known: victim !== null || ctx.rng.outlaws.chance(0.6),
  });
}

/**
 * In an ambush, a kidnapper about to strike down a named adventurer or
 * merchant may take them alive instead. Says whether they did: the captive
 * leaves the fight, and is carried off if the outlaws win it.
 */
export function takeAlive(
  ctx: SimContext,
  encounter: Encounter,
  kidnapper: Character,
  victim: Character,
): boolean {
  if (encounter.kind !== 'ambush' || !fitToKidnap(ctx.world, kidnapper)) return false;
  if (victim.calling !== 'adventurer' && victim.calling !== 'merchant') return false;
  if (Object.values(encounter.taken ?? {}).includes(kidnapper.id)) return false;
  if (!ctx.rng.outlaws.chance(TAKE_NAMED)) return false;
  victim.hp = 1;
  encounter.out[victim.id] = 'captured';
  (encounter.taken ??= {})[victim.id] = kidnapper.id;
  return true;
}

/** After an ambush the outlaws won: those they took alive are carried off. */
export function carryOff(ctx: SimContext, encounter: Encounter, winner: 0 | 1 | null): void {
  const taken = encounter.taken;
  if (!taken) return;
  const world = ctx.world;
  for (const [victimId, kidnapperId] of Object.entries(taken) as [CharacterId, CharacterId][]) {
    const victim = world.characters.get(victimId);
    const kidnapper = world.characters.get(kidnapperId);
    if (!victim || !kidnapper || !isAlive(victim)) continue;
    if (winner !== 1 || !isAlive(kidnapper) || encounter.out[kidnapperId] === 'dead') {
      // The outlaws lost, or their kidnapper fell: the captive is with the winners.
      delete encounter.out[victimId];
      continue;
    }
    const townId = victim.homeId;
    const hideout = hideoutNear(ctx, encounter.locationId);
    if (!hideout || world.kidnappings.some((k) => k.kidnapperId === kidnapper.id)) {
      // Nowhere to hold them: left for dead, they crawl away.
      ctx.emit(
        {
          type: 'combat.escape',
          data: {
            characterId: victim.id,
            locationId: encounter.locationId,
            hp: victim.hp,
            maxHp: victim.maxHp,
          },
        },
        [victim.id],
        encounter.locationId,
      );
      continue;
    }
    kidnap(ctx, kidnapper, victim, townId, hideout, 'fight');
  }
}

/**
 * After a hunt the hunters won: a kidnapper's captive is freed. If the
 * kidnapper got away, the rescue raises the bounty on them.
 */
export function rescueAfterHunt(ctx: SimContext, encounter: Encounter, winner: 0 | 1 | null): void {
  if (encounter.kind !== 'hunt' || winner !== 0) return;
  const world = ctx.world;
  const rescuer = encounter.sides[0].characters
    .map((id) => world.characters.get(id)!)
    .find((c) => isAlive(c) && !encounter.out[c.id]);
  if (!rescuer) return;
  for (const id of encounter.sides[1].characters) {
    const k = world.kidnappings.find((x) => x.kidnapperId === id);
    if (!k) continue;
    const kidnapper = world.characters.get(id)!;
    if (isAlive(kidnapper) && encounter.out[id] === 'fled') {
      const bounty = world.bounties.get(id);
      if (bounty) bounty.amount += RESCUE_BOUNTY;
      else {
        world.bounties.set(id, {
          outlawId: id,
          amount: RESCUE_BOUNTY,
          townId: k.townId,
          postedAt: world.time,
        });
      }
    }
    free(ctx, k);
    ctx.emit(
      {
        type: 'kidnap.rescue',
        data: {
          characterId: id,
          locationId: k.hideoutId,
          ...(k.victimId ? { victimId: k.victimId } : {}),
          townId: k.townId,
          rescuerId: rescuer.id,
        },
      },
      [rescuer.id, ...(k.victimId ? [k.victimId] : [])],
      k.hideoutId,
    );
  }
}

/** Ends a kidnapping: the captive, if named, is free to go home; the kidnapper stops keeping watch. */
function free(ctx: SimContext, k: Kidnapping): void {
  const world = ctx.world;
  world.kidnappings = world.kidnappings.filter((x) => x !== k);
  const now = world.time;
  const victim = k.victimId ? world.characters.get(k.victimId) : undefined;
  if (victim && isAlive(victim) && victim.activity.kind === 'held') {
    victim.activity = { kind: 'idle' };
    wakeAt(ctx, victim, now + MINUTE);
  }
  const kidnapper = world.characters.get(k.kidnapperId);
  if (
    kidnapper &&
    isAlive(kidnapper) &&
    kidnapper.activity.kind === 'pastime' &&
    kidnapper.locationId === k.hideoutId
  ) {
    kidnapper.activity = { kind: 'idle' };
    wakeAt(ctx, kidnapper, now + MINUTE);
  }
}

/** Kin who could pay for a named captive: a spouse or grown children, living. */
function kinOf(world: SimContext['world'], victim: Character): Character[] {
  const living = (id: CharacterId) => {
    const c = world.characters.get(id);
    return c && isAlive(c) && c.calling !== 'child' ? c : undefined;
  };
  return [
    ...(victim.spouseId ? [living(victim.spouseId)] : []),
    ...victim.children.map((id) => living(id)),
  ].filter((c): c is Character => c !== undefined);
}

/**
 * A day of kidnappings: a captive whose kidnapper is dead or taken is free;
 * a named one may slip away; the ransom may be paid; and when the day comes
 * unpaid, the captive is let go, broken, or killed.
 */
export function kidnapDay(ctx: SimContext): void {
  const world = ctx.world;
  if (world.kidnappings.length === 0) return;
  const rng = ctx.rng.outlaws;
  const now = world.time;
  for (const k of [...world.kidnappings]) {
    const kidnapper = world.characters.get(k.kidnapperId);
    const victim = k.victimId ? world.characters.get(k.victimId) : undefined;
    const base = {
      characterId: k.kidnapperId,
      locationId: k.hideoutId,
      ...(k.victimId ? { victimId: k.victimId } : {}),
      townId: k.townId,
    };
    const actors = [k.kidnapperId, ...(k.victimId ? [k.victimId] : [])];
    if (k.victimId && (!victim || !isAlive(victim))) {
      world.kidnappings = world.kidnappings.filter((x) => x !== k);
      continue;
    }
    // The kidnapper is dead or in irons: whoever brought them down frees the captive.
    if (!kidnapper || !isAlive(kidnapper) || isHeld(kidnapper)) {
      const cause = kidnapper?.death?.cause;
      const rescuerId =
        cause?.kind === 'character' ? cause.characterId : kidnapper?.captive?.captorId;
      free(ctx, k);
      if (rescuerId) {
        ctx.emit(
          { type: 'kidnap.rescue', data: { ...base, rescuerId } },
          [rescuerId, ...actors],
          k.hideoutId,
        );
      } else {
        ctx.emit({ type: 'kidnap.release', data: base }, actors, k.hideoutId);
      }
      continue;
    }
    if (victim && rng.chance(ESCAPE + ESCAPE_PER_LEVEL * victim.level)) {
      free(ctx, k);
      ctx.emit(
        { type: 'kidnap.escape', data: { ...base, victimId: victim.id } },
        actors,
        k.hideoutId,
      );
      continue;
    }
    if (payRansom(ctx, k, kidnapper, victim)) continue;
    if (now < k.deadline) continue;
    // The day has come, unpaid.
    free(ctx, k);
    if (rng.chance(KILLED * (1 - kidnapper.traits.compassion))) {
      ctx.emit({ type: 'kidnap.death', data: base }, actors, k.hideoutId);
      if (victim) {
        die(ctx, victim, { kind: 'character', characterId: kidnapper.id, murder: true });
        onCharacterKilled(ctx, victim, kidnapper, { witnesses: 0, familiarity: 0 });
      } else {
        recordCrime(ctx, kidnapper, {
          kind: 'murder',
          at: now,
          locationId: k.hideoutId,
          townId: k.townId,
          value: 0,
          known: rng.chance(0.5),
        });
      }
      continue;
    }
    ctx.emit({ type: 'kidnap.release', data: base }, actors, k.hideoutId);
    if (victim) {
      // Starved, beaten and shaken: for weeks they are a shadow of themselves.
      grant(ctx, victim, 'broken', 'captivity', k.hideoutId);
      victim.hp = Math.max(1, Math.round(victim.maxHp * 0.25));
    }
  }
}

/** The family, or the town for the nameless, may pay. Says whether they did. */
function payRansom(
  ctx: SimContext,
  k: Kidnapping,
  kidnapper: Character,
  victim: Character | undefined,
): boolean {
  const world = ctx.world;
  const rng = ctx.rng.outlaws;
  let payer: Character | undefined;
  if (victim) {
    const kin = kinOf(world, victim).sort((a, b) => b.gold - a.gold);
    payer = kin.find((c) => c.gold >= k.ransom);
    if (!payer || !rng.chance(KIN_PAY)) return false;
    payer.gold -= k.ransom;
  } else {
    const market = world.markets.get(k.townId);
    if (!market || market.house.gold < k.ransom * TOWN_RESERVE || !rng.chance(TOWN_PAY)) {
      return false;
    }
    market.house.gold -= k.ransom;
  }
  kidnapper.gold += k.ransom;
  free(ctx, k);
  ctx.emit(
    {
      type: 'kidnap.ransom',
      data: {
        characterId: kidnapper.id,
        locationId: k.hideoutId,
        ...(k.victimId ? { victimId: k.victimId } : {}),
        townId: k.townId,
        gold: k.ransom,
        ...(payer ? { payerId: payer.id } : {}),
      },
    },
    [kidnapper.id, ...(k.victimId ? [k.victimId] : []), ...(payer ? [payer.id] : [])],
    k.hideoutId,
  );
  return true;
}
