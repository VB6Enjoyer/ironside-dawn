# Architecture

This document explains how Ironside Dawn is built and why. The phased plan is in
[`ROADMAP.md`](ROADMAP.md). When a decision here changes, update this file in
the same commit as the change.

---

## 1. Design pillars

Every technical decision below follows from these five pillars.

1. **Observe, don't play.** The user is a spectator. The simulation never waits
   for input. The UI only reads the world, except for meta controls like
   pause, speed, and new world.
2. **Emergence over scripting.** No quest scripts and no story beats. Stories
   come from many small, independent decisions. When something interesting
   happens, a rule caused it.
3. **Deterministic and reproducible.** The same seed and the same version give
   the same world, every time. This makes bugs reproducible, lets worlds be
   shared as seeds, and makes balancing measurable.
4. **Every happening is data.** The simulation emits structured events. Log
   text, character memories, chronicles, and statistics are all derived from
   those events. The simulation itself never builds display strings.
5. **Headless first.** The simulation core runs without a browser. It can
   simulate 100 years in a terminal and print statistics. The UI is one
   consumer of the core, not its owner.

---

## 2. Tech stack

| Concern         | Choice                                           | Notes                                                                                                                                |
| --------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Language        | **TypeScript** (strict)                          | The data model will be large and deeply connected. Types make that manageable. Pinned to 6.0.x until typescript-eslint supports 7.x. |
| Build/dev       | **Vite**                                         | Fast HMR, native Web Worker support, minimal configuration.                                                                          |
| UI              | **React**                                        | Panels, profiles, inspectors, and links between entities are ordinary UI work.                                                       |
| UI state        | **`useSyncExternalStore`** (Zustand if it grows) | The host is the store; React subscribes to its snapshots.                                                                            |
| Long lists      | **TanStack Virtual**                             | The event log will reach hundreds of thousands of lines. Only visible rows are rendered.                                             |
| Sim ↔ UI        | **Web Worker** + **Comlink**                     | Keeps the simulation off the render thread (see §5).                                                                                 |
| Map (later)     | **PixiJS** on a `<canvas>`                       | Used only where a picture helps: the world map and route overlays.                                                                   |
| Tests           | **Vitest**                                       | Same config as Vite. Also used for determinism and statistical tests.                                                                |
| Headless runner | **tsx** (Node)                                   | Runs `npm run sim -- --seed 42 --years 50` for balancing and debugging.                                                              |
| Persistence     | **IndexedDB** (via `idb`)                        | Saves are larger than `localStorage` allows.                                                                                         |
| Desktop         | **Tauri**                                        | Wraps the same web build as a native app for Windows and Linux (`src-tauri/`); no macOS build, as unsigned apps won't open there.    |

### Why HTML/React rather than a non-HTML GUI?

The core experience is reading: a scrolling chronicle, character sheets, item
tooltips, and "click a name to open that character". The DOM is the best tool
for that. It handles text rendering, wrapping, selection, copy/paste,
accessibility, hyperlinks, and CSS theming with no extra work. A canvas or
game-engine UI would have to rebuild all of it.

Graphics go where they help, which is a map. The plan uses a hybrid layout:
DOM panels around a single canvas map view (Phase 9).

Alternatives considered:

- **Godot / Unity / Bevy.** Good for a game. For a text-first observer they
  cost a lot (worse text UI, a heavier toolchain, a second language) and add
  little.
- **Svelte or Solid instead of React.** Both are excellent and somewhat faster
  for high-frequency updates. React was chosen because it is familiar and has
  the largest ecosystem. Section 5 keeps update frequency low, so the speed
  difference doesn't matter here. The UI is a thin layer and could be swapped
  later.
- **A full terminal/ASCII renderer (rot.js).** This would give a nice
  roguelike look, but CSS on the DOM can produce that look without giving up
  real UI.

---

## 3. High-level shape

```
┌──────────────────────── Web Worker ────────────────────────┐
│                                                            │
│   World State  ◄────── Systems (pure-ish functions) ─────┐ │
│   (plain data)          travel, combat, ai, economy …    │ │
│        │                                                 │ │
│        ▼                                                 │ │
│   Scheduler (priority queue of "who acts next, when") ───┘ │
│        │                                                   │
│        ▼                                                   │
│   Event stream  ──►  memories, stats, chronicle (in-sim)   │
│                                                            │
└────────────┬───────────────────────────────────────────────┘
             │  batched events + throttled snapshots (Comlink)
             ▼
┌──────────────────────── Main thread ───────────────────────┐
│   SimHost (start/pause/speed/save)                         │
│   Host snapshot (useSyncExternalStore) ──► React panels   │
│      Log · Character profile · Location view · Map · Stats │
│   Text renderer: Event ──► "Rufus enters the Dungeon …"    │
└────────────────────────────────────────────────────────────┘

           (same core, no worker)
┌──────────── Node: headless runner / tests ─────────────────┐
│   run N years at max speed → metrics, CSV, event dumps     │
└────────────────────────────────────────────────────────────┘
```

### Directory layout

```
src/
  sim/                 # NO DOM, NO React. Runs in the worker, Node, and tests.
    core/              # rng, clock, scheduler, ids, event bus, world container
    model/             # types: Character, Location, Item, Creature, Event …
    systems/           # travel, combat, loot, progression, ai, social, economy …
    gen/               # world, name, creature, and item generators
    simulation.ts      # createSimulation(options), advance(until)
  content/             # data tables: species, cultures, creatures, items, spells, names
  text/                # event → prose, calendar names. No DOM; shared by UI and CLI.
  host/                # SimHost (main thread now, worker in Phase 6) + speed tiers
  ui/                  # React app; the world map (ui/map) draws with PixiJS
tools/
  sim-cli.ts           # headless runner
packs/                 # example content packs (JSON)
src-tauri/             # the desktop app: a Tauri window around the web build
docs/
```

The rule that `src/sim/` never imports the DOM is enforced, not just agreed on.
`src/sim/`, `src/content/` and `src/text/` share a `tsconfig` without the `DOM`
lib, plus ESLint rules against UI imports, Node built-ins, `Math.random()` and
wall-clock time.

---

## 4. Simulation core

### 4.1 Randomness: seeded, forked, never `Math.random()`

`Math.random()` can't be seeded, so a world built on it can never be
reproduced. The core uses a small seedable PRNG (e.g. **sfc32** or
**xoshiro128\*\***, around 30 lines and dependency-free) behind one `Rng`
interface:

```ts
interface Rng {
  next(): number; // [0, 1)
  int(min: number, max: number): number; // inclusive
  chance(p: number): boolean;
  pick<T>(xs: readonly T[]): T;
  weighted<T>(entries: readonly [T, number][]): T;
  gaussian(mean: number, sd: number): number;
  roll(dice: string): number; // "2d6+1"
  fork(label: string): Rng; // independent child stream
  getState(): RngState; // for saves; restoreRng(state) resumes it
}
```

