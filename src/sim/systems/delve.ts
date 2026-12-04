import { creatureDef, itemBase, TRAPS, type CreatureId, type RoomOutcome } from '../../content';
import { MINUTE } from '../core/time';
import type { SimContext } from '../context';
import type { Character, DelveProgress, Dungeon, Item, Location, LootItem, Motive } from '../model';
import { fetchFromInn, leaveAtInn } from './allies';
import { ghostOf, isHaunted } from './souls';
import { startDelveFight } from './combat';
import { isDizzy, modifier, retreatThreshold } from './condition';
import { die } from './death';
import { anyCurse, CURSED_FIND, layCurse } from './curses';
import { curseOdds } from './hardship';
import { addEffect, dizziness, grant } from './effects';
import { carries, courageOf } from './effects-core';
import { shiftFaith } from './faith-core';
import { escortOf, masterAt } from './dread';
import { claimLegend, generateItem, takeGear } from './items';
import { mint } from './ledger';
import { rollLootItem } from './loot';
import { learnFromDelve, satisfy } from './mind';
import { followersOf, releaseFollowers, shareSpoils } from './social';
import { gainXp, practice, skillBonus } from './progress';
import { wakeAt } from './wake';
import { moveTo } from './whereabouts';
import { tendParty } from './daily-magic';

/**
 * Delves: a dungeon explored one chamber at a time. Each chamber may hold a
 * fight, treasure, a trap, or nothing; between chambers the character decides
 * whether to go deeper or leave (ROADMAP.md Phase 2).
 */

const CHAMBER_MINUTES: readonly [number, number] = [8, 25];
/** Gold in one hoard that makes a delver feel lucky (0.4.0). */
const LUCKY_FIND = 150;
/** Chance a delve into a place with dark tales told of it leaves a curse of ill luck (0.4.0). */
const HAUNTED = 0.002;
const STAMINA_PER_CHAMBER = 0.5;
/** Chance of calling it a day after any chamber, even when all is well. */
const BASE_LEAVE_CHANCE = 0.08;
/** Deeper chambers favor stronger creatures by this much per chamber per creature level above 1. */
const DEPTH_BIAS = 0.2;
/** Groups grow by one for every this many chambers deep. */
const GROUP_GROWTH_CHAMBERS = 4;
const ITEM_IN_TREASURE_CHANCE = 0.3;
const GEAR_IN_TREASURE_CHANCE = 0.3;
/** Chance that a treasure chamber holds a legendary item lost here by a fallen adventurer. */
const LOST_LEGEND_CHANCE = 0.3;
const LOCKED_CHANCE = 0.5;
const LOCK_DIFFICULTY = 8;
const LOCKPICK_PRACTICE = 1.5;
const AWARENESS_PRACTICE = 1;
/** Each chamber deeper adds this fraction to treasure gold. */
const GOLD_DEPTH_BONUS = 0.15;
/** Chambers a level-1 character goes before getting nervous; one more per level. */
const COMFORT_DEPTH = 3;
const XP_PER_TREASURE = 5;
const XP_PER_AVOIDED_TRAP = 3;
const XP_PER_CHAMBER = 2;
/** Restlessness eased by a delve, and by each chamber explored. */
const PURPOSE_PER_DELVE = 0.6;
const PURPOSE_PER_CHAMBER = 0.05;
/** Encounters with this much total creature level are frightening enough to try avoiding. */
const AVOID_THREAT = 4;
/** Slipping away succeeds on d20 + agility >= this + the strongest creature's level. */
const STEALTH_DIFFICULTY = 8;

