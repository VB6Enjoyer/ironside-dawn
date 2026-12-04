import { PASTIMES, type PastimeId } from '../../content';
import { DAY, HOUR, MINUTE, nextTimeOfDay, timeOfDay } from '../core/time';
import type { SimContext } from '../context';
import type { Character, Goal, Location, LocationId, Motive } from '../model';
import { tryTame } from './allies';
import { convalescenceHours, needsRecovery, recover, type RecoveryPlace } from './condition';
import { decideAt, type Action } from './decide';
import { DAILY_AT } from './ecology';
import { CASTING_MINUTES, castDaily } from './daily-magic';
import { delveStep, enterDelve } from './delve';
import { expireEffects, grant } from './effects';
import { pray } from './faith';
import { weaponSkillOf } from './items';
import { townsfolkAt } from './lifecycle';
import { learnByWay } from './mastery';
import { payHouse } from './market';
import { markVisited, satisfy, updateDrives } from './mind';
import { practice } from './progress';
import { confrontQuarry } from './outlaws';
import { commitCrime, nightWork, waylayCaravan } from './crime';
import { claimHeads, escort, needsPosse, release, trailOf } from './justice';
import { isBarred, isShunned } from './notoriety';
import { carouse, lodging, visitMarket } from './shopping';
import { followersOf, gatherParty, rallyAgainst, releaseFollowers, socialize } from './social';
import { bestOutlet, hasCargo, notePrices, planRun, setOut, staleTown, unload } from './merchants';
import { findPath } from './roads';
import { finishLeg, startJourney } from './travel';
import { wakeAt } from './wake';

/**
 * What characters do between fights (ROADMAP.md Phase 4). Sleep at night is a
 * rule; everything else is chosen by the utility AI in `decide.ts` and carried
 * out here.
 */

const NIGHT_STARTS = 21 * HOUR;
const MORNING = 6 * HOUR;
/** How long after dawn a character may lie in. */
const MAX_LIE_IN = 2 * HOUR;
const SELLING_TIME = HOUR;
/** An inn is only worth it with this many nights' money in the purse. */
const INN_RESERVE_NIGHTS = 20;
/** The best room at the finest inn costs this many times a plain one (0.4.0)... */
const BEST_ROOM_PRICE = 4;
/** ...and those who can easily afford it take it this often (less if they're greedy). */
const BEST_ROOM_CHANCE = 0.15;
const TRAINING_PER_HOUR = 0.25;
/** Training stops helping at this proficiency. */
const TRAINING_CAP = 45;
/** How much further a weapons master in town can take training. */
const MASTER_EXTRA = 10;
/** Companionship eased per hour at a tavern. */
const COMPANY_PER_HOUR = 0.15;

const PASTIME_GOALS: Record<PastimeId, Goal['kind']> = {
  tavern: 'socialize',
  market: 'browse',
  training: 'train',
  shrine: 'pray',
  study: 'study',
  scout: 'wait',
  forage: 'forage',
  hunt: 'forage',
  lurk: 'lurk',
};