Each subsystem uses its own **forked stream**, such as `rng.fork("combat")` or
`rng.fork("worldgen")`. Without forks, a new random call added to the loot
system would shift every later roll in the world and change everything
downstream. With forks, the change stays inside the loot stream.

Forks are keyed by label and derived from the seed, not from the parent's
current position: forking never consumes parent draws, and the same label
always gives the same stream. `chance()` always consumes exactly one draw (and
`gaussian()` two), so tuning a probability never shifts the rolls that follow.

The RNG state is part of the world state and is saved with it. The
implementation lives in `src/sim/core/rng.ts`. Its golden-value test pins the
algorithm, because changing it would silently change every seed and save.

### 4.2 Time, speed, and scaling

#### The clock

- **The base unit is the in-game second.** World time is a single integer
  (a JS number safely counts ~285 million years of seconds). The calendar
  (seconds → minutes → hours → days → seasons → years) is derived from it for
  display, e.g. _"Year 3 · Highsun 11 · 14:20:07"_. A year is four seasons of
  90 days: Thaw, Highsun, Harvest and Deepwinter. Worlds begin at 06:00 on
  day 1 of year 1.
- **Scheduler-driven, not tick-everyone.** Nobody gets updated every second.
  Each actor is in a priority queue keyed by _when it next needs to decide
  something_. A character walking for 6 hours is not touched for those 6
  hours. Arriving is one event.
- **Precision is free.** With a scheduler, cost grows with the number of
  _decisions_, not with elapsed time or clock resolution. Measuring in
  seconds instead of minutes costs nothing, so sword blows can land
  seconds apart in real-time view.
- **Global processes** (markets clearing, creature populations breeding,
  seasons) are scheduled entries on the same queue, e.g. "every day at 00:00".

#### Speed tiers

| Tier             | Sim time per real second              | Log shows (default floor)                                 | For watching…    |
| ---------------- | ------------------------------------- | --------------------------------------------------------- | ---------------- |
| **Real-time**    | 1 second                              | Everything, including blow-by-blow for watched characters | a duel           |
| **Minute**       | 1 minute                              | Everything                                                | a dungeon delve  |
| **Hour**         | 1 hour                                | Normal and above, rate-limited                            | a day in a town  |
| **Day**          | 1 day                                 | Notable and above                                         | a season passing |
| **Season**       | ~1 season                             | Notable and above                                         | years passing    |
| **Fast-forward** | As fast as possible ("skip 10 years") | A digest, plus legendary events                           | generations      |

The user can lower or raise the log floor at any tier. The defaults keep the
log readable.

#### The golden rule: the world doesn't care who's watching

**Simulation results never depend on the speed tier or on what the user is
looking at.** The same seed produces the same history whether it was watched
second by second or skipped in fast-forward. Speed and focus change only
_how much is shown_, never _what happens_. This keeps the world deterministic
and avoids an observer effect where looking away changes the rules. It also
means fast-forward can't use shortcuts that change outcomes.

#### Surviving "decades in minutes"

A rough budget: 500 named characters × ~30 decisions per in-game day ≈ 15k
decisions per day. A decade is ~55M decisions; doing that in 5 real minutes
needs ~180k decisions per second. That is achievable in a worker if each
decision takes a few microseconds, which means no allocation-heavy code and no
full-world scans in hot paths. Techniques, from day one onward:

1. **Scheduler** (above): sleeping actors cost nothing.
2. **Named vs. statistical population.** Only _notable_ beings are full agents:
   adventurers, merchants, lords, outlaws, bosses. Townsfolk, farmers, and
   common creatures are **numbers on a location** (e.g. "pop. 1,200";
   "wolves ≈ 40"), updated in daily aggregate steps. An individual is
   **promoted** to a named agent when they matter: a farmer's daughter takes
   up the sword, or a wolf becomes the pack alpha that killed a hero.
3. **Silent detail.** Fights and delves are always resolved fully, so RNG use
   is identical either way. Fine-grained events (each blow, each room) are only
   _emitted_ when someone is watching that character or place. Emitting never
   touches world RNG or state, so it can't change history. _(As built in
   Phase 6: the detail events are each blow, each flight and each quiet
   chamber. An unwatched one is never built, but still takes its ID, so every
   other event keeps the same ID whoever is watched. A test runs the same world
   watching everyone, no one and one character, and compares. Other trivial
   events (pastimes, nights' rest, passing through, meetings) are skipped the
   same way unless the log is showing trivia, so at high speed and while
   skipping ahead they cost nothing.)_
4. **Retention by importance.** Unwatched trivial events are never stored.
   Normal events expire after a while. Notable and legendary events are kept
   forever. _(As built: one ring per importance, 2,000 trivial, 20,000 normal,
   100,000 notable, and every legendary event.)_
5. **Display throttling.** The UI gets at most N events per batch above the
   current floor, and the rest becomes a digest line ("…and 3,412 minor
   happenings across the realm").
6. **Playback buffer.** At slow tiers the worker simulates slightly ahead and
   the UI plays events back at their timestamps. Real-time mode reads
   smoothly (blows land a second apart) instead of arriving in bursts.
7. **Per-location processes.** Markets, ecology, and statistical populations
   cost per _place_, not per _being_.
8. **Last resort: world-based level of detail.** If profiling still demands
   it, simplify by world state (e.g. coarser ecology in remote regions),
   applied the same way whether or not anyone is watching (golden rule).

The worker runs the sim in time slices and yields between them, so pause and
speed changes take effect immediately even in fast-forward.

Two more pieces, added in Phase 5:

- **Wake tokens.** Each character has a counter. Scheduling a wake-up stamps
  it with the counter's new value, and a wake-up whose stamp is out of date
  is ignored. When a character's plans are cut short (a leader takes them
  along, outlaws ambush them), there is no need to dig the old wake-up out
  of the queue.
- **Whereabouts index.** Who is at each place, kept in step by routing every
  move through one function. Meetings, ambushes and hunts look at the people
  present instead of scanning everyone. Each place's list stays in order of
  creation, however the index was built. That keeps the RNG's picks from it
  the same after a save is loaded.

### 4.3 World state: plain data, ECS-lite

All state is **plain, serializable data**: objects, arrays, and maps keyed by
IDs. It has no classes with behavior, no getters/setters, and no object
references between entities. Entities refer to each other by **ID**
(`CharacterId`, `LocationId`, …).

Plain data instead of classes with getters and setters, because:

- the state has to cross the worker boundary and be saved to IndexedDB, and
  plain data does both for free;
- behavior lives in **systems** (functions over the world), so it can be
  tested in isolation;
- IDs instead of references prevent dangling pointers when someone dies, and
  keep save files tree-shaped.

This is **not** a full archetype ECS (like bitECS). Characters carry rich,
irregular data (memories, relationships, inventories), and a classic ECS makes
that awkward. The model is "tables of entities by type + systems that operate
on them":

