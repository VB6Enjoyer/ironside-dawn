/**
 * Magic audit (ROADMAP.md 0.3.2): runs several worlds headless and reports
 * how magic goes in them: who can cast and how they came to it, what is
 * learned and cast and how it turns out, how often fights see magic, and how
 * much of it a player sees at Day speed and up. The yardstick for 0.5.0.
 *
 *   npm run audit:magic                                   (4 worlds of 20, 30 years)
 *   npm run audit:magic -- --adventurers 200 --years 10 --seeds a,b
 *   npm run audit:magic -- --blessings human=7.5,elf=20,centaur=5,dwarf=3
 *
 * `--blessings` tries other chances of the gift, in percent, by people.
 * Each world runs in its own process, as many at once as there are cores.
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';

import {
  EFFECTS,
  kindSkill,
  MAGIC_KINDS,
  SPECIES,
  spellDef,
  type SpeciesId,
  type SpellId,
} from '../src/content';
import {
  createSimulation,
  DAY,
  EVENT_IMPORTANCE,
  HOUR,
  YEAR,
  Importance,
  type CharacterId,
  type SimEvent,
} from '../src/sim';

/** The peoples who live in towns; the dread are counted apart. */
const PEOPLES = ['human', 'elf', 'dwarf', 'centaur'] as const;

interface PeopleCount {
  lived: number;
  blessed: number;
  casters: number;
}

/** What one world's magic came to. */
interface WorldReport {
  readonly seed: string;
  readonly years: number;
  /** By people: everyone who lived, the blessed, and those who learned any spell. */
  readonly peoples: Record<string, PeopleCount>;
  /** Casters who learned without the gift, by study. */
  readonly studied: number;
  /** Mean number of casters alive at once, from monthly looks. */
  readonly castersAtOnce: number;
  /** Mean number of living adventurers, for scale. */
  readonly adventurersAtOnce: number;
  readonly learned: Record<string, number>;
  /** Everyone (the dread apart) who knew each spell, at the end or at their death. */
  readonly known: Record<string, number>;
  /** Casts by spell and outcome. */
  readonly casts: Record<string, Record<string, number>>;
  /** Casts by each caster, most first (the dread apart). */
  readonly byCaster: readonly number[];
  readonly dreadCasts: number;
  readonly fights: number;
  readonly fightsWithCast: number;
  readonly killsBySpell: number;
  readonly backlashDeaths: number;
  /** Spells being cast over rounds that a blow broke (0.5.0). */
  readonly interrupts: number;
  /** Magic events, and those a player sees at Day speed and above (Notable and up). */
  readonly magicEvents: number;
  readonly seenAtSpeed: number;
  /** Living casters' skill in their best kind at the end. */
  readonly arcana: readonly number[];
  /**
   * The gift by generation, by people: those grown when the world began (0),
   * those who came into it grown later (-1), and those born in it, by the
   * span of `ERA_YEARS` they were born in (1, 2, ...).
   */
  readonly eras: Record<number, Record<string, { born: number; blessed: number }>>;
  /** The living at the end, by people: how many, and how many blessed. */
  readonly livingAtEnd: Record<string, { born: number; blessed: number }>;
  /**
   * What 0.5.0 changes (the 0.4.2 baseline): who held magic by culture; casts
   * by target (themselves, a creature, a person) and in or out of a fight;
   * how many spells each caster knew; and how often a living caster carried
   * a spell's cost (dizziness, a drain) at the monthly looks.
   */
  readonly byCulture: Record<string, PeopleCount>;
  readonly targets: Record<string, number>;
  readonly outOfFight: number;
  readonly breadth: Record<string, number>;
  readonly costLooks: number;
  readonly casterLooks: number;
  /** Adventurers under a spell's boon at a monthly look, and all adventurers looked at (0.5.0). */
  readonly boonLooks: number;
  readonly adventurerLooks: number;
  /** What casts cost: how many drew blood, left the caster dizzy, or drained an attribute. */
  readonly paid: { blood: number; dizzy: number; drained: number };
  /**
   * By kind of magic (0.5.0): those blessed in it, those holding any skill
   * in it, those knowing a spell of it, and their casts.
   */
  /**
   * Mastery (0.5.0 step 3): every spell living casters know at the end, how
   * well mastered, and each living caster's best spell with their age.
   */
  readonly masteries: readonly number[];
  readonly bestByAge: readonly { age: number; best: number; spells: number }[];
  /** Holders of each kind, blessed in it or not: how the unblessed came by it shows by kind. */
  readonly unblessedHolders: Record<string, number>;
  readonly byKind: Record<
    string,
    { blessed: number; holders: number; casters: number; casts: number }
  >;
}