/** Called when a character's scheduled wake-up comes due. */
export function wakeCharacter(ctx: SimContext, character: Character): void {
  const activity = character.activity;
  switch (activity.kind) {
    // A captive waits on their kidnapper's terms (0.4.2: `systems/kidnapping.ts`).
    case 'dead':
    case 'fighting':
    case 'accompanying':
    case 'held':
      return;
    case 'jailed':
      if (ctx.world.time < activity.until) return;
      release(ctx, character);
      // Hanged, or settled down in town: there is nothing more to decide.
      if (character.activity.kind !== 'idle') return;
      break;
    case 'traveling': {
      if (finishLeg(ctx, character) !== 'arrived') return;
      const here = locationOf(ctx, character);
      for (const c of [character, ...followersOf(ctx, character)]) markVisited(c, here.id);
      // Word reached the town while they were on the way: the gates are shut to them.
      if (here.kind === 'town' && isBarred(character, here.id)) {
        ctx.emit(
          { type: 'outlaw.barred', data: { characterId: character.id, locationId: here.id } },
          [character.id],
          here.id,
        );
      }
      const goal = character.goal;
      if (goal?.kind === 'hunt' && goal.targetId) {
        const quarry = ctx.world.characters.get(goal.targetId);
        if (quarry && confrontQuarry(ctx, character, quarry, here)) return;
        // Gone: a sharp-eyed hunter may pick up the trail to somewhere near (0.3.0).
        const trail = quarry ? trailOf(ctx, character, quarry, here) : null;
        if (trail && quarry) {
          const companions = gatherParty(ctx, character, here);
          character.goal = { kind: 'hunt', locationId: trail, why: goal.why, targetId: quarry.id };
          if (startJourney(ctx, character, trail, 'hunt', goal.why, companions)) return;
        }
      }
      decide(ctx, character);
      return;
    }
    case 'delving':
      delveStep(ctx, character);
      return;
    case 'resting':
      recover(
        character,
        restPlace(ctx, character, activity.paid || activity.comfort !== undefined),
        activity.until - activity.since,
      );
      // A fine bed or their own wakes them refreshed for the day (0.4.0).
      if (activity.comfort && character.locationId) {
        const kind = activity.comfort === 'home' ? 'home' : 'rested';
        grant(ctx, character, kind, activity.comfort, character.locationId);
      }
      break;
    case 'convalescing':
      recover(character, 'convalescing', activity.until - activity.since);
      break;
    case 'pastime':
      recover(
        character,
        locationOf(ctx, character).kind === 'town' ? 'town' : 'field',
        activity.until - activity.since,
      );
      learnFromPastime(ctx, character, activity.pastime, activity.until - activity.since);
      break;
    case 'idle':
      break;
  }
  decide(ctx, character);
}

function decide(ctx: SimContext, character: Character): void {
  const location = locationOf(ctx, character);
  const now = ctx.world.time;
  expireEffects(character, now);
  updateDrives(character, now);

  if (isNight(now)) {
    rest(ctx, character, location);
    return;
  }

  // Bounties are paid in town: heads handed in, a captive led to the nearest town that pays.
  if (location.kind === 'town') claimHeads(ctx, character, location);
  if (
    character.escorting &&
    escort(ctx, character, location, (to) => {
      character.goal = { kind: 'travel', locationId: to, why: [] };
      return startJourney(ctx, character, to, 'escort', [], gatherParty(ctx, character, location));
    })
  ) {
    return;
  }

  if (character.calling === 'merchant' && !character.outlaw) {
    if (trade(ctx, character, location)) return;
  } else {
    const decision = decideAt(ctx, character, location);
    if (decision && act(ctx, character, location, decision.action, decision.why)) return;
  }

  // Nowhere to go and nothing to do: wait an hour and think again.
  character.activity = { kind: 'idle' };
  character.goal = { kind: 'wait', locationId: location.id, why: [] };
  wakeAt(ctx, character, now + HOUR);
}

/**
 * A merchant's day: sell the cargo where it was bound, plan the next run and
 * load up, or go for news of prices; otherwise wait about the market.
 */
