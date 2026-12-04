import { describe, expect, it } from 'vitest';

import { PASTIMES, spellDef, STARTER_MAP, type SpellId } from '../content';
import {
  createSimulation,
  DAY,
  EVENT_IMPORTANCE,
  HOUR,
  MINUTE,
  type CharacterId,
  type CreatureRef,
  type LocationId,
  type SimEvent,
} from '../sim';
import { describeDuration, formatDate, formatTimestamp } from './calendar';
import { describeEvent, toPlainText } from './describe';
import { worldNames } from './names';
import {
  aCreature,
  article,
  condition,
  creatureGroup,
  lootList,
  spoils,
  theCreature,
} from './words';

const events: SimEvent[] = [];
// The starter map, whose places the samples below name; the other worlds are generated.
const sim = createSimulation({ seed: 'epic', map: STARTER_MAP, onEvent: (e) => events.push(e) });
sim.advance(sim.world.time + 365 * DAY);
/** Two more worlds, so the coverage check doesn't hang on one world's luck. */
const moreTypes = new Set<string>();
for (const seed of ['saga', 'ink']) {
  const other = createSimulation({ seed, onEvent: (e) => moreTypes.add(e.type) });
  other.advance(other.world.time + 365 * DAY);
}
const names = worldNames(sim.world);
const text = (e: SimEvent) => toPlainText(describeEvent(e, names));

