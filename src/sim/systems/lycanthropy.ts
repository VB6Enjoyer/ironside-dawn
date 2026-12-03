import { DUSK, isFullMoon, nextDawn } from '../core/moon';
import { schedule } from '../core/scheduler';
import { DAY, HOUR, YEAR } from '../core/time';
import type { SimContext } from '../context';
import type { Character, CharacterId, Encounter, Location, LocationId } from '../model';
import { startBrawl } from './combat';
import { isAlive } from './condition';
import { priestsIn } from './faith-core';
import { curseOdds } from './hardship';
import { isHeld } from './justice';
import { payHouse } from './market';
import { addDeed } from './progress';
import { identifyChance, nearestTown } from './notoriety';
import { charactersAt } from './whereabouts';

/**
 * Lycanthropy (0.4.1, ROADMAP.md "Body and Soul", step 3): a werewolf's bite
 * that wounds can pass its curse. Under the full moon the afflicted turn,
 * taking the werewolf's shape until dawn, and may fall on whoever is about;
 * once they know what they are, the compassionate and the faithful often
 * lock themselves away instead. A killing is the beast's, not a murder: a
 * town that learns whose it was holds them suspected, and a second brings a
 * bounty and hunters, though they are no outlaw. A priest may cure them,
 * likelier the more faith they have, or now and then the wise folk; it grows
 * harder after three moons, and after a year nothing helps.
 */

/** Chance a wounding bite passes the curse, before hardship. */
const BITE = 0.2;
/** Daily chance a werewolf comes to a wild place of forest or hills with none, and moves on. */
const ARRIVES = 0.0008;
const LEAVES = 0.01;
const LAIRS: ReadonlySet<string> = new Set(['forest', 'hills']);
/** Chance the beast, loose, falls on someone where it is. */
const PROWL = 0.6;
/** Heat a known killing brings in the nearest town: the first leaves them suspected, the second unwelcome. */
const KILLING_HEAT = 1.5;
/** The bounty each known killing after the first adds, and its cap. */
const BOUNTY = 100;
const BOUNTY_CAP = 400;
/** What a priest asks to try a cure, and the wise folk; how often the wise folk are tried. */
const PRIEST_FEE = 30;
const WISE_FEE = 3;
const WISE_VISIT = 0.03;
const WISE_SUCCESS = 0.08;
/** A day's chance one who knows goes to a priest, while they are in a town with one. */
const SEEK_PRIEST = 0.02;
/** Curable easily for three moons, hardly after, not at all after a year. */
const EARLY = 90 * DAY;
const LATE_ODDS = 0.3;
/** The moon rises an hour after dusk on its nights. */
const MOONRISE = DUSK + HOUR;

/** Whether someone is in another shape now. */
export function inForm(c: Character, now: number): boolean {
  return c.form !== null && c.form.until > now;
}

/** Whether a fighter, creature or character, bites with a werewolf's curse. */
export function isWerewolf(species: string): boolean {
  return species === 'werewolf';
}

/** Lays the curse on someone: they don't know it yet. */
export function afflict(ctx: SimContext, c: Character, at: LocationId, byId?: CharacterId): void {
  if (c.lycanthropy || c.calling === 'dread' || c.calling === 'child' || !isAlive(c)) return;
  c.lycanthropy = {
    since: ctx.world.time,
    ...(byId ? { byId } : {}),
    moons: 0,
    kills: 0,
    lastSeenAt: at,
    hunted: false,
  };
  ctx.emit(
    {
      type: 'beast.afflicted',
      data: { characterId: c.id, locationId: at, ...(byId ? { byId } : {}) },
    },
    [c.id],
    at,
  );
}

/** After a fight: those a werewolf's bite wounded, and who lived, may carry its curse. */
export function afflictBitten(ctx: SimContext, encounter: Encounter): void {
  if (!encounter.bitten) return;
  const world = ctx.world;
  for (const id of encounter.bitten) {
    if (encounter.out[id] === 'dead') continue;
    const c = world.characters.get(id);
    if (!c || !isAlive(c) || c.lycanthropy) continue;
    if (!ctx.rng.people.chance(curseOdds(world, BITE))) continue;
    // Bitten by one of the afflicted in their other shape, or by a werewolf of the wilds.
    const side = encounter.sides.findIndex((s) => s.characters.includes(id));
    const biter = encounter.sides[side === 0 ? 1 : 0]?.characters.find(
      (other) => world.characters.get(other)?.form?.creature === 'werewolf',
    );
    afflict(ctx, c, encounter.locationId, biter);
  }
}

