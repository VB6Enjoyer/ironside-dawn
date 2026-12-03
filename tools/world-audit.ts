/**
 * World audit (ROADMAP.md 0.4.0, step 1): runs several worlds headless and
 * reports what Body and Soul touches: how people die (by cause, age and
 * calling, the retired apart), how often adventurers are hurt or weary, how
 * fights and delves go, how many live (named and in the town counts), and
 * what healing costs. It records the 0.3.2 baseline and grows with 0.4.
 *
 *   npm run audit:world                                   (4 worlds of 20, 100 years)
 *   npm run audit:world -- --adventurers 100 --years 50 --seeds a,b
 *
 * Each world runs in its own process, as many at once as there are cores.
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';

import { SPECIES } from '../src/content';
import { isHaunted } from '../src/sim/systems/souls';
import {
  ageOf,
  createSimulation,
  faithWord,
  DAY,
  goingPrice,
  HOUR,
  toCalendar,
  YEAR,
  type Character,
  type CharacterId,
  type DeathCause,
  type SimEvent,
} from '../src/sim';

/** The peoples who live in towns; the dread are counted apart. */
const PEOPLES = ['human', 'elf', 'dwarf', 'centaur'] as const;
/** How a life is counted when it ends. */
const GROUPS = [
  'adventurer',
  'merchant',
  'retired',
  'townsfolk',
  'child',
  'lord',
  'dread',
] as const;
/** Ways to die (leaving for distant lands is counted apart). */
const CAUSES = [
  'creature',
  'fight',
  'murder',
  'trap',
  'backlash',
  'age',
  'illness',
  'executed',
  'prison',
] as const;
/** A stage of life, by the share of their people's lifespan. */
const STAGES = ['child', 'young', 'grown', 'old'] as const;
/** A journey this long leaves those on it worn out (as in `travel.ts`). */
const LONG_MARCH_HOURS = 36;
/** Years between looks at the population and prices. */
const LOOK_YEARS = 10;

type Group = (typeof GROUPS)[number];
type Cause = (typeof CAUSES)[number];
type Stage = (typeof STAGES)[number];
type Tally<K extends string> = Partial<Record<K, number>>;

/** What one world came to. */
interface WorldReport {
  readonly seed: string;
  readonly years: number;
  /** How long the world took to run, in milliseconds (for the speed budget). */
  readonly ms: number;
  /** Deaths by cause, for each group, and those who left. */
  readonly deaths: Partial<Record<Group, Tally<Cause>>>;
  readonly departed: number;
  /** Deaths by stage of life and cause (the dread aside). */
  readonly byStage: Partial<Record<Stage, Tally<Cause>>>;
  /** Age at death as a share of the people's lifespan (the dread aside). */
  readonly lifeShare: readonly number[];
  /** Monthly looks at living adventurers: how many, and how many hurt, weary, laid up. */
  readonly looks: {
    adventurers: number;
    hurt: number;
    weary: number;
    laidUp: number;
  };
  /** At the same looks, how many carried each kind of lasting effect (0.4.0). */
  readonly carrying: Tally<string>;
  /** The living at the end, by their faith in a word (0.4.0). */
  readonly faith: Tally<string>;
  /** Curses laid, by where from, and lifted, by whom (0.4.0). */
  readonly curses: { laid: Tally<string>; lifted: Tally<string> };
  /** Plagues (0.4.0): outbreaks, how many spread from them, and townsfolk lost. */
  readonly plagues: { outbreaks: number; spread: number; dead: number; worst: number };
  /**
   * What 0.4.1 touches (allies, shapes, local weather), from its 0.4.0
   * baseline: fights by the size of the side, journeys, raids and the dread,
   * deaths by night and by day, failed harvests, and the regions' weather.
   */
  readonly fightsBySide: { started: Tally<string>; won: Tally<string> };
  readonly journeys: { count: number; hours: number; long: number };
  readonly raids: { sacked: number; repelled: number; risen: number; fallen: number };
  readonly deathsByHour: { night: number; day: number };
  readonly failedHarvests: number;
  readonly regionWeather: Tally<string>;
  /**
   * Allies (0.4.1): how they came (bought, tamed, inherited) by kind, how
   * they went, what hawks spotted, fights with allies along and how those
   * ended, kills, and lent soldiers.
   */
  readonly allies: {
    gained: Tally<string>;
    died: number;
    lost: Tally<string>;
    scouted: Tally<string>;
    fightsWith: number;
    wonWith: number;
    kills: number;
    killedPeople: number;
    lentFights: number;
    keptAtEnd: Tally<string>;
  };
  /**
   * Lycanthropy (0.4.1): werewolves met, the bitten who caught the curse, full
   * moons turned or spent locked away, killings by the beast, towns that
   * learned whose it was, cures, and the afflicted still living at the end.
   */
  readonly beasts: {
    met: number;
    afflicted: number;
    turned: number;
    restrained: number;
    kills: number;
    suspected: number;
    hunted: number;
    cured: Tally<string>;
    afflictedDied: number;
    livingAtEnd: number;
  };
  /** Local weather (0.4.1): spells of it by kind and source, and hours under each kind. */
  readonly localWeather: { spells: Tally<string>; hours: Tally<string> };
  /**
   * What 0.4.2 touches (souls, kidnapping), from its 0.4.1 baseline: where
   * people die and how many bodies are hidden, murders by place, the dread by
   * kind (risen, fallen, years held, raids led, people killed, levels), myths,
   * and robbery.
   */
  readonly deathPlaces: { all: Tally<string>; murders: Tally<string>; hidden: number };
  readonly dreadKinds: Record<
    string,
    {
      risen: number;
      fallen: number;
      years: number;
      raids: number;
      killed: number;
      /** Killed by its horde: named folk in its lair, and townsfolk lost to its sackings. */
      hordeKilled: number;
      levels: number[];
    }
  >;
  readonly myths: { born: number; ended: number };
  /**
   * Souls (0.4.2): named souls left lingering, places haunted, souls laid to
   * rest by whom, levels liches gained from souls, and at the end the places
   * with souls, haunted places, and named souls still kept.
   */
  readonly souls: {
    lingered: number;
    haunted: number;
    rested: Tally<string>;
    fed: number;
    withSouls: number;
    hauntedAtEnd: number;
    namedAtEnd: number;
    /** Haunted places summed over the monthly looks, for how many there are at a time. */
    hauntedLooks: number;
  };
  readonly robbery: { ambushes: number; robberies: number; crimes: Tally<string>; claimed: number };
  /** Kidnappings (0.4.2): taken (by how, named or not), and how each ended. */
  readonly kidnappings: { taken: Tally<string>; ended: Tally<string>; ransoms: number };
  /** Fights adventurers were in, how they ended, and how many died in them. */
  readonly fights: { started: number; won: number; escaped: number; deaths: number };
  /** Delves begun, fled, and deaths in dungeons. */
  readonly delves: { entered: number; fled: number; deaths: number };
  /** Every LOOK_YEARS: the named living by people and calling, the town counts, and prices. */
  readonly eras: readonly {
    readonly year: number;
    readonly named: Tally<string>;
    /** The named living by calling, the retired counted apart from other townsfolk. */
    readonly callings: Tally<string>;
    readonly townsfolk: number;
    readonly draught: number;
    readonly herbs: number;
    /** Tonics of vigor and calming draughts (0.4.0). */
    readonly vigor: number;
    readonly calm: number;
  }[];
}