```ts
interface World {
  time: number;
  rng: RngState;
  characters: Map<CharacterId, Character>; // every sapient agent, any species
  locations: Map<LocationId, Location>; // incl. statistical populations
  creatures: Map<CreatureId, Creature>; // named/active beasts only
  items: Map<ItemId, Item>;
  // …
  scheduler: SchedulerState;
  eventLog: EventStore;
}
```

### 4.4 Events: the single source of truth for "what happened"

Every meaningful change emits a structured event:

```ts
interface SimEvent {
  id: EventId;
  t: number;                    // world time
  type: "travel.depart" | "travel.arrive" | "combat.start" | "combat.kill" | "loot.gain" | …;
  actors: EntityId[];           // who was involved (for filtering and memory)
  location?: LocationId;
  importance: 0 | 1 | 2 | 3;    // trivial · normal · notable · legendary
  data: Record<string, unknown>;
}
```

Consumers of the event stream:

- **The UI text renderer** turns events into prose using templates per event
  type. Each type has several phrasings, and the event's ID picks one, so a
  given event always reads the same way.
- **Character memory** (in-sim): an actor in an event may record it.
- **Statistics**: deaths by cause, gold flow, population.
- **The chronicle**: important events (≥ notable) are kept for good. Trivial
  and everyday ones expire, each importance from its own ring buffer, so
  memory use stays flat over a long run and a flood of small events never
  pushes out the chronicle.
- **Seasonal samples**: at the start of every season the world records its
  population by species, deaths by cause, levels, gold and crime, and every
  living adventurer records their level, gold and kills. Charts are drawn from
  these, not from the log.

Events record what happened. Systems never read the log to decide anything;
they read world state. This prevents feedback loops that are hard to debug.

### 4.5 Decision-making: utility AI

Each time a character is scheduled, it picks its next action using **utility
scoring**. Every candidate action (_rest at inn_, _delve dungeon X_, _sell
loot_, _seek companion_, _visit family_, _train_) gets a score:

```
score = Σ (need/drive weight × how well the action serves it)
        × personality modifiers
        × learned expectation (memory, §4.6)
        × (1 + noise)                        ← controlled randomness
```

Then the character picks from the top few options by weighted random, not
always the maximum. This keeps behavior believable without being predictable,
and it is built from the "simple math and RNG" the project calls for. If the
utility system becomes limiting, GOAP or HTN planning can be added later for
multi-step plans such as "craft a sword", which needs ore, a forge, and skill.

As built (`src/sim/systems/decide.ts`), each option's score is a sum of
_terms_, each tied to a motive (a drive, a fond memory of a place, curiosity
about somewhere new, home, loot to sell). Noise multiplies the total, the top
three are kept, and one is picked with weight `score³`. The two strongest
named terms become the decision's `why`, carried on the event and shown in the
log: _"…bound for Gorefang Caves (restless; hungry for glory)."_ A dungeon's
appeal is gated by restlessness, so glory or gold alone never sends a
just-returned adventurer straight back in. Sleep at night stays a rule, not a
choice. Spells in a fight are chosen the same way: each spell's odds × benefit,
minus its costs and backlash risk weighted by `1.5 − bravery`, against the
value of a plain swing.

### 4.6 Memory: three layers, all bounded

1. **Episodic memory.** A short list of personal events, each with a
   _salience_ score that decays over time. Strong events (near-death, a
   friend's death, a legendary kill) decay slowly and may be promoted to
   permanent _life events_, which feed the character's biography.
2. **Learned expectations.** Running statistics per (activity, place or kind),
   e.g. _"delving Gorefang Caves: 7 trips, 2 near-deaths, avg +40 gold"_. This
   is effectively a **multi-armed bandit**: characters exploit what has worked
   and explore with a probability set by their _curiosity_ trait. This is what
   makes a character "learn what works for them".
3. **Opinions of others.** A sparse map `otherId → { affinity, trust,
familiarity, lastSeen }`, updated by shared events (fought together,
   betrayed, traded fairly, rescued). It drives friendship, rivalry, parties,
   and marriage.

Every layer has a hard size cap with eviction of the least salient entries. A
character's memory stays the same size whether they are 20 or 80.

As built (`src/sim/systems/mind.ts`): up to 20 episodic memories (near-death,
triumph, fled, treasure, backlash, level), each fading with its own half-life,
from 45 days for fleeing to 180 for a legendary find. Permanent life events
are the character's _deeds_. Learned expectations exist for delves: per
dungeon, the number of trips, plus reward and danger as moving averages that
weight recent trips more (learning rate 0.35). A place's _fear_ is its
expected danger plus vivid near-death and flight memories there, so the fear
fades as the memories do. Curious characters get a novelty bonus for places
they haven't tried. Episodic memories also include grief for a dead friend
(180 days) and being wronged, robbed or attacked, by someone (120 days); the
second adds to the fear of the place where it happened.

Opinions (`src/sim/systems/social.ts`) hold affinity and trust from −1 to 1,
familiarity from 0 to 1, when the two last met, a `friend` or `rival` bond
once affinity crosses a threshold, and how many times this character has
hunted the other in vain. Each character keeps at most 30. The one with the
least familiarity plus strength of feeling (love or hate) is forgotten first.

### 4.7 Content as data

Species, creature templates, item bases, affixes, loot tables, recipes,
spells, languages, name lists, and location archetypes are **data files** in
`src/content/`, separate from the code. Adding a creature should not need a
code change. Later this makes community content packs (mods) almost free.

Every content entry carries a **culture tag**, and every generator takes a
culture as input. Phase 1 ships a single generic culture, but the code path
exists from the start, so the mythology-inspired regions
([`WORLD.md`](WORLD.md) §6) arrive later as data packs rather than a rewrite.

### 4.8 Beings: one character model for every people

There are two kinds of beings ([`WORLD.md`](WORLD.md) §2):

- **Characters**: every sapient being, whether human adventurer, elven
  archer, dwarven smith, bandit, demon warlord, or lich. They share one model
  (personality, memory, relationships, skills, languages). `species` and
  `culture` are fields, and species-specific behavior comes from species
  _data_ (stat modifiers, lifespan, disposition, attitudes).
- **Creatures**: beasts and mindless things (wolves, skeletons, imps), using
  lighter templates with instincts instead of the full mind.

**No being is hard-coded as an enemy.** Hostility between two beings is
computed from species attitudes, personal morality, their relationship, and
whether they share a language. That's what lets a human become a murderer,
or a dwarf and an elf become friends against the odds, without special
cases.

As built (Phase 5), A's hostility toward B is

```
0.5 × cruelty − 0.4 × species attitude − 0.6 × affinity − 0.3 × communication
```

where cruelty is `1 − compassion`, at full weight for an outlaw and 0.3 for
anyone else. An outlaw strikes only when it is non-negative. Fights have two
sides, each any mix of characters and creatures, so delves (party against
creatures), ambushes (travelers against outlaws) and hunts (hunters against
an outlaw and their gang) share one combat system.

### 4.9 The economy: markets nobody runs

Built in Phase 7 (`src/sim/systems/market.ts`, `economy.ts`, `merchants.ts`,
`shopping.ts`, `ledger.ts`), after Doran & Parberry (§9).

- **Townsfolk as agents.** Each town's commoners are split into trades
  (farmers, miners, hunters, herbalists, smiths, alchemists, tailors), each
  one aggregate agent with a share of the town, gold, a stock of goods and a
  private price range for every good. Every morning each trade works (its most
  profitable recipe, slowed by a glut of its own goods, by hunger and by a lack
  of tools), eats and wears out its tools (the prosperous use more of
  everything but food), then posts bids for what it is short of and asks for
  what it has spare, at prices drawn from its beliefs.
- **The clearinghouse.** Per good, bids are sorted high to low and asks low to
  high, and matched at the midpoint until they no longer cross. A filled order
  narrows its owner's belief toward the price; an unfilled one moves it (a
  buyer offers more, a seller asks less), within a third and three times the
  good's worth.
