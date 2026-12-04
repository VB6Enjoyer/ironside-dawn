# World Design

This is the setting bible: what the world is, who lives in it, and the rules
that make it feel the way it should. Technical design is in
[`ARCHITECTURE.md`](ARCHITECTURE.md); the build order is in
[`ROADMAP.md`](ROADMAP.md).

---

## 1. Setting and tone

**Medieval, low-ish fantasy.** The world is grounded: steel, horses, plague,
bad roads, and long winters. A sword wound can kill anyone, heroes included.

- **Magic is real but rare and expensive.** Few people can cast at all, and
  every spell costs the caster something (§4).
- **Many peoples, little mixing.** Humans, elves, dwarves, centaurs, demons,
  undead and more each mostly keep to their own lands, kin, and tongues.
- **No one is good by species.** Some peoples lean toward malice, but any
  individual can be a saint, a bandit, or a murderer (§3).
- **The year has four seasons** of 90 days each: Thaw, Highsun, Harvest and
  Deepwinter. Seasons will matter for travel, harvests and creatures (Phase 9).
- **Mythology grows in later.** The world is divided into regions inspired by
  real-world civilizations, each with its own myths, creatures, weapons, and
  magic (§6). This comes after the core loop works.

---

## 2. Beings: peoples and creatures

There are two kinds of beings. The split matters for both design and
performance.

|          | **Peoples** (sapient)                                                    | **Creatures**                                                     |
| -------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Examples | Humans, elves, dwarves, centaurs, demons, liches, revenants              | Wolves, wargs, giant spiders, skeletons, zombies, imps            |
| Model    | Full **Character**: personality, memory, relationships, skills, language | Lighter **Creature**: species template, stats, behavior instincts |
| Can be   | Adventurer, merchant, bandit, lord, warlock, boss…                       | Prey, threat, beast of burden, a dungeon's population             |

Every sapient being uses the same Character model, whether it is a human
adventurer, an elven archer, a bandit chief, or a demon warlord. Nobody is
hard-coded as "enemy". Hostility comes from attitudes, morality, and history
(§3). A bandit human and a demon raider are both just characters whose
choices make them dangerous.

### Initial peoples

| People               | Leaning                | Homelands                     | Notes                                                                                      |
| -------------------- | ---------------------- | ----------------------------- | ------------------------------------------------------------------------------------------ |
| **Humans**           | Varied                 | Plains, river valleys, coasts | Most numerous and adaptable. Short-lived, quick to breed and to quarrel.                   |
| **Elves**            | Mostly benign, aloof   | Old forests                   | Long-lived, slow to trust. Above-average magical aptitude.                                 |
| **Dwarves**          | Mostly benign, insular | Mountains, deep halls         | Hardy, long memories (grudges included). Master smiths.                                    |
| **Centaurs**         | Varied, tribal         | Steppes, open grassland       | Fast travelers, natural caravan guards or raiders.                                         |
| **Demons**           | Malevolent by nature   | Blighted wastes, rifts        | Strong, cruel, often magically gifted. Mostly appear as raiders, cult masters, and bosses. |
| **Undead (sapient)** | Malevolent by nature   | Barrows, ruined cities        | Liches and revenants: ageless, patient, and they remember everything.                      |

As built (Phase 8), humans live about 70 years and come of age at 16, dwarves
250 years and 30, elves 600 years and 50. The longer a people lives, the fewer
children it has: a human couple is about three times as likely to have a child
in a year as a dwarven one, and nine times as likely as an elven one.

As built (Phase 9), centaurs live about 90 years, come of age at 14, speak
Windspeech, and travel half as fast again as anyone on foot. The sapient
undead and demons are the **dread**: liches, revenants and demon lords, each
alone in its lair, ageless, hated by every people and hating them back.

The **lesser undead** (skeletons, zombies) and **lesser demons** (imps,
hounds) are _creatures_, not characters. They are often under the command of a
sapient one.

More peoples come later (candidates: orcs, goblins, halflings, giants,
merfolk), along with the region-specific ones from §6.

### What a species defines (data, not code)

- Stat modifiers and body traits (size, speed, darkvision…).
- Lifespan and aging curve. Undead don't age.
- Homeland biomes and typical settlement types.
- Native language(s).
- **Baseline attitudes** toward each other species, e.g. dwarves → elves:
  wary; everyone → demons: hostile.