function causeOf(cause: DeathCause): Cause | 'departed' {
  switch (cause.kind) {
    case 'creature':
      return 'creature';
    case 'character':
      return cause.murder ? 'murder' : 'fight';
    case 'trap':
      return 'trap';
    case 'magic':
      return 'backlash';
    case 'age':
      return 'age';
    case 'illness':
      return 'illness';
    case 'executed':
      return 'executed';
    case 'prison':
      return 'prison';
    case 'departed':
      return 'departed';
  }
}

function stageOf(c: Character, now: number): Stage {
  const def = SPECIES[c.species];
  const age = ageOf(c, now);
  if (age < def.adultAge) return 'child';
  if (age < def.lifespan * 0.4) return 'young';
  if (age < def.lifespan * 0.75) return 'grown';
  return 'old';
}

const add = <K extends string>(tally: Tally<K>, key: K, n = 1) => {
  tally[key] = (tally[key] ?? 0) + n;
};

function runWorld(seed: string, adventurers: number, years: number): WorldReport {
  const retired = new Set<CharacterId>();
  const deaths: WorldReport['deaths'] = {};
  const byStage: WorldReport['byStage'] = {};
  const lifeShare: number[] = [];
  const fights = { started: 0, won: 0, escaped: 0, deaths: 0 };
  const delves = { entered: 0, fled: 0, deaths: 0 };
  let departed = 0;
  const curses = { laid: {} as Tally<string>, lifted: {} as Tally<string> };
  const fightsBySide = { started: {} as Tally<string>, won: {} as Tally<string> };
  const journeys = { count: 0, hours: 0, long: 0 };
  const setOut = new Map<CharacterId, number>();
  const raids = { sacked: 0, repelled: 0, risen: 0, fallen: 0 };
  const deathsByHour = { night: 0, day: 0 };
  let failedHarvests = 0;
  const regionWeather: Tally<string> = {};
  const allies: WorldReport['allies'] = {
    gained: {},
    died: 0,
    lost: {},
    scouted: {},
    fightsWith: 0,
    wonWith: 0,
    kills: 0,
    killedPeople: 0,
    lentFights: 0,
    keptAtEnd: {},
  };
  const withAllies = new Set<CharacterId>();
  const deathPlaces: WorldReport['deathPlaces'] = { all: {}, murders: {}, hidden: 0 };
  const dreadKinds: WorldReport['dreadKinds'] = {};
  const dreadOf = (species: string) =>
    (dreadKinds[species] ??= {
      risen: 0,
      fallen: 0,
      years: 0,
      raids: 0,
      killed: 0,
      hordeKilled: 0,
      levels: [],
    });
  const myths = { born: 0, ended: 0 };
  const souls: WorldReport['souls'] = {
    lingered: 0,
    haunted: 0,
    rested: {},
    fed: 0,
    withSouls: 0,
    hauntedAtEnd: 0,
    namedAtEnd: 0,
    hauntedLooks: 0,
  };
  const robbery: WorldReport['robbery'] = { ambushes: 0, robberies: 0, crimes: {}, claimed: 0 };
  const kidnappings: WorldReport['kidnappings'] = { taken: {}, ended: {}, ransoms: 0 };
  const localWeather: WorldReport['localWeather'] = { spells: {}, hours: {} };
  const beasts: WorldReport['beasts'] = {
    met: 0,
    afflicted: 0,
    turned: 0,
    restrained: 0,
    kills: 0,
    suspected: 0,
    hunted: 0,
    cured: {},
    afflictedDied: 0,
    livingAtEnd: 0,
  };
  const sideOf = (n: number) => (n >= 3 ? '3+' : String(n));
  let sim: ReturnType<typeof createSimulation> | null = null;

  const onEvent = (e: SimEvent) => {
    if (!sim) return;
    switch (e.type) {
      case 'character.retire':
        retired.add(e.data.characterId);
        break;
      case 'combat.start':
        fights.started++;
        add(fightsBySide.started, sideOf(e.data.characterIds.length));
        if (e.data.allies?.some((a) => a.name)) {
          allies.fightsWith++;
          withAllies.add(e.data.characterIds[0]!);
        }
        if (e.data.allies?.some((a) => !a.name)) allies.lentFights++;
        if (e.data.foes.some((f) => f.kind === 'creature' && f.ref.species === 'werewolf')) {
          beasts.met++;
        }
        break;
      case 'soul.linger':
        souls.lingered++;
        break;
      case 'soul.haunt':
        souls.haunted++;
        break;
      case 'soul.rest':
        add(souls.rested, e.data.by, e.data.count);
        break;
      case 'dread.feed':
        souls.fed++;
        break;
      case 'kidnap.take':
        add(kidnappings.taken, e.data.from);
        break;
      case 'kidnap.ransom':
        add(kidnappings.ended, 'ransomed');
        kidnappings.ransoms += e.data.gold;
        break;
      case 'kidnap.release':
        add(kidnappings.ended, 'let go');
        break;
      case 'kidnap.death':
        add(kidnappings.ended, 'killed');
        break;
      case 'kidnap.rescue':
        add(kidnappings.ended, 'rescued');
        break;
      case 'kidnap.escape':
        add(kidnappings.ended, 'escaped');
        break;
      case 'myth.born':
        myths.born++;
        break;
      case 'myth.end':
        myths.ended++;
        break;
      case 'outlaw.ambush':
        robbery.ambushes++;
        break;
      case 'crime.robbery':
        robbery.robberies++;
        break;
      case 'crime.commit':
        add(robbery.crimes, e.data.crime);
        break;
      case 'crime.conceal':
        deathPlaces.hidden++;
        break;
      case 'bounty.claim':
        robbery.claimed++;
        break;
      case 'weather.local':
        add(
          localWeather.spells,
          `${e.data.weather}${e.data.source === 'squall' ? '' : ` (${e.data.source})`}`,
        );
        // A lair's gloom is renewed daily: count its hours once a day.
        add(
          localWeather.hours,
          e.data.weather,
          e.data.source === 'lair' ? 0 : e.data.duration / HOUR,
        );
        break;
      case 'beast.afflicted':
        beasts.afflicted++;
        break;
      case 'beast.turn':
        if (e.data.restrained) beasts.restrained++;
        else beasts.turned++;
        break;
      case 'beast.suspected':
        beasts.suspected++;
        if (e.data.kills === 2) beasts.hunted++;
        break;
      case 'beast.cured':
        add(beasts.cured, e.data.by);
        break;
      case 'ally.gain':
        add(allies.gained, `${e.data.how} ${e.data.ally.species}`);
        break;
      case 'ally.death':
        allies.died++;
        break;
      case 'ally.lost':
        add(allies.lost, e.data.reason);
        break;
      case 'ally.scout':
        add(allies.scouted, e.data.danger);
        break;
      case 'combat.kill':
        if (e.data.ally) allies.kills++;
        break;
      case 'travel.depart':
        setOut.set(e.data.characterId, e.t);
        break;
      case 'travel.arrive': {
        const from = setOut.get(e.data.characterId);
        if (from !== undefined) {
          const hours = (e.t - from) / HOUR;
          journeys.count++;
          journeys.hours += hours;
          if (hours >= LONG_MARCH_HOURS) journeys.long++;
          setOut.delete(e.data.characterId);
        }
        break;
      }
      case 'raid.sack':
      case 'raid.repelled': {
        if (e.type === 'raid.sack') raids.sacked++;
        else raids.repelled++;
        const leader = e.data.leaderId ? sim.world.characters.get(e.data.leaderId) : undefined;
        if (leader) {
          dreadOf(leader.species).raids++;
          if (e.type === 'raid.sack') dreadOf(leader.species).hordeKilled += e.data.lost;
        }
        break;
      }
      case 'dread.rise':
        raids.risen++;
        dreadOf(sim.world.characters.get(e.data.characterId)!.species).risen++;
        break;
      case 'dread.fall': {
        raids.fallen++;
        const kind = dreadOf(sim.world.characters.get(e.data.characterId)!.species);
        kind.fallen++;
        kind.years += (e.t - e.data.since) / (360 * 86_400);
        kind.levels.push(sim.world.characters.get(e.data.characterId)!.level);
        break;
      }
      case 'market.shock':
        if (e.data.shock === 'failed-harvest') failedHarvests++;
        break;
      case 'character.cursed':
        add(curses.laid, e.data.source);
        break;
      case 'character.uncursed':
        add(curses.lifted, e.data.by);
        break;
      case 'combat.victory':
        fights.won++;
        add(fightsBySide.won, sideOf(e.data.characterIds.length));
        for (const id of e.data.characterIds) {
          if (withAllies.delete(id)) allies.wonWith++;
        }
        break;
      case 'combat.escape':
        fights.escaped++;
        withAllies.delete(e.data.characterId);
        break;
      case 'delve.enter':
        delves.entered++;
        break;
      case 'delve.exit':
        if (e.data.fled) delves.fled++;
        break;
      case 'character.death': {
        const c = sim.world.characters.get(e.data.characterId)!;
        const cause = causeOf(e.data.cause);
        withAllies.delete(c.id);
        if (cause !== 'departed') {
          const placeKind = sim.world.locations.get(e.data.locationId)?.kind ?? 'unknown';
          add(deathPlaces.all, placeKind);
          if (cause === 'murder') add(deathPlaces.murders, placeKind);
        }
        if (e.data.cause.kind === 'character') {
          const killer = sim.world.characters.get(e.data.cause.characterId);
          if (killer?.calling === 'dread') dreadOf(killer.species).killed++;
        }
        if (e.data.cause.kind === 'creature') {
          const masterId = sim.world.locations.get(e.data.locationId)?.dungeon?.masterId;
          const master = masterId ? sim.world.characters.get(masterId) : undefined;
          if (master) dreadOf(master.species).hordeKilled++;
        }
        if (e.data.cause.kind === 'character' && e.data.cause.ally) allies.killedPeople++;
        if (e.data.cause.kind === 'character' && e.data.cause.form) beasts.kills++;
        if (c.lycanthropy) beasts.afflictedDied++;
        if (cause === 'departed') {
          departed++;
          break;
        }
        const group: Group =
          c.calling === 'townsfolk' && (retired.has(c.id) || c.level > 1)
            ? 'retired'
            : (c.calling as Group);
        add((deaths[group] ??= {}), cause);
        if (cause === 'creature' || cause === 'fight' || cause === 'trap' || cause === 'backlash') {
          if (cause !== 'trap') fights.deaths++;
          // By night (eight in the evening to six in the morning) or by day.
          const hour = toCalendar(e.t).hour;
          if (hour >= 20 || hour < 6) deathsByHour.night++;
          else deathsByHour.day++;
          if (sim.world.locations.get(e.data.locationId)?.kind === 'dungeon') delves.deaths++;
        }
        if (c.calling !== 'dread') {
          add((byStage[stageOf(c, sim.world.time)] ??= {}), cause);
          lifeShare.push(ageOf(c, sim.world.time) / SPECIES[c.species].lifespan);
        }
        break;
      }
    }
  };
  const began = performance.now();
  sim = createSimulation({ seed, characterCount: adventurers, watch: 'none', onEvent });
  const start = sim.world.time;
  const looks = { adventurers: 0, hurt: 0, weary: 0, laidUp: 0 };
  const carrying: Tally<string> = {};
  const eras: WorldReport['eras'][number][] = [];

  const lookAtEra = () => {
    const world = sim!.world;
    const named: Tally<string> = {};
    const callings: Tally<string> = {};
    for (const c of world.characters.values()) {
      if (c.death) continue;
      const retiredNow = c.calling === 'townsfolk' && (retired.has(c.id) || c.level > 1);
      add(callings, retiredNow ? 'retired' : c.calling);
      if (c.calling !== 'dread') add(named, c.species);
    }
    let townsfolk = 0;
    for (const l of world.locations.values()) {
      if (l.kind !== 'town') continue;
      for (const n of Object.values(l.population)) townsfolk += n ?? 0;
    }
    const prices = (good: 'potions' | 'herbs' | 'vigor' | 'calm') => {
      const all = [...world.markets.values()].map((m) => goingPrice(m, good));
      return all.reduce((s, p) => s + p, 0) / Math.max(1, all.length);
    };
    eras.push({
      year: Math.round((world.time - start) / YEAR),
      named,
      callings,
      townsfolk: Math.round(townsfolk),
      draught: prices('potions'),
      herbs: prices('herbs'),
      vigor: prices('vigor'),
      calm: prices('calm'),
    });
  };

  lookAtEra();
  for (let month = 1; month <= years * 12; month++) {
    for (const region of sim.world.regions.values()) add(regionWeather, region.weather);
    sim.advance(start + month * 30 * DAY);
    const now = sim.world.time;
    for (const c of sim.world.characters.values()) {
      if (c.death || c.calling !== 'adventurer') continue;
      looks.adventurers++;
      if (c.hp < c.maxHp / 2) looks.hurt++;
      if (c.stamina < c.maxStamina * 0.3) looks.weary++;
      for (const kind of new Set(c.effects.filter((e) => e.until > now).map((e) => e.kind))) {
        add(carrying, kind);
      }
      if (c.activity.kind === 'convalescing') looks.laidUp++;
    }
    for (const place of sim.world.locations.values()) {
      if (isHaunted(place)) souls.hauntedLooks++;
    }
    if (month % (LOOK_YEARS * 12) === 0) lookAtEra();
  }
  const ms = Math.round(performance.now() - began);
  const plagues = {
    outbreaks: sim.world.plagues.filter((p) => !p.fromId).length,
    spread: sim.world.plagues.filter((p) => p.fromId).length,
    dead: sim.world.plagues.reduce((s, p) => s + p.dead, 0),
    worst: Math.max(0, ...sim.world.plagues.map((p) => p.dead)),
  };
  const faith: Tally<string> = {};
  for (const c of sim.world.characters.values()) {
    const word = c.death ? null : faithWord(c);
    if (word) add(faith, word);
    if (!c.death) for (const a of c.allies) add(allies.keptAtEnd, `${c.calling} ${a.species}`);
    if (!c.death && c.lycanthropy) beasts.livingAtEnd++;
    // The dread still standing, by their level now.
    if (!c.death && c.calling === 'dread') dreadOf(c.species).levels.push(c.level);
  }
  return {
    seed,
    years,
    ms,
    deaths,
    departed,
    byStage,
    lifeShare,
    looks,
    carrying,
    faith,
    curses,
    plagues,
    fightsBySide,
    journeys,
    raids,
    deathsByHour,
    failedHarvests,
    regionWeather,
    allies,
    beasts,
    localWeather,
    deathPlaces,
    kidnappings,
    dreadKinds,
    myths,
    souls: {
      ...souls,
      withSouls: [...sim.world.locations.values()].filter((l) => l.souls > 0).length,
      hauntedAtEnd: [...sim.world.locations.values()].filter(isHaunted).length,
      namedAtEnd: sim.world.namedSouls.length,
    },
    robbery,
    fights,
    delves,
    eras,
  };
}