/** Years in each generation the gift is counted by. */
const ERA_YEARS = 25;

function runWorld(
  seed: string,
  adventurers: number,
  years: number,
  blessings: Partial<Record<SpeciesId, number>>,
): WorldReport {
  for (const [species, percent] of Object.entries(blessings) as [SpeciesId, number][]) {
    (SPECIES[species] as { giftChance: number }).giftChance = percent / 100;
  }
  const casts: Record<string, Record<string, number>> = {};
  const learned: Record<string, number> = {};
  const byCaster = new Map<CharacterId, number>();
  const fightsWithCast = new Set<string>();
  let dreadCasts = 0;
  let fights = 0;
  let killsBySpell = 0;
  let backlashDeaths = 0;
  let interrupts = 0;
  let magicEvents = 0;
  let seenAtSpeed = 0;
  const targets: Record<string, number> = {};
  let outOfFight = 0;
  const paid = { blood: 0, dizzy: 0, drained: 0 };
  let sim: ReturnType<typeof createSimulation> | null = null;
  const onEvent = (e: SimEvent) => {
    if (!sim) return;
    if (e.type === 'combat.start') fights++;
    if (e.type.startsWith('magic.')) {
      magicEvents++;
      if (EVENT_IMPORTANCE[e.type] >= Importance.Notable) seenAtSpeed++;
    }
    switch (e.type) {
      case 'magic.cast':
      case 'magic.backlash':
      case 'magic.backfire': {
        const data = e.data;
        const caster = sim.world.characters.get(data.characterId)!;
        const bySpell = (casts[data.spell] ??= {});
        bySpell[data.outcome] = (bySpell[data.outcome] ?? 0) + 1;
        if (caster.calling === 'dread') dreadCasts++;
        else byCaster.set(caster.id, (byCaster.get(caster.id) ?? 0) + 1);
        if (caster.activity.kind === 'fighting') fightsWithCast.add(caster.activity.encounterId);
        else outOfFight++;
        // On whom (0.5.0): their side, all their foes, one ally, or one foe.
        const friendly = ['self', 'ally', 'party'].includes(spellDef(data.spell).target);
        const target =
          data.on === 'party'
            ? 'their side'
            : data.on === 'foes'
              ? 'all their foes'
              : !data.target ||
                  (data.target.kind === 'character' && data.target.id === data.characterId)
                ? 'themselves'
                : data.target.kind === 'creature'
                  ? 'a creature'
                  : friendly
                    ? 'an ally'
                    : 'a person';
        targets[target] = (targets[target] ?? 0) + 1;
        if (data.paid.health > 0) paid.blood++;
        if (data.paid.dizzy) paid.dizzy++;
        if (data.paid.drained) paid.drained++;
        break;
      }
      case 'magic.interrupt':
        interrupts++;
        break;
      case 'magic.learn':
        learned[e.data.spell] = (learned[e.data.spell] ?? 0) + 1;
        break;
      case 'character.death':
        if (e.data.cause.kind === 'magic') backlashDeaths++;
        if (e.data.cause.kind === 'character' && e.data.cause.spell) {
          killsBySpell++;
          seenAtSpeed++;
        }
        break;
      case 'combat.kill':
        if (e.data.spell) killsBySpell++;
        break;
      case 'magic.kill':
        killsBySpell++;
        break;
    }
  };
  sim = createSimulation({ seed, characterCount: adventurers, watch: 'none', onEvent });
  const start = sim.world.time;
  let looks = 0;
  let casterSum = 0;
  let adventurerSum = 0;
  let costLooks = 0;
  let casterLooks = 0;
  let boonLooks = 0;
  for (let month = 0; month < years * 12; month++) {
    // A look a month, at a different hour of the day each time (0.5.0): one
    // always at dawn never saw a boon or a cost that lasts hours.
    sim.advance(start + (month + 1) * 30 * DAY + ((month * 5) % 14) * HOUR);
    looks++;
    for (const c of sim.world.characters.values()) {
      if (c.death || c.calling === 'dread') continue;
      if (c.spells.length > 0) {
        casterSum++;
        casterLooks++;
        const now = sim.world.time;
        // Any cost: dizzy, drained, or a kind's lasting cost (0.5.0).
        if (c.effects.some((e) => EFFECTS[e.kind].cost && e.until > now)) costLooks++;
      }
      if (c.calling === 'adventurer') {
        adventurerSum++;
        if (c.effects.some((e) => e.kind === 'boon' && e.until > sim.world.time)) boonLooks++;
      }
    }
  }
  const peoples: Record<string, PeopleCount> = {};
  let studied = 0;
  const arcana: number[] = [];
  const known: Record<string, number> = {};
  const eras: WorldReport['eras'] = {};
  const livingAtEnd: WorldReport['livingAtEnd'] = {};
  const byCulture: WorldReport['byCulture'] = {};
  const breadth: Record<string, number> = {};
  const byKind: WorldReport['byKind'] = {};
  const masteries: number[] = [];
  const bestByAge: { age: number; best: number; spells: number }[] = [];
  const unblessedHolders: Record<string, number> = {};
  for (const [spell, outcomes] of Object.entries(casts)) {
    const kind = spellDef(spell as SpellId).kind;
    (byKind[kind] ??= { blessed: 0, holders: 0, casters: 0, casts: 0 }).casts += sum(
      Object.values(outcomes),
    );
  }
  for (const c of sim.world.characters.values()) {
    if (c.calling === 'dread') continue;
    for (const spell of c.spells) known[spell] = (known[spell] ?? 0) + 1;
    for (const kind of MAGIC_KINDS) {
      const into = (byKind[kind] ??= { blessed: 0, holders: 0, casters: 0, casts: 0 });
      if (c.blessing === kind) into.blessed++;
      if (c.skills[kindSkill(kind)] >= 1) {
        into.holders++;
        if (c.blessing !== kind) unblessedHolders[kind] = (unblessedHolders[kind] ?? 0) + 1;
      }
      if (c.spells.some((s) => spellDef(s).kind === kind)) into.casters++;
    }
    const culture = (byCulture[c.culture] ??= { lived: 0, blessed: 0, casters: 0 });
    culture.lived++;
    if (c.blessing) culture.blessed++;
    if (c.spells.length > 0) {
      culture.casters++;
      const k = c.spells.length >= 4 ? '4+' : String(c.spells.length);
      breadth[k] = (breadth[k] ?? 0) + 1;
    }
    if (!c.death && c.spells.length > 0) {
      const levels = c.spells.map((spell) => c.mastery[spell]?.level ?? 0);
      masteries.push(...levels.map(Math.round));
      bestByAge.push({
        age: Math.floor((sim.world.time - c.born) / YEAR),
        best: Math.round(Math.max(...levels)),
        spells: c.spells.length,
      });
    }
    if (!(PEOPLES as readonly string[]).includes(c.species)) continue;
    const era =
      c.parents.length === 0
        ? c.born < start
          ? 0
          : -1
        : 1 + Math.floor((c.born - start) / (ERA_YEARS * YEAR));
    for (const into of [((eras[era] ??= {})[c.species] ??= { born: 0, blessed: 0 })].concat(
      c.death ? [] : [(livingAtEnd[c.species] ??= { born: 0, blessed: 0 })],
    )) {
      into.born++;
      if (c.blessing) into.blessed++;
    }
    const p = (peoples[c.species] ??= { lived: 0, blessed: 0, casters: 0 });
    p.lived++;
    if (c.blessing) p.blessed++;
    if (c.spells.length > 0) {
      p.casters++;
      if (!c.blessing) studied++;
      if (!c.death) {
        arcana.push(Math.round(Math.max(...MAGIC_KINDS.map((k) => c.skills[kindSkill(k)]))));
      }
    }
  }
  return {
    seed,
    years,
    peoples,
    studied,
    castersAtOnce: casterSum / looks,
    adventurersAtOnce: adventurerSum / looks,
    learned,
    known,
    casts,
    byCaster: [...byCaster.values()].sort((a, b) => b - a),
    dreadCasts,
    fights,
    fightsWithCast: fightsWithCast.size,
    killsBySpell,
    backlashDeaths,
    interrupts,
    magicEvents,
    seenAtSpeed,
    arcana: arcana.sort((a, b) => a - b),
    eras,
    livingAtEnd,
    byCulture,
    targets,
    outOfFight,
    breadth,
    costLooks,
    casterLooks,
    boonLooks,
    adventurerLooks: adventurerSum,
    paid,
    byKind,
    masteries,
    bestByAge,
    unblessedHolders,
  };
}

