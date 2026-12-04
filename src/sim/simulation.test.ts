import { describe, expect, it } from 'vitest';

import { StreamHash } from './core/hash';
import { createRng } from './core/rng';
import { DAY, HOUR, MINUTE, SEASON, timeOfDay, toCalendar } from './core/time';
import { merchantsFor, WORLD_START } from './gen/world';
import type { CharacterId, LocationId, SimEvent } from './model';
import { createSimulation, type Simulation } from './simulation';
import { carriedGear } from './systems/items';
import { xpForLevel } from './systems/progress';
import { itemBase } from '../content';

interface Run {
  readonly sim: Simulation;
  readonly events: SimEvent[];
  readonly hash: string;
}

function run(
  seed: string | number,
  days: number,
  drive?: (sim: Simulation, end: number) => void,
): Run {
  const events: SimEvent[] = [];
  const hash = new StreamHash();
  const sim = createSimulation({
    seed,
    onEvent(event) {
      events.push(event);
      hash.update(JSON.stringify(event));
    },
  });
  const end = WORLD_START + days * DAY;
  if (drive) drive(sim, end);
  else sim.advance(end);
  expect(sim.world.time).toBe(end);
  return { sim, events, hash: hash.digest() };
}

describe('determinism', () => {
  it('replays the same history from the same seed', () => {
    expect(run(42, 30).hash).toBe(run(42, 30).hash);
  });

  it('produces different histories from different seeds', () => {
    expect(run(42, 30).hash).not.toBe(run(43, 30).hash);
  });

  it('is the same whether run in one go or in tiny steps (the golden rule)', () => {
    const reference = run('golden', 7).hash;

    const secondBySecond = run('golden', 7, (sim, end) => {
      // The first hours at real-time pace, then minutes, then hours.
      while (sim.world.time < WORLD_START + 2 * HOUR) sim.advance(sim.world.time + 1);
      while (sim.world.time < WORLD_START + DAY) sim.advance(sim.world.time + MINUTE);
      while (sim.world.time < end) sim.advance(Math.min(end, sim.world.time + HOUR));
    });

    const oneJobAtATime = run('golden', 7, (sim, end) => {
      while (!sim.advance(end, { maxJobs: 1 }).reachedTarget);
    });

    const chunkRng = createRng('chunks');
    const randomChunks = run('golden', 7, (sim, end) => {
      while (sim.world.time < end) {
        const step = chunkRng.pick([1, 60, 3600, DAY, 7 * DAY]);
        sim.advance(Math.min(end, sim.world.time + step), { maxJobs: chunkRng.int(1, 50) });
      }
    });

    expect(secondBySecond.hash).toBe(reference);
    expect(oneJobAtATime.hash).toBe(reference);
    expect(randomChunks.hash).toBe(reference);
  });
});

describe('advance', () => {
  it('refuses to go back in time', () => {
    const sim = createSimulation({ seed: 1 });
    sim.advance(WORLD_START + HOUR);
    expect(() => sim.advance(WORLD_START)).toThrow(RangeError);
  });

  it('stops early when the job budget runs out, at the last job run', () => {
    const sim = createSimulation({ seed: 1 });
    const result = sim.advance(WORLD_START + DAY, { maxJobs: 3 });
    expect(result).toEqual({ jobsRun: 3, reachedTarget: false });
    expect(sim.world.time).toBeLessThan(WORLD_START + DAY);
  });
});

