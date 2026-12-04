import {
  creatureDef,
  type CurseId,
  itemBase,
  LANGUAGES,
  MAGIC,
  packOf,
  SICKNESSES,
  spellDef,
  type CreatureId,
  type ItemBaseId,
  type LocationKind,
  type MagicKind,
  type SpellId,
  type PastimeId,
  type WeaponId,
} from '../content';
import type {
  CharacterId,
  Combatant,
  CreatureRef,
  EventOfType,
  EventType,
  LocationId,
  Occupation,
  OutlawReason,
  SimEvent,
} from '../sim';
import { describeDuration, seasonName } from './calendar';
import { anItem, itemName, legendTitle, SKILL_PHRASES } from './items';
import { goodsList } from './goods';
import { chargesPhrase, EXECUTED, withMeans } from './justice';
import { describeWhy } from './mind';
import { peopleName, roleTitle, type NameResolver } from './names';
import {
  aCreature,
  article,
  capitalize,
  condition,
  countWord,
  creatureGroup,
  listOf,
  lootList,
  spoils,
  theCreature,
  TRAP_NAMES,
} from './words';

/**
 * Turns events into prose (ARCHITECTURE.md §4.4). Each event type has a few
 * phrasings; the event's ID picks one, so an event always reads the same way.
 *
 * Output is a list of segments rather than a string, so the UI can make the
 * names of characters and places into links.
 */

/**
 * What a marked figure or phrase is about, so the interface can colour it
 * the same way everywhere: deaths and kills, wealth, dungeons, love, crime,
 * magic.
 */
export type Mark = 'death' | 'wealth' | 'delve' | 'love' | 'crime' | 'magic';

export type Segment =
  | { readonly text: string }
  /** An aside, such as the reasons behind a decision, shown quieter. */
  | { readonly text: string; readonly aside: true }
  /** A figure or phrase worth catching the eye: "120 foes", "4,200 gold". */
  | { readonly text: string; readonly mark: Mark }
  /** A spell or a kind of magic, coloured by its kind (0.5.0). */
  | { readonly text: string; readonly kind: MagicKind }
  | {
      readonly text: string;
      readonly ref: { readonly kind: 'character'; readonly id: CharacterId };
    }
  | {
      readonly text: string;
      readonly ref: { readonly kind: 'location'; readonly id: LocationId };
    };

type Part = string | Segment;

/** What each curse leaves someone, in a word or two (0.4.0). */
const CURSE_WORDS: Record<CurseId, string> = {
  'ill-luck': 'ill-starred',
  wasting: 'wasting away',
  weakness: 'weakened by a curse',
  marked: 'marked, so that people shy from them',
};

/** Being born with the gift for magic, marked wherever it is told (0.3.2; old events). */
export const GIFT_BORN: Segment = { text: 'born with the gift for magic', mark: 'magic' };

/** Being born blessed in a kind of magic (0.5.0), or with the gift as old events tell it. */
export function blessedBorn(
  blessing: MagicKind | null | undefined,
  gifted?: boolean,
): Segment | null {
  if (blessing) return { text: `born blessed in ${MAGIC[blessing].name}`, kind: blessing };
  return gifted ? GIFT_BORN : null;
}

/** How someone turning outlaw reads, by what drove them to it: two phrasings each. */
const TURNED: Record<OutlawReason, readonly [string, string]> = {
  want: [', broke and bitter, turns to banditry.', ' takes to the roads as an outlaw.'],
  ambition: [
    ' decides that honest work is for lesser folk, and turns outlaw.',
    ', hungry for more than adventuring pays, takes to banditry.',
  ],
  skill: [
    ', with quick fingers and few scruples, turns to crime.',
    ' puts a thief’s skills to a thief’s use, and turns outlaw.',
  ],
  company: [
    ' falls in with outlaw friends, and takes to the roads.',
    ' joins their outlaw friends on the wrong side of the law.',
  ],
  grudge: [
    ', nursing an old wrong, turns outlaw.',
    ', bitter at what was done to them, takes to banditry.',
  ],
};

interface Helpers {
  /** A character's name. */
  c(id: CharacterId): Segment;
  /** A place's name, with its article ("the Witherwood"). */
  l(id: LocationId): Segment;
  /** Either side of a fight: a character's name or "the skeleton". */
  who(combatant: Combatant): Part;
  /** Several characters: "Rufus, Edith and Hugh". */
  group(ids: readonly CharacterId[]): Part[];
  /** The other side of a fight: names and creatures, "Reynard and two wolves". */
  foes(foes: readonly Combatant[]): Part[];
  /** A town's name, for bounty notices. */
  place(id: LocationId): Segment;
  kindOf(id: LocationId): LocationKind | undefined;
  /** "a human", "an elf", "a dvergr". */
  aSpecies(id: CharacterId): string;
  /** A name with what their culture calls them: "Kenji Yamamoto, a ronin with a katana,". */
  introduce(id: CharacterId): Part[];
  /** One of the gods worshipped where a place's culture holds sway, if it has its own. */
  deityOf(id: LocationId): string | null;
  /** A local legend's name: "the kappa of the Yanagi Ford". */
  myth(place: LocationId, creature: CreatureId | null, subject: CharacterId | null): Part[];
  weaponOf(id: CharacterId): ItemBaseId | undefined;
  /** Picks a variant by event ID. */
  pick<T>(options: readonly T[]): T;
}

type Phrasings<T extends EventType> = readonly ((e: EventOfType<T>, h: Helpers) => Part[])[];

const PASTIME_PHRASES: Record<PastimeId, readonly ((c: Segment, l: Segment) => Part[])[]> = {
  tavern: [
    (c, l) => [c, ' spends a while in a tavern in ', l, '.'],
    (c, l) => [c, ' nurses an ale in a ', l, ' tavern.'],
    (c, l) => [c, ' trades stories over a drink in ', l, '.'],
  ],
  market: [
    (c, l) => [c, ' wanders the market stalls of ', l, '.'],
    (c, l) => [c, ' haggles with a trader in ', l, '.'],
  ],
  training: [
    (c, l) => [c, ' drills with a practice blade in ', l, '.'],
    (c, l) => [c, ' spars in the yard behind an inn in ', l, '.'],
  ],
  shrine: [
    (c, l) => [c, ' lights a candle at the shrine in ', l, '.'],
    (c, l) => [c, ' prays quietly at a wayside shrine in ', l, '.'],
  ],
  study: [
    (c, l) => [c, ' pores over old tomes in ', l, '.'],
    (c, l) => [c, ' studies with a hedge-mage in ', l, '.'],
  ],
  scout: [
    (c, l) => [c, ' watches the entrance of ', l, ' from a safe distance.'],
    (c, l) => [c, ' circles the outskirts of ', l, ', looking for signs of life.'],
  ],
  forage: [
    (c, l) => [c, ' forages for herbs in ', l, '.'],
    (c, l) => [c, ' gathers berries and roots in ', l, '.'],
  ],
  hunt: [(c, l) => [c, ' goes hunting in ', l, '.'], (c, l) => [c, ' sets snares in ', l, '.']],
  lurk: [
    (c, l) => [c, ' lies in wait by the road through ', l, '.'],
    (c, l) => [c, ' watches the road through ', l, ' for travelers with full purses.'],
  ],
};

const WEAPON_VERBS: Record<WeaponId, readonly string[]> = {
  longsword: ['slashes', 'cuts'],
  shortsword: ['stabs', 'slashes'],
  spear: ['skewers', 'thrusts into'],
  mace: ['batters', 'clubs'],
  axe: ['hacks into', 'cleaves'],
  warhammer: ['smashes', 'hammers'],
  leafblade: ['slices', 'carves into'],
  greatsword: ['cleaves', 'hews'],
  battleaxe: ['hacks into', 'splits'],
  katana: ['cuts', 'slashes'],
  naginata: ['sweeps at', 'cleaves'],
  yumi: ['looses an arrow at', 'shoots'],
  'bearded-axe': ['hooks and hacks', 'cleaves'],
  seax: ['stabs', 'slashes'],
};

const CREATURE_VERBS: Record<CreatureId, readonly string[]> = {
  'giant-rat': ['bites', 'gnaws at'],
  wolf: ['bites', 'savages'],
  warg: ['savages', 'mauls'],
  'giant-spider': ['bites', 'lunges at'],
  'cave-bear': ['mauls', 'rakes'],
  skeleton: ['slashes', 'hacks at'],
  zombie: ['claws at', 'pummels'],
  'infernal-imp': ['claws', 'scorches'],
  hellhound: ['bites', 'sears'],
  'dire-boar': ['gores', 'tramples'],
  troll: ['pounds', 'smashes'],
  ghoul: ['claws at', 'bites'],
  wraith: ['chills', 'drains'],
  soldier: ['cuts', 'thrusts at'],
  kappa: ['grapples', 'claws at'],
  kitsune: ['bites', 'sears with foxfire'],
  tengu: ['strikes', 'buffets'],
  yurei: ['chills', 'wails at'],
  oni: ['clubs', 'batters'],
  draugr: ['batters', 'claws at'],
  jotunn: ['smashes', 'tramples'],
  werewolf: ['savages', 'tears into'],
  ghost: ['chills', 'claws at'],
  'war-hound': ['bites', 'savages'],
  hawk: ['rakes', 'stoops on'],
};

/** "a troll", "six wolves". */
function herd(creature: CreatureId, count: number): string {
  const def = creatureDef(creature);
  return count === 1 ? `${article(def.name)} ${def.name}` : `${countWord(count)} ${def.plural}`;
}

function attackVerb(h: Helpers, attacker: Combatant, form?: CreatureId): string {
  if (attacker.kind === 'creature') {
    // Creatures from content packs have no verbs of their own.
    return h.pick(CREATURE_VERBS[attacker.ref.species] ?? ['strikes', 'attacks']);
  }
  // One of the afflicted, in the beast's shape (0.4.1).
  if (form) return h.pick(CREATURE_VERBS[form] ?? ['savages']);
  const weapon = h.weaponOf(attacker.id);
  const verbs = weapon ? WEAPON_VERBS[weapon as WeaponId] : undefined;
  return verbs ? h.pick(verbs) : 'strikes';
}