/** Runs one world in a child process of this same script, for its report. */
function runInChild(
  seed: string,
  adventurers: number,
  years: number,
  blessings: string,
): Promise<WorldReport> {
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
        '--blessings',
        blessings,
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

const pct = (x: number) => `${Math.round(x * 100)}%`;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

function report(
  reports: readonly WorldReport[],
  adventurers: number,
  years: number,
  blessings: string,
) {
  console.log(
    `Magic audit: ${reports.length} worlds of ${adventurers} adventurers, ${years} years${
      blessings ? `; blessings ${blessings}` : ''
    }\n`,
  );
  console.log(
    'world      blessed/lived  casters (studied)  casters at once  fights with a cast  casts  top3  dread casts  kills by spell  backlash deaths  seen at Day+',
  );
  for (const r of reports) {
    const lived = sum(Object.values(r.peoples).map((p) => p.lived));
    const blessed = sum(Object.values(r.peoples).map((p) => p.blessed));
    const casters = sum(Object.values(r.peoples).map((p) => p.casters));
    const total = sum(r.byCaster) + r.dreadCasts;
    console.log(
      [
        r.seed.padEnd(10),
        `${blessed}/${lived}`.padStart(12),
        `${casters} (${r.studied})`.padStart(18),
        `${r.castersAtOnce.toFixed(1)} of ${r.adventurersAtOnce.toFixed(0)}`.padStart(16),
        `${r.fightsWithCast}/${r.fights} ${pct(r.fightsWithCast / Math.max(1, r.fights))}`.padStart(
          19,
        ),
        String(total).padStart(6),
        pct(sum(r.byCaster.slice(0, 3)) / Math.max(1, sum(r.byCaster))).padStart(5),
        String(r.dreadCasts).padStart(12),
        String(r.killsBySpell).padStart(15),
        String(r.backlashDeaths).padStart(16),
        `${r.seenAtSpeed}/${r.magicEvents}`.padStart(13),
      ].join(' '),
    );
  }

  console.log('\nBy people (all worlds): blessed / lived, casters');
  for (const people of PEOPLES) {
    const lived = sum(reports.map((r) => r.peoples[people]?.lived ?? 0));
    const blessed = sum(reports.map((r) => r.peoples[people]?.blessed ?? 0));
    const casters = sum(reports.map((r) => r.peoples[people]?.casters ?? 0));
    if (lived === 0) continue;
    console.log(
      `  ${people.padEnd(8)} ${String(blessed).padStart(4)} / ${String(lived).padEnd(5)} (${(
        (100 * blessed) /
        lived
      ).toFixed(1)}% blessed)  ${casters} casters`,
    );
  }

  console.log('\nBy culture (all worlds): blessed / lived, casters');
  const cultures = new Set(reports.flatMap((r) => Object.keys(r.byCulture)));
  for (const culture of [...cultures].sort()) {
    const lived = sum(reports.map((r) => r.byCulture[culture]?.lived ?? 0));
    const blessed = sum(reports.map((r) => r.byCulture[culture]?.blessed ?? 0));
    const casters = sum(reports.map((r) => r.byCulture[culture]?.casters ?? 0));
    console.log(
      `  ${culture.padEnd(9)} ${String(blessed).padStart(4)} / ${String(lived).padEnd(5)} (${(
        (100 * blessed) /
        Math.max(1, lived)
      ).toFixed(
        1,
      )}% blessed)  ${casters} casters (${((100 * casters) / Math.max(1, lived)).toFixed(1)}%)`,
    );
  }

  const tally = (pick: (r: WorldReport) => Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const r of reports)
      for (const [k, n] of Object.entries(pick(r))) out[k] = (out[k] ?? 0) + n;
    return Object.entries(out)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `${k} ${n}`)
      .join(', ');
  };
  const allCasts = sum(reports.map((r) => sum(r.byCaster) + r.dreadCasts));
  console.log('\nWhat 0.5.0 changes (all worlds)');
  console.log(`  casts on: ${tally((r) => r.targets)}`);
  console.log(`  spells broken off by a blow: ${sum(reports.map((r) => r.interrupts))}`);
  console.log(`  casts outside a fight: ${sum(reports.map((r) => r.outOfFight))} of ${allCasts}`);
  console.log(`  spells known by each caster: ${tally((r) => r.breadth)}`);
  const pd = reports.map((r) => r.paid);
  console.log(
    `  casts that drew blood ${pct(sum(pd.map((p) => p.blood)) / Math.max(1, allCasts))}, left the caster dizzy ${pct(
      sum(pd.map((p) => p.dizzy)) / Math.max(1, allCasts),
    )}, drained an attribute ${pct(sum(pd.map((p) => p.drained)) / Math.max(1, allCasts))}`,
  );
  console.log(
    `  living casters carrying a spell's cost at a look: ${pct(
      sum(reports.map((r) => r.costLooks)) / Math.max(1, sum(reports.map((r) => r.casterLooks))),
    )}, adventurers under a spell's boon: ${pct(
      sum(reports.map((r) => r.boonLooks)) /
        Math.max(1, sum(reports.map((r) => r.adventurerLooks))),
    )}`,
  );

  console.log(
    '\nBy kind of magic (all worlds): blessed, holding any skill, knowing a spell, casts',
  );
  for (const kind of MAGIC_KINDS) {
    const k = (f: 'blessed' | 'holders' | 'casters' | 'casts') =>
      sum(reports.map((r) => r.byKind[kind]?.[f] ?? 0));
    console.log(
      `  ${kind.padEnd(8)} ${String(k('blessed')).padStart(5)} ${String(k('holders')).padStart(6)} ${String(
        k('casters'),
      ).padStart(
        6,
      )} ${String(k('casts')).padStart(7)} (${pct(k('casts') / Math.max(1, allCasts))})`,
    );
  }

  console.log(
    `  holders not blessed in the kind: ${MAGIC_KINDS.map(
      (kind) => `${kind} ${sum(reports.map((r) => r.unblessedHolders[kind] ?? 0))}`,
    ).join(', ')}`,
  );
  // Whether each world has casters of each kind (0.5.0 step 8): those knowing a spell of it.
  console.log('  casters by world:');
  for (const r of reports) {
    console.log(
      `    ${r.seed.padEnd(9)} ${MAGIC_KINDS.map((kind) => `${kind} ${r.byKind[kind]?.casters ?? 0}`).join(', ')}`,
    );
  }

  const masteries = reports.flatMap((r) => r.masteries).sort((a, b) => a - b);
  const masteryShare = (test: (m: number) => boolean) =>
    pct(masteries.filter(test).length / Math.max(1, masteries.length));
  console.log(
    `\nMastery of the spells living casters know at the end (${masteries.length} spells): median ${
      masteries[masteries.length >> 1] ?? '—'
    }; up to 50 ${masteryShare((m) => m <= 50)}, 51-74 ${masteryShare((m) => m > 50 && m < 75)}, 75+ ${masteryShare(
      (m) => m >= 75,
    )}`,
  );
  const ages = [
    [0, 30],
    [30, 60],
    [60, 120],
    [120, 1000],
  ] as const;
  const best = reports.flatMap((r) => r.bestByAge);
  console.log(
    `  best spell's mastery by caster's age: ${ages
      .map(([lo, hi]) => {
        const xs = best.filter((b) => b.age >= lo && b.age < hi).map((b) => b.best);
        xs.sort((a, b) => a - b);
        return `${lo}-${hi === 1000 ? '' : hi}: ${xs.length ? `median ${xs[xs.length >> 1]} of ${xs.length}` : '—'}`;
      })
      .join(', ')}`,
  );

  console.log(
    '\nCasts by spell (all worlds): total, success / partial / failure / backlash / backfire, known by',
  );
  const spells = new Map<string, Record<string, number>>();
  for (const r of reports) {
    for (const [spell, outcomes] of Object.entries(r.casts)) {
      const into = spells.get(spell) ?? {};
      for (const [o, n] of Object.entries(outcomes)) into[o] = (into[o] ?? 0) + n;
      spells.set(spell, into);
    }
  }
  const rows = [...spells].sort((a, b) => sum(Object.values(b[1])) - sum(Object.values(a[1])));
  for (const [spell, o] of rows) {
    console.log(
      `  ${spell.padEnd(16)} ${String(sum(Object.values(o))).padStart(6)}   ${o.success ?? 0} / ${
        o.partial ?? 0
      } / ${o.failure ?? 0} / ${o.backlash ?? 0} / ${o.backfire ?? 0}   known by ${sum(reports.map((r) => r.known[spell] ?? 0))}`,
    );
  }
  console.log('\nThe gift by generation (all worlds): blessed % of those born, and how many');
  const share = (counts: { born: number; blessed: number }[]) => {
    const born = sum(counts.map((x) => x.born));
    const blessed = sum(counts.map((x) => x.blessed));
    return (born ? `${((100 * blessed) / born).toFixed(1)}% of ${born}` : '—').padStart(14);
  };
  console.log(`  ${''.padEnd(16)}${PEOPLES.map((p) => p.padStart(14)).join('')}`);
  const eraIds = [...new Set(reports.flatMap((r) => Object.keys(r.eras).map(Number)))].sort(
    (a, b) => a - b,
  );
  for (const era of eraIds) {
    const label =
      era === 0
        ? 'grown at start'
        : era === -1
          ? 'came in later'
          : `born yr ${(era - 1) * ERA_YEARS}-${era * ERA_YEARS}`;
    const cells = PEOPLES.map((p) => share(reports.flatMap((r) => r.eras[era]?.[p] ?? [])));
    console.log(`  ${label.padEnd(16)}${cells.join('')}`);
  }
  const living = PEOPLES.map((p) => share(reports.flatMap((r) => r.livingAtEnd[p] ?? [])));
  console.log(`  ${'living at end'.padEnd(16)}${living.join('')}`);

  const arcana = reports.flatMap((r) => r.arcana).sort((a, b) => a - b);
  console.log(
    `\nLiving casters' skill in their best kind at the end: ${arcana.length ? `median ${arcana[arcana.length >> 1]}, highest ${arcana.at(-1)}` : 'none'}`,
  );
}