- **Disposition distribution**: where individuals tend to land on the morality
  traits (§3).
- Magical aptitude: the chance of being born with the gift.

---

## 3. Morality, outlaws, and hostility

Species shift the odds; individuals decide.

- Each character has **morality traits** (e.g. compassion ↔ cruelty, honor ↔
  treachery) in addition to the rest of their personality. A species' disposition
  shifts the _distribution_ those traits are rolled from. It doesn't fix
  them.
  - Most humans are decent. Some are not.
  - Demons and the sapient undead are malevolent by nature: their
    distributions sit far toward cruelty. (Whether rare exceptions should be
    possible is an open question, §7.)
- **Circumstances push people.** Poverty, greed, a lost family, or a grudge
  combined with low honor can turn a failing adventurer into a **bandit**,
  **thief**, or **murderer**. Success, friendship, and a home can pull someone
  back toward a decent life.
- **Consequences**: crimes damage reputation, towns post **bounties**, and
  bounty hunters and wronged friends come looking. An outlaw may die, hide,
  lead a gang, or (rarely) go straight.
- **Hostility between two beings** is computed, never a fixed flag:
  `species attitude + personal morality + their relationship + whether they share a language`.
  Two strangers of different peoples who can't understand each other are far
  more likely to come to blows.

---

## 3b. Body and soul (0.4)

What happens to a person, beyond wounds:

- **Lasting effects.** A good night in the best room, a night at home, a feast,
  a fine meal, a lucky find, an alchemist's tonic, a shrine's blessing: good
  effects that come from what is rare, costly or lucky, and fade. A near
  death leaves someone weakened for days, a long march worn out.
- **Faith.** Everyone but the dead and the damned has some: skeptic, doubter,
  believer, devout; or faithless and corrupted, for those who lost it. It runs
  in families and towns, grows with prayer and narrow escapes, wears down
  with crime and grief, steadies the nerve, and lets priests help.
- **Sickness.** Fever, winter cough, a festering wound, and now and then the
  plague. Winter and crowded, poor towns breed it; remedies, good healers and
  wealth keep it down. Most get over it; the very old often don't.
- **Curses.** Ill luck, a wasting, a weakness, or the mark that makes people
  shy away: from cursed things in the deeps, haunted places, the undead, the
  dread, or a murdered soul's last breath. Priests and wise folk can lift
  them, time eases the lesser ones.

- **Allies (0.4.1).** War hounds and hawks bought in town, wolves and wargs
  tamed on the hunt, and soldiers a lord lends against raids and to hunters.
  A hound fights at its owner's side and grows loyal; a hawk spots danger on
  the road. They eat, grow old, are mourned, and pass to the family.
- **The moon and the werewolf's curse (0.4.1).** One moon for the world, full
  three nights in thirty. A werewolf's bite can pass its curse; under the
  full moon the afflicted turn beast and may kill, unless they lock
  themselves away. Their killings are the beast's, not murders, but towns
  that learn of them grow wary, and hunters come. Priests can cure it, if
  not too late.
- **Weather over one place (0.4.1).** Squalls, fog and calms over a single
  place for hours or days, and the unnatural gloom the dread draw over their
  lairs and the towns they raid. It slows or speeds the roads, hides
  ambushes, sways fights and harvests, and emboldens the undead.
- **Souls (0.4.2).** The unburied dead, and the murdered above all, may
  linger where they fell; faith helps a soul pass on. Where enough gather,
  the dead rise (ghosts, or yūrei and draugar in their own lands) and stay
  until every soul is laid to rest by priests, the faithful, or the fall of
  the dread. A murdered soul rests when its killer dies. Liches feed on the
  souls their hordes take.
- **Kidnapping (0.4.2).** Greedy, hard-hearted outlaws take people for
  ransom: mostly the nameless, now and then someone beaten in an ambush.
  Paid, the captive comes home; unpaid, most are let go broken by it, and a
  few are killed. Hunters can free them, and some slip away.

Magic acts through all of it in 0.5.0.

## 4. Magic

**Magic is a high-risk, high-reward tool.** It can turn a fight, and it can
also wreck the caster.

### Who can cast (0.5.0)

Magic comes in **five kinds**, each with its own skill, its own way in, and
its own spells (`MAGIC-0.5.0.md`, `SPELLS-0.5.0.md`):