/** A crime against the nameless, told as it went. */
function describeCrime(e: EventOfType<'crime.commit'>, h: Helpers): Part[] {
  const { crime, foiled, gold, goods, hurt, fine, value } = e.data;
  const who = h.c(e.data.characterId);
  const town = h.place(e.data.townId ?? e.data.locationId);
  const here = h.l(e.data.locationId);
  const took = [
    ...(goods && Object.keys(goods).length > 0 ? [goodsList(goods)] : []),
    ...(gold > 0 ? [`${gold} gold`] : []),
  ];
  const haul = took.length > 0 ? listOf(took) : null;
  let told: Part[];
  switch (crime) {
    case 'waylay':
      told = foiled
        ? [
            who,
            ' tries to hold up a caravan bound for ',
            town,
            ' in ',
            here,
            `, but its guards drive them off${hurt ? ', wounded' : ''}.`,
          ]
        : [
            who,
            ' holds up a caravan bound for ',
            town,
            ' in ',
            here,
            haul ? `, making off with ${haul}.` : ', but it carries nothing worth taking.',
          ];
      break;
    case 'burglary':
      told = foiled
        ? [
            who,
            ' is disturbed breaking into a house in ',
            town,
            ' by night',
            hurt ? ' and is hurt getting away.' : ' and flees empty-handed.',
          ]
        : [
            who,
            ' breaks into a house in ',
            town,
            ' by night',
            haul ? ` and makes off with ${haul}.` : ' but finds nothing worth taking.',
          ];
      break;
    case 'theft':
      told = foiled
        ? [who, ' is caught trying to slip something from a stall in ', town, '.']
        : [who, ' slips ', haul ?? 'a trifle', ' from a stall in ', town, ' unseen.'];
      break;
    case 'holdup':
      told = foiled
        ? [
            who,
            ' tries to rob the trading house of ',
            town,
            ' at blade point, but the watch drives them off',
            hurt ? ', and they get away hurt.' : '.',
          ]
        : [
            who,
            ' robs the trading house of ',
            town,
            ' at blade point',
            haul ? `, taking ${haul}.` : '.',
          ];
      break;
    case 'extortion':
      told = foiled
        ? ['The farmers around ', town, ' refuse to pay ', who, ' and run them off.']
        : [who, ' makes the farmers around ', town, ' pay', haul ? ` ${haul}.` : '.'];
      break;
    case 'vandalism':
      told = foiled
        ? [who, ' is chased off trying to spoil the stores of ', town, '.']
        : [who, ' spoils the stores of ', town, ` out of spite, ruining ${value} gold’s worth.`];
      break;
    default:
      told = [who, ' commits a crime in ', town, '.'];
  }
  if (fine !== undefined) told.push(` Caught, they pay a fine of ${fine} gold.`);
  return told;
}

/** A prison term in whole years: "a year", "seven years". */
/** "with Grip and two garrison soldiers at their side,": allies going into a fight (0.4.1). */
function alongside(allies: readonly CreatureRef[]): string {
  const named = allies.filter((a) => a.name).map((a) => a.name!);
  const others = allies.filter((a) => !a.name);
  const parts = [...named, ...(others.length > 0 ? [creatureGroup(others)] : [])];
  return `with ${listOf(parts)} at their side,`;
}

/** "a war hound, Grip": an ally, its kind first, as it comes or goes. */
function namedAlly(ref: CreatureRef): string {
  const kind = creatureDef(ref.species).name;
  return ref.name ? `${article(kind)} ${kind}, ${ref.name}` : `${article(kind)} ${kind}`;
}

/** An ally's kill, struck for its owner (0.4.1): "Aldo's war hound, Grip, brings down the wolf." */
function allyKill(ally: CreatureRef, foe: CreatureRef, owner: Part): Part[] {
  return ally.name
    ? [
        owner,
        `'s ${creatureDef(ally.species).name}, ${ally.name}, brings down ${theCreature(foe)}.`,
      ]
    : [capitalize(theCreature(ally)), ' riding with ', owner, ` cuts down ${theCreature(foe)}.`];
}

function backlash(c: Part, spell: Segment, health: number): Part[] {
  return ['The ', spell, ' backlashes on ', c, `, who loses ${health} health and reels.`];
}

/** A spell's name, coloured by its kind of magic (0.5.0). */
export function spellPart(id: SpellId): Segment {
  const spell = spellDef(id);
  return { text: spell.name, kind: spell.kind };
}

function prisonTerm(seconds: number): string {
  const years = Math.max(1, Math.round(seconds / (360 * 86_400)));
  return years === 1 ? 'a year' : `${countWord(years)} years`;
}

const RETIRE_REASONS = {
  age: 'at last, their best years behind them,',
  wealth: 'with a fortune made',
  family: 'for the sake of their family',
  nerves: 'after one narrow escape too many',
  prison: 'after their years behind bars',
} as const;

export const OCCUPATION_NAMES: Record<Occupation, string> = {
  innkeeper: 'an innkeeper',
  smith: 'a smith',
  trainer: 'a weapons master',
  farmer: 'a farmer',
  clerk: 'a clerk of the trading house',
};