export function enterDelve(
  ctx: SimContext,
  character: Character,
  location: Location,
  why: readonly Motive[] = [],
  companions: readonly Character[] = [],
): void {
  if (!location.dungeon) throw new Error(`${location.id} is not a dungeon`);
  drinkDraughts(ctx, character, location);
  // The party's casters lay boons on them that last the delve (0.5.0).
  tendParty(ctx, [character, ...companions], 'delve', location.id);
  // A hound may be left at the inn before a place that frightens its owner (0.4.1).
  leaveAtInn(ctx, [character, ...companions], location);
  // A place with dark tales told of it, or haunted by its dead (0.4.2), may leave its mark (0.4.0).
  if (
    (isHaunted(location) || ctx.world.myths.some((m) => m.locationId === location.id)) &&
    ctx.rng.people.chance(curseOdds(ctx.world, HAUNTED))
  ) {
    layCurse(ctx, character, 'ill-luck', 'haunt', location.id);
  }
  character.activity = {
    kind: 'delving',
    locationId: location.id,
    room: 0,
    goldFound: 0,
    itemsFound: 0,
    valueFound: 0,
    lowestHp: character.hp / character.maxHp,
  };
  ctx.emit(
    {
      type: 'delve.enter',
      data: {
        characterId: character.id,
        locationId: location.id,
        why,
        companions: companions.map((c) => c.id),
      },
    },
    [character.id, ...companions.map((c) => c.id)],
    location.id,
  );
  nextChamber(ctx, character);
}

/**
 * Going in, a delver drinks the tonic they carry, and a calming draught if
 * the place frightens them or a master waits within (0.4.0).
 */
function drinkDraughts(ctx: SimContext, character: Character, location: Location): void {
  const now = ctx.world.time;
  if (character.draughts.vigor > 0 && !carries(character, 'vigor', now)) {
    character.draughts.vigor--;
    grant(ctx, character, 'vigor', 'tonic', location.id);
  }
  const daunting = location.dungeon?.masterId !== null || courageOf(character, now) < 0.4;
  if (character.draughts.calm > 0 && daunting && !carries(character, 'calm', now)) {
    character.draughts.calm--;
    grant(ctx, character, 'calm', 'tonic', location.id);
  }
}

/** Back to exploring after a won fight. */
export function resumeDelve(ctx: SimContext, character: Character, progress: DelveProgress): void {
  character.activity = { kind: 'delving', ...progress };
  wakeAt(ctx, character, ctx.world.time + ctx.rng.delve.int(1, 3) * MINUTE);
}

/** Called when a delving character wakes: leave, or explore the next chamber. */
export function delveStep(ctx: SimContext, character: Character): void {
  const activity = character.activity;
  if (activity.kind !== 'delving') throw new Error(`${character.id} is not delving`);
  const location = ctx.world.locations.get(activity.locationId)!;
  const dungeon = location.dungeon!;
  const rng = ctx.rng.delve;

  const party = [character, ...followersOf(ctx, character)];
  if (activity.room > 0 && party.some((m) => shouldLeave(ctx, m, activity, dungeon))) {
    exitDelve(ctx, character, activity, false);
    return;
  }

  const room = activity.room + 1;
  const progress: DelveProgress = { ...activity, room };
  for (const member of party) {
    satisfy(member, 'purpose', PURPOSE_PER_CHAMBER);
    member.stamina = Math.max(0, member.stamina - STAMINA_PER_CHAMBER);
  }

  // The deepest chamber is the lair of the dungeon's master, if it has one.
  const master = room >= dungeon.def.depth ? masterAt(ctx, location) : null;
  if (master) {
    const escort = escortOf(location);
    startDelveFight(
      ctx,
      party,
      location,
      { leaderId: character.id, progress },
      escort?.species ?? 'skeleton',
      escort?.count ?? 0,
      master,
    );
    return;
  }

  const outcome = rng.weighted(roomOdds(dungeon));
  switch (outcome) {
    case 'fight': {
      const species = pickInhabitant(ctx, location, room);
      if (species) {
        const def = creatureDef(species);
        const available = dungeon.population[species] ?? 0;
        // Deeper chambers, and bigger parties, draw bigger groups.
        const extra = Math.floor((room - 1) / GROUP_GROWTH_CHAMBERS) + (party.length - 1);
        const count = rng.int(
          def.group[0],
          Math.max(def.group[0], Math.min(def.group[1] + extra, available)),
        );
        if (avoidFight(ctx, character, location, progress, species, count)) return;
        startDelveFight(ctx, party, location, { leaderId: character.id, progress }, species, count);
        return;
      }
      quietChamber(ctx, character, location, progress);
      return;
    }
    case 'treasure':
      treasureChamber(ctx, character, location, progress);
      return;
    case 'trap':
      trapChamber(ctx, character, location, progress);
      return;
    case 'quiet':
      quietChamber(ctx, character, location, progress);
      return;
  }
}