/**
 * The morning before a full moon: if anyone carries the curse, the moon will
 * rise on them tonight.
 */
export function scheduleMoonRise(ctx: SimContext): void {
  const world = ctx.world;
  if (!isFullMoon(world.time)) return;
  let afflicted = false;
  for (const c of world.characters.values()) {
    if (c.lycanthropy && isAlive(c)) {
      afflicted = true;
      break;
    }
  }
  if (!afflicted) return;
  const today = Math.floor(world.time / DAY) * DAY;
  const at = today + MOONRISE;
  if (at > world.time) schedule(world.scheduler, at, { kind: 'moon.rise' });
}

/** How often one who knows what they are locks themselves away: by compassion and faith. */
function restraint(c: Character): number {
  return Math.max(0, Math.min(0.9, 0.9 * c.traits.compassion + 0.7 * c.faith - 0.7));
}

/** The full moon rises: each of the afflicted turns, or is locked away. */
export function moonRise(ctx: SimContext): void {
  const world = ctx.world;
  const now = world.time;
  const rng = ctx.rng.people;
  const afflicted = [...world.characters.values()].filter((c) => c.lycanthropy && isAlive(c));
  for (const c of afflicted) {
    const curse = c.lycanthropy!;
    const busy =
      c.activity.kind === 'fighting' || c.activity.kind === 'delving' || Boolean(c.captive);
    if (busy) continue;
    const at = c.locationId ?? curse.lastSeenAt;
    const first = curse.moons === 0;
    curse.moons++;
    // Behind bars, or by their own will once they know, they harm no one.
    const restrained = c.activity.kind === 'jailed' || (!first && rng.chance(restraint(c)));
    ctx.emit(
      {
        type: 'beast.turn',
        data: { characterId: c.id, locationId: at, restrained, ...(first ? { first } : {}) },
      },
      [c.id],
      at,
    );
    if (restrained) continue;
    c.form = { creature: 'werewolf', until: nextDawn(now) };
    const here = prowlingGround(ctx, c);
    if (here) curse.lastSeenAt = here.id;
    if (here && rng.chance(PROWL)) prowl(ctx, c, here);
  }
}

/**
 * Where the beast runs: where they are, or, caught on the road, off it to
 * the nearer end of the way.
 */
function prowlingGround(ctx: SimContext, c: Character): Location | undefined {
  const world = ctx.world;
  if (c.locationId) return world.locations.get(c.locationId);
  if (c.activity.kind !== 'traveling') return undefined;
  const { from, to, departedAt, arrivesAt } = c.activity.leg;
  const halfway = (departedAt + arrivesAt) / 2;
  return world.locations.get(world.time >= halfway ? to : from);
}

/** The beast falls on someone where it is, if anyone is about. */
function prowl(ctx: SimContext, beast: Character, here: Location): void {
  const prey = charactersAt(ctx.world, here.id).filter(
    (c) =>
      c.id !== beast.id &&
      isAlive(c) &&
      c.calling !== 'dread' &&
      !isHeld(c) &&
      c.activity.kind !== 'fighting' &&
      c.activity.kind !== 'traveling' &&
      c.activity.kind !== 'delving',
  );
  if (prey.length === 0) return;
  const victim = ctx.rng.people.pick(prey);
  startBrawl(ctx, 'beast', [victim], [beast], here);
}

/**
 * One of the afflicted, as the beast, has killed: not a murder, and no sin;
 * but if anyone saw enough, the nearest town learns whose the beast was.
 */
