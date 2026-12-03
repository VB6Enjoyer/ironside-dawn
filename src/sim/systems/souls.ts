import type { CreatureId } from '../../content';
import type { SimContext } from '../context';
import type { Character, DeathCause, Dungeon, Location, World } from '../model';
import { hasFaith, townPiety } from './faith-core';
import { nearestTown } from './notoriety';
import { refreshMaxima, xpForLevel } from './progress';

/**
 * Souls and the restless dead (0.4.2, ROADMAP.md "Body and Soul", step 2).
 * About half of those who die unburied, in a dungeon or the wilds, leave a
 * soul lingering where they fell; the murdered always do, and faith helps a
 * soul pass on. Each place keeps a count; named characters' souls are also
 * kept by name, and haunt until their killer is dead. Enough souls at a
 * place raise its restless dead: ghosts, or yūrei and draugar in their own
 * lands. Liches feed on the souls their hordes take, growing stronger up to a
 * cap. Priests from nearby towns, faithful passers-by and the fall of one of
 * the dread lay souls to rest.
 */

/** Chance someone dying unburied leaves a lingering soul, and how far faith sways it. */
const LINGER = 0.5;
const FAITH_SWAY = 0.4;
/** Souls at a place that raise a ghost; each as many again, another, up to a few. */
export const GHOST_SOULS = 3;
const MOST_GHOSTS = 4;
/** A day's chance the restless dead of a haunted place rise again, and fade once laid. */
const GHOST_RETURN = 0.15;
const GHOST_FADE = 0.05;
/** Named souls kept by name, at most: the oldest are then only counted. */
const NAMED_CAP = 80;
/** A sacked town's dead are buried: this share of its souls passes each day. */
const TOWN_FADE = 0.05;
/** A day's chance priests come to a haunted place from the nearest town, before its piety. */
const PRIEST_VISIT = 0.002;
const PRIEST_LAYS: readonly [number, number] = [1, 3];
/** Chance a faithful passer-by at a haunted place lays a soul to rest, at full faith. */
const FAITHFUL = 0.01;
/** Souls a lich feeds on for each level, and the most levels souls can give it. */
const SOULS_PER_LEVEL = 40;
const MOST_LEVELS = 10;
/** How much faster a lich's horde regrows for each level souls gave it. */
const GROWTH_PER_LEVEL = 0.03;

/** The restless dead of a place, by the land's own tales. */
export function ghostOf(place: Location): CreatureId {
  if (place.culture === 'japonic') return 'yurei';
  if (place.culture === 'norse') return 'draugr';
  return 'ghost';
}

/**
 * Whether a place is haunted: enough souls have gathered to raise its dead,
 * or its dead have risen and some souls still linger. Once risen, they stay
 * until every soul there is laid to rest.
 */
export function isHaunted(place: Location): boolean {
  return place.haunted && place.souls > 0;
}

/** Adds souls to a place, telling of it when the restless dead first gather there. */
function addSouls(ctx: SimContext, place: Location, n: number): void {
  place.souls += n;
  if (place.kind !== 'town' && !place.haunted && place.souls >= GHOST_SOULS) {
    place.haunted = true;
    ctx.emit(
      {
        type: 'soul.haunt',
        data: { locationId: place.id, creature: ghostOf(place), souls: place.souls },
      },
      [],
      place.id,
    );
  }
}

/** Levels a lich has from souls: one for every so many, up to the cap. */
function levelsFrom(souls: number): number {
  return Math.min(MOST_LEVELS, Math.floor(souls / SOULS_PER_LEVEL));
}

/** A lich feeds on souls its horde took; others of the dread take none. Says whether it fed. */
export function feedLich(ctx: SimContext, master: Character, souls: number, at: Location): boolean {
  if (master.species !== 'lich' || master.death || souls <= 0) return false;
  const before = levelsFrom(master.soulsFed);
  master.soulsFed += souls;
  const gained = levelsFrom(master.soulsFed) - before;
  if (gained > 0) {
    master.level += gained;
    master.xp = xpForLevel(master.level);
    refreshMaxima(master, ctx.world.time);
    ctx.emit(
      {
        type: 'dread.feed',
        data: {
          characterId: master.id,
          locationId: at.id,
          level: master.level,
          souls: master.soulsFed,
        },
      },
      [master.id],
      at.id,
    );
  }
  return true;
}

/** How much faster a lair's horde regrows for what its lich has fed on. */
export function hordeGrowth(world: World, dungeon: Dungeon): number {
  if (!dungeon.masterId) return 1;
  const master = world.characters.get(dungeon.masterId);
  if (!master || master.species !== 'lich') return 1;
  return 1 + GROWTH_PER_LEVEL * levelsFrom(master.soulsFed);
}

/**
 * Someone has died: a lich's horde takes their soul, or it lingers where
 * they fell, or it passes on. Those who die in town pass on, unless murdered.
 */