/** Runs one world in a child process of this same script, for its report. */
function runInChild(seed: string, adventurers: number, years: number): Promise<WorldReport> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        ...process.execArgv,
        process.argv[1]!,
        '--world',
        seed,
        '--adventurers',
        String(adventurers),
        '--years',
        String(years),
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve(JSON.parse(out) as WorldReport) : reject(new Error(`world ${seed}`)),
    );
  });
}

async function inParallel<T, R>(items: readonly T[], limit: number, run: (item: T) => Promise<R>) {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await run(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const total = (t: Tally<string> | undefined) => sum(Object.values(t ?? {}) as number[]);

function merge<K extends string>(tallies: readonly (Tally<K> | undefined)[]): Tally<K> {
  const out: Tally<K> = {};
  for (const t of tallies)
    for (const [k, n] of Object.entries(t ?? {})) add(out, k as K, n as number);
  return out;
}

function report(reports: readonly WorldReport[], adventurers: number, years: number) {
  const seconds = reports.map((r) => r.ms / 1000);
  console.log(
    `World audit: ${reports.length} worlds of ${adventurers} adventurers, ${years} years`,
  );
  console.log(
    `  ${(sum(seconds) / seconds.length).toFixed(1)} s a world on average (${(
      (1000 * sum(seconds)) /
      seconds.length /
      years
    ).toFixed(0)} ms a world-year), ${seconds.map((s) => s.toFixed(1)).join(' / ')} s\n`,
  );

  // Deaths by cause, overall and by group.
  const all = merge(GROUPS.map((g) => merge(reports.map((r) => r.deaths[g]))));
  const dead = total(all);
  console.log('Deaths by cause (all worlds): share of all deaths, then by group');
  console.log(
    `  ${'cause'.padEnd(10)}${'all'.padStart(14)}${GROUPS.map((g) => g.padStart(11)).join('')}`,
  );
  const byGroup = Object.fromEntries(
    GROUPS.map((g) => [g, merge(reports.map((r) => r.deaths[g]))]),
  ) as Record<Group, Tally<Cause>>;
  for (const cause of CAUSES) {
    const n = all[cause] ?? 0;
    console.log(
      `  ${cause.padEnd(10)}${`${n} (${pct(n / Math.max(1, dead))})`.padStart(14)}${GROUPS.map(
        (g) => String(byGroup[g][cause] ?? 0).padStart(11),
      ).join('')}`,
    );
  }
  console.log(
    `  ${'total'.padEnd(10)}${String(dead).padStart(14)}${GROUPS.map((g) =>
      String(total(byGroup[g])).padStart(11),
    ).join('')}`,
  );
  console.log(`  left for distant lands: ${sum(reports.map((r) => r.departed))}`);
  const retiredDeaths = total(byGroup.retired);
  console.log(
    `  the retired: ${pct((byGroup.retired.age ?? 0) / Math.max(1, retiredDeaths))} of old age`,
  );

  console.log('\nDeaths by stage of life (the dread aside): how many, and the main causes');
  for (const stage of STAGES) {
    const t = merge(reports.map((r) => r.byStage[stage]));
    const n = total(t);
    const top = (Object.entries(t) as [Cause, number][])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([c, k]) => `${c} ${pct(k / Math.max(1, n))}`)
      .join(', ');
    console.log(`  ${stage.padEnd(8)}${String(n).padStart(6)}   ${top}`);
  }
  const shares = reports.flatMap((r) => r.lifeShare).sort((a, b) => a - b);
  if (shares.length) {
    console.log(
      `  age at death, share of lifespan: median ${pct(shares[shares.length >> 1]!)}, quarter ${pct(
        shares[shares.length >> 2]!,
      )}`,
    );
  }

  const looks = reports.map((r) => r.looks);
  const seen = sum(looks.map((l) => l.adventurers));
  console.log('\nLiving adventurers, looked at monthly: share of looks');
  console.log(
    `  hurt (under half health) ${pct(sum(looks.map((l) => l.hurt)) / seen)}, weary (under 30% stamina) ${pct(
      sum(looks.map((l) => l.weary)) / seen,
    )}, laid up ${pct(sum(looks.map((l) => l.laidUp)) / seen)}`,
  );
  const carrying = merge(reports.map((r) => r.carrying));
  const kinds = Object.entries(carrying).sort((a, b) => (b[1] as number) - (a[1] as number));
  console.log(
    `  carrying a lasting effect: ${
      kinds.length ? kinds.map(([k, n]) => `${k} ${pct((n as number) / seen)}`).join(', ') : 'none'
    }`,
  );

  const faith = merge(reports.map((r) => r.faith));
  const believers = total(faith);
  console.log(
    `  the living's faith at the end: ${[
      'devout',
      'believer',
      'doubter',
      'skeptic',
      'faithless',
      'corrupted',
    ]
      .map((w) => `${w} ${pct((faith[w] ?? 0) / Math.max(1, believers))}`)
      .join(', ')}`,
  );

  const laid = merge(reports.map((r) => r.curses.laid));
  const lifted = merge(reports.map((r) => r.curses.lifted));
  const listed = (t: Tally<string>) =>
    Object.entries(t)
      .map(([k, n]) => `${k} ${n}`)
      .join(', ') || 'none';
  console.log(`  curses laid: ${listed(laid)}; lifted: ${listed(lifted)}`);
  console.log('\nWhat 0.4.1 touches (all worlds)');
  const bySide = merge(reports.map((r) => r.fightsBySide.started));
  const wonBySide = merge(reports.map((r) => r.fightsBySide.won));
  console.log(
    `  fights by the size of the side: ${['1', '2', '3+']
      .map(
        (k) =>
          `${k}: ${bySide[k] ?? 0} (won ${pct((wonBySide[k] ?? 0) / Math.max(1, bySide[k] ?? 0))})`,
      )
      .join(', ')}`,
  );
  const j = reports.map((r) => r.journeys);
  const trips = sum(j.map((x) => x.count));
  console.log(
    `  journeys: ${trips}, ${(sum(j.map((x) => x.hours)) / Math.max(1, trips)).toFixed(1)} hours on average, ${pct(
      sum(j.map((x) => x.long)) / Math.max(1, trips),
    )} of a day and a half or more`,
  );
  const r = reports.map((x) => x.raids);
  console.log(
    `  raids: ${sum(r.map((x) => x.sacked))} towns sacked, ${sum(r.map((x) => x.repelled))} repelled; the dread: ${sum(
      r.map((x) => x.risen),
    )} risen, ${sum(r.map((x) => x.fallen))} fallen`,
  );
  const night = sum(reports.map((x) => x.deathsByHour.night));
  const day = sum(reports.map((x) => x.deathsByHour.day));
  console.log(
    `  deaths in fights and delves by night ${night}, by day ${day} (${pct(night / Math.max(1, night + day))} by night)`,
  );
  const weather = merge(reports.map((x) => x.regionWeather));
  const looked = total(weather);
  console.log(
    `  failed harvests ${sum(reports.map((x) => x.failedHarvests))}; regions' weather at a look: ${Object.entries(
      weather,
    )
      .sort((a, b) => (b[1] as number) - (a[1] as number))
      .map(([w, n]) => `${w} ${pct((n as number) / Math.max(1, looked))}`)
      .join(', ')}`,
  );
  const al = reports.map((x) => x.allies);
  const fightsWith = sum(al.map((a) => a.fightsWith));
  console.log(
    `  allies come: ${listed(merge(al.map((a) => a.gained)))}; fell ${sum(al.map((a) => a.died))}, lost ${listed(
      merge(al.map((a) => a.lost)),
    )}`,
  );
  console.log(
    `  allies in ${fightsWith} fights (won ${pct(sum(al.map((a) => a.wonWith)) / Math.max(1, fightsWith))}), ${sum(
      al.map((a) => a.kills),
    )} creatures and ${sum(al.map((a) => a.killedPeople))} people killed by them; soldiers lent in ${sum(
      al.map((a) => a.lentFights),
    )} fights; hawks spotted ${listed(merge(al.map((a) => a.scouted)))}`,
  );
  console.log(`  allies kept at the end: ${listed(merge(al.map((a) => a.keptAtEnd)))}`);
  const lw = reports.map((x) => x.localWeather);
  console.log(
    `  local weather: ${listed(merge(lw.map((w) => w.spells)))}; hours under it (lairs aside): ${Object.entries(
      merge(lw.map((w) => w.hours)),
    )
      .map(([k, n]) => `${k} ${Math.round(n as number)}`)
      .join(', ')}`,
  );
  const be = reports.map((x) => x.beasts);
  const bsum = (k: Exclude<keyof WorldReport['beasts'], 'cured'>) => sum(be.map((b) => b[k]));
  console.log(
    `  werewolves met ${bsum('met')}; afflicted ${bsum('afflicted')}; full moons turned ${bsum('turned')}, locked away ${bsum(
      'restrained',
    )}; killed by the beast ${bsum('kills')}; towns learned whose ${bsum('suspected')} times, bounties ${bsum(
      'hunted',
    )}; cured ${listed(merge(be.map((b) => b.cured)))}; afflicted died ${bsum('afflictedDied')}, living at the end ${bsum(
      'livingAtEnd',
    )}`,
  );

  const pl = reports.map((r) => r.plagues);
  console.log(
    `  plagues: ${sum(pl.map((p) => p.outbreaks))} outbreaks, ${sum(pl.map((p) => p.spread))} spread to other towns, ${sum(
      pl.map((p) => p.dead),
    )} townsfolk lost (the worst ${Math.max(...pl.map((p) => p.worst))})`,
  );

  const f = reports.map((r) => r.fights);
  const d = reports.map((r) => r.delves);
  const started = sum(f.map((x) => x.started));
  const entered = sum(d.map((x) => x.entered));
  console.log('\nWhat 0.4.2 touches (all worlds)');
  const dp = reports.map((x) => x.deathPlaces);
  const places = merge(dp.map((d) => d.all));
  const placeShares = (t: Tally<string>) => {
    const n = total(t);
    if (n === 0) return 'none';
    return Object.entries(t)
      .sort((a, b) => (b[1] as number) - (a[1] as number))
      .map(([k, v]) => `${k} ${v} (${pct((v as number) / Math.max(1, n))})`)
      .join(', ');
  };
  console.log(`  deaths by place: ${placeShares(places)}`);
  console.log(
    `  murders by place: ${placeShares(merge(dp.map((d) => d.murders)))}; bodies hidden ${sum(dp.map((d) => d.hidden))}`,
  );
  const dreadSpecies = new Set(reports.flatMap((x) => Object.keys(x.dreadKinds)));
  for (const kind of dreadSpecies) {
    const all = reports.map((x) => x.dreadKinds[kind]).filter((k) => k !== undefined);
    const fallen = sum(all.map((k) => k.fallen));
    const levels = all.flatMap((k) => k.levels);
    console.log(
      `  the dread, ${kind}: risen ${sum(all.map((k) => k.risen))}, fallen ${fallen} after ${(
        sum(all.map((k) => k.years)) / Math.max(1, fallen)
      ).toFixed(
        1,
      )} years on average; raids led ${sum(all.map((k) => k.raids))}; people killed ${sum(
        all.map((k) => k.killed),
      )}, by its horde ${sum(all.map((k) => k.hordeKilled))}; levels at the fall or the end ${levels.length > 0 ? `${Math.min(...levels)}–${Math.max(...levels)}` : 'none'}`,
    );
  }
  const so = reports.map((x) => x.souls);
  console.log(
    `  souls: ${sum(so.map((x) => x.lingered))} named souls lingered; places haunted ${sum(
      so.map((x) => x.haunted),
    )} times; laid to rest ${listed(merge(so.map((x) => x.rested)))}; levels liches gained from souls ${sum(
      so.map((x) => x.fed),
    )}; at the end ${sum(so.map((x) => x.withSouls))} places with souls, ${sum(
      so.map((x) => x.hauntedAtEnd),
    )} haunted, ${sum(so.map((x) => x.namedAtEnd))} named souls; haunted places at a time in each world ${(
      sum(so.map((x) => x.hauntedLooks)) / Math.max(1, sum(reports.map((r) => r.years * 12)))
    ).toFixed(1)}`,
  );
  const kd = reports.map((x) => x.kidnappings);
  const ransoms = sum(kd.map((x) => x.ransoms));
  const ransomed = sum(kd.map((x) => x.ended.ransomed ?? 0));
  console.log(
    `  kidnappings: taken ${listed(merge(kd.map((x) => x.taken)))}; ended ${listed(
      merge(kd.map((x) => x.ended)),
    )}; ransoms ${ransomed > 0 ? Math.round(ransoms / ransomed) : 0} gold on average`,
  );
  const my = reports.map((x) => x.myths);
  console.log(`  myths born ${sum(my.map((m) => m.born))}, ended ${sum(my.map((m) => m.ended))}`);
  const rb = reports.map((x) => x.robbery);
  console.log(
    `  ambushes ${sum(rb.map((r) => r.ambushes))}, travelers robbed ${sum(rb.map((r) => r.robberies))}; other crimes: ${listed(
      merge(rb.map((r) => r.crimes)),
    )}; bounties claimed ${sum(rb.map((r) => r.claimed))}`,
  );

  console.log('\nFights and delves (all worlds)');
  console.log(
    `  fights ${started}: won ${pct(sum(f.map((x) => x.won)) / started)}, escaped ${pct(
      sum(f.map((x) => x.escaped)) / started,
    )}; deaths in fights ${sum(f.map((x) => x.deaths))} (1 in ${Math.round(
      started / Math.max(1, sum(f.map((x) => x.deaths))),
    )} fights)`,
  );
  console.log(
    `  delves ${entered}: fled ${pct(sum(d.map((x) => x.fled)) / entered)}; deaths in dungeons ${sum(
      d.map((x) => x.deaths),
    )} (1 in ${Math.round(entered / Math.max(1, sum(d.map((x) => x.deaths))))} delves)`,
  );

  console.log(
    '\nPopulation and prices every ten years (all worlds summed; prices averaged over towns)',
  );
  const columns = ['adventurer', 'merchant', 'retired', 'townsfolk', 'child'] as const;
  console.log(
    `  ${'year'.padEnd(6)}${PEOPLES.map((p) => p.padStart(8)).join('')}  |${columns
      .map((c) => c.slice(0, 9).padStart(11))
      .join(
        '',
      )}  |${'town counts'.padStart(12)}${'draught'.padStart(9)}${'herbs'.padStart(7)}${'vigor'.padStart(7)}${'calm'.padStart(6)}`,
  );
  const eraCount = Math.min(...reports.map((r) => r.eras.length));
  for (let i = 0; i < eraCount; i++) {
    const eras = reports.map((r) => r.eras[i]!);
    const named = merge(eras.map((e) => e.named));
    const callings = merge(eras.map((e) => e.callings));
    const avg = (xs: number[]) => sum(xs) / xs.length;
    console.log(
      [
        `  ${String(eras[0]!.year).padEnd(6)}`,
        PEOPLES.map((p) => String(named[p] ?? 0).padStart(8)).join(''),
        '  |',
        columns.map((c) => String(callings[c] ?? 0).padStart(11)).join(''),
        '  |',
        String(sum(eras.map((e) => e.townsfolk))).padStart(12),
        avg(eras.map((e) => e.draught))
          .toFixed(1)
          .padStart(9),
        avg(eras.map((e) => e.herbs))
          .toFixed(1)
          .padStart(7),
        avg(eras.map((e) => e.vigor))
          .toFixed(1)
          .padStart(7),
        avg(eras.map((e) => e.calm))
          .toFixed(1)
          .padStart(6),
      ].join(''),
    );
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      seeds: { type: 'string', default: 'alpha,bravo,charlie,delta' },
      adventurers: { type: 'string', default: '20' },
      years: { type: 'string', default: '100' },
      json: { type: 'boolean', default: false },
      world: { type: 'string' },
    },
  });
  const adventurers = Number(values.adventurers);
  const years = Number(values.years);
  if (values.world) {
    process.stdout.write(JSON.stringify(runWorld(values.world, adventurers, years)));
    return;
  }
  const seeds = values.seeds.split(',').filter(Boolean);
  const reports = await inParallel(seeds, availableParallelism(), (seed) =>
    runInChild(seed, adventurers, years),
  );
  if (values.json) console.log(JSON.stringify(reports, null, 2));
  else report(reports, adventurers, years);
}

void main();