function trade(ctx: SimContext, character: Character, location: Location): boolean {
  const goal = character.goal;
  const bound = goal?.kind === 'trade' ? goal.locationId : null;
  if (location.kind !== 'town') {
    // Thrown off the road (robbed, or a fight): on to where they were going, or the nearest town.
    const to = bound ?? nearestTown(ctx, location);
    return to !== null && startJourney(ctx, character, to, 'trade', []);
  }
  if (needsRecovery(character)) {
    character.goal = { kind: 'heal', locationId: location.id, why: [] };
    convalesce(ctx, character, location, []);
    return true;
  }
  // Prices only change at the morning market: nothing new since they last looked, no new plan.
  const seen = character.priceBook[location.id]?.t ?? -Infinity;
  const fresh = seen < lastMarketDay(ctx.world.time);
  notePrices(ctx, character, location);
  if (hasCargo(character) && (bound === null || bound === location.id)) {
    unload(ctx, character, location);
    // The house here couldn't take it all: try somewhere else.
    const outlet = hasCargo(character) ? bestOutlet(ctx, character, location) : null;
    if (outlet) {
      character.goal = {
        kind: 'trade',
        locationId: outlet,
        why: [{ kind: 'profit' }],
      };
      return startJourney(ctx, character, outlet, 'trade', character.goal.why);
    }
  }
  if (hasCargo(character) && bound !== null && bound !== location.id) {
    return startJourney(ctx, character, bound, 'trade', goal!.why);
  }
  const plan = fresh || hasCargo(character) ? planRun(ctx, character, location) : null;
  if (plan && setOut(ctx, character, location, plan)) return true;
  const stale = hasCargo(character) || !fresh ? null : staleTown(ctx, character, location);
  if (stale) {
    character.goal = {
      kind: 'trade',
      locationId: stale,
      why: [{ kind: 'news', locationId: stale }],
    };
    return startJourney(ctx, character, stale, 'trade', character.goal.why);
  }
  if (!fresh) {
    // Nothing new until the morning market: wait for it.
    character.activity = { kind: 'idle' };
    character.goal = { kind: 'wait', locationId: location.id, why: [] };
    wakeAt(ctx, character, nextTimeOfDay(ctx.world.time, DAILY_AT) + ctx.rng.behavior.int(0, HOUR));
    return true;
  }
  // A look round the market, then the tavern for news from other merchants.
  character.goal = { kind: 'socialize', locationId: location.id, why: [] };
  const started = startPastime(ctx, character, location, 'tavern', []);
  if (started) {
    carouse(ctx, character, location);
    socialize(ctx, character, location);
  }
  return started;
}

/** When the markets last cleared. */
function lastMarketDay(now: number): number {
  return Math.floor((now - DAILY_AT) / DAY) * DAY + DAILY_AT;
}

function nearestTown(ctx: SimContext, from: Location): LocationId | null {
  let best: { id: LocationId; duration: number } | null = null;
  for (const market of ctx.world.markets.values()) {
    const path = findPath(ctx.world, from.id, market.townId);
    if (path && (!best || path.duration < best.duration))
      best = { id: market.townId, duration: path.duration };
  }
  return best?.id ?? null;
}

function act(
  ctx: SimContext,
  character: Character,
  location: Location,
  action: Action,
  why: readonly Motive[],
): boolean {
  switch (action.kind) {
    case 'sell':
      releaseFollowers(ctx, character);
      character.goal = { kind: 'sell', locationId: location.id, why };
      goToMarket(ctx, character, location);
      return true;
    case 'convalesce':
      releaseFollowers(ctx, character);
      character.goal = { kind: 'heal', locationId: location.id, why };
      convalesce(ctx, character, location, why);
      return true;
    case 'pastime': {
      releaseFollowers(ctx, character);
      character.goal = { kind: PASTIME_GOALS[action.pastime], locationId: location.id, why };
      const started = startPastime(ctx, character, location, action.pastime, why);
      if (started && action.pastime === 'tavern') {
        carouse(ctx, character, location);
        socialize(ctx, character, location);
      }
      return started;
    }
    case 'crime': {
      releaseFollowers(ctx, character);
      character.goal = { kind: 'crime', locationId: location.id, why };
      commitCrime(ctx, character, location, action.crime);
      // Lying low a while after.
      const now = ctx.world.time;
      character.activity = { kind: 'idle' };
      wakeAt(ctx, character, now + HOUR + ctx.rng.behavior.int(0, HOUR));
      return true;
    }
    case 'cast': {
      // A spell on themselves or their companions, then back to deciding (0.5.0).
      character.goal = { kind: 'heal', locationId: location.id, why };
      const atHand = [character, ...followersOf(ctx, character)];
      const target = action.targetId ? (ctx.world.characters.get(action.targetId) ?? null) : null;
      const choice = { spell: action.spell, target, party: action.party, value: 0 };
      castDaily(ctx, character, choice, atHand, location.id);
      character.activity = { kind: 'idle' };
      wakeAt(ctx, character, ctx.world.time + CASTING_MINUTES * MINUTE);
      return true;
    }
    case 'delve':
      character.goal = { kind: 'delve', locationId: location.id, why };
      enterDelve(ctx, character, location, why, gatherParty(ctx, character, location));
      return true;
    case 'travel': {
      const kind: Goal['kind'] =
        action.reason === 'delve'
          ? 'delve'
          : action.reason === 'heal'
            ? 'heal'
            : action.reason === 'home'
              ? 'home'
              : 'travel';
      character.goal = action.target
        ? { kind: 'hunt', locationId: action.to, why, targetId: action.target }
        : { kind, locationId: action.to, why };
      // Setting out to delve where one of the dread lairs, they call for companions first.
      const masterId = ctx.world.locations.get(action.to)?.dungeon?.masterId;
      const master = masterId ? ctx.world.characters.get(masterId) : undefined;
      if (master && !master.death && action.reason === 'delve' && location.kind === 'town') {
        rallyAgainst(ctx, character, location, master);
      }
      // After an outlaw with a big price on their head, they raise a posse (0.3.0).
      const quarry = action.target ? ctx.world.characters.get(action.target) : undefined;
      if (
        quarry &&
        action.reason === 'hunt' &&
        location.kind === 'town' &&
        needsPosse(ctx, quarry)
      ) {
        rallyAgainst(ctx, character, location, quarry, Infinity);
      }
      // The party comes along to delve, hunt or claim a bounty; otherwise everyone goes their own way.
      const together =
        action.reason === 'delve' || action.reason === 'hunt' || action.reason === 'bounty';
      if (!together) releaseFollowers(ctx, character);
      const companions = together ? gatherParty(ctx, character, location) : [];
      return startJourney(ctx, character, action.to, action.reason, why, companions);
    }
  }
}