export function soulOnDeath(
  ctx: SimContext,
  c: Character,
  cause: DeathCause,
  place: Location | undefined,
): void {
  if (!place || c.calling === 'dread' || cause.kind === 'departed') return;
  const world = ctx.world;
  // Slain in a lich's lair by its horde: the lich has the soul.
  const masterId = place.dungeon?.masterId;
  if (cause.kind === 'creature' && masterId) {
    const master = world.characters.get(masterId);
    if (master && feedLich(ctx, master, 1, place)) return;
  }
  const murdered = cause.kind === 'character' && Boolean(cause.murder);
  const buried = place.kind === 'town' || place.kind === 'fortress';
  if (buried && !murdered) return;
  const faith = hasFaith(c) ? c.faith : 0;
  const odds = murdered ? 1 : Math.max(0, Math.min(1, LINGER + FAITH_SWAY * (0.5 - faith)));
  if (!ctx.rng.people.chance(odds)) return;
  addSouls(ctx, place, 1);
  world.namedSouls.push({
    characterId: c.id,
    locationId: place.id,
    since: world.time,
    killerId: cause.kind === 'character' ? cause.characterId : null,
  });
  if (world.namedSouls.length > NAMED_CAP) world.namedSouls.shift();
  ctx.emit(
    { type: 'soul.linger', data: { characterId: c.id, locationId: place.id } },
    [c.id],
    place.id,
  );
}

/** A horde sacks a town: its lich feeds on the dead, or they lie unburied a while. */
export function soulsOfSack(
  ctx: SimContext,
  town: Location,
  lost: number,
  leader: Character | null,
): void {
  if (lost <= 0) return;
  if (leader && feedLich(ctx, leader, lost, town)) return;
  addSouls(ctx, town, lost);
}

/** Lays so many souls of a place to rest, and tells of it. */
function layToRest(
  ctx: SimContext,
  place: Location,
  count: number,
  by: 'priest' | 'faithful' | 'justice' | 'freed',
  characterId?: Character['id'],
): void {
  const n = Math.min(count, place.souls);
  if (n <= 0) return;
  place.souls -= n;
  if (place.souls === 0) place.haunted = false;
  // Named souls are among the counted: never more of them than souls are left.
  const world = ctx.world;
  let named = world.namedSouls.filter((s) => s.locationId === place.id).length;
  if (named > place.souls) {
    world.namedSouls = world.namedSouls.filter((s) => {
      if (s.locationId !== place.id || named <= place.souls) return true;
      named--;
      return false;
    });
  }
  ctx.emit(
    {
      type: 'soul.rest',
      data: { locationId: place.id, count: n, by, ...(characterId ? { characterId } : {}) },
    },
    [],
    place.id,
  );
}

/**
 * A day of the restless dead: a sacked town buries its dead; a haunted place's
 * ghosts rise again, or fade once its souls are laid; priests come from the
 * nearest town; and a named soul whose killer is dead at last passes on.
 */
export function soulsDay(ctx: SimContext): void {
  const world = ctx.world;
  const rng = ctx.rng.ecology;
  for (const place of world.locations.values()) {
    const ghost = place.kind === 'town' ? null : ghostOf(place);
    // A dungeon's dead rise within it, among its chambers; elsewhere they walk in the open.
    const pool = place.dungeon ? place.dungeon.population : place.roaming;
    const risen = ghost ? (pool[ghost] ?? 0) : 0;
    if (place.souls <= 0 && risen === 0) continue;
    if (place.kind === 'town') {
      const passing = Math.max(1, Math.round(place.souls * TOWN_FADE));
      place.souls = Math.max(0, place.souls - passing);
      continue;
    }
    if (!ghost) continue;
    const haunted = isHaunted(place);
    const most = haunted
      ? Math.max(1, Math.min(MOST_GHOSTS, Math.floor(place.souls / GHOST_SOULS)))
      : 0;
    if (risen < most && rng.chance(GHOST_RETURN)) pool[ghost] = risen + 1;
    else if (risen > most && rng.chance(GHOST_FADE)) {
      if (risen > 1) pool[ghost] = risen - 1;
      else delete pool[ghost];
    }
    if (!haunted) continue;
    const townId = nearestTown(ctx, place.id);
    if (!townId) continue;
    if (rng.chance(PRIEST_VISIT * (1 + 2 * townPiety(world, townId)))) {
      layToRest(ctx, place, rng.int(...PRIEST_LAYS), 'priest');
    }
  }
  // Their killer dead, named souls pass on.
  const rested = world.namedSouls.filter((s) => {
    if (!s.killerId) return false;
    const killer = world.characters.get(s.killerId);
    return !killer || killer.death !== null;
  });
  for (const soul of rested) {
    world.namedSouls = world.namedSouls.filter((s) => s !== soul);
    const place = world.locations.get(soul.locationId);
    if (!place || place.souls <= 0) continue;
    place.souls--;
    if (place.souls === 0) place.haunted = false;
    ctx.emit(
      {
        type: 'soul.rest',
        data: { locationId: place.id, count: 1, by: 'justice', characterId: soul.characterId },
      },
      [soul.characterId],
      place.id,
    );
  }
}

/** A faithful traveler at a haunted place may lay one of its souls to rest. */
export function faithfulPass(ctx: SimContext, c: Character, place: Location): void {
  if (!isHaunted(place) || !hasFaith(c)) return;
  if (!ctx.rng.people.chance(FAITHFUL * c.faith)) return;
  layToRest(ctx, place, 1, 'faithful', c.id);
}

/** One of the dread falls: the souls of its lair are freed. */
export function freeLair(ctx: SimContext, lair: Location | undefined): void {
  if (!lair || lair.souls <= 0) return;
  layToRest(ctx, lair, lair.souls, 'freed');
}