- **Labor moves.** A little of each town's workforce drifts every day from the
  worst-paid trade to the best-paid, within limits set by the land. This is
  what keeps supply in line with demand (Doran & Parberry's agents change
  jobs).
- **The trading house.** One more agent per town, with no workers. It keeps a
  couple of days of the town's use of every good, buys from adventurers and
  merchants at a spread below what it believes things are worth (less for
  what it has too much of), sells to them above, keeps the inns, pays
  bounties, and pays out its surplus as wages. That last is how the gold
  adventurers bring back reaches the townsfolk.
- **Named characters** never join the auction; they deal with the trading
  house at once, at its quotes, worse the less they understand the townsfolk's
  tongues.
- **Merchants** plan from a price book: what each town's house paid and asked
  when they last saw it (or heard from another merchant). They weigh margin,
  staleness, what rivals are already hauling there, and the danger of the road
  against their nerve, load up, and go. Arbitrage is what ties the towns'
  prices together.
- **Troubles** (failed harvests, mine collapses, rich veins, blight, beasts
  on a road) change output or close a road to anyone planning a journey.
- **The ledger.** Gold is only created (founding, newcomers' purses, treasure
  found, treasure assayed) or destroyed (lost with the dead, upkeep paid out
  of the towns) through the ledger; everything else is a transfer. A test
  checks that the gold held equals what was minted less what was burned.

### 4.10 Generations: lives with a beginning and an end

Built in Phase 8 (`src/sim/systems/lifecycle.ts`, `death.ts`, `social.ts`).

- **Callings.** Every named character is an adventurer, a merchant, one of the
  townsfolk, or a child. Only adventurers and merchants are scheduled. Townsfolk
  and children have the activity `living` and are handled in one daily round,
  so a town full of retired heroes and their children costs next to nothing.
- **Ages.** Each people has a lifespan, an age of adulthood, the age range its
  first adventurers start at, and a fertility. From 60% of a lifespan the years
  tell (might, agility and toughness wane a little each birthday); from 75%,
  the yearly risk of death of old age climbs steeply. A people can be marked
  `ageless` (undead, later).
- **Promotion and demotion.** Adventurers and merchants are still promoted
  from a town's commoners (§4.2), from the people most short of its share, so
  the long-lived peoples don't take over the adventurers as humans age out.
  Adventurers retire, through age, wealth, a family, or broken nerve, to a trade
  in town (innkeeper, smith, weapons master, farmer, clerk) or to the merchant's
  life; they keep their memories and friends. Lone townsfolk of a crowded
  people may move on, which takes them out of the world without a death.
- **Families.** Two free characters who love each other (high mutual affinity
  and familiarity, a friend bond) may become lovers (`Opinion.lovers`, since
  0.3.1), and lovers may later marry; across peoples only rarely, never close
  kin. A couple in its fertile years conceives only on days the two are in the
  same place, at its people's fertility (scaled up for those days, and down for
  unwed lovers), less the fuller the people's settled young already are (that
  density dependence is what keeps each people's numbers level). Both carry
  `expecting` until the child is born, a gestation later (`gestationDays` by
  people: 270 for humans, 300 dwarves, 330 centaurs, 360 elves), where a parent
  is in town. Children
  blend their parents' stats and traits with a mutation, take a parent's family
  name and weapon, are likelier to have the gift if a parent did, and come of
  age as adventurers (while the world needs them; with a parent's grudges, and
  a vow against a parent's killer) or in a parent's trade.
- **Inheritance.** Someone who dies at home with a living spouse or children
  leaves them their purse and gear, legendary items included; elsewhere,
  legendary items stay where they fell. A purse with no heir is burned.
- **Legends.** Renown is level, legendary finds and fearsome kills. A dead
  character whose renown passes a floor and outshines 90% of those who died
  before becomes a legend: a legendary event, a place in the halls, and a tale
  others tell in taverns. Legendary items grow rarer the more of them there are.

### 4.11 A living world

Built in Phase 9 (`src/sim/gen/geography.ts`, and `systems/weather.ts`,
`wilds.ts`, `raids.ts`, `lords.ts`, `dread.ts`).

- **Generation is a pure function of the seed**: `generateMap(seed, size)`
  returns an ordinary map definition (regions, places with coordinates,
  roads), drawn from its own random stream, so the simulation never knows
  whether its map was made by hand or by the generator. Regions are the
  Voronoi cells of scattered hearts; each place belongs to the nearest.
- **Decisions look near.** A large world has seventy places; a character
  weighs a journey only to the dozen nearest by road, and home. Roads keep,
  per starting place, one Dijkstra search's results (times to everywhere, and
  the way), until a road closes or opens.
- **The dread are characters**, not creatures, with the calling `dread`: they
  fight with the same rules, gear, spells and levels as anyone, with their
  species' vitality multiplying their health and their level adding to their
  blows. Like townsfolk and lords they are never scheduled; the daily round
  mends them and sends them on raids, and they fight only when found.
- **Creature fights generalized**: any fight can have characters and
  creatures on side 1, and records where its creatures came from (a
  dungeon's population, a band roaming a place, or a fortress's garrison), so
  each one slain thins the right count. Delves, waylayings on the road, raids
  and patrols share it.
- **Weather and seasons only on generated maps.** The starter map has no
  regions, so its harvests and breeding stay as they were, and the tests that
  use it keep their numbers.

### 4.12 Cultures and myths

Built in Phase 10 (`src/content/cultures.ts`, `src/sim/systems/myths.ts`).

- **A culture pack is data on a culture**: who it raises and what it calls
  them, arms, titles, gods, place-name parts, dungeon kinds, a haunting
  creature. Every other content table already carried culture tags, so the
  pack only has to name its own items, creatures and spells.
