import { SPECIES, type SpeciesDef } from '../../content';
import type { SimContext } from '../context';
import { HOUR } from '../core/time';
import type { Character, EventOfType, LocationId, Motive } from '../model';
import { grant } from './effects';
import { ambush } from './outlaws';
import { findPath, roadsFrom } from './roads';
import { followersOf } from './social';
import { wakeAt } from './wake';
import { travelFactor } from './weather';
import { waylay } from './wilds';
import { captiveOf, tryEscape } from './justice';
import { moveTo } from './whereabouts';
import { faithfulPass } from './souls';
import { tendParty } from './daily-magic';

export type TravelReason = EventOfType<'travel.depart'>['data']['reason'];

/** How much a single leg's duration varies around the road's typical time. */
const LEG_DURATION_SD = 0.12;
const LEG_DURATION_MIN = 0.75;
const LEG_DURATION_MAX = 1.4;
/** A journey this long or longer leaves those on it worn out (0.4.0). */
const LONG_MARCH = 36 * HOUR;

/** Sets out for `destinationId`. Returns false if there is no way there. */
export function startJourney(
  ctx: SimContext,
  character: Character,
  destinationId: LocationId,
  reason: TravelReason,
  why: readonly Motive[] = [],
  companions: readonly Character[] = [],
): boolean {
  const fromId = character.locationId;
  if (fromId === null) throw new Error(`${character.id} cannot depart while on the road`);

  const path = findPath(ctx.world, fromId, destinationId);
  const [firstStop, ...remaining] = path?.stops ?? [];
  if (!path || firstStop === undefined) return false;

  ctx.emit(
    {
      type: 'travel.depart',
      data: {
        characterId: character.id,
        fromId,
        destinationId,
        expectedDuration: path.duration,
        reason,
        why,
        companions: companions.map((c) => c.id),
      },
    },
    [character.id, ...companions.map((c) => c.id)],
    fromId,
  );
  beginLeg(ctx, character, fromId, firstStop, destinationId, remaining, ctx.world.time);
  return true;
}

/**
 * Ends the current leg: the character (and any companions) reach its end. They
 * have `arrived`, are `passing` through on the way, or were `ambushed` there.
 */
export function finishLeg(
  ctx: SimContext,
  character: Character,
): 'arrived' | 'passing' | 'ambushed' {
  const activity = character.activity;
  if (activity.kind !== 'traveling') throw new Error(`${character.id} is not traveling`);

  const here = activity.leg.to;
  const companions = followersOf(ctx, character);
  const captive = captiveOf(ctx, character);
  for (const c of [character, ...companions, ...(captive ? [captive] : [])]) {
    moveTo(ctx.world, c, here);
  }
  const place = ctx.world.locations.get(here)!;
  // Each stretch of road gives a captive a chance to get away.
  if (captive) tryEscape(ctx, character, place);
  if (ambush(ctx, character, place) || waylay(ctx, character, place)) return 'ambushed';
  // A stop on the road: casters ease the weary and tend the hurt (0.5.0).
  tendParty(ctx, [character, ...companions], 'road', here);

  const [nextStop, ...remaining] = activity.remaining;
  if (nextStop === undefined) {
    character.activity = { kind: 'idle' };
    ctx.emit(
      { type: 'travel.arrive', data: { characterId: character.id, locationId: here } },
      [character.id, ...companions.map((c) => c.id)],
      here,
    );
    // The faithful may lay a lingering soul to rest (0.4.2).
    faithfulPass(ctx, character, place);
    // A long march wears out everyone on it (0.4.0).
    const setOutAt = activity.setOutAt ?? activity.leg.departedAt;
    if (ctx.world.time - setOutAt >= LONG_MARCH) {
      for (const c of [character, ...companions]) grant(ctx, c, 'worn', 'march', here);
    }
    return 'arrived';
  }

  ctx.emit(
    {
      type: 'travel.pass',
      data: {
        characterId: character.id,
        locationId: here,
        destinationId: activity.destinationId,
      },
    },
    [character.id],
    here,
  );
  beginLeg(
    ctx,
    character,
    here,
    nextStop,
    activity.destinationId,
    remaining,
    activity.setOutAt ?? activity.leg.departedAt,
  );
  return 'passing';
}

/** Whoever travels with the character sets the pace for all. */
function slowestPace(ctx: SimContext, character: Character): number {
  let pace = Infinity;
  for (const c of [character, ...followersOf(ctx, character)]) {
    pace = Math.min(pace, (SPECIES[c.species] as SpeciesDef).travelSpeed ?? 1);
  }
  return pace;
}

function beginLeg(
  ctx: SimContext,
  character: Character,
  from: LocationId,
  to: LocationId,
  destinationId: LocationId,
  remaining: readonly LocationId[],
  setOutAt: number,
): void {
  // A road blocked since the journey was planned is braved all the same.
  const link = roadsFrom(ctx.world, from, true).find((road) => road.to === to);
  if (!link) throw new Error(`No road from ${from} to ${to}`);

  // Hard weather slows the going; centaurs outrun anyone on foot.
  const factor =
    (Math.min(
      LEG_DURATION_MAX,
      Math.max(LEG_DURATION_MIN, ctx.rng.travel.gaussian(1, LEG_DURATION_SD)),
    ) *
      travelFactor(ctx.world, ctx.world.locations.get(to)!)) /
    slowestPace(ctx, character);
  const departedAt = ctx.world.time;
  const arrivesAt = departedAt + Math.round(link.route.duration * factor);

  const captive = captiveOf(ctx, character);
  for (const c of [character, ...followersOf(ctx, character), ...(captive ? [captive] : [])]) {
    moveTo(ctx.world, c, null);
  }
  character.activity = {
    kind: 'traveling',
    destinationId,
    leg: { from, to, departedAt, arrivesAt },
    remaining,
    setOutAt,
  };
  wakeAt(ctx, character, arrivesAt);
}