function parseBlessings(text: string): Partial<Record<SpeciesId, number>> {
  const out: Partial<Record<SpeciesId, number>> = {};
  for (const part of text.split(',').filter(Boolean)) {
    const [species, percent] = part.split('=');
    if (!species || !(species in SPECIES) || !Number.isFinite(Number(percent))) {
      throw new Error(`Bad --blessings entry "${part}": use people=percent, e.g. elf=20`);
    }
    out[species as SpeciesId] = Number(percent);
  }
  return out;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      seeds: { type: 'string', default: 'alpha,bravo,charlie,delta' },
      adventurers: { type: 'string', default: '20' },
      years: { type: 'string', default: '30' },
      blessings: { type: 'string', default: '' },
      world: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  });
  const adventurers = Number(values.adventurers);
  const years = Number(values.years);
  const blessings = parseBlessings(values.blessings);
  if (values.world !== undefined) {
    process.stdout.write(JSON.stringify(runWorld(values.world, adventurers, years, blessings)));
    return;
  }
  const seeds = values.seeds.split(',').filter(Boolean);
  const reports = await inParallel(seeds, availableParallelism(), (seed) =>
    runInChild(seed, adventurers, years, values.blessings),
  );
  if (values.json) console.log(JSON.stringify(reports, null, 2));
  else report(reports, adventurers, years, values.blessings);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