const PHRASINGS: { readonly [T in EventType]: Phrasings<T> } = {
  'world.created': [
    () => ['The world stirs. Year 1 begins in the season of Thaw.'],
    () => ['Dawn breaks over a new world. It is the first day of Thaw, Year 1.'],
  ],
  'calendar.season': [
    (e) =>
      e.data.season === 0
        ? [`Year ${e.data.year} begins with the first thaw.`]
        : [`The season turns: ${seasonName(e.data.season)} has come.`],
    (e) =>
      e.data.season === 0
        ? [`A new year dawns. Year ${e.data.year} has begun.`]
        : [`${seasonName(e.data.season)} settles over the land.`],
  ],

  'character.introduced': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const home = h.l(e.data.homeId);
      // The blessed are known for it from the first (0.3.2, 0.5.0).
      const born = blessedBorn(e.data.blessing, e.data.gifted);
      if (born) {
        return e.data.newcomer
          ? [c, `, ${h.aSpecies(e.data.characterId)} `, born, ', arrives in ', home, '.']
          : [
              c,
              `, ${h.aSpecies(e.data.characterId)} of `,
              home,
              ', ',
              born,
              ', takes up the adventuring life.',
            ];
      }
      if (e.data.newcomer) {
        return [c, `, ${h.aSpecies(e.data.characterId)}, arrives in `, home, ' seeking fortune.'];
      }
      return h.pick<Part[]>([
        [c, `, ${h.aSpecies(e.data.characterId)} of `, home, ', takes up the adventuring life.'],
        [c, ' of ', home, ' is ready for the road.'],
        [c, ' sharpens a blade in ', home, ', restless.'],
      ]);
    },
  ],
  'character.pastime': [
    (e, h) => {
      // At a shrine in a culture's lands, prayers go to its gods.
      const god = e.data.pastime === 'shrine' ? h.deityOf(e.data.locationId) : null;
      if (god)
        return [
          h.c(e.data.characterId),
          ` prays to ${god} at the shrine in `,
          h.l(e.data.locationId),
          '.',
        ];
      return h.pick(PASTIME_PHRASES[e.data.pastime])(
        h.c(e.data.characterId),
        h.l(e.data.locationId),
      );
    },
  ],
  'plague.outbreak': [
    (e, h) => [
      e.data.severity >= 0.7 ? 'A great plague breaks out in ' : 'Plague breaks out in ',
      h.l(e.data.locationId),
      '.',
    ],
  ],
  'plague.spread': [
    (e, h) => ['The plague spreads from ', h.l(e.data.fromId), ' to ', h.l(e.data.locationId), '.'],
  ],
  'plague.end': [
    (e, h) => [
      'The plague in ',
      h.l(e.data.locationId),
      e.data.dead > 0
        ? ` burns itself out, having taken ${e.data.dead.toLocaleString('en-US')} of its people.`
        : ' burns itself out.',
    ],
  ],
  'ally.gain': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const ally = namedAlly(e.data.ally);
      switch (e.data.how) {
        case 'bought':
          return [c, ` buys ${ally}`, ...(e.data.gold ? [`, for ${e.data.gold} gold`] : []), '.'];
        case 'tamed':
          return [c, ` wins over a wild beast out hunting: ${ally}.`];
        case 'inherited':
          return e.data.fromId
            ? [c, ` takes in ${ally}, left behind by `, h.c(e.data.fromId), '.']
            : [c, ` takes in ${ally}.`];
      }
    },
  ],
  'ally.death': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const kind = creatureDef(e.data.ally.species).name;
      const name = theCreature(e.data.ally);
      const years = e.data.fights >= 10 ? ', after many fights at their side' : '';
      const killer = e.data.killer;
      if (!killer) return [c, `'s ${kind}, ${name}, dies of old age${years}.`];
      return h.pick<Part[]>([
        [c, `'s ${kind}, ${name}, falls to `, h.who(killer), `${years}.`],
        [h.who(killer), ' kills ', c, `'s ${kind}, ${name}${years}.`],
      ]);
    },
  ],
  'ally.lost': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const kind = creatureDef(e.data.ally.species).name;
      const name = theCreature(e.data.ally);
      return e.data.reason === 'unpaid'
        ? [c, ` can't keep ${name} fed any longer, and gives up their ${kind}.`]
        : [`${capitalize(name)}, `, c, `'s ${kind}, runs off with nobody left to keep it.`];
    },
  ],
  'ally.left': [
    (e, h) => [
      h.c(e.data.characterId),
      ` leaves ${theCreature(e.data.ally)} at the inn rather than take it into `,
      h.l(e.data.locationId),
      '.',
    ],
  ],
  'ally.scout': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const hawk = theCreature(e.data.ally);
      return e.data.danger === 'ambush'
        ? [
            c,
            `'s hawk, ${hawk}, spots outlaws lying in wait near `,
            h.l(e.data.locationId),
            ', and the travelers steer clear.',
          ]
        : [
            c,
            `'s hawk, ${hawk}, sights creatures ahead near `,
            h.l(e.data.locationId),
            ', and the travelers go around.',
          ];
    },
  ],
  'beast.afflicted': [
    (e, h) =>
      e.data.byId
        ? [
            h.c(e.data.characterId),
            "'s wound from ",
            h.c(e.data.byId),
            "'s teeth will not close clean.",
          ]
        : [h.c(e.data.characterId), "'s wound from the werewolf's teeth will not close clean."],
  ],
  'beast.turn': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      if (e.data.restrained) {
        return [
          c,
          ' spends the full moon locked away in ',
          h.l(e.data.locationId),
          ', and harms no one.',
        ];
      }
      return e.data.first
        ? [
            c,
            ' turns beast for the first time under the full moon in ',
            h.l(e.data.locationId),
            '.',
          ]
        : [c, ' turns beast under the full moon in ', h.l(e.data.locationId), '.'];
    },
  ],
  'beast.suspected': [
    (e, h) =>
      e.data.kills >= 2
        ? [
            h.place(e.data.locationId),
            ' learns that ',
            h.c(e.data.characterId),
            ' was the beast that killed ',
            h.c(e.data.victimId),
            ', and posts a bounty.',
          ]
        : [
            h.place(e.data.locationId),
            ' whispers that ',
            h.c(e.data.characterId),
            ' was the beast that killed ',
            h.c(e.data.victimId),
            '.',
          ],
  ],
  'beast.cured': [
    (e, h) =>
      e.data.by === 'priest'
        ? [
            h.c(e.data.characterId),
            " is freed of the werewolf's curse by a priest in ",
            h.place(e.data.locationId),
            '.',
          ]
        : [
            h.c(e.data.characterId),
            " is freed of the werewolf's curse by the wise folk of ",
            h.place(e.data.locationId),
            '.',
          ],
  ],
  'weather.local': [
    (e, h) => {
      const at = h.l(e.data.locationId);
      switch (e.data.weather) {
        case 'storm':
          return ['A sudden storm breaks over ', at, '.'];
        case 'downpour':
          return ['A downpour drenches ', at, '.'];
        case 'fog':
          return ['A thick fog rolls in over ', at, '.'];
        case 'calm':
          return ['The skies clear over ', at, ', calm amid the foul weather around.'];
        case 'gloom':
          return e.data.source === 'raid'
            ? ['An unnatural gloom falls over ', at, ' as the horde of the dread descends.']
            : [
                'An unnatural gloom settles over ',
                at,
                ', where one of the dread has made its lair.',
              ];
      }
    },
  ],
  'soul.linger': [
    (e, h) => [
      h.c(e.data.characterId),
      "'s soul finds no rest, and lingers in ",
      h.l(e.data.locationId),
      '.',
    ],
  ],
  'soul.haunt': [
    (e, h) => [
      'The restless dead of ',
      h.l(e.data.locationId),
      ` rise as ${creatureDef(e.data.creature).plural}.`,
    ],
  ],
  'soul.rest': [
    (e, h) => {
      const at = h.l(e.data.locationId);
      const souls = e.data.count === 1 ? 'a soul' : `${countWord(e.data.count)} souls`;
      switch (e.data.by) {
        case 'priest':
          return ['Priests come to ', at, ` and lay ${souls} to rest.`];
        case 'faithful':
          return e.data.characterId
            ? [
                h.c(e.data.characterId),
                ' prays over the restless dead of ',
                at,
                ', and a soul is laid to rest.',
              ]
            : ['A soul is laid to rest in ', at, '.'];
        case 'justice':
          return e.data.characterId
            ? [
                'Their killer dead at last, ',
                h.c(e.data.characterId),
                "'s soul finds rest in ",
                at,
                '.',
              ]
            : ['A soul finds rest in ', at, '.'];
        case 'freed':
          return [
            'With its master destroyed, ',
            `${souls} held in `,
            at,
            e.data.count === 1 ? ' is freed.' : ' are freed.',
          ];
      }
    },
  ],
  'dread.feed': [
    (e, h) => [
      h.c(e.data.characterId),
      ' feeds on the souls its horde has taken, and grows stronger.',
    ],
  ],
  'kidnap.take': [
    (e, h) => {
      const k = h.c(e.data.characterId);
      const hideout = h.l(e.data.locationId);
      const ask = ` and asks ${e.data.ransom} gold for them.`;
      switch (e.data.from) {
        case 'fight':
          return e.data.victimId
            ? [k, ' beats ', h.c(e.data.victimId), ' and takes them alive to ', hideout, ',', ask]
            : [k, ' takes a captive to ', hideout, ',', ask];
        case 'house':
          return [
            k,
            ' carries off a townsperson of ',
            h.place(e.data.townId),
            ' from their house to ',
            hideout,
            ',',
            ask,
          ];
        case 'road':
          return [
            k,
            ' takes a traveler from the road near ',
            h.place(e.data.townId),
            ' to ',
            hideout,
            ',',
            ask,
          ];
      }
    },
  ],
  'kidnap.ransom': [
    (e, h) =>
      e.data.victimId
        ? e.data.payerId
          ? [
              h.c(e.data.payerId),
              ` pays ${e.data.gold} gold to `,
              h.c(e.data.characterId),
              ', and ',
              h.c(e.data.victimId),
              ' comes home.',
            ]
          : [h.c(e.data.victimId), `'s ransom of ${e.data.gold} gold is paid, and they come home.`]
        : [
            h.place(e.data.townId),
            ` pays `,
            h.c(e.data.characterId),
            ` ${e.data.gold} gold, and its captive comes home.`,
          ],
  ],
  'kidnap.release': [
    (e, h) =>
      e.data.victimId
        ? [h.c(e.data.characterId), ' lets ', h.c(e.data.victimId), ' go, no ransom paid.']
        : [
            h.c(e.data.characterId),
            ' lets the captive from ',
            h.place(e.data.townId),
            ' go, no ransom paid.',
          ],
  ],
  'kidnap.death': [
    (e, h) =>
      e.data.victimId
        ? [h.c(e.data.characterId), ' kills ', h.c(e.data.victimId), ', whose ransom never came.']
        : [
            h.c(e.data.characterId),
            ' kills the captive taken from ',
            h.place(e.data.townId),
            ', the ransom unpaid.',
          ],
  ],
  'kidnap.rescue': [
    (e, h) => [
      h.c(e.data.rescuerId),
      ' frees ',
      ...(e.data.victimId ? [h.c(e.data.victimId)] : ['the captive from ', h.place(e.data.townId)]),
      ' from ',
      h.c(e.data.characterId),
      "'s hideout in ",
      h.l(e.data.locationId),
      '.',
    ],
  ],
  'kidnap.escape': [
    (e, h) => [
      h.c(e.data.victimId),
      ' slips away from ',
      h.c(e.data.characterId),
      "'s hideout in ",
      h.l(e.data.locationId),
      '.',
    ],
  ],
  'character.cursed': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const curse = CURSE_WORDS[e.data.curse];
      switch (e.data.source) {
        case 'item':
          return [c, ` puts on something cursed, and is ${curse}.`];
        case 'haunt':
          return [c, ` leaves `, h.l(e.data.locationId), ` ${curse}, as the tales warned.`];
        case 'undead':
          return [c, ` is touched by the dead, and left ${curse}.`];
        case 'dread':
          return [c, ` bears the curse of the dread, and is ${curse}.`];
        case 'dying':
          return [c, ` is cursed with their victim's last breath, and is ${curse}.`];
      }
    },
  ],
  'character.uncursed': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      switch (e.data.by) {
        case 'priest':
          return ['A priest lifts the curse from ', c, '.'];
        case 'wise':
          return ['The wise folk of ', h.l(e.data.locationId), ' lift the curse from ', c, '.'];
        case 'discard':
          return [c, ' throws away a cursed thing, and the curse goes with it.'];
      }
    },
  ],
  'character.sick': [
    (e, h) => [h.c(e.data.characterId), ` falls ill with ${SICKNESSES[e.data.sickness].caught}.`],
  ],
  'character.recover': [
    (e, h) => [h.c(e.data.characterId), ` is over ${SICKNESSES[e.data.sickness].caught}.`],
  ],
  'character.effect': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      switch (e.data.source) {
        case 'inn':
          return [c, ' wakes well rested after a night in a fine bed.'];
        case 'home':
          return [c, ' wakes at home, at ease among family.'];
        case 'feast':
          return [c, ' stands a feast at the tavern, and the hall drinks to them.'];
        case 'meal':
          return [c, ' has a particularly fine meal, and is the better for it.'];
        case 'luck':
          return [c, ' feels that fortune is with them.'];
        case 'shrine':
          // The devout come away with more than the doubter.
          return (e.data.scale ?? 1) >= 1
            ? [c, ' rises from prayer at the shrine, their faith renewed.']
            : [c, ' leaves the shrine feeling blessed.'];
        case 'tonic':
          return e.data.effect === 'calm'
            ? [c, ' drinks a calming draught, and their hands steady.']
            : [c, ' drinks a tonic of vigor.'];
        case 'near-death':
          return [c, ' came too close to death, and will be weak for days.'];
        case 'march':
          return [c, ' arrives worn out from the long road.'];
        case 'captivity':
          return [c, ' comes out of captivity starved, beaten and shaken.'];
      }
    },
  ],
  'character.rest': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const l = h.l(e.data.locationId);
      switch (h.kindOf(e.data.locationId)) {
        case 'town':
          if (e.data.comfort === 'home') return [c, ' spends the night at home in ', l, '.'];
          if (e.data.comfort === 'inn') {
            return [c, ' takes the best room at the finest inn in ', l, '.'];
          }
          if (!e.data.paid) return [c, " can't afford an inn and sleeps in a stable in ", l, '.'];
          return h.pick<Part[]>([
            [c, ' takes a room for the night in ', l, '.'],
            [c, ' turns in for the night at an inn in ', l, '.'],
          ]);
        case 'dungeon':
          return [c, ' makes camp for the night outside ', l, '.'];
        default:
          return h.pick<Part[]>([
            [c, ' makes camp for the night in ', l, '.'],
            [c, ' beds down under the stars in ', l, '.'],
          ]);
      }
    },
  ],
  'character.convalesce': [
    (e, h) => [
      h.c(e.data.characterId),
      ' rests in ',
      h.l(e.data.locationId),
      ' to tend to wounds.',
    ],
    (e, h) => [
      h.c(e.data.characterId),
      ' spends the day abed in ',
      h.l(e.data.locationId),
      ', recovering.',
    ],
  ],
  'character.death': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const l = h.l(e.data.locationId);
      const legacy =
        e.data.kills > 0
          ? `, having felled ${e.data.kills === 1 ? 'one foe' : `${countWord(e.data.kills)} foes`}`
          : '';
      const cause = e.data.cause;
      if (cause.kind === 'trap') {
        return [
          c,
          ` dies in ${article(TRAP_NAMES[cause.trap])} ${TRAP_NAMES[cause.trap]} in `,
          l,
          `${legacy}.`,
        ];
      }
      if (cause.kind === 'magic') {
        return [
          c,
          ' is consumed by a backfiring ',
          spellPart(cause.spell),
          ' in ',
          l,
          `${legacy}.`,
        ];
      }
      if (cause.kind === 'character' && cause.form) {
        return [
          c,
          ' is torn apart by ',
          h.c(cause.characterId),
          ', turned beast under the full moon, in ',
          l,
          `${legacy}.`,
        ];
      }
      if (cause.kind === 'character') {
        const weapon = withMeans(cause);
        if (cause.spell && !cause.murder) {
          return h.pick<Part[]>([
            [c, ' is struck down by ', h.c(cause.characterId), `${weapon} in `, l, `${legacy}.`],
            [
              c,
              ' falls to ',
              h.c(cause.characterId),
              "'s ",
              spellPart(cause.spell),
              ' in ',
              l,
              `${legacy}.`,
            ],
          ]);
        }
        if (cause.murder) {
          return [c, ' is murdered by ', h.c(cause.characterId), `${weapon} in `, l, `${legacy}.`];
        }
        return h.pick<Part[]>([
          [c, ' is cut down by ', h.c(cause.characterId), `${weapon} in `, l, `${legacy}.`],
          [c, ' dies at the hands of ', h.c(cause.characterId), ' in ', l, `${legacy}.`],
        ]);
      }
      if (cause.kind === 'departed' && cause.fled) {
        return [c, ' flees ', l, ' for distant lands, a price still on their head.'];
      }
      if (cause.kind === 'departed') {
        return h.pick<Part[]>([
          [c, ' leaves ', l, ' for distant lands.'],
          [c, ' sells up and leaves ', l, ', never to return.'],
        ]);
      }
      if (cause.kind === 'executed') {
        return [
          c,
          ` is ${EXECUTED[cause.method ?? 'hanging']} for murder before a crowd in `,
          h.place(e.data.locationId),
          '.',
        ];
      }
      if (cause.kind === 'prison') {
        return [c, ' dies in the jail of ', h.place(e.data.locationId), ', their time unserved.'];
      }
      if (cause.kind === 'illness') {
        const sickness = SICKNESSES[cause.sickness].caught;
        return h.pick<Part[]>([
          [c, ` dies of ${sickness} in `, l, '.'],
          [c, ` is carried off by ${sickness} in `, l, '.'],
        ]);
      }
      if (cause.kind === 'age') {
        return h.pick<Part[]>([
          [c, ` dies of old age in `, l, `, ${cause.age} years old.`],
          [c, ` passes away peacefully in `, l, ` at the age of ${cause.age}.`],
        ]);
      }
      return h.pick<Part[]>([
        [c, ` is slain by ${aCreature(cause.creature)} in `, l, `${legacy}.`],
        [c, ` falls to ${aCreature(cause.creature)} in `, l, `${legacy}.`],
      ]);
    },
  ],

  'travel.depart': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const from = h.l(e.data.fromId);
      const to = h.l(e.data.destinationId);
      const quarry = e.data.why.find((m) => m.kind === 'bounty' || m.kind === 'revenge');
      if (e.data.companions.length > 0) {
        const party = h.group([e.data.characterId, ...e.data.companions]);
        if (e.data.reason === 'hunt' && quarry) {
          const id = quarry.kind === 'bounty' ? quarry.outlawId : quarry.characterId;
          return [...party, ' set out from ', from, ' to hunt down ', h.c(id), '.'];
        }
        return h.pick<Part[]>([
          [...party, ' set out together from ', from, ' toward ', to, '.'],
          [...party, ' leave ', from, ' together, bound for ', to, '.'],
        ]);
      }
      switch (e.data.reason) {
        case 'hunt': {
          if (!quarry) return [c, ' sets out from ', from, ' toward ', to, '.'];
          const id = quarry.kind === 'bounty' ? quarry.outlawId : quarry.characterId;
          return [c, ' sets out from ', from, ' to hunt down ', h.c(id), '.'];
        }
        case 'heal':
          return [c, ' limps out of ', from, ', heading for ', to, ' to recover.'];
        case 'home':
          return [c, ' heads for ', to, ' with a heavy pack.'];
        case 'trade':
          return h.pick<Part[]>([
            [c, ' drives a wagon out of ', from, ', bound for ', to, '.'],
            [c, ' takes the road from ', from, ' to ', to, ' with a wagonload of goods.'],
          ]);
        case 'delve':
          return h.pick<Part[]>([
            [c, ' sets out from ', from, ' toward ', to, '.'],
            [c, ' leaves ', from, ', bound for ', to, ', eager for plunder.'],
            [
              c,
              ' takes the road from ',
              from,
              ' to ',
              to,
              `, ${describeDuration(e.data.expectedDuration)} away.`,
            ],
          ]);
        case 'escort':
          return [c, ' leads a captive out of ', from, ', bound for ', to, '.'];
        case 'bounty':
          return [c, ' sets out from ', from, ' for ', to, ', to claim a bounty.'];
        case 'wander':
          return h.pick<Part[]>([
            [c, ' sets out from ', from, ' toward ', to, '.'],
            [c, ' leaves ', from, ', bound for ', to, '.'],
            [
              c,
              ' takes the road from ',
              from,
              ' to ',
              to,
              `, ${describeDuration(e.data.expectedDuration)} away.`,
            ],
          ]);
      }
    },
  ],
  'travel.pass': [
    (e, h) => [
      h.c(e.data.characterId),
      ' passes through ',
      h.l(e.data.locationId),
      ' on the way to ',
      h.l(e.data.destinationId),
      '.',
    ],
    (e, h) => [
      h.c(e.data.characterId),
      ' pauses briefly in ',
      h.l(e.data.locationId),
      ', then presses on toward ',
      h.l(e.data.destinationId),
      '.',
    ],
  ],
  'travel.arrive': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const l = h.l(e.data.locationId);
      switch (h.kindOf(e.data.locationId)) {
        case 'town':
          return h.pick<Part[]>([
            [c, ' arrives in ', l, '.'],
            [c, ' walks through the gates of ', l, '.'],
          ]);
        case 'dungeon':
          return h.pick<Part[]>([
            [c, ' reaches the mouth of ', l, '.'],
            [c, ' stands before ', l, ' at last.'],
          ]);
        default:
          return h.pick<Part[]>([
            [c, ' reaches ', l, '.'],
            [c, ' enters ', l, '.'],
          ]);
      }
    },
  ],

  'delve.enter': [
    (e, h) =>
      e.data.companions.length > 0
        ? [
            ...h.group([e.data.characterId, ...e.data.companions]),
            ' descend into ',
            h.l(e.data.locationId),
            ' together.',
          ]
        : [h.c(e.data.characterId), ' enters ', h.l(e.data.locationId), '.'],
    (e, h) => [
      h.c(e.data.characterId),
      ' lights a torch and descends into ',
      h.l(e.data.locationId),
      '.',
    ],
    (e, h) => [h.c(e.data.characterId), ' slips quietly into ', h.l(e.data.locationId), '.'],
  ],
  'delve.quiet': [
    (e, h) => [h.c(e.data.characterId), ' finds nothing but dust and bones in the next chamber.'],
    (e, h) => [h.c(e.data.characterId), ' picks through an empty chamber.'],
    (e, h) => [h.c(e.data.characterId), ' presses deeper into ', h.l(e.data.locationId), '.'],
  ],
  'delve.treasure': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const found = spoils(e.data.gold, e.data.items);
      switch (e.data.lock) {
        case 'picked':
          return [c, ` picks the lock of an old chest and finds ${found}.`];
        case 'forced':
          return [c, ` smashes open a locked chest, spoiling much of what was inside: ${found}.`];
        case 'none':
          return h.pick<Part[]>([
            [c, ` finds ${found} in a hidden alcove.`],
            [c, ` pries open an old chest: ${found}.`],
          ]);
      }
    },
  ],
  'delve.trap': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const trap = TRAP_NAMES[e.data.trap];
      if (e.data.avoided) return [c, ` spots ${article(trap)} ${trap} and steps around it.`];
      const dizzy = e.data.dizzy ? ', and reels, dizzy' : '';
      return [c, ` triggers ${article(trap)} ${trap}, taking ${e.data.damage} damage${dizzy}.`];
    },
  ],
  'delve.avoid': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const foes = creatureGroup(e.data.foes);
      return e.data.success
        ? [c, ` spots ${foes} and slips away unseen.`]
        : [c, ` tries to slip past ${foes}, but is spotted.`];
    },
  ],
  'delve.exit': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const l = h.l(e.data.locationId);
      if (e.data.fled) return [c, ' stumbles out of ', l, ', fleeing for dear life.'];
      const chambers = `${countWord(e.data.rooms)} chamber${e.data.rooms === 1 ? '' : 's'}`;
      const found = [
        e.data.gold > 0 ? `${e.data.gold} gold` : '',
        e.data.items === 1
          ? 'one trophy'
          : e.data.items > 1
            ? `${countWord(e.data.items)} trophies`
            : '',
      ].filter(Boolean);
      if (found.length === 0) return [c, ' leaves ', l, ` empty-handed after ${chambers}.`];
      return [c, ' emerges from ', l, ` after ${chambers}, carrying ${found.join(' and ')}.`];
    },
  ],

  'combat.start': [
    (e, h) => {
      const party = e.data.characterIds;
      const named = party.length === 1 ? h.introduce(party[0]!) : h.group(party);
      // Their hounds, beasts and lent soldiers (0.4.1), after any description already set off.
      const last = named.at(-1);
      const setOff = typeof last === 'string' && last.endsWith(',');
      const us: Part[] =
        e.data.allies && e.data.allies.length > 0
          ? [...named, `${setOff ? ' ' : ', '}${alongside(e.data.allies)}`]
          : named;
      const them = h.foes(e.data.foes);
      const many = party.length > 1;
      switch (e.data.kind) {
        case 'ambush':
          return [...us, many ? ' fight back against ' : ' fights back against ', ...them, '.'];
        case 'hunt':
          return [
            ...us,
            many ? ' corner ' : ' corners ',
            ...them,
            ' in ',
            h.l(e.data.locationId),
            '.',
          ];
        case 'waylay':
          return [
            ...us,
            many ? ' are set upon by ' : ' is set upon by ',
            ...them,
            ' roaming ',
            h.l(e.data.locationId),
            '.',
          ];
        case 'raid':
          return [
            ...them,
            ' fall upon ',
            h.l(e.data.locationId),
            '! ',
            ...us,
            many ? ' stand to defend it.' : ' stands to defend it.',
          ];
        case 'patrol':
          return [
            ...us,
            many ? ' are run to ground by ' : ' is run to ground by ',
            ...them,
            ' in ',
            h.l(e.data.locationId),
            '.',
          ];
        case 'beast':
          return [
            'Under the full moon, ',
            ...them,
            ', turned beast, falls on ',
            ...us,
            ' in ',
            h.l(e.data.locationId),
            '.',
          ];
        case 'delve':
          return h.pick<Part[]>([
            [...us, many ? ' are attacked by ' : ' is attacked by ', ...them, '.'],
            [...us, many ? ' engage ' : ' engages ', ...them, ' in battle.'],
            [...us, many ? ' come face to face with ' : ' comes face to face with ', ...them, '.'],
          ]);
      }
    },
  ],
  'combat.attack': [
    (e, h) => {
      const { attacker, target } = e.data;
      if (!e.data.hit) {
        return h.pick<Part[]>([
          [h.who(attacker), ' swings at ', h.who(target), ' and misses.'],
          [h.who(target), ' evades ', h.who(attacker), '.'],
        ]);
      }
      const absorbed = e.data.absorbed > 0 ? `, ${e.data.absorbed} soaked up by a ward` : '';
      const damage = `${e.data.damage} damage${absorbed}`;
      const status =
        target.kind === 'character' && e.data.targetHp > 0
          ? ` (${Math.ceil(e.data.targetHp)}/${e.data.targetMaxHp})`
          : '';
      if (e.data.critical) {
        return [
          h.who(attacker),
          ' lands a crushing blow on ',
          h.who(target),
          ` for ${damage}${status}.`,
        ];
      }
      return [
        h.who(attacker),
        ` ${attackVerb(h, attacker, e.data.form)} `,
        h.who(target),
        ` for ${damage}${status}.`,
      ];
    },
  ],
  'combat.kill': [
    (e, h) =>
      e.data.spell
        ? [
            h.c(e.data.characterId),
            "'s ",
            spellPart(e.data.spell),
            ` kills ${theCreature(e.data.foe)}.`,
          ]
        : e.data.ally
          ? allyKill(e.data.ally, e.data.foe, h.c(e.data.characterId))
          : [h.c(e.data.characterId), ` slays ${theCreature(e.data.foe)}.`],
    (e, h) =>
      e.data.ally
        ? allyKill(e.data.ally, e.data.foe, h.c(e.data.characterId))
        : [h.c(e.data.characterId), ` cuts down ${theCreature(e.data.foe)}.`],
    (e, h) =>
      e.data.ally
        ? allyKill(e.data.ally, e.data.foe, h.c(e.data.characterId))
        : [`${theCreature(e.data.foe)} falls before `, h.c(e.data.characterId), '.'],
  ],
  'combat.flee': [
    (e, h) => {
      const who = e.data.who;
      if (who.kind === 'character') {
        return e.data.success
          ? [h.who(who), ' breaks away and runs.']
          : [h.who(who), ' tries to flee, but is cut off.'];
      }
      const family = creatureDef(who.ref.species).family;
      if (!e.data.success) return [h.who(who), ' tries to escape, but is cornered.'];
      return [h.who(who), family === 'beast' ? ' flees, whimpering.' : ' flees into the dark.'];
    },
  ],
  'combat.victory': [
    (e, h) => {
      const us = h.group(e.data.characterIds);
      const many = e.data.characterIds.length > 1;
      const them = h.foes(e.data.foes);
      const loot = spoils(e.data.gold, e.data.items);
      // Condition is the leader's; for a party it would mislead.
      const state = many ? '' : `, ${condition(e.data.hp, e.data.maxHp)}`;
      const tail = loot ? `, and ${many ? 'loot' : 'loots'} ${loot}.` : '.';
      return h.pick<Part[]>([
        [...us, many ? ' defeat ' : ' defeats ', ...them, `${state}${tail}`],
        [
          ...us,
          many ? ' stand victorious over ' : ' stands victorious over ',
          ...them,
          `${state}${tail}`,
        ],
      ]);
    },
  ],
  'combat.escape': [
    (e, h) => [h.c(e.data.characterId), ` escapes, ${condition(e.data.hp, e.data.maxHp)}.`],
    (e, h) => [h.c(e.data.characterId), ` gets away, ${condition(e.data.hp, e.data.maxHp)}.`],
  ],

  'character.levelup': [
    (e, h) => [h.c(e.data.characterId), ` reaches level ${e.data.level}.`],
    (e, h) => [h.c(e.data.characterId), ` grows stronger, reaching level ${e.data.level}.`],
  ],
  'character.skill': [
    (e, h) => [
      h.c(e.data.characterId),
      ` is now ${article(e.data.rank)} ${e.data.rank} ${SKILL_PHRASES[e.data.skill]}.`,
    ],
  ],
  'item.equip': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const item = anItem(e.data.item);
      const old = e.data.replaced ? `, setting aside ${anItem(e.data.replaced)}` : '';
      switch (e.data.item.base) {
        case 'padded':
        case 'leather':
        case 'scale':
        case 'chain':
        case 'plate':
          return [c, ` dons ${item}${old}.`];
        case 'ring':
        case 'amulet':
        case 'charm':
          return [c, ` puts on ${item}${old}.`];
        default:
          return [c, ` takes up ${item}${old}.`];
      }
    },
  ],
  'item.legend': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const l = h.l(e.data.locationId);
      if (e.data.previousOwner) {
        return [
          c,
          ` finds ${itemName(e.data.item)} in `,
          l,
          ', where ',
          h.c(e.data.previousOwner),
          ' fell.',
        ];
      }
      return [c, ` finds ${legendTitle(e.data.item)}, in `, l, '.'];
    },
  ],
  'magic.learn': [
    (e, h) => [h.c(e.data.characterId), ' learns to cast ', spellPart(e.data.spell), '.'],
    (e, h) => [h.c(e.data.characterId), ' adds ', spellPart(e.data.spell), ' to their spells.'],
  ],
  'magic.backlash': [
    (e, h) => backlash(h.c(e.data.characterId), spellPart(e.data.spell), e.data.paid.health),
  ],
  'magic.kill': [
    (e, h) => [
      h.c(e.data.characterId),
      "'s ",
      spellPart(e.data.spell),
      ` fells ${theCreature(e.data.foe)}.`,
    ],
    (e, h) => [
      capitalize(theCreature(e.data.foe)),
      ' falls to ',
      h.c(e.data.characterId),
      "'s ",
      spellPart(e.data.spell),
      '.',
    ],
  ],
  'magic.cast': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const spell = spellPart(e.data.spell);
      const target: Part = e.data.target ? h.who(e.data.target) : 'the foe';
      const { outcome, amount, paid, on } = e.data;
      if (outcome === 'failure') return [c, "'s ", spell, ' fizzles out.'];
      // Before 0.3.2 a backlash was a cast with this outcome.
      if (outcome === 'backlash') return backlash(c, spell, paid.health);
      const weak = outcome === 'partial';
      // On one of their side (0.5.0): named; on themselves, not.
      const ally: Part[] = e.data.target ? [' on ', h.who(e.data.target)] : [];
      // The name as it reads with an article: "an Ember Bolt", "a Ward of Ash".
      const a = (word: 'a' | 'an'): Part[] => [`${word} `, spell];
      switch (e.data.spell) {
        case 'ember-bolt':
          return weak
            ? [c, "'s ", spell, ' sputters, singeing ', target, ` for ${amount} damage.`]
            : [c, ' hurls ', ...a('an'), ' at ', target, ` for ${amount} damage.`];
        case 'mend-flesh':
          return e.data.target
            ? [c, ' casts ', spell, ' on ', h.who(e.data.target), `, healing ${amount}.`]
            : [c, ' casts ', spell, ` and heals ${amount}.`];
        case 'quickening':
          if (e.data.target) return [c, ' casts ', spell, ...ally, weak ? ', weakly.' : '.'];
          return weak
            ? [c, ' casts ', spell, ', and moves a little faster.']
            : [c, ' casts ', spell, ' and moves like the wind.'];
        case 'ward-of-ash':
          return [
            c,
            ' raises ',
            ...a('a'),
            ...ally,
            `${weak ? ', thin and flickering' : ''} (${amount}).`,
          ];
        case 'foxfire':
          return weak
            ? [c, ' calls up a few wisps of ', spell, ' against ', target, ` for ${amount} damage.`]
            : [c, ' sends ', spell, ' streaming at ', target, ` for ${amount} damage.`];
        case 'thunder-rune':
          return weak
            ? [c, ' carves ', ...a('a'), ' that only rumbles, jolting ', target, ` for ${amount}.`]
            : [
                c,
                ' carves ',
                ...a('a'),
                ', and lightning strikes ',
                target,
                ` for ${amount} damage.`,
              ];
        case 'ofuda-ward':
          return [
            c,
            ' presses ',
            ...a('an'),
            ' to ',
            ...(e.data.target ? [h.who(e.data.target), "'s"] : ['their']),
            ` armor${weak ? ', its ink smudged' : ''} (${amount}).`,
          ];
        case 'rune-of-warding':
          return [
            c,
            ' carves ',
            ...a('a'),
            ...(e.data.target ? [' for ', h.who(e.data.target)] : []),
            `${weak ? ', crooked and faint' : ''} (${amount}).`,
          ];
      }
      // Any other spell, by what it does and on whom (0.5.0).
      const whom: Part[] =
        on === 'party' ? [' over their companions'] : on === 'foes' ? [' at their foes'] : ally;
      const each = on ? ' each' : '';
      switch (spellDef(e.data.spell).effect.kind) {
        case 'damage':
          return on === 'foes'
            ? [c, ' casts ', spell, ` at their foes, ${amount} damage to each it can hurt.`]
            : [c, ' casts ', spell, ' at ', target, ` for ${amount} damage.`];
        case 'heal':
          return whom.length > 0
            ? [c, ' casts ', spell, ...whom, `, healing ${amount}${each}.`]
            : [c, ' casts ', spell, ` and heals ${amount}.`];
        case 'ward':
          return [c, ' casts ', spell, ...whom, `${weak ? ', weakly' : ''} (${amount}${each}).`];
        case 'stamina':
          return [c, ' casts ', spell, ...whom, `, easing weariness (${amount}${each}).`];
        case 'debuff':
          return [
            c,
            ' casts ',
            spell,
            ...(on === 'foes' ? [' at their foes'] : [' on ', target]),
            weak ? ', and it barely takes.' : '.',
          ];
        default:
          return [c, ' casts ', spell, ...whom, weak ? ', weakly.' : '.'];
      }
    },
  ],
  'magic.backfire': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const spell = spellPart(e.data.spell);
      const { amount, on } = e.data;
      const whom: Part[] =
        on === 'party'
          ? ['their companions']
          : e.data.target && e.data.target.kind === 'character'
            ? [h.who(e.data.target)]
            : ['them'];
      switch (spellDef(e.data.spell).effect.kind) {
        case 'damage':
          return [c, "'s ", spell, ` turns back on them, for ${amount} damage.`];
        case 'heal':
          return [c, "'s ", spell, ' goes wrong, opening wounds on ', ...whom, ` (${amount}).`];
        case 'ward':
          return [c, "'s ", spell, ' goes astray, and settles on a foe instead.'];
        case 'debuff':
          return [
            c,
            "'s ",
            spell,
            ' rebounds on ',
            on === 'foes' ? 'their companions' : 'them',
            '.',
          ];
        case 'stamina':
          return [c, "'s ", spell, ' draws the breath out of ', ...whom, '.'];
        default:
          return [c, "'s ", spell, ' sours, and weighs ', ...whom, ' down instead.'];
      }
    },
  ],
  'magic.interrupt': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const spell = spellPart(e.data.spell);
      return e.data.by
        ? [h.who(e.data.by), ' breaks ', c, "'s ", spell, ' with a blow.']
        : [c, ' loses the thread of ', spell, ' under a blow.'];
    },
  ],
  'social.meet': [
    (e, h) =>
      e.data.understood
        ? h.pick<Part[]>([
            [
              h.c(e.data.characterId),
              ' shares a table with ',
              h.c(e.data.otherId),
              ' in ',
              h.l(e.data.locationId),
              '.',
            ],
            [h.c(e.data.characterId), ' strikes up a conversation with ', h.c(e.data.otherId), '.'],
          ])
        : [
            h.c(e.data.characterId),
            ' and ',
            h.c(e.data.otherId),
            ' share a table in ',
            h.l(e.data.locationId),
            ", though neither speaks the other's tongue.",
          ],
  ],
  'social.friend': [
    (e, h) => [h.c(e.data.characterId), ' and ', h.c(e.data.otherId), ' have become friends.'],
    (e, h) => [h.c(e.data.characterId), ' and ', h.c(e.data.otherId), ' are fast friends now.'],
  ],
  'social.rival': [
    (e, h) => [h.c(e.data.characterId), ' has come to despise ', h.c(e.data.otherId), '.'],
    (e, h) => [h.c(e.data.characterId), ' now counts ', h.c(e.data.otherId), ' an enemy.'],
  ],
  'social.quarrel': [
    (e, h) => [
      h.c(e.data.characterId),
      ' and ',
      h.c(e.data.otherId),
      ' quarrel bitterly in ',
      h.l(e.data.locationId),
      '.',
    ],
    (e, h) => [
      h.c(e.data.characterId),
      ' and ',
      h.c(e.data.otherId),
      ' come to blows over a game of dice.',
    ],
  ],
  'social.mourn': [
    (e, h) => [h.c(e.data.characterId), ' mourns ', h.c(e.data.deceasedId), '.'],
    (e, h) => [h.c(e.data.characterId), ' drinks to the memory of ', h.c(e.data.deceasedId), '.'],
  ],
  'social.rumor': [
    (e, h) =>
      e.data.warning
        ? [
            h.c(e.data.otherId),
            ' warns ',
            h.c(e.data.characterId),
            ' to beware ',
            h.l(e.data.aboutId),
            '.',
          ]
        : [
            h.c(e.data.otherId),
            ' tells ',
            h.c(e.data.characterId),
            ' about ',
            h.l(e.data.aboutId),
            '.',
          ],
  ],
  'character.language': [
    (e, h) =>
      e.data.level === 'fluent'
        ? [h.c(e.data.characterId), ` now speaks ${LANGUAGES[e.data.language].name} fluently.`]
        : [h.c(e.data.characterId), ` can now get by in ${LANGUAGES[e.data.language].name}.`],
  ],
  'party.form': [
    (e, h) => [...h.group(e.data.memberIds), ' band together as an adventuring party.'],
    (e, h) => [...h.group(e.data.memberIds), ' agree to adventure together.'],
  ],
  'party.join': [(e, h) => [h.c(e.data.characterId), ' joins ', h.c(e.data.leaderId), "'s party."]],
  'party.leave': [
    (e, h) =>
      e.data.reason === 'outlaw'
        ? [
            h.c(e.data.characterId),
            ' abandons ',
            h.c(e.data.leaderId),
            "'s party for a life of crime.",
          ]
        : e.data.reason === 'retire'
          ? [h.c(e.data.characterId), ' leaves ', h.c(e.data.leaderId), "'s party to settle down."]
          : e.data.reason === 'captured'
            ? [h.c(e.data.characterId), ' is taken, lost to ', h.c(e.data.leaderId), "'s gang."]
            : [h.c(e.data.characterId), ' leaves ', h.c(e.data.leaderId), "'s party in disgust."],
  ],
  'party.disband': [
    (e, h) => {
      switch (e.data.reason) {
        case 'death':
          return [h.c(e.data.characterId), "'s party breaks up after the loss of a companion."];
        case 'quarrel':
          return [h.c(e.data.characterId), "'s party falls apart in bitterness."];
        case 'outlaw':
          return [h.c(e.data.characterId), "'s party breaks up."];
        case 'retire':
          return [h.c(e.data.characterId), "'s companions go their separate ways."];
        case 'captured':
          return [h.c(e.data.characterId), "'s gang scatters."];
      }
    },
  ],
  'party.share': [
    (e, h) =>
      e.data.fair
        ? [h.c(e.data.characterId), ` shares out ${e.data.gold} gold fairly among the party.`]
        : [
            h.c(e.data.characterId),
            ` keeps the lion's share of ${e.data.gold} gold, and the party grumbles.`,
          ],
  ],
  'outlaw.turn': [
    (e, h) => [h.c(e.data.characterId), TURNED[e.data.reason ?? 'want'][0]],
    (e, h) => [h.c(e.data.characterId), TURNED[e.data.reason ?? 'want'][1]],
  ],
  'outlaw.ambush': [
    (e, h) => {
      const outlaws = h.group(e.data.outlawIds);
      const victims = h.group(e.data.victimIds);
      const many = e.data.outlawIds.length > 1;
      const lead = [
        ...outlaws,
        many ? ' waylay ' : ' waylays ',
        ...victims,
        ' in ',
        h.l(e.data.locationId),
      ];
      switch (e.data.parley) {
        case 'surrendered':
          return [...lead, ' and demand their gold.'];
        case 'refused':
          return [...lead, ', but they refuse to pay.'];
        case 'misunderstood':
          return [...lead, ', but neither side understands the other.'];
        case 'attacked':
          return [...lead, ' and fall on them without a word.'];
      }
    },
  ],
  'crime.robbery': [
    (e, h) => [
      h.c(e.data.characterId),
      ' robs ',
      h.c(e.data.victimId),
      e.data.goods && Object.keys(e.data.goods).length > 0
        ? ` of ${e.data.gold} gold and ${goodsList(e.data.goods)}.`
        : ` of ${e.data.gold} gold.`,
      e.data.known === false ? ' Nobody will be able to say who it was.' : '',
    ],
  ],
  'crime.commit': [(e, h) => describeCrime(e, h)],
  'crime.fence': [
    (e, h) => [
      h.c(e.data.characterId),
      ` sells ${goodsList(e.data.goods)}, stolen, to a fence in `,
      h.l(e.data.locationId),
      ` for ${e.data.gold} gold.`,
    ],
  ],
  'outlaw.notorious': [
    (e, h) => {
      const who = h.c(e.data.characterId);
      const town = h.place(e.data.locationId);
      switch (e.data.standing) {
        case 'suspected':
          return [
            'Word of ',
            who,
            '’s misdeeds reaches ',
            town,
            ', where folk now eye them warily.',
          ];
        case 'unwelcome':
          return [town, ' shuts its doors to ', who, ': word of their crimes has got about.'];
        default:
          return e.data.driven
            ? ['Word of ', who, '’s bloody deeds reaches ', town, ', and the guards put them out.']
            : [town, ' bars ', who, ' from its gates: word of their bloody deeds has reached it.'];
      }
    },
  ],
  'outlaw.barred': [
    (e, h) => [
      'The guards of ',
      h.place(e.data.locationId),
      ' turn ',
      h.c(e.data.characterId),
      ' away at the gate.',
    ],
  ],
  'bounty.post': [
    (e, h) => [
      h.place(e.data.locationId),
      ` posts a bounty of ${e.data.amount} gold on `,
      h.c(e.data.characterId),
      '.',
    ],
  ],
  'bounty.claim': [
    (e, h) => {
      const shared = (e.data.shares?.length ?? 0) > 1 ? ', shared with their party' : '';
      if (e.data.alive) {
        return [
          h.c(e.data.characterId),
          ' hands ',
          h.c(e.data.outlawId),
          ' over to the watch of ',
          h.place(e.data.locationId),
          ` alive, for ${e.data.amount} gold${shared}.`,
        ];
      }
      if (!e.data.shares) {
        return [
          h.c(e.data.characterId),
          ` claims the ${e.data.amount}-gold bounty on `,
          h.c(e.data.outlawId),
          '.',
        ];
      }
      return [
        h.c(e.data.characterId),
        ' brings the head of ',
        h.c(e.data.outlawId),
        ' to ',
        h.place(e.data.locationId),
        ` and claims the ${e.data.amount}-gold bounty${shared}.`,
      ];
    },
  ],
  'bounty.head': [
    (e, h) => [
      h.c(e.data.characterId),
      ' takes the head of ',
      h.c(e.data.outlawId),
      ', to claim the bounty on it.',
    ],
  ],
  'bounty.lost': [
    (e, h) => ['The head of ', h.c(e.data.outlawId), ' is lost, and the bounty with it.'],
  ],
  'capture.attempt': [
    (e, h) => {
      const hunter = h.c(e.data.characterId);
      const outlaw = h.c(e.data.outlawId);
      const here = h.l(e.data.locationId);
      if (e.data.how === 'trap') {
        return e.data.success
          ? [hunter, ' springs a trap on ', outlaw, ' in ', here, ' and takes them alive.']
          : [outlaw, ' spots the trap ', hunter, ' laid in ', here, ' and slips away.'];
      }
      if (e.data.success) {
        return [hunter, ' wrestles the wounded ', outlaw, ' to the ground and binds them.'];
      }
      if (e.data.killed) return [hunter, ' closes to take ', outlaw, ' alive, and is cut down.'];
      return [
        hunter,
        ' tries to take ',
        outlaw,
        ' alive, but is beaten off',
        e.data.hurt ? ', wounded.' : '.',
      ];
    },
  ],
  'capture.escape': [
    (e, h) => [
      h.c(e.data.characterId),
      ' gets away from ',
      h.c(e.data.captorId),
      ' in ',
      h.l(e.data.locationId),
      ', with nothing but the clothes on their back.',
    ],
  ],
  'outlaw.sentenced': [
    (e, h) =>
      e.data.sentence === 'death'
        ? [
            h.c(e.data.characterId),
            ' is tried in ',
            h.place(e.data.locationId),
            ` and sentenced to death for murder, to be ${EXECUTED[e.data.method ?? 'hanging']} ${describeDuration(e.data.until - e.t)} hence.`,
          ]
        : [
            h.c(e.data.characterId),
            ' is tried in ',
            h.place(e.data.locationId),
            e.data.charges && chargesPhrase(e.data.charges)
              ? ` for ${chargesPhrase(e.data.charges)}`
              : '',
            ` and sentenced to ${prisonTerm(e.data.until - e.t)} in prison.`,
          ],
  ],
  'crime.conceal': [
    (e, h) => [
      h.c(e.data.characterId),
      ' hides the body of ',
      h.c(e.data.victimId),
      ' in ',
      h.l(e.data.locationId),
      ', where no one will find it.',
    ],
  ],
  'crime.pinned': [
    (e, h) =>
      e.data.victimId
        ? [
            'Word reaches ',
            h.place(e.data.locationId),
            ' at last: it was ',
            h.c(e.data.characterId),
            ' who killed ',
            h.c(e.data.victimId),
            '.',
          ]
        : [
            'Word reaches ',
            h.place(e.data.locationId),
            ' of who was behind an old crime: ',
            h.c(e.data.characterId),
            '.',
          ],
  ],
  'outlaw.held': [
    (e, h) => [
      h.c(e.data.characterId),
      ' is locked up in the jail of ',
      h.place(e.data.locationId),
      ` to await trial, ${describeDuration(e.data.trialAt - e.t)} hence.`,
    ],
  ],
  'outlaw.freed': [
    (e, h) => [
      h.c(e.data.characterId),
      ' walks free from the jail of ',
      h.place(e.data.locationId),
      ', their time served.',
    ],
  ],
  'outlaw.reform': [
    (e, h) =>
      e.data.paid !== undefined && e.data.paid > 0
        ? [
            h.c(e.data.characterId),
            ` pays back what they took, ${e.data.paid} gold with interest and fines, and gives up the outlaw life.`,
          ]
        : e.data.paid === 0
          ? [h.c(e.data.characterId), ' gives up the outlaw life.']
          : [h.c(e.data.characterId), ' pays restitution and gives up the outlaw life.'],
  ],
  'trade.sell': [
    (e, h) => [
      h.c(e.data.characterId),
      ` sells ${lootList(e.data.items)} in `,
      h.l(e.data.locationId),
      ` for ${e.data.gold} gold.`,
    ],
  ],
  'trade.shop': [
    (e, h) => {
      const bought = [
        ...(e.data.potions > 0
          ? [
              e.data.potions === 1
                ? 'a healing draught'
                : `${countWord(e.data.potions)} healing draughts`,
            ]
          : []),
        ...(e.data.draughts?.vigor ? ['a tonic of vigor'] : []),
        ...(e.data.draughts?.calm ? ['a calming draught'] : []),
        ...(e.data.item ? [anItem(e.data.item)] : []),
      ];
      return [
        h.c(e.data.characterId),
        ` buys ${listOf(bought)} in `,
        h.l(e.data.locationId),
        ` for ${e.data.gold} gold.`,
      ];
    },
  ],
  'trade.load': [
    (e, h) => [
      h.c(e.data.characterId),
      ` loads ${goodsList(e.data.goods)} in `,
      h.l(e.data.locationId),
      ` for ${e.data.gold} gold, bound for `,
      h.l(e.data.destinationId),
      '.',
    ],
    (e, h) => [
      h.c(e.data.characterId),
      ` buys up ${goodsList(e.data.goods)} in `,
      h.l(e.data.locationId),
      ' to sell in ',
      h.l(e.data.destinationId),
      ` (${e.data.gold} gold).`,
    ],
  ],
  'trade.unload': [
    (e, h) => [
      h.c(e.data.characterId),
      ` sells ${goodsList(e.data.goods)} in `,
      h.l(e.data.locationId),
      ` for ${e.data.gold} gold`,
      e.data.profit === null
        ? '.'
        : e.data.profit >= 0
          ? `, a profit of ${e.data.profit}.`
          : `, at a loss of ${-e.data.profit}.`,
    ],
  ],
  'item.potion': [
    (e, h) => [h.c(e.data.characterId), ' gulps down a healing draught.'],
    (e, h) => [h.c(e.data.characterId), ' drinks a healing draught mid-fight.'],
  ],
  'character.elder': [
    (e, h) => [
      h.c(e.data.characterId),
      `'s hair is grey now; at ${e.data.age}, the years begin to tell.`,
    ],
    (e, h) => [
      h.c(e.data.characterId),
      ` turns ${e.data.age}, and is slower to rise in the mornings.`,
    ],
  ],
  'character.retire': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      const town = h.l(e.data.locationId);
      const why = RETIRE_REASONS[e.data.reason];
      if (e.data.merchant)
        return [c, ` hangs up their sword ${why} and takes up the merchant's trade in `, town, '.'];
      return [
        c,
        ` hangs up their sword ${why} and settles in `,
        town,
        e.data.occupation ? ` as ${OCCUPATION_NAMES[e.data.occupation]}.` : '.',
      ];
    },
  ],
  'social.love': [
    (e, h) => [
      h.c(e.data.characterId),
      ' and ',
      h.c(e.data.otherId),
      ' fall in love in ',
      h.l(e.data.locationId),
      '.',
    ],
    (e, h) => [
      h.c(e.data.characterId),
      ' and ',
      h.c(e.data.otherId),
      ' become lovers in ',
      h.l(e.data.locationId),
      '.',
    ],
  ],
  'family.expecting': [
    (e, h) => [
      h.c(e.data.characterId),
      ' and ',
      h.c(e.data.otherId),
      ` are expecting a child, due ${describeDuration(e.data.dueAt - e.t)} hence.`,
    ],
  ],
  'family.marry': [
    (e, h) => [
      h.c(e.data.characterId),
      ' and ',
      h.c(e.data.otherId),
      ' are married in ',
      h.l(e.data.locationId),
      '.',
    ],
    (e, h) => [
      h.c(e.data.characterId),
      ' weds ',
      h.c(e.data.otherId),
      ' in ',
      h.l(e.data.locationId),
      '.',
    ],
  ],
  'family.birth': [
    (e, h) => {
      const born = blessedBorn(e.data.blessing, e.data.gifted);
      return [
        h.c(e.data.characterId),
        ' is born in ',
        h.l(e.data.locationId),
        ' to ',
        ...h.group(e.data.parentIds),
        ...(born ? [', ', born] : []),
        '.',
      ];
    },
  ],
  'family.comeOfAge': [
    (e, h) => {
      const c = h.c(e.data.characterId);
      if (e.data.calling === 'adventurer') {
        const weapon = h.weaponOf(e.data.characterId);
        return [
          c,
          ' comes of age in ',
          h.l(e.data.locationId),
          weapon ? ` and takes up the ${itemBase(weapon).name}.` : ' and sets out to adventure.',
        ];
      }
      return [
        c,
        ' comes of age in ',
        h.l(e.data.locationId),
        e.data.occupation ? ` and goes to work as ${OCCUPATION_NAMES[e.data.occupation]}.` : '.',
      ];
    },
  ],
  'family.inherit': [
    (e, h) => {
      const gifts = [
        ...(e.data.gold > 0 ? [`${e.data.gold} gold`] : []),
        ...e.data.items.map((item) => anItem(item)),
      ];
      return [h.c(e.data.characterId), ` inherits ${listOf(gifts)} from `, h.c(e.data.fromId), '.'];
    },
  ],
  'legend.hero': [
    (e, h) => ['The bards begin to sing of ', h.c(e.data.characterId), '.'],
    (e, h) => ['The deeds of ', h.c(e.data.characterId), ' pass into legend.'],
  ],
  'social.tale': [
    (e, h) => [
      h.c(e.data.characterId),
      ' tells ',
      h.c(e.data.otherId),
      ' of the deeds of ',
      h.c(e.data.heroId),
      '.',
    ],
    (e, h) => [
      h.c(e.data.characterId),
      ' and ',
      h.c(e.data.otherId),
      ' drink to the memory of ',
      h.c(e.data.heroId),
      '.',
    ],
  ],
  'character.avenger': [
    (e, h) => [
      h.c(e.data.characterId),
      ' takes up the sword in ',
      h.l(e.data.locationId),
      ' to avenge ',
      h.c(e.data.forId),
      ' on ',
      h.c(e.data.againstId),
      '.',
    ],
  ],
  'weather.turn': [
    (e) => {
      const region = e.data.region;
      switch (e.data.weather) {
        case 'snow':
          return ['Snow falls across ', region, '; the roads grow slow and cold.'];
        case 'storm':
          return ['Storms lash ', region, '.'];
        case 'heat':
          return ['A scorching heat settles over ', region, '.'];
        case 'rain':
          return ['Rain sweeps over ', region, '.'];
        case 'fair':
          return ['The skies clear over ', region, '.'];
      }
    },
  ],
  'creature.migrate': [
    (e, h) => {
      const band = herd(e.data.creature, e.data.count);
      return e.data.roaming
        ? [
            capitalize(band),
            ' spill out of ',
            h.l(e.data.locationId),
            ' and roam ',
            h.l(e.data.toId),
            '.',
          ]
        : [
            capitalize(band),
            ' leave the crowded ',
            h.l(e.data.locationId),
            ' for ',
            h.l(e.data.toId),
            '.',
          ];
    },
  ],
  'raid.sack': [
    (e, h) => {
      const toll = e.data.lost > 0 ? `; ${e.data.lost} of its folk are lost` : '';
      const raiders =
        e.data.creature && e.data.count > 0 ? herd(e.data.creature, e.data.count) : 'raiders';
      if (e.data.count === 0 && e.data.leaderId) {
        return [
          h.c(e.data.leaderId),
          ' falls on ',
          h.l(e.data.locationId),
          ` alone and plunders its stores${toll}.`,
        ];
      }
      const led: Part[] = e.data.leaderId ? [', led by ', h.c(e.data.leaderId), ','] : [];
      return [
        capitalize(raiders),
        ...led,
        e.data.count === 1 ? ' overruns ' : ' overrun ',
        h.l(e.data.locationId),
        e.data.count === 1 ? ` and plunders its stores${toll}.` : ` and plunder its stores${toll}.`,
      ];
    },
  ],
  'raid.repelled': [
    (e, h) => {
      const many = e.data.characterIds.length > 1;
      return [
        ...h.group(e.data.characterIds),
        many ? ' drive the raiders from ' : ' drives the raiders from ',
        h.l(e.data.locationId),
        ...(e.data.leaderId ? [' and send ', h.c(e.data.leaderId), ' back to its lair'] : []),
        '.',
      ];
    },
  ],
  'patrol.clear': [
    (e, h) => [
      'Soldiers from ',
      h.l(e.data.fortressId),
      ' cut down ',
      herd(e.data.creature, e.data.count),
      ' roaming ',
      h.l(e.data.locationId),
      '.',
    ],
  ],
  'lord.seat': [
    (e, h) => {
      const who = h.c(e.data.characterId);
      const where = h.l(e.data.locationId);
      switch (e.data.how) {
        case 'founded':
          return [who, ' holds ', where, ' and the lands around it.'];
        case 'inherited':
          return [who, ' inherits the seat of ', where, '.'];
        case 'claimed':
          return [who, ' lays down the sword and takes up the lordship of ', where, '.'];
        case 'appointed':
          return [who, ' is raised to the empty seat of ', where, '.'];
      }
    },
  ],
  'dread.rise': [
    (e, h) => [
      h.c(e.data.characterId),
      ', ',
      h.aSpecies(e.data.characterId),
      ', makes its lair in ',
      h.l(e.data.locationId),
      '.',
    ],
    (e, h) => [
      'Something stirs in the deeps of ',
      h.l(e.data.locationId),
      ': ',
      h.c(e.data.characterId),
      ', ',
      h.aSpecies(e.data.characterId),
      ', has come.',
    ],
  ],
  'dread.fall': [
    (e, h) => [
      ...h.group(e.data.slayerIds),
      e.data.slayerIds.length > 1 ? ' destroy ' : ' destroys ',
      h.c(e.data.characterId),
      ' in ',
      h.l(e.data.locationId),
      e.data.slain > 0 ? `, ending a terror that claimed ${countWord(e.data.slain)} lives.` : '.',
    ],
  ],
  'myth.born': [
    (e, h) => {
      const deaths = countWord(e.data.deaths);
      if (e.data.characterId) {
        return [
          h.c(e.data.characterId),
          ` has claimed ${deaths} lives; around `,
          h.l(e.data.locationId),
          ', folk now tell of it in hushed voices.',
        ];
      }
      return [
        'Folk begin to tell of ',
        ...h.myth(e.data.locationId, e.data.creature, null),
        `, which has taken ${deaths} lives.`,
      ];
    },
  ],
  'myth.end': [
    (e, h) => [
      'With ',
      h.c(e.data.characterId),
      ' destroyed, the tales told of ',
      h.l(e.data.locationId),
      ' have their ending.',
    ],
  ],
  'social.myth': [
    (e, h) => [
      h.c(e.data.characterId),
      ' tells ',
      h.c(e.data.otherId),
      ' the tale of ',
      ...h.myth(e.data.placeId, e.data.creature, e.data.subjectId),
      '.',
    ],
  ],
  'market.shock': [
    (e, h) => {
      const town = h.l(e.data.locationId);
      switch (e.data.shock) {
        case 'failed-harvest':
          return ['The harvest fails around ', town, '; bread will be dear.'];
        case 'mine-collapse':
          return ['A gallery collapses in the mines of ', town, '.'];
        case 'rich-vein':
          return ['Miners in ', town, ' strike a rich vein of iron.'];
        case 'blight':
          return ['A blight withers the herb gardens of ', town, '.'];
        case 'blockade':
          return [
            'A pack of wargs holds the road between ',
            town,
            ' and ',
            e.data.otherId ? h.l(e.data.otherId) : 'the wilds',
            '.',
          ];
      }
    },
  ],
  'market.recover': [
    (e, h) => {
      const town = h.l(e.data.locationId);
      switch (e.data.shock) {
        case 'failed-harvest':
          return ['The granaries of ', town, ' fill again.'];
        case 'mine-collapse':
          return ['The mines of ', town, ' are dug out and working again.'];
        case 'rich-vein':
          return ['The rich vein in the mines of ', town, ' runs out.'];
        case 'blight':
          return ['The herb gardens of ', town, ' recover from the blight.'];
        case 'blockade':
          return [
            'The road between ',
            town,
            ' and ',
            e.data.otherId ? h.l(e.data.otherId) : 'the wilds',
            ' is clear again.',
          ];
      }
    },
  ],
};

