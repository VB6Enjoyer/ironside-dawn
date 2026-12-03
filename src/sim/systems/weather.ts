import {
  BIOMES,
  LOCAL_WEATHERS,
  WEATHERS,
  type LocalWeatherId,
  type WeatherId,
} from '../../content';
import { DAY, HOUR, toCalendar } from '../core/time';
import type { SimContext } from '../context';
import type { LocalWeather, Location, World } from '../model';

/**
 * Seasons and weather (ROADMAP.md Phase 9). Each region has its weather,
 * which turns now and then, following the season and the land's climate.
 * Hard weather slows the roads; the seasons set the harvest and how fast
 * creatures breed.
 */

/** Daily chance the weather turns in a region. */
const TURN_CHANCE = 0.25;

/** By season (Thaw, Highsun, Harvest, Deepwinter): chance of each weather, against the climate. */
// prettier-ignore
const SEASONAL: Record<Exclude<WeatherId, 'fair'>, readonly number[]> = {
  snow: [0.15, 0, 0.1, 0.7],
  storm: [0.12, 0.1, 0.15, 0.1],
  rain: [0.35, 0.2, 0.35, 0.2],
  heat: [0.05, 0.45, 0.1, 0],
};
const CLIMATE: Record<Exclude<WeatherId, 'fair'>, 'cold' | 'wet' | 'hot'> = {
  snow: 'cold',
  storm: 'wet',
  rain: 'wet',
  heat: 'hot',
};

/** Farmers' output by season: sowing, growing, reaping, and the lean months. */
const HARVEST = [0.9, 1.15, 1.25, 0.7];
/** How fast creatures breed by season. */
const BREEDING = [1.4, 1.1, 0.9, 0.6];
/** Hard weather spoils some of the work in the fields. */
const HARVEST_WEATHER: Record<WeatherId, number> = {
  fair: 1,
  rain: 1,
  storm: 0.85,
  snow: 0.8,
  heat: 0.85,
};

/** Daily chance of local weather somewhere in a region: a few squalls, fog and calms a year. */
const LOCAL_CHANCE = 6 / 360;
/** Hours local weather lasts, at least and at most. */
const LOCAL_HOURS: readonly [number, number] = [3, 48];
/** How long a raiding horde's gloom lies over a town. */
const RAID_GLOOM_HOURS = 12;

export function weatherDay(ctx: SimContext): void {
  regionalWeather(ctx);
  localWeatherDay(ctx);
}

function regionalWeather(ctx: SimContext): void {
  const world = ctx.world;
  const rng = ctx.rng.ecology;
  const season = toCalendar(world.time).season;
  for (const region of world.regions.values()) {
    if (!rng.chance(TURN_CHANCE)) continue;
    const climate = BIOMES[region.biome].climate;
    const odds = (Object.keys(SEASONAL) as Exclude<WeatherId, 'fair'>[]).map(
      (w) => [w, SEASONAL[w][season]! * climate[CLIMATE[w]]] as const,
    );
    const hard = odds.reduce((sum, [, p]) => sum + p, 0);
    const weather: WeatherId = rng.weighted<WeatherId>([
      ...odds,
      ['fair', Math.max(0.15, 1 - hard)],
    ]);
    if (weather === region.weather) continue;
    region.weather = weather;
    region.weatherSince = world.time;
    // Only hard weather setting in is news.
    if (weather === 'snow' || weather === 'storm') {
      ctx.emit(
        { type: 'weather.turn', data: { regionId: region.id, region: region.name, weather } },
        [],
        null,
      );
    }
  }
}

/**
 * A day of local weather (0.4.1): what has passed clears; the dread keep a
 * gloom over their lairs while they live; and here and there a squall
 * brings a storm or a downpour, fog rolls in, or a calm clears the sky.
 */
