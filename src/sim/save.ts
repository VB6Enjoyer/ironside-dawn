import type { RngState } from './core/rng';
import { GOODS, kindSkill, MAGIC_KINDS, SPELLS, strongestKind, type ContentPack } from '../content';
import type { World, WorldSettings } from './model';

/**
 * Saves (ARCHITECTURE.md §6): the whole world as plain data, plus where every
 * random stream has got to. Loading one and carrying on gives exactly the
 * history the world would have had without the interruption.
 */

export const SAVE_FORMAT = 'ironside-dawn/world';
/** Bump when the world's shape changes in a way old saves can't be read as. */
export const SAVE_VERSION = 11;

export interface WorldSave {
  readonly format: typeof SAVE_FORMAT;
  readonly version: number;
  /** The adventurer population the world keeps topping up to. */
  readonly characterCount: number;
  /** What was chosen when the world was created, so a link to it can say so. */
  readonly settings: WorldSettings;
  /** Content packs the world was made with, installed again before it is loaded. */
  readonly packs: readonly ContentPack[];
  /** Each random stream's state, by stream name. */
  readonly rng: Readonly<Record<string, RngState>>;
  /** The world, with its maps and sets encoded as plain data (see `encode`). */
  readonly world: unknown;
}

/**
 * Turns a value into plain JSON-safe data: maps and sets become tagged
 * objects, everything else is copied as is. Objects shared between two places
 * come back as two copies, so world state must never rely on identity.
 */
export function encode(value: unknown): unknown {
  if (value instanceof Map) {
    return { $map: [...value].map(([k, v]) => [encode(k), encode(v)]) };
  }
  if (value instanceof Set) return { $set: [...value].map(encode) };
  if (Array.isArray(value)) return value.map(encode);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = encode(v);
    return out;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError(`Cannot save the number ${value}`);
  }
  return value;
}

/** The reverse of `encode`. */
export function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if ('$map' in record) {
      return new Map((record.$map as [unknown, unknown][]).map(([k, v]) => [decode(k), decode(v)]));
    }
    if ('$set' in record) return new Set((record.$set as unknown[]).map(decode));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) out[k] = decode(v);
    return out;
  }
  return value;
}

export function encodeWorld(world: World): unknown {
  return encode(world);
}

export function decodeWorld(data: unknown): World {
  return decode(data) as World;
}

/** The oldest save version this one still loads: that of 0.1.0, the first release. */
export const OLDEST_SAVE_VERSION = 6;

type SaveData = Record<string, unknown> & { version: number };

/**
 * Steps that bring a save up one version, keyed by the version each starts
 * from. A release that changes the shape of saves bumps `SAVE_VERSION` and adds
 * the step from the version before, filling in anything new with a sensible
 * default, so that every save since 0.1.0 keeps loading. A saved world carries
 * on under the new version's rules from where it was. Saves kept from each
 * release (`src/sim/fixtures`) test this.
 */
const MIGRATIONS: Readonly<Record<number, (save: SaveData) => Record<string, unknown>>> = {
  6: toCrimesThatTravel,
  7: toLastingEffects,
  8: toBeastsAndStorms,
  9: toSouls,
  10: toFiveKinds,
};

type Encoded = Record<string, unknown>;

/**
 * 0.3.0: crimes are recorded, and towns know of them as word travels. Before,
 * a crime lowered someone's standing in every town at once; that is carried
 * over as what each town has heard, and standing keeps only good deeds.
 */
function toCrimesThatTravel(save: SaveData): Record<string, unknown> {
  const world = save.world as Encoded;
  const characters = (world.characters as { $map: [unknown, Encoded][] }).$map;
  for (const [, c] of characters) {
    const outlaw = c.outlaw as { crimes: number; murders: number } | null;
    const reputation = (c.reputation ?? {}) as Record<string, number>;
    const notoriety: Record<string, unknown> = {};
    const good: Record<string, number> = {};
    for (const [town, standing] of Object.entries(reputation)) {
      if (standing > 0) good[town] = standing;
      if (standing >= 0) continue;
      notoriety[town] = {
        heat: -standing * 6,
        crimes: outlaw?.crimes ?? 1,
        murders: outlaw?.murders ?? 0,
        value: 0,
        heardAt: world.time,
      };
    }
    c.reputation = good;
    c.notoriety = notoriety;
    c.crimes = [];
    c.stolenFrom = [];
    c.heads = [];
    c.justice = [];
  }
  return { ...save, world: { ...world, news: [], unsolved: [] } };
}

/**
 * 0.4.0: timed statuses (dizziness and drained attributes) become lasting
 * effects, which carry what they do to each aspect and when they fade. Those
 * from before hold at full strength to their end, as they did. Everyone gets
 * a faith from their nature (none for the dread). Alchemists
 * now make tonics of vigor and calming draughts: nobody carries any yet, and
 * every market starts out believing them worth what the goods list says.
 */