export function describeEvent(event: SimEvent, names: NameResolver): Segment[] {
  const helpers: Helpers = {
    c(id) {
      const character = names.character(id);
      return { text: character?.name ?? 'Someone', ref: { kind: 'character', id } };
    },
    l(id) {
      const location = names.location(id);
      if (!location) return { text: 'somewhere', ref: { kind: 'location', id } };
      const text = location.article ? `${location.article} ${location.name}` : location.name;
      return { text, ref: { kind: 'location', id } };
    },
    who(combatant) {
      return combatant.kind === 'character' ? helpers.c(combatant.id) : theCreature(combatant.ref);
    },
    group(ids) {
      return joinParts(ids.map((id) => [helpers.c(id)]));
    },
    foes(foes) {
      const people = foes.flatMap((f) =>
        f.kind === 'character' ? [[helpers.c(f.id)] as Part[]] : [],
      );
      const creatures = foes.flatMap((f) => (f.kind === 'creature' ? [f.ref] : []));
      return joinParts([...people, ...(creatures.length > 0 ? [[creatureGroup(creatures)]] : [])]);
    },
    place(id) {
      return helpers.l(id);
    },
    kindOf(id) {
      return names.location(id)?.kind;
    },
    aSpecies(id) {
      const who = names.character(id);
      const name = who ? peopleName(who.species, who.culture).singular : 'traveler';
      return `${article(name)} ${name}`;
    },
    introduce(id) {
      const who = names.character(id);
      const title = roleTitle(who?.culture, who?.role);
      if (!who || !title) return [helpers.c(id)];
      const weapon = itemBase(who.weapon).name;
      const people = peopleName(who.species, who.culture).singular;
      // Humans go without saying in their own lands; other peoples don't.
      const kind = who.species === 'human' ? title : `${people} ${title}`;
      return [helpers.c(id), `, ${article(kind)} ${kind} with ${article(weapon)} ${weapon},`];
    },
    deityOf(id) {
      const culture = names.location(id)?.culture;
      const gods = culture ? packOf(culture)?.deities : undefined;
      return gods && gods.length > 0 ? helpers.pick(gods).name : null;
    },
    myth(place, creature, subject) {
      if (subject) return [helpers.c(subject), ' of ', helpers.l(place)];
      return [`the ${creature ? creatureDef(creature).name : 'terror'} of `, helpers.l(place)];
    },
    weaponOf(id) {
      return names.character(id)?.weapon;
    },
    pick(options) {
      return options[event.id % options.length]!;
    },
  };

  const phrasings = PHRASINGS[event.type] as Phrasings<typeof event.type>;
  const phrasing = helpers.pick(phrasings);
  const segments = phrasing(event as never, helpers).map((part) =>
    typeof part === 'string' ? { text: part } : part,
  );
  // Decisions explain themselves: "… toward Brindlemoor (restless; hungry for glory)."
  const why = 'why' in event.data ? describeWhy(event.data.why, names) : '';
  const last = segments.at(-1);
  if (why && last && last.text.endsWith('.') && !('ref' in last)) {
    segments.splice(
      -1,
      1,
      { text: last.text.slice(0, -1) },
      { text: ` ${why}`, aside: true },
      { text: '.' },
    );
  }
  // Sentences may open with "the skeleton"; capitalize whatever comes first.
  const [first, ...rest] = segments;
  return first ? [{ ...first, text: capitalize(first.text) }, ...rest] : [];
}

/** Joins phrases as "a, b and c". */
function joinParts(parts: readonly (readonly Part[])[]): Part[] {
  return parts.flatMap((part, i) => [
    ...(i === 0 ? [] : i === parts.length - 1 ? [' and '] : [', ']),
    ...part,
  ]);
}

export function toPlainText(segments: readonly Segment[]): string {
  return segments.map((s) => s.text).join('');
}