/** What a chamber may hold and how likely, worked out once per kind of dungeon. */
const roomOddsCache = new WeakMap<Dungeon['def'], readonly (readonly [RoomOutcome, number])[]>();

function roomOdds(dungeon: Dungeon): readonly (readonly [RoomOutcome, number])[] {
  let odds = roomOddsCache.get(dungeon.def);
  if (!odds) {
    odds = (Object.entries(dungeon.def.rooms) as [RoomOutcome, number][]).filter(([, w]) => w > 0);
    roomOddsCache.set(dungeon.def, odds);
  }
  return odds;
}

/** Leaves the dungeon and stands at its entrance, deciding what next shortly after. */
export function exitDelve(
  ctx: SimContext,
  character: Character,
  progress: DelveProgress,
  fled: boolean,
): void {
  const companions = followersOf(ctx, character);
  character.activity = { kind: 'idle' };
  moveTo(ctx.world, character, progress.locationId);
  fetchFromInn([character, ...companions]);
  // What this trip taught them about the place, and the itch it scratched.
  for (const member of [character, ...companions]) {
    if (progress.room > 0) gainXp(ctx, member, XP_PER_CHAMBER * progress.room, progress.locationId);
    learnFromDelve(member, progress, fled, ctx.world.time);
    satisfy(member, 'purpose', PURPOSE_PER_DELVE);
  }
  ctx.emit(
    {
      type: 'delve.exit',
      data: {
        characterId: character.id,
        locationId: progress.locationId,
        rooms: progress.room,
        gold: progress.goldFound,
        items: progress.itemsFound,
        fled,
      },
    },
    [character.id, ...companions.map((c) => c.id)],
    progress.locationId,
  );
  shareSpoils(ctx, character, companions, progress);
  releaseFollowers(ctx, character);
  wakeAt(ctx, character, ctx.world.time + MINUTE);
}

function shouldLeave(
  ctx: SimContext,
  character: Character,
  progress: DelveProgress,
  dungeon: Dungeon,
): boolean {
  if (progress.room >= dungeon.def.depth) return true;
  // The next chamber is a master's lair: only those who fancy their chances go on.
  if (progress.room + 1 >= dungeon.def.depth && dungeon.masterId) {
    const master = ctx.world.characters.get(dungeon.masterId)!;
    if (!master.death && !dareLair(ctx, character, master)) return true;
  }
  if (character.hp < character.maxHp * retreatThreshold(character, ctx.world.time)) return true;
  if (character.stamina < character.maxStamina * 0.25) return true;
  if (isDizzy(character, ctx.world.time)) return true;
  // Out to destroy the master, they press on to the lair while they can.
  if (dungeon.masterId && onCrusade(ctx, character, dungeon.masterId)) return false;
  // Deeper than their experience allows, the inexperienced turn back sooner.
  // The greedy push deeper; the impatient call it a day sooner.
  const comfort = COMFORT_DEPTH + character.level + Math.round(2 * character.traits.greed);
  if (progress.room >= comfort && ctx.rng.delve.chance(0.35)) return true;
  return ctx.rng.delve.chance(BASE_LEAVE_CHANCE * (1.5 - character.traits.patience));
}

/** Whether the character, or their party's leader, came here to destroy the master. */
function onCrusade(ctx: SimContext, character: Character, masterId: Character['id']): boolean {
  const lead =
    character.activity.kind === 'accompanying'
      ? ctx.world.characters.get(character.activity.leaderId)
      : character;
  if (!lead) return false;
  // A band of three or more came for one reason only.
  if (followersOf(ctx, lead).length >= 2) return true;
  return Boolean(lead.goal?.why.some((m) => m.kind === 'dread' && m.characterId === masterId));
}

/**
 * Whether to go on into a master's lair: the stronger the party against it,
 * and the braver and hungrier for glory the character, the likelier.
 */
function dareLair(ctx: SimContext, character: Character, master: Character): boolean {
  const party = 1 + followersOf(ctx, character).length;
  const odds = lairOdds(character.level, party, master.level);
  const nerve = 0.3 + 0.5 * courageOf(character, ctx.world.time) + 0.2 * character.drives.glory;
  return odds * nerve > 0.4 && ctx.rng.delve.chance(0.5 + 0.5 * odds);
}