function toLastingEffects(save: SaveData): Record<string, unknown> {
  const world = save.world as Encoded;
  const characters = (world.characters as { $map: [unknown, Encoded][] }).$map;
  for (const [, c] of characters) {
    const statuses = (c.statuses ?? []) as (
      | { kind: 'dizzy'; until: number }
      | { kind: 'drained'; stat: string; amount: number; until: number }
    )[];
    c.effects = statuses.map((s) => ({
      kind: s.kind,
      mods: s.kind === 'dizzy' ? { attack: -2, defense: -2 } : { [s.stat]: -s.amount },
      since: world.time,
      fadeFrom: s.until,
      until: s.until,
    }));
    delete c.statuses;
    c.draughts = { vigor: 0, calm: 0 };
    // Faith by nature: the honorable and compassionate lean to belief; the dread have none.
    const traits = c.traits as { honor: number; compassion: number };
    const faithless = c.calling === 'dread' || c.culture === 'grave' || c.culture === 'infernal';
    const faith = faithless
      ? 0
      : Math.max(
          0,
          Math.min(1, 0.45 + 0.25 * (traits.honor - 0.5) + 0.2 * (traits.compassion - 0.5)),
        );
    c.faith = faith;
    c.faithPeak = faith;
    c.sins = 0;
    c.lastPrayer = world.time;
    // Hardiness from who they are, stable; nobody is sick yet.
    let h = 2166136261;
    for (const ch of String(c.id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    c.hardiness = ((h >>> 0) % 1000) / 1000;
    c.illness = null;
  }
  world.plagues = [];
  const markets = (world.markets as { $map: [unknown, Encoded][] }).$map;
  for (const [, market] of markets) {
    for (const agent of [...(market.agents as Encoded[]), market.house as Encoded]) {
      const beliefs = agent.beliefs as Record<string, { low: number; high: number }>;
      for (const good of GOODS) {
        beliefs[good.id] ??= { low: good.value * 0.85, high: good.value * 1.15 };
      }
    }
  }
  return save;
}

/**
 * 0.4.1: characters can keep allies, a hound or beast and a hawk, and carry
 * the werewolf's curse, turning into another shape; nobody has either yet.
 * Places can have weather of their own.
 */
function toBeastsAndStorms(save: SaveData): Record<string, unknown> {
  const world = save.world as Encoded;
  const characters = (world.characters as { $map: [unknown, Encoded][] }).$map;
  for (const [, c] of characters) {
    c.allies = [];
    c.lycanthropy = null;
    c.form = null;
  }
  // And weather may lie over one place for a while: nowhere yet.
  const locations = (world.locations as { $map: [unknown, Encoded][] }).$map;
  for (const [, l] of locations) l.localWeather = null;
  return save;
}

/**
 * 0.4.2: the dead may linger where they died, and liches feed on the souls
 * their hordes take; outlaws may hold people for ransom. No soul lingers
 * anywhere yet, no lich has fed, and nobody is held.
 */
function toSouls(save: SaveData): Record<string, unknown> {
  const world = save.world as Encoded;
  const characters = (world.characters as { $map: [unknown, Encoded][] }).$map;
  for (const [, c] of characters) c.soulsFed = 0;
  const locations = (world.locations as { $map: [unknown, Encoded][] }).$map;
  for (const [, l] of locations) {
    l.souls = 0;
    l.haunted = false;
  }
  return { ...save, world: { ...world, namedSouls: [], kidnappings: [] } };
}

/**
 * 0.5.0: magic comes in five kinds, each with its own skill; arcana is high
 * magic's. The gifted become blessed in the kind their culture leans to most,
 * as skilled in it as they were in arcana; anyone who knows a spell of another
 * kind is as skilled in that kind as they were in arcana. Every spell known
 * is mastered as far as arcana went. Old events keep telling of the gift as
 * they did.
 */
function toFiveKinds(save: SaveData): Record<string, unknown> {
  const world = save.world as Encoded;
  const characters = (world.characters as { $map: [unknown, Encoded][] }).$map;
  for (const [, c] of characters) {
    const skills = c.skills as Record<string, number>;
    const arcana = skills.arcana ?? 0;
    for (const kind of MAGIC_KINDS) skills[kindSkill(kind)] ??= 0;
    const blessing = c.gifted ? strongestKind(c.culture as string) : null;
    c.blessing = blessing;
    delete c.gifted;
    if (blessing) {
      const skill = kindSkill(blessing);
      skills[skill] = Math.max(skills[skill]!, arcana);
    }
    // Mastery is per spell: each known as well as arcana was, cast just now.
    const mastery: Record<string, { level: number; castAt: number }> = {};
    for (const spell of SPELLS) {
      if (!(c.spells as string[]).includes(spell.id)) continue;
      const skill = kindSkill(spell.kind);
      skills[skill] = Math.max(skills[skill]!, arcana);
      mastery[spell.id] = { level: arcana, castAt: world.time as number };
    }
    c.mastery = mastery;
  }
  return save;
}

/**
 * Checks that something read from a file or the database is a world save, and
 * brings one made by an earlier version up to this one. Throws, saying why, for
 * anything it can't load.
 */
export function upgradeSave(data: unknown): WorldSave {
  const read = data as SaveData | null;
  if (!read || typeof read !== 'object' || read.format !== SAVE_FORMAT) {
    throw new Error('Not an Ironside Dawn world save');
  }
  let save: SaveData = read;
  if (typeof save.version !== 'number' || save.version > SAVE_VERSION) {
    throw new Error(
      `This save was made by a newer version of Ironside Dawn (save version ${String(save.version)}); update to load it`,
    );
  }
  if (save.version < OLDEST_SAVE_VERSION) {
    throw new Error(
      `This save is from a test version before 0.1.0 (save version ${save.version}) and can't be loaded`,
    );
  }
  while (save.version < SAVE_VERSION) {
    const step: ((save: SaveData) => Record<string, unknown>) | undefined =
      MIGRATIONS[save.version];
    if (!step) throw new Error(`No way to bring a save of version ${save.version} up to date`);
    save = { ...step(save), version: save.version + 1 };
  }
  if (!save.world || !save.rng || typeof save.characterCount !== 'number') {
    throw new Error('The save is incomplete');
  }
  return save as unknown as WorldSave;
}