describe('a simulated season', () => {
  const { sim, events } = run(7, 100);

  it('numbers events sequentially and never goes back in time', () => {
    events.forEach((e, i) => {
      expect(e.id).toBe(i + 1);
      if (i > 0) expect(e.t).toBeGreaterThanOrEqual(events[i - 1]!.t);
    });
  });

  it('opens with the world and its characters', () => {
    expect(events[0]?.type).toBe('world.created');
    const founders = events.filter((e) => e.type === 'character.introduced' && !e.data.newcomer);
    const calling = (e: (typeof founders)[number]) =>
      e.type === 'character.introduced'
        ? sim.world.characters.get(e.data.characterId)!.calling
        : null;
    // Founding adventurers may have retired to the townsfolk since.
    expect(
      founders.filter((e) => calling(e) === 'adventurer' || calling(e) === 'townsfolk'),
    ).toHaveLength(20);
    expect(founders.filter((e) => calling(e) === 'merchant')).toHaveLength(merchantsFor(20));
    expect(founders.every((e) => e.t === WORLD_START)).toBe(true);
  });

  it('announces the new season at midnight', () => {
    const seasons = events.filter((e) => e.type === 'calendar.season');
    expect(seasons.map((e) => e.t)).toEqual([SEASON]);
    expect(seasons[0]?.data).toEqual({ year: 1, season: 1 });
  });

  it('never sets out at night', () => {
    for (const e of events.filter((e) => e.type === 'travel.depart')) {
      const t = timeOfDay(e.t);
      expect(
        t >= 6 * HOUR && t < 21 * HOUR,
        `departure at ${JSON.stringify(toCalendar(e.t))}`,
      ).toBe(true);
    }
  });

  it('keeps every journey consistent: depart, pass through, arrive (or be ambushed) on the way', () => {
    const journeys = new Map<CharacterId, LocationId>();
    const position = new Map<CharacterId, LocationId>();
    for (const e of events) {
      switch (e.type) {
        case 'character.introduced':
          position.set(e.data.characterId, e.data.homeId);
          break;
        case 'travel.depart':
          for (const id of [e.data.characterId, ...e.data.companions]) {
            expect(journeys.has(id)).toBe(false);
            expect(position.get(id)).toBe(e.data.fromId);
            journeys.set(id, e.data.destinationId);
          }
          break;
        case 'travel.pass':
          expect(journeys.get(e.data.characterId)).toBe(e.data.destinationId);
          break;
        case 'travel.arrive':
          for (const id of e.actors as CharacterId[]) {
            expect(journeys.get(id)).toBe(e.data.locationId);
            journeys.delete(id);
            position.set(id, e.data.locationId);
          }
          break;
        case 'combat.start':
          // An ambush ends a journey where it happens.
          for (const id of e.actors as CharacterId[]) {
            journeys.delete(id);
            position.set(id, e.data.locationId);
          }
          break;
        case 'character.pastime':
        case 'character.rest':
        case 'character.convalesce':
        case 'delve.enter':
          expect(journeys.has(e.data.characterId)).toBe(false);
          expect(position.get(e.data.characterId)).toBe(e.data.locationId);
          break;
      }
    }
  });

  it('leaves the world state matching the events', () => {
    for (const character of sim.world.characters.values()) {
      const lead = character.activity.kind === 'accompanying' ? character.activity.leaderId : null;
      const onTheRoad =
        character.activity.kind === 'traveling' ||
        (lead && sim.world.characters.get(lead)!.activity.kind === 'traveling');
      if (onTheRoad) {
        expect(character.locationId).toBeNull();
      } else {
        expect(sim.world.locations.has(character.locationId!)).toBe(true);
      }
    }
  });

  it('gets everyone on the road and visits every place', () => {
    const travelers = new Set(
      events.filter((e) => e.type === 'travel.depart').map((e) => e.actors[0]),
    );
    // Lords and the dread stay at home; a raid may kill someone before they set out.
    const founders = [...sim.world.characters.values()].filter(
      (c) =>
        c.arrivedAt === WORLD_START &&
        !c.death &&
        (c.calling === 'adventurer' || c.calling === 'merchant'),
    );
    for (const founder of founders) expect(travelers.has(founder.id)).toBe(true);
    const visited = new Set(
      events.filter((e) => e.type === 'travel.arrive').map((e) => e.locationId),
    );
    // A generated world has more places than a season's wandering covers.
    expect(visited.size).toBeGreaterThanOrEqual(sim.world.locations.size * 0.6);
  });
});

/** Events about what follows a death, which name the dead. */
const AFTERMATH: ReadonlySet<string> = new Set([
  'bounty.head',
  'bounty.claim',
  'bounty.lost',
  'crime.conceal',
  'crime.pinned',
  // A dead owner's hound runs off.
  'ally.lost',
  // The dead's souls linger, and pass on when their killer dies (0.4.2).
  'soul.linger',
  'soul.rest',
  // A child born after their father died names him.
  'family.birth',
]);