| Kind    | Learned by                                                                      | Leaned to by                        |
| ------- | ------------------------------------------------------------------------------- | ----------------------------------- |
| High    | Study at an academy only: slow, for the clever and strong-willed                | Deepholders, the steppe, the cities |
| Divine  | Devotion at a shrine, for the divinely blessed or the deeply faithful and clean | The north and the islands           |
| Druidic | Study, or a bond with nature from time spent in the wilds                       | Elves, the steppe, the islands      |
| Dark    | Study                                                                           | The grave and infernal              |
| Low     | Folk learning at the tavern: easy, but shallow without an affinity              | Deepholders and the north           |

- **A blessing** in one kind is rolled at birth (humans 7.5%, elves 20%,
  centaurs 4%, dwarves 3%), drawn by the culture's leanings, and half the
  children of the blessed share it. The blessed learn their kind faster and
  further.
- **Holy and dark** are never held together, and the grave and infernal never
  hold divine.
- **Mastery** is per spell, from 0 to 100. Learning brings a spell to half;
  the rest comes only from casting it, slower the more spells one knows, and
  a spell left unused for a year slips. A lifelong mage far outclasses a
  young one.

### The cost

Every spell has a **cost profile**: one or more prices paid on casting.

| Cost           | Effect                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------- |
| **Stamina**    | Drains the stamina pool (also used for fighting and travel). Running out means collapse. |
| **Health**     | Direct HP loss. Blood magic.                                                             |
| **Stat drain** | Temporary loss of an attribute (e.g. −Dexterity for hours: shaking hands, clumsy blade). |
| **Dizziness**  | A status effect: penalties to accuracy, defense, and further casting.                    |

Divine, druidic and dark spells also leave a **lasting cost** for some hours
(0.5.0): the caster is weary, sapped or withered, and each casting adds to it.
Possible later additions: _madness_ or _corruption_ from forbidden arts, and
_permanent scars_ from catastrophic backlash.

Cost scales up with the spell's power and down with the caster's mastery. A
novice pays dearly for a spark, while an archmage shrugs off the same spark
but still bleeds for the big spells.

### Casting

A casting roll (the kind's skill and the spell's mastery vs. its difficulty,
modified by current condition) gives one of these outcomes:

- **Success**: the effect lands and the cost is paid.
- **Partial**: a weaker effect, full cost.
- **Failure**: no effect, cost paid anyway.
- **Backlash**: no effect, and an extra cost is paid on top.
- **Backfire** (0.5.0): a spell that works may turn the wrong way: a bolt
  strikes its caster, a heal wounds, a ward falls on a foe. The better
  mastered, the rarer.

Casting while already dizzy or drained makes backlash more likely, which is
where the gamble gets interesting.

### Spells (0.5.0)

Forty-one spells, common to a kind or of one culture's tradition
(`SPELLS-0.5.0.md`): bolts, heals, wards and quickening; boons over a whole
party and banes on foes; spells that strike all foes at once; and boons cast
out of a fight that last hours. Casters use them in battle and in daily life:
a party's casters lay boons going into a delve, heal after a fight and ease
the weary on the road. High magic takes rounds to cast, and a blow can break
it.

### Why this works for the simulation

The utility AI (`ARCHITECTURE.md` §4.5) weighs a spell's expected payoff
against its cost given the caster's current state. That produces believable
behavior without scripting: cautious mages hold back, reckless ones
gamble, and a desperate caster with 3 HP throws a spell that might kill them.
That last one makes a good log line.

---

## 5. Regions, separation, and languages

### Peoples keep to themselves

- Each people has **homeland regions**. Settlements are mostly
  single-species.
- **Mixed places are rare and notable**: border trade towns, mercenary
  companies, and outlaw camps where nobody asks questions.
- Characters **prefer their own kind** when socializing, forming parties, and
  marrying. Familiarity can overcome that over time, and those cross-species
  friendships are the stories worth watching.

### Language as a skill

- Every people (and later every culture) has a **native language**.
  Proficiency in each language is a skill from 0 to 100.
- Language affects:
  - **Encounters**: whether a tense meeting can be talked down (parley,
    surrender, bribe, warning) or turns into a fight.
  - **Trade**: whether a deal happens, and at what price (Phase 7).
  - **Bonds**: friendship and courtship across a language barrier are slow and
    rare.
  - **Information**: rumors, directions, and warnings only travel to those who
    understand them.