- **Culture is upbringing, and it is decided once**: a character takes the
  culture of the town they are raised in, if its pack takes in their people,
  else their people's own; children take a parent's. Names, starting arms
  and which spells they can learn follow from it.
- **Myths are world state, not text**: a myth records a place, what it tells
  of (a kind of creature, or one of the dread), the culture that tells it,
  and its toll. Their names are put together by the text layer. Deaths
  toward a myth are kept as omens keyed by place and creature.
- **Local names stay in the text layer**: the simulation knows species and
  culture; "dvergr", "ronin" and the gods prayed to are looked up from the
  culture when prose is written, so the same event reads differently by
  region without the simulation knowing.

### 4.13 World settings and content packs

Built in Phase 11 (`src/sim/model/settings.ts`, `src/content/packs.ts`).

- **Settings are chosen once, when a world is made**: size, danger, magic,
  the peoples included (humans always are) and a cap on how many may be alive
  at once. They live in the world and its saves and travel in links
  (`?danger=deadly&peoples=human,dwarf&cap=400`). Danger makes every dungeon a
  step gentler or deadlier and sets how many of the dread rise; magic scales the odds of
  being born gifted; the cap holds back newcomers and children. Anything left
  out is the default, so old links make the same worlds.
- **A content pack is a JSON file** (format `ironside-dawn/content-pack`) that
  adds creatures, loot, weapons, armor, trinkets, spells, dungeon kinds,
  cultures with their culture packs, and more names for existing cultures.
  `packs/slavic.json` is the example.
- **Packs only add.** Everything is checked before anything goes in: the
  format, ids (no clashes with what is there), dice notation, and every
  reference (drops to loot, dungeons to creatures, culture packs to arms,
  peoples and dungeons). A pack that fails is refused whole, with the reason.
- **Packs go into the content tables for the whole process**, before the
  world is made, so the generators and systems need no new code paths. A
  worker runs one world, so that is safe; the page installs the same packs
  so its text can name what they add. A pack id can be installed once per
  process: the same pack again is a no-op, a different one with that id is
  refused until a reload.
- **Worlds remember their packs**: a save carries the packs themselves, so
  it loads anywhere; a link names them by id (`packs=slavic`), and works
  wherever those packs have been added. Packs added from a file are kept in
  the browser. The headless runner takes `--pack <file>`.

### 4.14 Crime, and word of it

Built for 0.3.0 (`src/sim/systems/crime.ts`, `notoriety.ts`, `outlaws.ts`).

- **Crimes against the nameless.** Besides robbing and killing named
  travelers, outlaws hold up caravans on roads between towns (at the end of a
  spell of lurking, likelier on busy roads), steal from shops and rob trading
  houses at blade point by day, break into houses by night, make a nearby
  town's farms pay, and spoil stores for spite. The take comes out of the
  town's agents (§4.9): the trading house's gold and stock, the trades'
  purses. Stolen goods ride in `cargo`, with the towns they came from in
  `stolenFrom`, and are sold to a fence (40% of the going price) in any other
  town that doesn't bar the thief. Each crime is recorded (`Character.crimes`,
  capped) with its kind, place, town, worth and whether anyone knows who did
  it, for restitution and sentencing later. An outlaw lies low for some days
  after any crime, and works a town only once a month.
- **Occasional crime.** Someone who is no outlaw may steal (theft by day,
  burglary by night) when they have one of the reasons that tempt people into
  crime, a conscience that gives way, need or greed, and it looks safe: not
  their home town, a town that doesn't eye them, a good chance of getting
  away, and months since the last time. Caught, they pay a fine on the spot,
  or are outlawed if they can't.
- **Word travels.** A known crime is heard at once by its town (the one it
  was against, or the nearest within three days). Word then sets out for
  every town within ten days' road (twenty for a murder), arriving after
  about one and a half times the road's travel time (`World.news` holds what
  is still on its way; the daily job delivers it). Each town keeps what it has
  heard of each person (`Character.notoriety`): a heat that halves each year,
  counts of crimes and murders, and the worth taken. Nearer towns weigh a
  crime more than farther ones.
- **Standing** follows from that: _suspected_ (prices 20% worse, honest folk
  wary, no one joins them), _unwelcome_ (no inn, no trade but fences,
  unwelcome to linger, posters up for hunters), _barred_ for anyone known to
  have murdered (the guards turn them away; a town that bars someone inside
  puts them out). Outlaws favour towns that haven't heard of them, and hunters
  only chase outlaws their town has heard of. `reputation` now holds only
  good standing, from deeds like claiming a bounty.