describe('a year of danger', () => {
  const { sim, events } = run('danger', 365);
  const characters = [...sim.world.characters.values()];

  it('has fights, deaths, loot and newcomers', () => {
    const count = (type: SimEvent['type']) => events.filter((e) => e.type === type).length;
    expect(count('combat.start')).toBeGreaterThan(500);
    expect(count('combat.victory')).toBeGreaterThan(count('combat.escape'));
    expect(count('character.death')).toBeGreaterThan(0);
    expect(count('trade.sell')).toBeGreaterThan(100);
    expect(characters.some((c) => c.arrivedAt > WORLD_START)).toBe(true);
  });

  it('closes every fight with a victory, an escape or a death, one fight at a time', () => {
    const fighting = new Set<CharacterId>();
    for (const e of events) {
      if (e.type === 'combat.start') {
        for (const id of e.actors as CharacterId[]) {
          expect(fighting.has(id)).toBe(false);
          fighting.add(id);
        }
      }
      if (e.type === 'combat.victory') {
        for (const id of e.data.characterIds) expect(fighting.delete(id)).toBe(true);
      }
      if (e.type === 'combat.escape') expect(fighting.delete(e.data.characterId)).toBe(true);
      // Taken alive, and led away: by hunters, or by kidnappers (0.4.2).
      if (e.type === 'capture.attempt' && e.data.how === 'takedown' && e.data.success) {
        fighting.delete(e.data.outlawId);
      }
      if (e.type === 'kidnap.take' && e.data.victimId) fighting.delete(e.data.victimId);
      if (e.type === 'character.death') fighting.delete(e.data.characterId);
    }
    // Only fights still going at the end of the year remain open.
    const inFights = [...sim.world.encounters.values()].flatMap((enc) =>
      enc.sides.flatMap((side) => side.characters.filter((id) => !enc.out[id])),
    );
    expect([...fighting].sort()).toEqual(inFights.sort());
  });

  it('keeps the dead dead', () => {
    const deathAt = new Map<string, number>();
    for (const e of events) {
      if (e.type === 'character.death') deathAt.set(e.data.characterId, e.id);
      // What follows a death may name the dead: a head taken for the bounty, a body hidden.
      if (AFTERMATH.has(e.type)) continue;
      for (const actor of e.actors) {
        const died = deathAt.get(actor);
        if (died !== undefined) expect(e.id, `${e.type} after death`).toBe(died);
      }
    }
    for (const c of characters.filter((c) => c.death)) {
      expect(c.activity.kind).toBe('dead');
      expect(c.hp).toBe(0);
    }
  });

  it('keeps bodies and purses within bounds', () => {
    for (const c of characters) {
      expect(c.hp).toBeGreaterThanOrEqual(0);
      expect(c.hp).toBeLessThanOrEqual(c.maxHp);
      expect(c.stamina).toBeGreaterThanOrEqual(0);
      expect(c.stamina).toBeLessThanOrEqual(c.maxStamina);
      expect(c.gold).toBeGreaterThanOrEqual(0);
    }
  });

  it('counts kills on the slayer', () => {
    const kills = new Map<string, number>();
    for (const e of events) {
      // An ally's kill isn't counted as its owner's (0.4.1).
      if (e.type === 'combat.kill' && e.data.ally) continue;
      if (e.type === 'combat.kill' || e.type === 'magic.kill')
        kills.set(e.data.characterId, (kills.get(e.data.characterId) ?? 0) + 1);
    }
    for (const c of characters) {
      const total = Object.values(c.kills).reduce((sum, n) => sum + n, 0);
      expect(total).toBe(kills.get(c.id) ?? 0);
    }
  });

  it('keeps dungeon populations between zero and capacity', () => {
    for (const location of sim.world.locations.values()) {
      for (const { creature, max } of location.dungeon?.def.inhabitants ?? []) {
        const count = location.dungeon!.population[creature] ?? 0;
        expect(count).toBeGreaterThanOrEqual(0);
        expect(count).toBeLessThanOrEqual(max);
      }
    }
  });

  it('keeps levels in step with experience', () => {
    for (const c of characters) {
      expect(c.xp).toBeGreaterThanOrEqual(xpForLevel(c.level));
      expect(c.xp).toBeLessThan(xpForLevel(c.level + 1));
    }
    expect(Math.max(...characters.map((c) => c.level))).toBeGreaterThanOrEqual(5);
  });

  it('wears gear in the right slots', () => {
    for (const c of characters) {
      const { weapon, armor, trinket } = c.equipment;
      expect(itemBase(weapon.base).slot).toBe('weapon');
      if (armor) expect(itemBase(armor.base).slot).toBe('armor');
      if (trinket) expect(itemBase(trinket.base).slot).toBe('trinket');
    }
  });

  it('only casts spells the caster knows', () => {
    // Whether anyone casts in a given year is luck; magic.test.ts covers casting itself.
    const casts = events.filter((e) => e.type === 'magic.cast');
    for (const e of casts) {
      expect(sim.world.characters.get(e.data.characterId)!.spells).toContain(e.data.spell);
    }
  });

  it('knows where every legendary item is: with a living owner, or lost in a dungeon', () => {
    for (const legend of sim.world.legends.values()) {
      if (legend.holder) {
        const holder = sim.world.characters.get(legend.holder)!;
        expect(holder.death).toBeNull();
        expect(carriedGear(holder).map((i) => i.id)).toContain(legend.item.id);
        expect(legend.lostAt).toBeNull();
      } else if (legend.lostAt) {
        const dungeon = sim.world.locations.get(legend.lostAt)!.dungeon!;
        expect(dungeon.lostItems.map((i) => i.id)).toContain(legend.item.id);
      } else {
        // Lost for good: its owner fell in the wilds, or took it to distant lands.
        const last = legend.owners.at(-1)!;
        expect(sim.world.characters.get(last.characterId)!.death).not.toBeNull();
      }
    }
  });

  it('keeps parties consistent: leaders in them, members pointing back, followers with their own leader', () => {
    for (const party of sim.world.parties.values()) {
      expect(party.members.length).toBeGreaterThanOrEqual(2);
      // Bands raised against the dread can be bigger than a party.
      expect(party.members.length).toBeLessThanOrEqual(6);
      expect(party.members).toContain(party.leaderId);
      for (const id of party.members) {
        const member = sim.world.characters.get(id)!;
        expect(member.partyId).toBe(party.id);
        expect(member.death).toBeNull();
      }
    }
    for (const c of characters) {
      if (c.activity.kind !== 'accompanying') continue;
      const party = sim.world.parties.get(c.partyId!)!;
      expect(party.leaderId).toBe(c.activity.leaderId);
    }
  });

  it('posts bounties only on outlaws who have done something', () => {
    for (const bounty of sim.world.bounties.values()) {
      expect(bounty.amount).toBeGreaterThan(0);
      const outlaw = sim.world.characters.get(bounty.outlawId)!;
      expect(outlaw.outlaw?.crimes ?? 0).toBeGreaterThan(0);
    }
  });

  it('explains most decisions', () => {
    const decisions = events.filter((e) => e.type === 'travel.depart' || e.type === 'delve.enter');
    const explained = decisions.filter((e) => e.data.why.length > 0);
    expect(explained.length / decisions.length).toBeGreaterThan(0.8);
  });

  it('keeps minds within bounds', () => {
    for (const c of characters) {
      for (const value of Object.values(c.traits)) expect(value).toBeGreaterThan(0);
      for (const value of Object.values(c.traits)) expect(value).toBeLessThan(1);
      for (const value of Object.values(c.drives)) expect(value).toBeGreaterThanOrEqual(0);
      for (const value of Object.values(c.drives)) expect(value).toBeLessThanOrEqual(1);
      expect(c.memories.length).toBeLessThanOrEqual(20);
      // Hearsay counts no trips of their own.
      for (const e of Object.values(c.expectations)) expect(e!.trips).toBeGreaterThanOrEqual(0);
    }
  });

  it('lets personality show: the bold delve more often than the timid', () => {
    const delves = new Map<string, number>();
    for (const e of events) {
      if (e.type === 'delve.enter')
        delves.set(e.data.characterId, (delves.get(e.data.characterId) ?? 0) + 1);
    }
    // Adventurers, then: lords, merchants and the dread don't delve however bold they are.
    const lives = characters
      .filter((c) => c.calling === 'adventurer' || c.calling === 'townsfolk')
      .map((c) => ({ c, months: ((c.death?.at ?? sim.world.time) - c.arrivedAt) / (30 * DAY) }))
      .filter(({ months }) => months >= 1)
      .sort((a, b) => a.c.traits.bravery - b.c.traits.bravery);
    const third = Math.floor(lives.length / 3);
    const rate = (group: typeof lives) =>
      group.reduce((sum, { c }) => sum + (delves.get(c.id) ?? 0), 0) /
      group.reduce((sum, { months }) => sum + months, 0);
    expect(rate(lives.slice(-third))).toBeGreaterThan(rate(lives.slice(0, third)));
  });

  it('replaces the fallen with newcomers, never above the target population', () => {
    let living = 0;
    const adventurer = (id: string) =>
      sim.world.characters.get(id as CharacterId)!.calling === 'adventurer';
    for (const e of events) {
      if (e.type === 'character.introduced' && adventurer(e.data.characterId)) living++;
      if (e.type === 'character.death' && adventurer(e.data.characterId)) living--;
      expect(living).toBeLessThanOrEqual(20);
    }
    expect(living).toBeGreaterThanOrEqual(15);
  });
});