/** Rough odds, 0 to 1, of a party led by someone of `level` against a master of `masterLevel`. */
export function lairOdds(level: number, party: number, masterLevel: number): number {
  // A lone hero needs to far outmatch it; companions count for a lot.
  return Math.max(0, Math.min(1, (level + 10 * (party - 1) - masterLevel - 10) / 20 + 0.5));
}

/**
 * Faced with something frightening, a character may try to slip away before
 * being noticed. Braver characters try less often. Returns true if they got
 * away; on a failed attempt the fight starts anyway.
 */
function avoidFight(
  ctx: SimContext,
  character: Character,
  location: Location,
  progress: DelveProgress,
  species: CreatureId,
  count: number,
): boolean {
  const level = creatureDef(species).level;
  if (level * count < AVOID_THREAT) return false;
  const rng = ctx.rng.delve;
  if (!rng.chance(1 - 0.7 * courageOf(character, ctx.world.time))) return false;

  const success =
    rng.int(1, 20) + modifier(character, 'agility') + skillBonus(character, 'stealth') >=
    STEALTH_DIFFICULTY + level;
  practice(ctx, character, 'stealth', success ? 1.5 : 0.8, location.id);
  const foes = Array.from({ length: count }, (_, i) => ({
    species,
    affix: null,
    ordinal: count > 1 ? i + 1 : 0,
  }));
  ctx.emit(
    {
      type: 'delve.avoid',
      data: { characterId: character.id, locationId: location.id, foes, success },
    },
    [character.id],
    location.id,
  );
  if (success) continueDelve(ctx, character, progress);
  return success;
}

function pickInhabitant(ctx: SimContext, location: Location, room: number): CreatureId | null {
  const dungeon = location.dungeon!;
  const options: [CreatureId, number][] = [];
  const consider = (creature: CreatureId) => {
    const count = dungeon.population[creature] ?? 0;
    if (count <= 0) return;
    const bias = 1 + DEPTH_BIAS * (room - 1) * (creatureDef(creature).level - 1);
    options.push([creature, count * bias]);
  };
  for (const { creature } of dungeon.def.inhabitants) consider(creature);
  // The restless dead of a haunted dungeon walk its chambers too (0.4.2).
  const ghost = ghostOf(location);
  if (!dungeon.def.inhabitants.some((i) => i.creature === ghost)) consider(ghost);
  return options.length > 0 ? ctx.rng.delve.weighted(options) : null;
}

function quietChamber(
  ctx: SimContext,
  character: Character,
  location: Location,
  progress: DelveProgress,
) {
  ctx.emit(
    {
      type: 'delve.quiet',
      data: { characterId: character.id, locationId: location.id, room: progress.room },
    },
    [character.id],
    location.id,
  );
  continueDelve(ctx, character, progress);
}