function rest(ctx: SimContext, character: Character, location: Location): void {
  releaseFollowers(ctx, character);
  // Some have work to do in the dark before they sleep.
  if (location.kind === 'town' && !isBarred(character, location.id)) {
    nightWork(ctx, character, location);
  }
  // Those a town has shut its doors to find every inn door shut.
  const market = ctx.world.markets.get(location.id);
  const price = lodging(ctx, location);
  // At home in their own town, the married sleep under their own roof, for nothing (0.4.0).
  const home = location.kind === 'town' && atHome(ctx, character, location);
  // Nobody spends their last coins on a bed: they sleep rough instead.
  const paid =
    !home &&
    location.kind === 'town' &&
    character.gold >= price * INN_RESERVE_NIGHTS &&
    !isShunned(character, location.id);
  // The well-off sometimes take the best room at the finest inn (0.4.0).
  const best =
    paid &&
    character.gold >= price * BEST_ROOM_PRICE * INN_RESERVE_NIGHTS &&
    ctx.rng.behavior.chance(BEST_ROOM_CHANCE * (1 - 0.5 * character.traits.greed));
  if (paid) {
    const bill = best ? price * BEST_ROOM_PRICE : price;
    if (market) payHouse(market, character, bill);
    else character.gold -= bill;
  }
  const comfort = home ? ('home' as const) : best ? ('inn' as const) : undefined;
  const now = ctx.world.time;
  const until = nextTimeOfDay(now, MORNING) + ctx.rng.behavior.int(0, MAX_LIE_IN);
  character.activity = {
    kind: 'resting',
    since: now,
    until,
    paid,
    ...(comfort ? { comfort } : {}),
  };
  character.goal = { kind: 'rest', locationId: location.id, why: [] };
  ctx.emit(
    {
      type: 'character.rest',
      data: {
        characterId: character.id,
        locationId: location.id,
        paid,
        ...(comfort ? { comfort } : {}),
      },
    },
    [character.id],
    location.id,
  );
  wakeAt(ctx, character, until);
}

function convalesce(
  ctx: SimContext,
  character: Character,
  location: Location,
  why: readonly Motive[],
): void {
  const now = ctx.world.time;
  const until = now + convalescenceHours(character) * HOUR;
  character.activity = { kind: 'convalescing', since: now, until };
  ctx.emit(
    {
      type: 'character.convalesce',
      data: { characterId: character.id, locationId: location.id, why },
    },
    [character.id],
    location.id,
  );
  wakeAt(ctx, character, until);
}

function goToMarket(ctx: SimContext, character: Character, location: Location): void {
  visitMarket(ctx, character, location);
  const now = ctx.world.time;
  character.activity = {
    kind: 'pastime',
    pastime: 'market',
    since: now,
    until: now + SELLING_TIME,
  };
  wakeAt(ctx, character, now + SELLING_TIME);
}