export function beastKilled(
  ctx: SimContext,
  beast: Character,
  victim: Character,
  locationId: LocationId,
  seen: { readonly witnesses: number; readonly familiarity: number },
): void {
  const curse = beast.lycanthropy;
  if (!curse) return;
  curse.kills++;
  curse.lastSeenAt = locationId;
  const world = ctx.world;
  const place = world.locations.get(locationId);
  const townId = nearestTown(ctx, locationId);
  if (!place || !townId) return;
  if (!ctx.rng.outlaws.chance(identifyChance(beast, place, seen.witnesses, seen.familiarity))) {
    return;
  }
  const now = world.time;
  const heard = beast.notoriety[townId] ?? {
    heat: 0,
    crimes: 0,
    murders: 0,
    value: 0,
    heardAt: now,
  };
  beast.notoriety[townId] = {
    ...heard,
    heat: heard.heat + KILLING_HEAT,
    crimes: heard.crimes + 1,
    heardAt: now,
  };
  const known = Object.values(beast.notoriety).reduce((sum, n) => sum + (n?.crimes ?? 0), 0);
  ctx.emit(
    {
      type: 'beast.suspected',
      data: { characterId: beast.id, locationId: townId, kills: known, victimId: victim.id },
    },
    [beast.id],
    townId,
  );
  if (known < 2) return;
  // A second: posters go up, and hunters set out, as after an outlaw.
  curse.hunted = true;
  const bounty = world.bounties.get(beast.id) ?? {
    outlawId: beast.id,
    amount: 0,
    townId,
    postedAt: now,
  };
  bounty.amount = Math.min(BOUNTY_CAP, bounty.amount + BOUNTY);
  world.bounties.set(beast.id, bounty);
  ctx.emit(
    {
      type: 'bounty.post',
      data: { characterId: beast.id, locationId: bounty.townId, amount: bounty.amount },
    },
    [beast.id],
    bounty.townId,
  );
}

/** How curable the curse still is: fully for three moons, hardly after, never after a year. */
function curable(c: Character, now: number): number {
  const age = now - c.lycanthropy!.since;
  if (age >= YEAR) return 0;
  return age < EARLY ? 1 : LATE_ODDS;
}

function cure(ctx: SimContext, c: Character, by: 'priest' | 'wise', at: LocationId): void {
  const curse = c.lycanthropy!;
  const hunted = curse.hunted;
  addDeed(c, {
    kind: 'cured',
    at: ctx.world.time,
    since: curse.since,
    moons: curse.moons,
    kills: curse.kills,
  });
  c.lycanthropy = null;
  c.form = null;
  // The beast is gone: there is nobody left to hunt.
  if (hunted) ctx.world.bounties.delete(c.id);
  ctx.emit({ type: 'beast.cured', data: { characterId: c.id, locationId: at, by } }, [c.id], at);
}

/**
 * At a shrine, one who knows what they are asks a priest to cure them, for a
 * fee: likelier the more faith they have, while the curse is still young.
 */
export function seekCure(ctx: SimContext, c: Character, townId: LocationId): void {
  const curse = c.lycanthropy;
  const market = ctx.world.markets.get(townId);
  if (!curse || curse.moons === 0 || !market || priestsIn(ctx.world, townId) === 0) return;
  const odds = curable(c, ctx.world.time);
  if (odds === 0 || c.gold < PRIEST_FEE * 2) return;
  payHouse(market, c, PRIEST_FEE);
  if (ctx.rng.people.chance((0.1 + 0.4 * c.faith) * odds)) cure(ctx, c, 'priest', townId);
}

/**
 * A day of the curse: the shape wears off at dawn; one who knows what they
 * are goes to a priest now and then, or tries the wise folk.
 */
export function lycanthropyDay(ctx: SimContext, c: Character): void {
  const now = ctx.world.time;
  if (c.form && c.form.until <= now) c.form = null;
  const curse = c.lycanthropy;
  if (!curse || curse.moons === 0 || isHeld(c)) return;
  const town = c.locationId ? ctx.world.locations.get(c.locationId) : undefined;
  const market = town ? ctx.world.markets.get(town.id) : undefined;
  if (!town || town.kind !== 'town' || !market || curable(c, now) === 0) return;
  const rng = ctx.rng.people;
  if (rng.chance(SEEK_PRIEST)) {
    seekCure(ctx, c, town.id);
    return;
  }
  if (c.gold < WISE_FEE * 3 || !rng.chance(WISE_VISIT)) return;
  payHouse(market, c, WISE_FEE);
  if (rng.chance(WISE_SUCCESS * curable(c, now))) cure(ctx, c, 'wise', town.id);
}

/**
 * Werewolves of the wilds: now and then one comes to a wild place in the
 * forests or hills, and lingers a season or so before moving on.
 */
export function werewolvesDay(ctx: SimContext): void {
  const world = ctx.world;
  const rng = ctx.rng.ecology;
  for (const place of world.locations.values()) {
    if (place.kind !== 'wilderness' || place.regionId === null) continue;
    const biome = world.regions.get(place.regionId)?.biome;
    if (!biome || !LAIRS.has(biome)) continue;
    if ((place.roaming.werewolf ?? 0) > 0) {
      if (rng.chance(LEAVES)) delete place.roaming.werewolf;
    } else if (rng.chance(ARRIVES)) {
      place.roaming.werewolf = 1;
    }
  }
}