/** Event types too rare to count on in one year of one world, with sample data. */
const where = 'witherwood' as LocationId;
const RARE: Record<string, (a: CharacterId, b: CharacterId) => object> = {
  'character.cursed': (a) => ({
    characterId: a,
    locationId: where,
    curse: 'ill-luck',
    source: 'haunt',
  }),
  'character.uncursed': (a) => ({
    characterId: a,
    locationId: 'saltmere',
    curse: 'marked',
    by: 'wise',
  }),
  'plague.outbreak': () => ({ locationId: 'saltmere', severity: 0.8 }),
  'plague.spread': () => ({ locationId: 'concordale', fromId: 'saltmere', severity: 0.6 }),
  'plague.end': () => ({ locationId: 'saltmere', dead: 412 }),
  'magic.kill': (a) => ({
    characterId: a,
    locationId: where,
    spell: 'ember-bolt',
    foe: { species: 'troll', affix: null, ordinal: 0 },
  }),
  'magic.backfire': (a) => ({
    characterId: a,
    locationId: where,
    spell: 'mercy',
    outcome: 'backfire',
    target: null,
    on: 'party',
    amount: 4,
    paid: { stamina: 3, health: 0, drained: null, dizzy: false },
  }),
  'magic.interrupt': (a) => ({
    characterId: a,
    locationId: where,
    spell: 'starfire-lance',
    by: { kind: 'creature', ref: { species: 'troll', affix: null, ordinal: 0 } },
  }),
  'social.rival': (a, b) => ({ characterId: a, locationId: where, otherId: b }),
  'party.leave': (a, b) => ({ characterId: a, locationId: where, leaderId: b, reason: 'quarrel' }),
  'party.disband': (a) => ({ characterId: a, locationId: where, reason: 'outlaw' }),
  'bounty.claim': (a, b) => ({ characterId: a, locationId: where, outlawId: b, amount: 85 }),
  'outlaw.reform': (a) => ({ characterId: a, locationId: where }),
  'outlaw.turn': (a) => ({ characterId: a, locationId: where, reason: 'skill' }),
  'outlaw.ambush': (a, b) => ({
    characterId: a,
    locationId: where,
    outlawIds: [a],
    victimIds: [b],
    parley: 'attacked',
  }),
  'crime.robbery': (a, b) => ({ characterId: a, locationId: where, victimId: b, gold: 40 }),
  'bounty.post': (a) => ({ characterId: a, locationId: 'concordale', amount: 25 }),
  'crime.commit': (a) => ({
    characterId: a,
    locationId: where,
    crime: 'waylay',
    townId: 'concordale',
    gold: 30,
    goods: { arms: 2 },
    value: 110,
    known: true,
    foiled: false,
  }),
  'crime.fence': (a) => ({ characterId: a, locationId: 'saltmere', goods: { silk: 4 }, gold: 18 }),
  'outlaw.notorious': (a) => ({
    characterId: a,
    locationId: 'saltmere',
    standing: 'barred',
    driven: true,
  }),
  'outlaw.barred': (a) => ({ characterId: a, locationId: 'saltmere' }),
  'bounty.head': (a, b) => ({ characterId: a, locationId: where, outlawId: b }),
  'bounty.lost': (a, b) => ({ characterId: a, locationId: where, outlawId: b }),
  'capture.attempt': (a, b) => ({
    characterId: a,
    locationId: where,
    outlawId: b,
    how: 'takedown',
    success: false,
    hurt: true,
  }),
  'capture.escape': (a, b) => ({ characterId: b, locationId: where, captorId: a }),
  'outlaw.sentenced': (a) => ({
    characterId: a,
    locationId: 'saltmere',
    sentence: 'death',
    until: 400 * 86_400,
    crimes: 4,
    murders: 1,
  }),
  'crime.conceal': (a, b) => ({ characterId: a, locationId: where, victimId: b }),
  'crime.pinned': (a, b) => ({
    characterId: a,
    locationId: 'saltmere',
    crime: 'murder',
    victimId: b,
    at: 0,
  }),
  'outlaw.freed': (a) => ({ characterId: a, locationId: 'saltmere' }),
  'outlaw.held': (a) => ({ characterId: a, locationId: 'saltmere', trialAt: 8 * 86_400 }),
  'market.shock': () => ({ shock: 'blockade', locationId: where, otherId: 'saltmere', days: 20 }),
  'market.recover': () => ({ shock: 'failed-harvest', locationId: 'concordale', otherId: null }),
  'character.elder': (a) => ({ characterId: a, locationId: 'concordale', age: 43 }),
  'character.retire': (a) => ({
    characterId: a,
    locationId: 'concordale',
    occupation: 'trainer',
    reason: 'age',
    merchant: false,
  }),
  'family.marry': (a, b) => ({ characterId: a, otherId: b, locationId: 'saltmere' }),
  'social.love': (a, b) => ({ characterId: a, otherId: b, locationId: 'saltmere' }),
  'family.expecting': (a, b) => ({
    characterId: a,
    otherId: b,
    locationId: 'saltmere',
    dueAt: 270 * 86_400,
  }),
  'family.birth': (a, b) => ({ characterId: a, locationId: 'saltmere', parentIds: [a, b] }),
  'family.comeOfAge': (a) => ({
    characterId: a,
    locationId: 'brindlemoor',
    calling: 'adventurer',
    occupation: null,
  }),
  'family.inherit': (a, b) => ({
    characterId: a,
    locationId: 'concordale',
    fromId: b,
    gold: 120,
    items: [],
  }),
  'legend.hero': (a) => ({ characterId: a, locationId: where, renown: 52 }),
  'social.tale': (a, b) => ({ characterId: a, otherId: b, heroId: b, locationId: 'concordale' }),
  'raid.repelled': (a, b) => ({
    characterId: a,
    characterIds: [a, b],
    locationId: 'concordale',
    leaderId: null,
  }),
  'patrol.clear': () => ({
    locationId: where,
    fortressId: 'concordale',
    creature: 'wolf',
    count: 3,
  }),
  'dread.fall': (a, b) => ({
    characterId: a,
    locationId: 'dungeon-of-misery',
    slayerIds: [b],
    slain: 12,
    since: 0,
  }),
  'myth.end': (a) => ({ characterId: a, locationId: 'dungeon-of-misery', mythId: 1 }),
  'myth.born': () => ({
    locationId: where,
    mythId: 1,
    creature: 'kappa',
    characterId: null,
    deaths: 3,
  }),
  'social.myth': (a, b) => ({
    characterId: a,
    otherId: b,
    locationId: 'concordale',
    mythId: 1,
    placeId: where,
    creature: 'wolf',
    subjectId: null,
  }),
  'ally.death': (a, b) => ({
    characterId: a,
    locationId: where,
    ally: { species: 'war-hound', affix: null, ordinal: 0, name: 'Grip', ownerId: a },
    killer: { kind: 'character', id: b },
    fights: 12,
  }),
  'ally.lost': (a) => ({
    characterId: a,
    locationId: 'saltmere',
    ally: { species: 'hawk', affix: null, ordinal: 0, name: 'Kestrel', ownerId: a },
    reason: 'unpaid',
  }),
  'ally.left': (a) => ({
    characterId: a,
    locationId: where,
    ally: { species: 'war-hound', affix: null, ordinal: 0, name: 'Grip', ownerId: a },
  }),
  'ally.scout': (a) => ({
    characterId: a,
    locationId: where,
    ally: { species: 'hawk', affix: null, ordinal: 0, name: 'Kestrel', ownerId: a },
    danger: 'ambush',
  }),
  'beast.afflicted': (a, b) => ({ characterId: a, locationId: where, byId: b }),
  'beast.turn': (a) => ({ characterId: a, locationId: where, restrained: false, first: true }),
  'beast.suspected': (a, b) => ({ characterId: a, locationId: 'saltmere', kills: 2, victimId: b }),
  'beast.cured': (a) => ({ characterId: a, locationId: 'saltmere', by: 'priest' }),
  'soul.linger': (a) => ({ characterId: a, locationId: where }),
  'soul.haunt': () => ({ locationId: where, creature: 'ghost', souls: 6 }),
  'soul.rest': (a) => ({ locationId: where, count: 1, by: 'justice', characterId: a }),
  'dread.feed': (a) => ({ characterId: a, locationId: where, level: 31, souls: 60 }),
  'kidnap.take': (a, b) => ({
    characterId: a,
    locationId: where,
    victimId: b,
    townId: 'saltmere',
    ransom: 140,
    from: 'fight',
  }),
  'kidnap.ransom': (a, b) => ({
    characterId: a,
    locationId: where,
    townId: 'saltmere',
    gold: 90,
    victimId: b,
    payerId: b,
  }),
  'kidnap.release': (a) => ({ characterId: a, locationId: where, townId: 'saltmere' }),
  'kidnap.death': (a, b) => ({
    characterId: a,
    locationId: where,
    victimId: b,
    townId: 'saltmere',
  }),
  'kidnap.rescue': (a, b) => ({
    characterId: a,
    locationId: where,
    townId: 'saltmere',
    rescuerId: b,
  }),
  'kidnap.escape': (a, b) => ({
    characterId: a,
    locationId: where,
    victimId: b,
    townId: 'saltmere',
  }),
  'character.avenger': (a, b) => ({
    characterId: a,
    locationId: 'concordale',
    forId: b,
    againstId: b,
  }),
};