function treasureChamber(
  ctx: SimContext,
  character: Character,
  location: Location,
  progress: DelveProgress,
) {
  const rng = ctx.rng.loot;
  const dungeon = location.dungeon!;
  const def = dungeon.def;

  // Half of chests are locked: pick the lock, or force it and spoil some of what's inside.
  let lock: 'none' | 'picked' | 'forced' = 'none';
  if (rng.chance(LOCKED_CHANCE)) {
    const roll =
      rng.int(1, 20) + skillBonus(character, 'lockpicking') + modifier(character, 'agility');
    lock = roll >= LOCK_DIFFICULTY + def.danger ? 'picked' : 'forced';
    practice(ctx, character, 'lockpicking', LOCKPICK_PRACTICE, location.id);
  }

  let gold = 0;
  for (let i = 0; i < def.danger; i++) gold += rng.roll(def.treasureGold);
  gold = Math.round(gold * (1 + GOLD_DEPTH_BONUS * (progress.room - 1)));
  const items: LootItem[] = [];
  const gear: Item[] = [];
  if (lock === 'forced') {
    gold = Math.ceil(gold / 2);
  } else {
    if (rng.chance(ITEM_IN_TREASURE_CHANCE)) {
      items.push(
        rollLootItem(rng, rng.weighted(def.treasure.map((t) => [t.loot, t.weight] as const))),
      );
    }
    const lost = dungeon.lostItems[0];
    if (lost && rng.chance(LOST_LEGEND_CHANCE)) {
      gear.push(dungeon.lostItems.shift()!);
    } else if (rng.chance(GEAR_IN_TREASURE_CHANCE * (1 + 0.05 * progress.room))) {
      const found = generateItem(ctx, ctx.rng.items, {
        culture: location.culture,
        depth: progress.room,
      });
      // Now and then a piece of armor or a trinket carries a curse, and is worth half (0.4.0).
      const slot = itemBase(found.base).slot;
      const cursed =
        found.rarity !== 'legendary' &&
        (slot === 'armor' || slot === 'trinket') &&
        rng.chance(curseOdds(ctx.world, CURSED_FIND));
      gear.push(
        cursed ? { ...found, curse: anyCurse(ctx), value: Math.ceil(found.value / 2) } : found,
      );
    }
  }

  character.gold += gold;
  character.goldEarned += gold;
  mint(ctx.world, 'treasure', gold);
  character.pack.push(...items);
  ctx.emit(
    {
      type: 'delve.treasure',
      data: {
        characterId: character.id,
        locationId: location.id,
        room: progress.room,
        gold,
        items: [...items, ...gear.map((g) => ({ gear: g, value: g.value }))],
        lock,
      },
    },
    [character.id],
    location.id,
  );
  for (const item of gear) {
    if (item.rarity === 'legendary') claimLegend(ctx, character, item, location.id);
    takeGear(ctx, character, item, location.id);
  }
  // A great find feels like fortune smiling (0.4.0).
  if (gold >= LUCKY_FIND || gear.some((item) => item.rarity === 'legendary')) {
    grant(ctx, character, 'lucky', 'luck', location.id);
    shiftFaith(character, 0.02 * (1 - character.faith));
  }
  gainXp(ctx, character, XP_PER_TREASURE + (lock === 'picked' ? 3 : 0), location.id);
  continueDelve(ctx, character, {
    ...progress,
    goldFound: progress.goldFound + gold,
    itemsFound: progress.itemsFound + items.length + gear.length,
    valueFound:
      progress.valueFound +
      items.reduce((sum, i) => sum + i.value, 0) +
      gear.reduce((sum, g) => sum + g.value, 0),
  });
}

function trapChamber(
  ctx: SimContext,
  leader: Character,
  location: Location,
  progress: DelveProgress,
) {
  const rng = ctx.rng.delve;
  // Whoever goes first trips it.
  const character = rng.pick([leader, ...followersOf(ctx, leader)]);
  const trap = rng.weighted(TRAPS.map((t) => [t, t.weight] as const));
  const difficulty = 10 + location.dungeon!.def.danger + trap.difficulty;
  const avoided =
    rng.int(1, 20) + modifier(character, 'agility') + skillBonus(character, 'awareness') >=
    difficulty;
  practice(ctx, character, 'awareness', AWARENESS_PRACTICE, location.id);
  if (avoided) gainXp(ctx, character, XP_PER_AVOIDED_TRAP, location.id);
  const damage = avoided ? 0 : rng.roll(trap.damage);
  const dizzy = !avoided && trap.dizzyMinutes > 0;

  character.hp = Math.max(0, character.hp - damage);
  if (dizzy) {
    addEffect(character, dizziness(ctx.world.time, trap.dizzyMinutes), ctx.world.time);
  }
  ctx.emit(
    {
      type: 'delve.trap',
      data: {
        characterId: character.id,
        locationId: location.id,
        trap: trap.id,
        avoided,
        damage,
        dizzy,
      },
    },
    [character.id],
    location.id,
  );

  if (character.hp <= 0) {
    die(ctx, character, { kind: 'trap', trap: trap.id });
    if (character === leader) return; // the delve dies with its leader; the rest are released
  }
  continueDelve(ctx, leader, {
    ...progress,
    lowestHp: Math.min(progress.lowestHp, character.hp / character.maxHp),
  });
}

function continueDelve(ctx: SimContext, character: Character, progress: DelveProgress): void {
  character.activity = { kind: 'delving', ...progress };
  wakeAt(ctx, character, ctx.world.time + ctx.rng.delve.int(...CHAMBER_MINUTES) * MINUTE);
}

/** Next chamber right after entering, without the leave check. */
function nextChamber(ctx: SimContext, character: Character): void {
  wakeAt(ctx, character, ctx.world.time + ctx.rng.delve.int(2, 6) * MINUTE);
}