- **Ways out** (`justice.ts`). _Restitution_: an outlaw with no murder on
  their record or known anywhere, with some honor, who has tired of the life
  (no crime for three months, doors shut in half the towns that know them, or
  a heavy bounty), may pay, in any town with a court, what they took from
  each town, with a quarter in interest and a quarter (at least 10) in fines;
  the record is cleared and the bounty lifted, but each town's heat is only
  brought down to _suspected_. _Heads_: killing an outlaw pays nothing on the
  spot; an adventurer or merchant takes the head (`Character.heads`) and
  claims the bounty in any town that has heard of the outlaw, split evenly with
  their party there, the posting town's trading house paying what it can and
  the claiming town the rest. A head kept 90 days, or its carrier's death,
  loses it and the bounty. _Taken alive_: a hunter with the craft (stealth and
  awareness) may lay a trap on reaching the quarry instead of attacking, or,
  in a hunt, try a takedown when a blow leaves the outlaw at a quarter of their
  health or less (`Encounter.out` gains `captured`). Captives are stripped of
  most of their gold (held by the captors, `Captivity.gold`) and their gear (to
  the captors' packs, legends aside), and travel as `accompanying` their
  captor (`Character.escorting`), who heads for the nearest town that would
  pay. Each leg of road they may escape (level and agility against the
  escort's size and level). Delivered, the bounty pays two and a half times
  over, the seized gold goes to the town, and the captive stands trial. Since 0.3.1 the hand-over
  takes one to three hours, the escort waiting on it (`Captivity.deliverAt`);
  then the captive is `jailed` with sentence `trial` until the court sits, three
  to ten days later at ten in the morning.
- **Justice.** The court tries a prisoner on what is known of them: the most
  any town has heard (`knownRecord`), never crimes nobody pinned on them. A
  known murderer is `jailed` with sentence `death` and put to death three to
  ten days later (death cause `executed`, with the town culture's `method`:
  hanging by default, beheading, the axe, arrows, the chasm or stoning).
  Anyone else serves a year, a quarter year per known crime (attempts
  included) and a year per 500 gold taken, fifteen at most; prisoners can die
  inside (3% a year, death cause `prison`) or of old age. Freed, they are no
  outlaw, each town's heat is settled down to _suspected_, and they adventure
  again or retire (`character.retire`, reason `prison`), likelier the longer
  they served, the older and the more timid. A prisoner a murder is pinned on
  while inside is sentenced again, to death.
- **Crimes unheard of.** Crimes against named people are pinned on the culprit
  only by chance (`identifyChance`): a base by place (town 0.8, wilds 0.55,
  dungeon 0.35), more for each witness (victims who live, the victim's
  companions still standing, bystanders) and for how well they know the
  culprit, less by up to 30% for stealth (`slipOf`). Face-to-face crimes against
  the nameless slip by half that. A murder nobody pins is `Unsolved`
  (`World.unsolved`): it comes to light after about a year on average, by which
  time it is news like any other. With no witnesses at all, the killer may hide
  the body (`Death.hidden`, a `crime.conceal` event): then it comes out after
  about four years, and 60% never do. Avengers rise only for murders known at
  the time. The player always sees what happened; the towns don't.
- **The record.** Each character keeps their dealings with justice in
  `Character.justice` (`Judgment`: turned, reformed, captured, escaped,
  delivered, sentenced with charges and method, freed, head taken, bounty
  claimed or lost), so life stories don't depend on events still being in the
  log. A killing's `DeathCause` records the weapon and whether it was murder;
  `Death.pinnedAt` when an unseen murder came to light. Restitution pays each
  known crime's take once, to the town it was against.
- **Balance** (0.3.0 step 9). Temptation scales with how many outlaws are at
  large (three times with none, half again with one, worked out once a day).
  Bounties of 200 or more raise a posse (`rallyAgainst` with no limit on the
  leader's level, and hunts weigh the posse). Hunters who find their quarry
  gone may follow a trail (`trailOf`, within 16 road hours, 25% plus awareness
  over 200). A hunted side's flee difficulty rises by 9 (`CORNERED_PENALTY`).
  After two years an outlaw the towns shut out may flee (`considerFleeing`,
  death cause `departed` with `fled`), twice as likely with blood on their
  hands; one nobody knows of may stop. Restitution needs a year on the road and
  180 days quiet, at 1% a day times honor.

### 4.15 Body and soul: effects, faith, illness, curses (0.4.0)

_As built (0.4.0, ROADMAP.md "0.4.0 — Body and Soul: the body"; working notes
and the 0.3.2 baseline in `BODY-AND-SOUL-0.4.md`):_

- **Lasting effects** (`systems/effects.ts`, `effects-core.ts`, kinds in
  `content/effects.ts`). `Character.effects` holds timed `Effect`s, each with
  `mods` on aspects (max health and stamina as shares, attack, defense and
  attributes as points, recovery as a share, nerve), a `fadeFrom` from which
  its strength falls evenly to nothing at `until`, and, for a curse that comes
  with a worn thing, the `itemId`. A kind is a cost (spell and trap costs:
  dizziness, drains; they stack to a cap per aspect) or not (only one carried;
  a new one replaces it only if stronger now). Nothing ticks: `aspectOf`
  reads them where they matter (stats, the fighter, recovery, maxima), and
  `expireEffects` drops them at each decision. `courageOf` is bravery plus
  nerve plus a little faith, used wherever someone flees, presses on, delves,
  hunts or weighs a spell's risk. `grant` gives the world's effects (fine
  beds, a night at home, feasts and meals, luck, tonics, shrine blessings, a
  near death, a long march) at their kind's strength and length, told as a
  trivial `character.effect`.
- **Faith** (`systems/faith-core.ts`, `faith.ts`). `Character.faith` 0–1,
  `faithPeak`, `sins` (what a priest can give back) and `lastPrayer`. It starts
  by culture, the town's piety (hashed from the world seed: never stored),
  traits and chance, or from the parents; the grave, infernal and dread have
  none. It moves with prayer, memorable deeds (diminishing), narrow escapes,
  crime, grief, poverty and absence, and drifts daily toward each person's
  nature (`natureOf`, also hashed). Priests are a count by town size and
  piety, never stored. Life stories put it in words (`faithWord`).
- **Illness** (`systems/illness.ts`, sicknesses in `content/illness.ts`).
  `Character.illness` holds the sickness and its course; a `sick` effect
  carries what it does. `lifecycleDay` works out each town's sickness level
  once a day (season, the sick there, the town's care, any plague) and runs
  `illnessDay` for everyone: catching (by `frailty`: hardiness, toughness,
  age, effects) or the course (death by `mortality`, recovery). Deaths come
  only to those at rest somewhere, as with old age. The sick buy remedies
  (a good) where they can; a town's `careIn` (remedies in stock, its healers'
  skill, hashed, and its wealth) lowers its sickness and tends its townsfolk.
- **Plague** (`systems/plague.ts`). `World.plagues` keeps the last thirty,
  raging and past. `plagueDay` (in `lifecycleDay`) may start one, takes its
  daily toll of the town's counts, spreads it by road within four days, and
  ends it; a town is spared fifteen years after.
- **Curses** (`systems/curses.ts`). Curses are effects; `cursesDay` puts on
  the curse of a worn cursed thing (`Item.curse`) and takes it off with it,
  throws such a thing away once its curse is noticed, and now and then takes
  the cursed to the wise folk. Priests lift them at prayer. The mark cools
  every meeting and most courtships.
- **Hardship** (`systems/hardship.ts`): `WorldSettings.hardship`, optional so
  older worlds read as normal, scales catching sickness, festering, plague
  outbreaks and curses.
- **Saves**: version 8 (`toLastingEffects`): statuses become effects; every
  character gains faith from their nature, a hardiness, no illness and no
  draughts; every market believes in the new goods; no plagues yet. A 0.3.2
  save is kept as a fixture.
- **Caches and identity.** Gear totals are cached per `Equipment` object, so
  anything that changes what someone wears must replace the object (as
  `takeGear` and lifting a cursed thing do), or a world run straight on and
  one saved and loaded would part ways.

### 4.16 Beasts and storms: allies, shapes, local weather (0.4.1)

_As built (0.4.1, ROADMAP.md "0.4.1 — Body and Soul: beasts and storms";
decisions and the baseline in `BODY-AND-SOUL-0.4.md`):_

- **Allies** (`systems/allies.ts`, kinds in `content/allies.ts`, creatures
  in `content/creatures.ts`). `Character.allies` holds at most one fighter
  (a war hound or tamed wolf or warg) and one scout (a hawk), each with a
  name, health, fights lived through and food money owed. Bought at the
  trading house as a service (`payHouse`, not a good), tamed on the hunt
  pastime, inherited by kin. A fight's sides carry them as ordinary creatures
  with a `tie` (`AllyTie`: a character's own, or a soldier `lent` by the lord
  whose lands these are, for raids and some hunts); `alliesBreakOff` sends
  them off when their owner is out; their kills credit nobody's tally
  (`combat.kill` with `ally`). `alliesDay` heals, feeds (paid in town; lost
  unpaid) and ages them. A hawk may spot an ambush or a waylaying ahead
  (`hawkSpots`).
- **The moon** (`core/moon.ts`): pure, a 30-day cycle from world time,
  full on the nights of days 14 to 16; a night belongs to the day it begins.
- **Forms** (`Character.form`): another creature's fighting numbers until a
  moment; `adventurerFighter` uses them, and a character in a form casts no
  spells and drinks no draughts. Some creatures are stronger by night
  (`CreatureDef.nocturnal`).
- **Lycanthropy** (`systems/lycanthropy.ts`). Werewolves come and go in the
  wild places of forest and hills (`werewolvesDay`). A wounding bite is noted
  on the encounter (`bitten`) and may pass the curse at the fight's end
  (`Character.lycanthropy`). The daily job schedules a `moon.rise` job on
  full-moon days while anyone carries it; then each turns or is locked away,
  and may `prowl`. A killing in a form goes to `beastKilled`, not
  `onCharacterKilled`: notoriety without a crime, then a bounty, and hunters
  treat the hunted afflicted as they do outlaws (`huntOptions`), except that
  they never take them alive. A cure is kept as a deed.
- **Local weather** (`systems/weather.ts`, kinds in `content/biomes.ts`).
  `Location.localWeather` overrides the region's for a while: squalls (storm,
  downpour, fog, calm), a lair's gloom while its master lives (renewed
  daily), and a raiding horde's. `travelFactor`, `harvestFactor` and the
  fight (storms, gloom; fog's `cover` in `fightRound`) read it; nothing ticks.
- **Saves**: version 9 (`toBeastsAndStorms`): no allies, no curse, no forms
  and clear skies. A 0.4.0 save is kept as a fixture.

### 4.17 The dead and the taken: souls, kidnapping (0.4.2)

_As built (0.4.2, ROADMAP.md "0.4.2 — Body and Soul: the dead and the
taken"; decisions and the baseline in `BODY-AND-SOUL-0.4.md`):_

- **Souls** (`systems/souls.ts`). `Location.souls` counts the souls
  lingering at a place, and `Location.haunted` whether its dead have risen,
  set when the count reaches `GHOST_SOULS` and cleared only when it falls to
  nothing. `World.namedSouls` keeps named characters' souls by name (capped,
  each also in its place's count), with their killer. `soulOnDeath` (called
  from `die`) decides: a lich's horde takes the soul; a death in town or at a
  fortress passes on unless it was a murder; otherwise about half linger,
  swayed by faith, the murdered always. `soulsDay` (in the daily job) raises
  and holds a haunted place's ghosts (`ghostOf`: by the place's culture) in
  its `roaming`, where `roam` leaves them bound, buries a sacked town's dead,
  brings priests, and lets a named soul go when its killer is dead.
  `faithfulPass` (on arrival) and `freeLair` (when one of the dread falls)
  lay souls to rest too. `feedLich` gives a lich a level per so many souls,
  up to a cap, and `hordeGrowth` speeds its lair's regrowth. Haunted places
  may curse delvers as places with dark tales do.
- **Kidnapping** (`systems/kidnapping.ts`). `World.kidnappings` holds each
  captive: the kidnapper, a named victim or one of the nameless of a town,
  the hideout, the deadline and the ransom. A named captive's activity is
  `held` (they make no decisions; `isHeld` counts it); the kidnapper lurks
  at the hideout until the deadline. `considerKidnapping` (from
  `considerCrime`) takes one of the nameless; `takeAlive` (in `reportAttack`,
  for ambushes) takes a named victim at the killing blow, the encounter's
  `taken` carrying them until `carryOff` at its end. `kidnapDay` resolves
  them: a dead or captured kidnapper frees the captive (a rescue, credited),
  a named captive may escape, kin or the town's house may pay, and at the
  deadline the captive is let go (named ones `broken`, an effect) or killed
  (a murder). `rescueAfterHunt` frees a fleeing kidnapper's captive and
  raises their bounty. `kidnapping` is a crime kind, with heavy heat and
  bounty, and adds years at sentencing.
- **Saves**: version 10 (`toSouls`): no souls anywhere, nothing haunted, no
  lich fed, nobody held. A 0.4.1 save is kept as a fixture.

### 4.18 Magic of five kinds (0.5.0)

_As built (0.5.0, ROADMAP.md "0.5.0 — The Magic Update: the five kinds";
decisions, measurements and the baseline in `MAGIC-0.5.0.md`, the spell list
in `SPELLS-0.5.0.md`):_

- **Kinds** (`content/magic.ts`). `MAGIC_KINDS` (high, divine, druidic, dark,
  low), each with its skill (`kindSkill`: arcana for high) and how it is come
  by. `affinitiesOf` gives each culture's leaning to each kind, which weighs
  blessings at birth, what is taken up and how fast it is learned
  (`learnPace`). `opposed` keeps divine and dark apart. A character's
  `blessing` is one kind or none, drawn from their culture at birth, and half
  the children of the blessed share it.
- **Spells** (`content/spells.ts`). Each has a kind, a culture (or generic), a
  target (self, an ally, the party, a foe, all foes), an effect, how long it
  lasts, its costs, including a lasting cost (`content/effects.ts`: weary,
  sapped, withered), the skill it needs, its casting time, and whether it is
  cast in battle, out of one or both. Content packs may add spells.
- **Learning and mastery** (`systems/mastery.ts`). `learnByWay` turns hours of
  study (an academy), devotion (a shrine, for the blessed or the faithful and
  clean), nature (the wilds) or folk learning (the tavern) into skill in a
  kind, and `learnSpells` (`systems/magic.ts`) teaches every spell the skill
  allows. `Character.mastery` holds each spell's mastery, 0 to 100, and when
  it was last cast: study brings it to `PASSIVE_CAP`, casting the rest
  (`honeByCasting`), slower the more spells known, and `wearDisused` lets an
  uncast spell slip after a year.
- **Casting** (`systems/magic.ts`). `cast` rolls the outcome (success,
  partial, failure, backlash; a working spell may backfire), pays the costs,
  practises the kind and hones the spell, and emits the event, as Notable when
  the spell is great or a backfire wounds (`SimContext.emit` takes an
  importance beside the type's default). `chooseSpell` weighs each spell in a
  fight by its odds and what it would do, against its costs (`spellCost`) and
  a swing of the weapon; damage counts as many swings as it deals, or as
  finishing a foe. In a fight (`systems/combat.ts`) a spell may be cast on an
  ally, over the party or at all foes; boons and banes are `Effect`s, one of
  each at a time (`systems/effects.ts`), a creature's bane is its
  `FighterState.hex`, and a spell with casting time waits in
  `Encounter.casting` until it goes off, unless a blow breaks it.
- **Daily magic** (`systems/daily-magic.ts`). `tendParty` lets a party's
  casters cast at the moments they share (going into a delve, after a won
  fight, at a stop on the road), and the `cast` action (`systems/decide.ts`)
  lets anyone hurt or spent cast instead of resting. `chooseDailySpell` never
  picks a spell that might kill its caster.
- **Told** (`text/describe.ts`, `text/biography.ts`). `spellPart` is a spell's
  name as a segment coloured by its kind; the card lists spells with their
  mastery.
- **Saves**: version 11 (`toFiveKinds`): the gifted become blessed in their
  culture's strongest kind, with their arcana as its skill; arcana becomes
  high magic's skill; and every spell known is kept, mastered as well as
  their arcana was. A 0.4.2 save is kept as a fixture.

---

## 5. UI ↔ simulation boundary

- The simulation runs in a **Web Worker** behind a `SimHost` interface:
  `start()`, `pause()`, `setSpeed()`, `save()`, `load()`, `query(...)`. Phase 1
  may run it on the main thread behind the same interface, then switch to the
  worker before the population grows.

  _As built (Phase 6, `src/host/`):_ the **engine** runs the clock, the log
  floor, follow mode, fast-forward and the queries. It knows nothing about
  workers: it takes messages and posts messages, so tests drive it in Node
  with a hand-cranked timer. `worker.ts` wires it to the worker, and the
  **remote host** on the main thread keeps a copy of what the UI shows all the
  time (status, the log, every name and place) and turns requests into
  promises. The protocol is about a dozen typed messages, written by hand
  rather than with Comlink. Answers to requests are **world slices**, shaped
  like the world (characters, parties, bounties by ID), so UI code reads them
  as it read the world.

- **Playback buffer**: at Real-time and Minute speeds the engine runs a
  quarter of a real second ahead and lets events out when the shown clock
  reaches them, sending updates 25 times a second, so blows land on time
  rather than in bursts.
- **Display throttling**: more than 250 new log entries in one update are
  thinned, keeping the notable, the followed and the latest, and the rest
  becomes a digest line ("…and 3,412 minor happenings across the realm").
- The worker pushes **batched new events** and **small throttled snapshots**
  (clock, counts, the followed character) to the UI about **5–10 times per
  second**, no matter how fast the sim runs. The UI never re-renders per
  event.
- Detail views (a full character sheet, a market's order book) are fetched **on
  demand** with `query()` calls, so the full world never has to be copied to
  the main thread.
- The log is virtualized, so its length doesn't slow down rendering.

---

## 6. Persistence

- A save is `{ version, seed, config, world }`, serialized and stored in
  IndexedDB. It can also be exported or imported as a file (compressed JSON at
  first; switch to a binary format only if saves get large).
- The save version is checked on load, and a save from an earlier version is
  brought up to this one by a chain of migrations, one step per version (see
  below).

_As built (Phase 6):_ a save holds the world with its maps and sets encoded as
tagged plain data, the state of every random stream, the population target,
and the chronicle plus the 2,000 most recent everyday events. Loading it and
carrying on gives exactly the history the world would have had without
stopping; a test compares the two. A 500-adventurer world a year in is about
3.5 MB of JSON, 0.7 MB gzipped. Saves live in two IndexedDB stores (a list and
the data), so listing them is cheap. While a world runs it is autosaved once a
minute and whenever the tab is hidden, one autosave per seed; opening a link to
a world you've watched carries on from its autosave. Opening the app with no
world named shows the main menu (0.2.0): a new world, the saved ones, and
Continue for the one last saved.

_Across versions (0.1.1):_ every save since 0.1.0, the first release, keeps
loading. `SAVE_VERSION` is bumped only when the shape of saves changes, and
each bump adds a step to `MIGRATIONS` (`src/sim/save.ts`) that brings a save of
the version before up to the new one, filling in anything new with a default.
A loaded world keeps all it has, and carries on under the new version's rules.
Saves from test versions before 0.1.0, and from versions newer than the one
running, are refused with the reason. A saved game also records the version
that wrote it and the version its world was begun in, kept as it is carried
on, since a link replays a world's history only in that version.

Links carry that version (`v=0.2.0`). `SAME_HISTORY_SINCE` (`src/host/version.ts`)
names the last release that changed how a world turns out from its seed; a link
from it or any later version up to the one running replays the same world, and
one from elsewhere is opened with a note that it turns out differently. A test
(`src/sim/history.test.ts`) holds a month of one seed's history by hash, with
the release it has held since, and fails if history changes without that
marker being moved. Between releases a change to history moves the marker
to the coming version ahead of its release; `HISTORY_VERSION`, the later of
the marker and the running version, is what new worlds and their links are
stamped with, so they aren't mistaken for the last release's. Save files
exported by each release that changed the shape of saves are kept in
`src/sim/fixtures/`, and every one is loaded, run on and saved again in the
tests. Files are gzipped JSON
where the browser can compress.

---

## 7. Testing and tooling

- **Unit tests** for pure pieces: RNG distributions, dice parsing, the
  combat resolver, price updates, and memory eviction.
- **Determinism test (in CI):** run seed `N` for one in-game year twice and
  assert identical event-stream hashes. This catches accidental use of
  `Math.random()`, `Date.now()`, or unordered iteration.
- **Headless runner:** `npm run sim -- --seed 42 --years 50 --report` prints
  world-health metrics: population, deaths by cause, median level, total gold,
  price index, and items in circulation. Emergent systems tend to spiral
  (everyone dies, gold inflates, one hero ends up owning everything), and this
  is how those problems get caught.
- **Statistical tests:** Monte Carlo checks such as "a level-5 fighter beats an
  average goblin 85% ± 5% of the time", so balance changes are deliberate.
- **CI:** GitHub Actions runs typecheck, lint, tests, the determinism check, and
  a build.

---

## 8. Performance budget (targets, not guarantees)

| Scale                           | Target                                            |
| ------------------------------- | ------------------------------------------------- |
| 200 characters, 30 locations    | 1 in-game year simulates in < 5 s headless        |
| 1,000 characters, 100 locations | Smooth at every tier up to Season in the browser  |
| 500 characters, fast-forward    | 10 in-game years in ≤ 5 real minutes (§4.2)       |
| UI                              | 60 fps scroll/interaction regardless of sim speed |

The strategies are listed in §4.2. Beyond those built in from day one
(scheduler, named vs. statistical population, silent detail), only optimize
after the headless profiler shows a real bottleneck.

---

## 9. References and inspiration

- **Dwarf Fortress** (legends mode, world history generation) for emergent
  history and chronicles.
- **RimWorld** for storytellers, moods, and relationships from simple rules.
- **Caves of Qud** for procedural history and lore.
- **Doran & Parberry, "Emergent Economies for Role Playing Games" (2010)**, a
  model of agents with private price beliefs trading through a
  bid/ask clearinghouse. It is the starting point for the economy (Phase 7).
- **Ultima Online's original ecology**, a cautionary tale: it was cut because
  players disrupted it faster than it could balance itself. It shows why the
  headless balancing harness is needed.