describe('describeEvent', () => {
  it('sees every event type in a year of simulation, short of the rare ones', () => {
    const seen = new Set([...events.map((e) => e.type), ...moreTypes]);
    const expected = Object.keys(EVENT_IMPORTANCE).filter((t) => !(t in RARE));
    expect([...seen].filter((t) => !(t in RARE)).sort()).toEqual(expected.sort());
  });

  it('writes a clean sentence for the rare events too', () => {
    const [a, b] = [...sim.world.characters.keys()] as [CharacterId, CharacterId];
    for (const [type, data] of Object.entries(RARE)) {
      const event = {
        id: 0,
        t: 0,
        type,
        data: data(a, b),
        importance: 0,
        actors: [a, b],
        locationId: null,
      } as SimEvent;
      const sentence = text(event);
      expect(sentence, type).toMatch(/^[A-Z].*[.]$/);
      expect(sentence, type).not.toMatch(/undefined|NaN|null|\[object|Someone|somewhere| {2}/i);
    }
  });

  it('writes a clean sentence for every event', () => {
    for (const event of events) {
      const sentence = text(event);
      expect(sentence, JSON.stringify(event)).toMatch(/^[A-Z].*[.]$/);
      expect(sentence, JSON.stringify(event)).not.toMatch(
        /undefined|NaN|null|\[object|Someone|somewhere| {2}|\ba [aeiou]|\ban (?!hour)[^aeiou ]/i,
      );
    }
  });

  it('has phrasings for every pastime', () => {
    const someone = [...sim.world.characters.keys()][0]!;
    for (const [i, pastime] of PASTIMES.entries()) {
      const event = {
        id: i,
        t: 0,
        type: 'character.pastime',
        data: {
          characterId: someone,
          locationId: 'concordale' as LocationId,
          pastime: pastime.id,
          why: [],
        },
        importance: 0,
        actors: [someone],
        locationId: null,
      } as SimEvent;
      expect(text(event)).toMatch(/^[A-Z].*Concordale/);
    }
  });

  it('always phrases the same event the same way', () => {
    for (const event of events.slice(0, 500)) expect(text(event)).toBe(text(event));
  });

  it('marks names of characters and places as references', () => {
    const departure = events.find((e) => e.type === 'travel.depart' && e.data.reason === 'wander')!;
    const refs = describeEvent(departure, names).flatMap((s) => ('ref' in s ? [s.ref.kind] : []));
    expect(refs).toEqual(['character', 'location', 'location']);
  });

  it('uses the article for places that have one', () => {
    const pass = events.find(
      (e) => e.type === 'travel.pass' && e.data.locationId === 'witherwood',
    )!;
    expect(text(pass)).toContain('the Witherwood');
  });

  it('opens sentences that start with a creature with a capital letter', () => {
    const creatureFirst = events.filter(
      (e) => e.type === 'combat.attack' && e.data.attacker.kind === 'creature',
    );
    expect(creatureFirst.length).toBeGreaterThan(0);
    for (const e of creatureFirst.slice(0, 50)) expect(text(e)).toMatch(/^[A-Z]/);
  });

  it('shows a character’s remaining hit points when they are hurt', () => {
    const hurt = events.find(
      (e) =>
        e.type === 'combat.attack' &&
        e.data.hit &&
        e.data.target.kind === 'character' &&
        e.data.targetHp > 0,
    )!;
    expect(text(hurt)).toMatch(/\(\d+\/\d+\)\.$/);
  });

  it('names the killer and the count of foes felled in an obituary', () => {
    const death = events.find(
      (e) => e.type === 'character.death' && e.data.cause.kind === 'creature' && e.data.kills > 1,
    )!;
    expect(text(death)).toMatch(/(slain by|falls to) an? .+, having felled \w+ foes\.$/);
  });
});

describe('words', () => {
  const ref = (species: CreatureRef['species'], ordinal = 0, affix: CreatureRef['affix'] = null) =>
    ({ species, ordinal, affix }) as CreatureRef;

  it('names creatures with articles, affixes and ordinals', () => {
    expect(aCreature(ref('infernal-imp'))).toBe('an infernal imp');
    expect(aCreature(ref('warg', 0, 'enraged'))).toBe('an enraged warg');
    expect(theCreature(ref('skeleton', 2))).toBe('the second skeleton');
    expect(theCreature(ref('skeleton', 0, 'ancient'))).toBe('the ancient skeleton');
  });

  it('groups creatures', () => {
    expect(creatureGroup([ref('skeleton', 1), ref('skeleton', 2)])).toBe('two skeletons');
    expect(creatureGroup([ref('wolf', 1), ref('wolf', 0, 'swift')])).toBe(
      'a wolf and a swift wolf',
    );
    expect(creatureGroup([ref('wolf', 1), ref('wolf', 2), ref('giant-rat')])).toBe(
      'two wolves and a giant rat',
    );
  });

  it('lists loot and spoils', () => {
    const items = [
      { loot: 'bone-charm' as const, value: 6 },
      { loot: 'bone-charm' as const, value: 5 },
      { loot: 'imp-horn' as const, value: 20 },
    ];
    expect(lootList(items)).toBe('two bone charms and an imp horn');
    expect(spoils(14, items.slice(2))).toBe('14 gold and an imp horn');
    expect(spoils(0, items.slice(2))).toBe('an imp horn');
    expect(spoils(3, [])).toBe('3 gold');
  });

  it('picks articles and describes condition', () => {
    expect(article('elf')).toBe('an');
    expect(article('dwarf')).toBe('a');
    expect(condition(28, 28)).toBe('barely scratched');
    expect(condition(5, 28)).toBe('badly wounded');
  });

  it('colors each spell by its kind of magic', () => {
    const casts = events.filter((e) => e.type.startsWith('magic.') && 'spell' in e.data);
    expect(casts.length).toBeGreaterThan(0);
    for (const e of casts) {
      const spell = spellDef((e.data as { spell: SpellId }).spell);
      const segments = describeEvent(e, names);
      expect(
        segments.some((s) => 'kind' in s && s.kind === spell.kind && s.text === spell.name),
        toPlainText(segments),
      ).toBe(true);
    }
  });

  it('tells of a blessing in magic at a birth or an arrival, colored by its kind', () => {
    const [a, b] = [...sim.world.characters.keys()] as [CharacterId, CharacterId];
    const at = { id: 1, t: 0, importance: 0, actors: [a], locationId: null };
    const born = {
      ...at,
      type: 'family.birth',
      data: { characterId: a, locationId: where, parentIds: [a, b], blessing: 'druidic' },
    } as SimEvent;
    const came = {
      ...at,
      type: 'character.introduced',
      data: { characterId: a, homeId: where, newcomer: true, blessing: 'low' },
    } as SimEvent;
    // Events from before 0.5.0 tell of the gift as they did.
    const old = {
      ...came,
      data: { characterId: a, homeId: where, newcomer: true, gifted: true },
    } as SimEvent;
    // A blessing is colored by its kind; the old gift is marked as magic.
    for (const [event, told, kind] of [
      [born, /born blessed in druidic magic/, 'druidic'],
      [came, /born blessed in low magic/, 'low'],
      [old, /gift for magic/, null],
    ] as const) {
      const segments = describeEvent(event, names);
      expect(
        segments.some((s) =>
          kind
            ? 'kind' in s && s.kind === kind && told.test(s.text)
            : 'mark' in s && s.mark === 'magic' && told.test(s.text),
        ),
      ).toBe(true);
      expect(toPlainText(segments)).toMatch(/^[A-Z][^]*[.]$/);
    }
    const plain = {
      ...born,
      data: { characterId: a, locationId: where, parentIds: [a, b] },
    } as SimEvent;
    expect(text(plain)).not.toMatch(/gift|blessed/);
  });

  it('refers to characters by name in every fight line', () => {
    const someone = [...sim.world.characters.values()][0]!;
    const event = {
      id: 1,
      t: 0,
      type: 'combat.attack',
      data: {
        attacker: { kind: 'character', id: someone.id as CharacterId },
        target: { kind: 'creature', ref: ref('skeleton') },
        hit: true,
        critical: false,
        damage: 5,
        absorbed: 0,
        targetHp: 3,
        targetMaxHp: 8,
      },
      importance: 0,
      actors: [someone.id],
      locationId: null,
    } as SimEvent;
    expect(text(event)).toMatch(
      new RegExp(`^${someone.givenName} .+ the skeleton for 5 damage\\.$`),
    );
  });
});

describe('calendar text', () => {
  it('formats timestamps and dates', () => {
    const t = 11 * DAY + 9 * HOUR + 5 * MINUTE + 7;
    expect(formatTimestamp(t)).toBe('Y1 · Day 12 · 09:05:07');
    expect(formatDate(t)).toBe('Year 1 · Thaw 12 · 09:05:07');
    expect(formatDate(100 * DAY)).toBe('Year 1 · Highsun 11 · 00:00:00');
  });

  it('describes durations roughly', () => {
    expect(describeDuration(HOUR)).toBe('about an hour');
    expect(describeDuration(9 * HOUR)).toBe('about 9 hours');
    expect(describeDuration(26 * HOUR)).toBe('about 26 hours');
    expect(describeDuration(36 * HOUR)).toBe('about 2 days');
  });
});