- Languages are learned through **exposure** (time spent among speakers) and
  **teaching**. A dwarf caravan guard who has spent ten years on the elven
  roads will eventually be able to haggle in Elvish.
- Open question: is there a **trade tongue** (a pidgin spoken badly by many
  merchants), or does it emerge naturally? (§7)
- So far (Phase 5) there are three tongues: **Common** (humans), **Sylvan**
  (elves) and **Deeptongue** (dwarves). Common is human speech, not a trade
  tongue, though it gets around because humans live in every town. A
  character can hold a conversation at 30 and is fluent at 70.
- In trade (Phase 7) a character's prices depend on how well they understand a
  town's people, weighted by how many of each people live there: up to 40%
  worse for someone who speaks none of their tongues. Brindlemoor is mostly
  dwarven and Saltmere mostly elven, so merchants who travel learn Deeptongue
  and Sylvan, and do better for it. No pidgin has been needed so far: Common
  does that job in practice.

---

## 6. Cultures and mythology (later phases)

The long-term vision: the generated world is made of **regions inspired by
real-world civilizations, past and present**, each with its own mythology and
culture. That flavor runs through names, weapons, creatures, magic, and
beliefs.

Each region is defined by a **culture pack** (pure data):

- **Name generators** for people, places, and things.
- **Arms and armor** tables (a Japonic region favors katana, naginata, yumi).
- **Bestiary**: region-native creatures and peoples (youkai in a Japonic
  region).
- **Magic tradition**: what magic looks like there and which spells and costs
  are common.
- **Myths and deities**: who is worshipped and feared, and the legends people
  tell.
- **Settlement and architecture vocabulary** for location names and
  descriptions.

### Sketches (illustrative, not final)

| Inspiration      | Arms                               | Creatures & peoples                                | Magic flavor                                  |
| ---------------- | ---------------------------------- | -------------------------------------------------- | --------------------------------------------- |
| **Japonic**      | Katana, naginata, yumi             | Kitsune, kappa, oni, tengu, yūrei                  | Talismans and wards, onmyōdō-style divination |
| **Norse**        | Sword, axe, seax, spear            | Draugr, trolls, jötnar, dvergar, álfar             | Runes, seiðr                                  |
| **Hellenic**     | Xiphos, dory, aspis                | Centaurs, harpies, cyclopes, satyrs                | Oracles, mystery cults                        |
| **Slavic**       | Axe, sabre, flail                  | Leshy, rusalka, domovoi, witches of the deep woods | Folk charms, hexes                            |
| **Mesopotamian** | Sickle-sword, spear, composite bow | Lamassu, utukku, lilitu                            | Incantations, clay-tablet wards               |

As built (Phase 10), the **Japonic** and **Norse** packs exist; the others
are sketches still. Culture packs cover clusters of regions in a generated
world, and the peoples living there take up their ways: Norse dwarves are
_dvergar_ and elves _álfar_, while a Japonic land raises humans only. The gods
are believed in and prayed to at shrines, but don't answer (question 4 below
stays open). Local legends grow out of what happens: a creature that keeps
killing at a place becomes "the kappa of the Kawazu Crossing" to the folk of
the land, who keep away.

A species can appear in several cultures with local variation. Norse
_dvergar_ and _álfar_ are local takes on dwarves and elves, and centaurs
naturally belong to a Hellenic-inspired region.

**Principles:** _inspired by_, not historical simulation. Draw on real myths
with respect and avoid caricature. Every region should feel like its own place,
not a costume.

### Hooks built in from day one

Cultures come late, but the plumbing comes early so they don't require a
rewrite:

- Every content entry (name list, weapon, creature, spell) carries a **culture
  tag**. Generators take a culture as input.
- Phase 1 ships **one** culture (generic medieval) so the code path exists
  and gets exercised from the start.
- Characters carry both `species` and `culture` from Phase 1. Species is
  biology, culture is upbringing: an orphaned elf raised among humans carries
  a human blade.

---

## 7. Open world questions

1. Can a demon or sapient undead ever be benevolent (very rarely), or is their
   nature absolute?
2. Is there a common trade tongue, or only native languages plus whatever
   characters learn?
3. Which peoples join after the initial six?
4. **Gods**: are they real (divine magic, miracles, avatars) or only believed
   in? This affects mythology, religion, and the magic system.
5. Should magic be able to cause **permanent** harm (scars, lost limbs,
   madness) on catastrophic backlash?