function localWeatherDay(ctx: SimContext): void {
  const world = ctx.world;
  const now = world.time;
  const rng = ctx.rng.ecology;
  const byRegion = new Map<string, Location[]>();
  for (const place of world.locations.values()) {
    const local = place.localWeather;
    if (local && local.until <= now) place.localWeather = null;
    // A lair whose master is gone is clear again; one with a master lies under gloom.
    const mastered = (place.dungeon?.masterId ?? null) !== null;
    if (place.localWeather?.source === 'lair' && !mastered) place.localWeather = null;
    if (mastered) {
      const fresh = place.localWeather?.kind !== 'gloom';
      place.localWeather = {
        kind: 'gloom',
        since: fresh ? now : place.localWeather!.since,
        until: now + 2 * DAY,
        source: 'lair',
      };
      if (fresh) tell(ctx, place, place.localWeather);
    }
    if (place.regionId) {
      const list = byRegion.get(place.regionId) ?? [];
      list.push(place);
      byRegion.set(place.regionId, list);
    }
  }
  for (const region of world.regions.values()) {
    if (!rng.chance(LOCAL_CHANCE)) continue;
    const places = byRegion.get(region.id);
    if (!places || places.length === 0) continue;
    const place = rng.pick(places);
    if (place.localWeather) continue;
    const wet = BIOMES[region.biome].climate.wet;
    const hard = region.weather !== 'fair';
    const kind = rng.weighted<LocalWeatherId>([
      ['storm', 0.1 + 0.3 * wet],
      ['downpour', 0.15 + 0.4 * wet],
      ['fog', 0.1 + 0.3 * wet],
      ['calm', hard ? 0.3 : 0],
    ]);
    setLocalWeather(ctx, place, kind, rng.int(...LOCAL_HOURS) * HOUR, 'squall');
  }
}

/** Weather sets in over a place for so long, and is told of. */
export function setLocalWeather(
  ctx: SimContext,
  place: Location,
  kind: LocalWeatherId,
  duration: number,
  source: LocalWeather['source'],
): void {
  const now = ctx.world.time;
  place.localWeather = { kind, since: now, until: now + duration, source };
  tell(ctx, place, place.localWeather);
}

function tell(ctx: SimContext, place: Location, local: LocalWeather): void {
  ctx.emit(
    {
      type: 'weather.local',
      data: {
        locationId: place.id,
        weather: local.kind,
        source: local.source,
        duration: local.until - local.since,
      },
    },
    [],
    place.id,
  );
}

/** A dread's horde draws its gloom over the town it falls on. */
export function raidGloom(ctx: SimContext, town: Location): void {
  setLocalWeather(ctx, town, 'gloom', RAID_GLOOM_HOURS * HOUR, 'raid');
}

/** The weather where a place lies, fair if it has no region. */
export function weatherAt(world: World, location: Location): WeatherId {
  return (location.regionId && world.regions.get(location.regionId)?.weather) || 'fair';
}

/** Local weather over a place now, if any (0.4.1). */
export function localWeatherAt(world: World, location: Location): LocalWeatherId | null {
  const local = location.localWeather;
  return local && local.until > world.time ? local.kind : null;
}

/** Whether a storm rages here: a squall's, or the region's unless a calm has cleared it. */
export function stormAt(world: World, location: Location): boolean {
  const local = localWeatherAt(world, location);
  return local === 'storm' || (local === null && weatherAt(world, location) === 'storm');
}

/**
 * How much longer the road to `location` takes in its weather: the region's,
 * or the local weather if it is worse; a calm clears the region's (0.4.1).
 */
export function travelFactor(world: World, location: Location): number {
  const regional = WEATHERS[weatherAt(world, location)].travel;
  const local = localWeatherAt(world, location);
  if (local === null) return regional;
  if (local === 'calm') return 1;
  return Math.max(regional, LOCAL_WEATHERS[local].travel);
}

/**
 * Farmers' output in this season and weather, around 1. A local storm spoils
 * a little; a downpour helps while crops grow and hurts otherwise (0.4.1).
 */
export function harvestFactor(world: World, town: Location): number {
  const season = toCalendar(world.time).season;
  const local = localWeatherAt(world, town);
  const regional = local === 'calm' ? 1 : HARVEST_WEATHER[weatherAt(world, town)];
  const squall = local === 'storm' ? 0.9 : local === 'downpour' ? (season === 1 ? 1.05 : 0.95) : 1;
  return HARVEST[season]! * regional * squall;
}

/** How fast creatures breed this season; the starter map, with no weather, has no seasons. */
export function breedingFactor(world: World): number {
  if (world.regions.size === 0) return 1;
  return BREEDING[toCalendar(world.time).season]!;
}