function startPastime(
  ctx: SimContext,
  character: Character,
  location: Location,
  pastimeId: PastimeId,
  why: readonly Motive[],
): boolean {
  const pastime = PASTIMES.find((p) => p.id === pastimeId);
  if (!pastime) return false;
  const rng = ctx.rng.behavior;
  const duration = rng.int(
    Math.round(pastime.minHours * HOUR),
    Math.round(pastime.maxHours * HOUR),
  );
  const now = ctx.world.time;

  character.activity = { kind: 'pastime', pastime: pastime.id, since: now, until: now + duration };
  ctx.emit(
    {
      type: 'character.pastime',
      data: { characterId: character.id, locationId: location.id, pastime: pastime.id, why },
    },
    [character.id],
    location.id,
  );
  wakeAt(ctx, character, now + duration);
  return true;
}

/** Hours spent on a pastime ease drives and improve skills; study may teach a spell. */
function learnFromPastime(
  ctx: SimContext,
  character: Character,
  pastime: PastimeId,
  seconds: number,
): void {
  const hours = seconds / HOUR;
  const locationId = character.locationId!;
  switch (pastime) {
    case 'tavern':
      satisfy(character, 'companionship', COMPANY_PER_HOUR * hours);
      // Folk magic is picked up from the townsfolk, by those who lean to it (0.5.0).
      learnByWay(ctx, character, 'folk', hours, locationId);
      return;
    case 'training': {
      // Sparring teaches the basics; mastery only comes from real fights.
      // A retired master in town teaches faster, and further.
      const master = townsfolkAt(ctx, locationId, 'trainer') > 0;
      const skill = weaponSkillOf(character.equipment.weapon);
      if (skill && character.skills[skill] < TRAINING_CAP + (master ? MASTER_EXTRA : 0)) {
        practice(ctx, character, skill, TRAINING_PER_HOUR * hours * (master ? 1.5 : 1), locationId);
      }
      return;
    }
    case 'study':
      // At an academy, the kind they lean to most (0.5.0).
      learnByWay(ctx, character, 'study', hours, locationId);
      return;
    case 'shrine': {
      // Prayer to the gods of their culture: faith, and a blessing (0.4.0).
      const here = ctx.world.locations.get(locationId);
      if (here?.kind === 'town') pray(ctx, character, here);
      // Devotion grows divine magic in the blessed and the deeply faithful (0.5.0).
      learnByWay(ctx, character, 'devotion', hours, locationId);
      return;
    }
    case 'forage':
      // Time in the wilds is a bond with nature (0.5.0).
      learnByWay(ctx, character, 'nature', hours, locationId);
      return;
    case 'hunt': {
      // One with a keen eye may win over a beast roaming the place (0.4.1).
      const here = ctx.world.locations.get(locationId);
      if (here) tryTame(ctx, character, here, hours);
      learnByWay(ctx, character, 'nature', hours, locationId);
      return;
    }
    case 'lurk': {
      const here = ctx.world.locations.get(locationId);
      if (here) waylayCaravan(ctx, character, here, hours);
      return;
    }
    default:
      return;
  }
}

/** Whether a character sleeps under their own roof here: married, in their home town (0.4.0). */
function atHome(ctx: SimContext, character: Character, town: Location): boolean {
  if (character.homeId !== town.id || character.spouseId === null) return false;
  const spouse = ctx.world.characters.get(character.spouseId);
  return spouse !== undefined && spouse.death === null;
}

function restPlace(ctx: SimContext, character: Character, paid: boolean): RecoveryPlace {
  return paid && locationOf(ctx, character).kind === 'town' ? 'inn' : 'rough';
}

function locationOf(ctx: SimContext, character: Character): Location {
  const id = character.locationId;
  const location = id === null ? undefined : ctx.world.locations.get(id);
  if (!location) throw new Error(`${character.id} is not at a known location`);
  return location;
}

function isNight(time: number): boolean {
  const t = timeOfDay(time);
  return t >= NIGHT_STARTS || t < MORNING;
}
