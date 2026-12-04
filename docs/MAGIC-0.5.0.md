# Magic overhaul (0.5.0): working notes

> **0.5.0 shipped (2026-12-04).** What it built is in `ARCHITECTURE.md` §4.18
> and `WORLD.md` §4. This file stays open for 0.5.1 and 0.5.2, and is retired
> with 0.5.2.

A temporary working document for the magic update, 0.5.0 to 0.5.2. It
records how magic worked before and what was wrong with it, and the design
for what replaces it, in full. The plan in steps is in `ROADMAP.md`. When
0.5.2 ships, what was built moves into `WORLD.md` §4 and `ARCHITECTURE.md`,
and this file is retired.

**Scope.** Magic was first planned as 0.4.0. It moved to 0.5.0 so that the
systems it rests on come first, each useful on its own: 0.3.2 makes today's
magic visible and measurable, and the three 0.4 releases build lasting
effects on characters, faith, illness and curses (0.4.0); allies in battle,
shapeshifting and local weather (0.4.1); and souls and kidnapping (0.4.2)
(`ROADMAP.md`). Section 3 below lists what 0.5.0 needs
of them.

---

## 1. Magic as of 0.3.1

### How it works

- **The gift**, rolled at birth: humans 5%, elves 18%, dwarves 3%, centaurs
  6%, liches always, demons 50% (`src/content/species.ts`, `giftChance`). The
  world's magic setting scales it (rare ×0.4, normal ×1, common ×2.5), and a
  child of a gifted parent has it 35% of the time (`src/sim/gen/people.ts`).
  The setting changes nothing else.
- **Arcana**, one skill from 0 to 100, is all casting rests on. The gifted
  start at 15–30; everyone else at 0.
- **Study** is the only other way in: the `study` pastime, only in a town with
  an academy (25–60% of towns, by biome), only for the gifted or someone with
  wits or spirit 14 or more. It gives 0.25 arcana an hour (twice for the
  gifted). Each cast adds 0.3.
- **Learning is automatic**: on reaching a spell's arcana threshold, it is
  learned (`learnSpells` in `src/sim/systems/magic.ts`). No teachers, books or
  choices. Generic spells and the caster's own culture's tradition only.
- **Eight spells** in four kinds of effect (`src/content/spells.ts`):
  - Generic: Ember Bolt (damage 2d6, arcana 15), Mend Flesh (heals the caster,
    paid in their own health, 25), Quickening (+2 attack and defense for the
    fight, 35), Ward of Ash (absorbs damage, 45).
  - Japonic: Foxfire (damage, 20), Ofuda Ward (ward, 40).
  - Norse: Thunder Rune (damage 2d8, 30), Rune of Warding (ward, 40).
  - Content packs may add spells, but only of the same four kinds: damage,
    heal, quicken, ward.
- **Casting**: d20 plus arcana/10, spirit modifier, +1 if gifted, less for
  being dizzy, drained or wounded, against the spell's difficulty: success,
  partial (half effect), failure, or backlash (a natural 1, wider when dizzy
  or drained). Costs: stamina, health, a temporary stat drain, dizziness;
  mastery cuts them to as little as 40%. A backlash doubles the costs, burns
  for 1d6, and can kill.
- **Choosing to cast** (`chooseSpell`): only in a fight, each round; every
  affordable spell is weighed (odds times benefit, less costs and risk) and
  cast if it beats a plain swing.

### Measured (30 years, 20 adventurers; 10 years, 200 adventurers)

|                                    | alpha (20) | bravo (20) | echo (200) |
| ---------------------------------- | ---------- | ---------- | ---------- |
| Gifted, of all who lived           | 4 of 111   | 2 of 91    | 35 of 501  |
| Anyone who ever cast               | 6          | 9          | 44         |
| Spells cast                        | 2,662      | 4,153      | 2,666      |
| Casts by the top 3 casters         | 86%        | 85%        | 30%        |
| Fights with a cast                 | 4.5%       | 6.7%       | 7.2%       |
| Ember Bolt's share of casts        | 83%        | 58%        | 53%        |
| Mend Flesh casts                   | 5          | 64         | 9          |
| Casts by dread masters             | 17         | 1,215      | 112        |
| Backlashes / casters killed by one | ~8% / 0    | ~12% / 1   | ~8% / 0    |
| Living adventurers with arcana     | 3 of 20    | 3 of 20    | 20 of 198  |

### Limits and issues

1. **Hidden.** A cast and a spell learned are _Normal_ events: shown only at
   Real-time, Minute and Hour speed, so at Day, Season, Max or in a skip
   nothing of magic shows. The chronicle (Notable and up) never mentions it,
   not even a killing blow by spell.
2. **A handful of mages.** In a small world 2–9 people ever cast in 30 years,
   and three do 85% of it. Study needs a rare trait and an academy town.
3. **One spell does the work.** Every caster ends up knowing all four generic
   spells, but Ember Bolt is most casts. Healing is self-only and paid in
   health, so it is almost never worth it; Quickening is rare.
4. **Combat only, and only for oneself.** No casting outside fights: no
   healing after one, no help on the road or in delves, nothing for the town.
   No healing, warding or quickening an ally; no area spells.
5. **No creature casts.** Dread masters cast the generic spells; monsters
   never do. Liches and demons have no spells of their own (their cultures
   have no tradition), so a lich throws the same Ember Bolt as an apprentice.
6. **No magical world around it.** No teachers or schools beyond "an academy
   town", no spellbooks, no magic items that cast, no tie to the economy
   (reagents and alchemists only make healing draughts), no standing for
   mages, no forbidden arts.
7. **Learning is automatic**, so there is no specialization: every mage of a
   culture ends up with the same kit, and neither personality nor path shapes
   their magic.
8. **The costs barely bite.** Backlash kills a caster about once a world in
   30 years. `WORLD.md` lists ideas never built: exhaustion lasting days,
   madness or corruption, permanent scars.
9. **The world setting is thin.** "Magic: common" only makes the gift likelier;
   nothing about how strong or dangerous magic is, or who may study it.

**Fixed in 0.3.2:** part of 1 and 3. Learning a spell, felling a strong
creature (level 4 and up) by spell and a death by spell are now _Notable_;
other spell kills name the spell, and a backlash is its own event, still
_Normal_ (measured at 18–25 a world-year, a Notable backlash would have been
half the chronicle). Mend Flesh costs stamina and a little health and is
weighed higher when hurt: 221 casts by 35 who knew it in four 30-year worlds,
against 94 by 24. `npm run audit:magic` measures all of this.

the d20 roll with partial and backlash outcomes, the
cost profiles, the utility weighing of spells, culture traditions, and spells
from content packs.

---

## 2. The design for 0.5.0

### Five kinds of magic

Each kind of magic has its own difficulty to learn, is concentrated in
different peoples and cultures, and has its own effects, costs and ways of
casting.

#### High Magic

- **Source:** the ambient energy of the universe, ley lines, the fabric of
  reality itself.
- **Learned only by study.** It takes logic and willpower, spellbooks,
  complex gestures, incantations and the like.
- **Highly powerful, highly costly, and slow to learn.**
- **Dangerous to cast in combat**, because it takes a lot of concentration and
  time (casting time; concentration that can be broken).
- **Uses:** damage, healing, buffing, debuffing, illusionism, and more.

#### Divine Magic

- **Source:** a blessing at birth, or strong faith. It can sometimes be
  inherited by the children of the blessed.
- **Cast by petition:** prayer, devotions and vows.
- **Requires the right personality traits and a life clean of crime and sin.**
- **Mostly healing and buffing; especially powerful against demons and the
  undead.**
- **Its strength depends heavily on the caster's morality and faith.** It is
  not as costly as other kinds, but hard to bring to its full power without a
  life of deep devotion.
- **Faith:** a hidden attribute for now, for those who can use divine magic.
  It will matter for a later religions and cults update.

#### Druidic Magic

- **Source:** nature: control of the earth, animals, spirits and seasons.
- **Especially common among elves.**
- **Obtained by** a blessing, by study, or through a connection with nature.
- **Uses:** healing; turning living beings to one's side (wild beasts aiding
  in battle); shapeshifting; weather manipulation.

#### Dark Magic

- **Source and nature:** death, decay, sacrifice, pain, and dark dimensions.
- **Especially common among the undead and demons**, but possible for certain
  individuals born with a dark blessing. Those born able to cast it should be
  _very_ few.
- **Obtained by** a dark blessing at birth, or by study.
- **Great destructive power, and restorative power for the undead and
  demons.**
- **Grows by absorbing the souls of the dead:** humans, dwarves, elves,
  centaurs, and high-level demons. Also by dark rituals, sacrifices and
  murder, which are among the main ways to improve it.
- **Seen as immoral and dangerous by most humanoid peoples:** its casters are
  usually shunned, or at least treated with caution, whether they were born
  with it or chose to learn or use it.
- **The road to crime:** a dark caster whose traits make them value their
  magical career highly is likelier to become an outlaw, murdering, or
  kidnapping people for sacrifice.

#### Low Magic

- **Source:** hidden connections between objects, words and intentions.
- **Mundane and not hard to learn, but very inefficient, prone to fail, and of
  little use.** Only a few casters reach a decent success rate or decent
  effects. Much inferior to the other kinds.
- **Obtained by** learning it, or by being born with certain affinities.
- **Folk magic, used in everyday life, with small effects:** voodoo, healing
  rituals, curse removal, burning a lock of hair to sever a bond, and the like.
- **Examples:** curing an illness; a debuff, such as a voodoo spell on someone
  a character holds a grudge against, leaving them slightly weaker in their
  next fight.

### Holy and dark are opposites

- Divine (holy) and dark magic are polar opposites and cannot coexist.
- **Nobody can learn both.**
- **Casters of the two are very unlikely ever to form a positive
  relationship.**

### Magic in everyday life

- Magic becomes commonplace in day-to-day life, used outside combat by those
  who can cast: curing illness, healing, easing fatigue, and more.
- **Restoring and buffing, of oneself or of party members, in combat or out
  of it.** For example, a caster raises a health buff on their party before
  entering a dungeon, lasting a few hours, at the cost of leaving themselves
  weaker or sluggish.
- **Magic must always cost something,** so it is never an easy way out of
  everything.

### Learning and mastery

- **Several kinds in one life:** a character may learn several kinds of
  magic over their life, given the blessings and/or the interest and the time
  to study (never both holy and dark).
- **Mastery grows with study, use and years:** the more someone studies a
  kind of magic, the more they use it, and the longer they have known it, the
  less casting costs them, the likelier their spells succeed, and the stronger
  their effects.
- **Lifelong mages:** a character who gives their life to magic can become a
  very strong mage. Elves in particular, with their long lives.

---

## 3. What the design needs that the world doesn't have yet

Most of these are now built first, in the three 0.4 releases (`ROADMAP.md`);
0.5.0 then puts magic on top of them.

Found while writing the above down; each is folded into a step of the plan.

- **Illness.** Curing illness needs illnesses: today there are wounds,
  exhaustion, dizziness and stat drains, but no sickness. A simple model (a
  fever, an infected wound, a wasting curse) gives the healing kinds something
  to cure.
- **Curses.** Curse removal and voodoo need curses as a condition, laid by
  low or dark magic and lifted by low, divine or druidic.
- **Lasting effects on others.** Buffs and debuffs that outlast a fight (the
  party buff before a delve, the voodoo before a fight) need timed statuses
  that anyone can carry, not only the caster.
- **Targets.** Spells today hit one foe or the caster. Allies, the whole
  party, all foes, and someone far away (voodoo) are new.
- **Casting time and concentration**, for high magic: a spell that takes
  rounds, and can be broken by a blow.
- **Summoned allies.** Beasts aiding in battle need creatures fighting on a
  character's side; fights already allow creatures on either side.
- **Shapeshifting.** A druid in beast form: a different set of fighting
  numbers for a while.
- **Weather.** The world already has seasonal weather by region; a druid
  turning it is new.
- **Souls.** Dark magic grows by taking souls of the dead: who died near a
  dark caster, and of what people.
- **Kidnapping.** Taking someone alive for a sacrifice can reuse the capture
  of 0.3.0 (traps, takedowns, escorts), turned to a dark caster's ends.
- **Faith.** A hidden attribute, and what raises or lowers it: devotion
  (prayer at shrines, a pastime that exists), vows, sin (any crime).
- **Content fields.** Cultures need affinities per kind of magic (with
  defaults for content packs), and creatures a mark of which are intelligent
  and which kinds of magic they may cast.
- **Saves.** One `gifted` flag and one `arcana` skill become several kinds of
  aptitude and skill: a save version bump, and a migration that maps the old
  onto the new (the gifted and their arcana to high magic, most likely).

## 4. Decisions

Settled on 2026-11-22, answering the first round of open questions.

### Affinities by culture

Every people and culture may learn any kind of magic, except that the grave
and infernal can never learn divine magic. Each culture has its own common
affinities, which make its people likelier to take up, and to be blessed in,
certain kinds. Cultures' traditions are flavors within the five kinds, not
kinds of their own.

| Culture  | Leans to                                         | Notes                                                        |
| -------- | ------------------------------------------------ | ------------------------------------------------------------ |
| Generic  | no real affinity; slightly more for low and high |                                                              |
| Sylvan   | druidic, strongly; dark, slightly                |                                                              |
| Deephold | low and high; less for the other three           | Less given to magic overall: dwarves are rarely mages.       |
| Steppe   | druidic and high                                 | Less given to magic than elves or humans, more than dwarves. |
| Japonic  | druidic (less than sylvan); divine, slightly     |                                                              |
| Norse    | low and divine (pagan), slightly; dark, a little | Divine may later split into sub-types (pagan among them).    |
| Grave    | dark, very strongly                              | Can never learn divine magic.                                |
| Infernal | dark, very strongly                              | Can never learn divine magic.                                |

Content packs that add cultures will need to say their affinities; a culture
that doesn't gets the generic ones.

The traditions already in the game become flavored spells within the kinds.
A first proposal, to review when spells are written: Foxfire (spirit-fire) as
druidic, Ofuda Ward as divine, Thunder Rune as divine (pagan), Rune of
Warding as low.

### Blessings, and the world's setting

- ~~**Blessings are rare:** about 1 in 100 adventurers is born blessed.~~
  Superseded in the second round: a rate by people.
- **Half pass on:** a child of a blessed character has a 50% chance of being
  born with the same blessing.
- **One dial for now:** the world's magic setting stays a single dial. A dial
  per kind of magic comes later.

### Low magic among the townsfolk

- **Yes: townsfolk can practice low magic** (village wise folk), which makes
  it the most common magic in the world. Their success rate and power are
  low.
- **They may help or hinder adventurers:** healing or buffing adventurers they
  like or who are famous, cursing or debuffing outlaws and controversial
  figures.
- **This is rare, not common.** For example, when an outlaw visits a town, its
  people might try to curse them, leaving them slightly weaker in battle for a
  few hours: about a 1 in 20 chance.

### A divine caster who sins

It depends on the sin.

- **Small crimes** (theft, vandalism and the like) make divine power fade. It
  takes time, penance, prayer and restitution to return to its former
  strength.
- **The deliberate murder of an innocent** makes divine power vanish entirely,
  with a high chance (over 90%), or, with a low chance (under 10%, depending on
  the caster's knowledge and traits), corrupts it into dark magic.
- The religions update may deepen this later.

### Shunning dark casters

Dark casters are judged through the same standing towns already keep
(suspected, unwelcome, barred), weighed against everything else known of them.

- **Some command of dark magic** makes someone suspected.
- **A known dark mage** becomes unwelcome in most places.
- **Barred** only if known to have killed or sacrificed people to feed their
  power.
- **Weighed against known deeds:** a dark mage known for rightful or heroic
  acts may be seen with some neutrality.

### Creatures that cast

- **Regular intelligent creatures** may have a low chance of using certain
  kinds of magic: some skeletons cast very basic dark spells, for instance.
  Unintelligent creatures never do: a giant rat cannot use magic. Creatures
  will need a mark of which are intelligent, and which kinds they may cast.
- **Bosses**, demons and undead above all, are quite likely to know magic, and
  with decent power.

### Second round (2026-11-22)

#### Blessings

- **The blessing rate rises instead,** by people: humans 7.5%, elves 20%,
  centaurs 4%, dwarves 3%. These replace the earlier "1 in 100". _Confirmed
  after the 0.3.2 trials below,_ with centaurs lowered from the 5% first
  proposed, since inheritance carried them above humans.
- A child of a blessed character still has a 50% chance of the same blessing:
  a family trait, passed down like any other. _Confirmed_ by the century
  trial below.

**Trial in 0.3.2** (`npm run audit:magic -- --blessings ...`, today's gift
chances against the new ones, same seeds):

|                           | Today (5 / 18 / 6 / 3) | New (7.5 / 20 / 5 / 3) |
| ------------------------- | ---------------------- | ---------------------- |
| 4 worlds of 100, 20 years |                        |                        |
| Gifted: human             | 5.6% (51 of 903)       | 9.2% (89 of 971)       |
| Gifted: elf               | 18.8% (49 of 260)      | 24.4% (65 of 266)      |
| Gifted: centaur           | 5.8% (16 of 278)       | 6.5% (16 of 246)       |
| Gifted: dwarf             | 6.3% (10 of 158)       | 2.5% (4 of 163)        |
| Anyone who ever cast      | 171                    | 193                    |
| Casters among adventurers | 19% at any time        | 23% at any time        |
| 8 worlds of 20, 30 years  |                        |                        |
| Anyone who ever cast      | 94                     | 91                     |
| Casters among adventurers | ~4 of 20               | ~4 of 20               |

(Today: human / elf / centaur / dwarf.) The gift runs about a fifth above
its rate, because a gifted parent's child has it 35% of the time; at the
planned 50% that rises further and compounds over a century. Study still
gives a quarter to a third of all casters, so in a small world the new
rates are lost in the noise; they show in a big one, where humans become the
most gifted people by number (4 humans to each elf) and elves stay the most
gifted by share.

**Inheritance at 50%, over a century** (4 worlds of 100 adventurers, 100
years, the new rates; the gifted share among those born in the world, by when
they were born, and among the living at the end):

|                    | Human 35% | Human 50% | Centaur 35% | Centaur 50% |
| ------------------ | --------- | --------- | ----------- | ----------- |
| Born, years 0–25   | 13.4%     | 11.3%     | 12.8%       | 20.5%       |
| Born, years 25–50  | 13.7%     | 15.3%     | 23.1%       | 22.2%       |
| Born, years 50–75  | 13.0%     | 12.3%     | 9.8%        | 24.4%       |
| Born, years 75–100 | 11.7%     | 13.9%     | 9.5%        | 28.2%       |
| Living at the end  | 8.7%      | 10.2%     | 8.6%        | 14.3%       |

(About 120–170 humans and 40 centaurs born in each span.) No runaway: the
share born gifted settles near twice the rate and does not climb from one
generation to the next, and everyone who ever cast (641 against 642) is the
same at both settings. What holds it down is that most people come into the
world grown (half of all humans) with the plain rate, and a gifted parent
mostly marries someone without the gift. Elves have too few children (about
13 every 25 years in four worlds) for inheritance to matter to them, and
dwarves too. Centaurs move most: at 50% their children run 20–28% gifted
and the living end at 14%, above humans, where their place is between
humans and dwarves. Worth watching once the blessing kinds land. Should a
later version make the world mostly born rather than arriving (fewer
newcomers, or a closed-world setting), check this again.

#### Against power creep

- **One effect of each type at a time; effects don't stack.**
- **The cost lasts as long as the effect:** a buff that lasts six hours leaves
  its caster weakened or sluggish for six hours.
- **Effects fade before they end.** Each lasting effect has a moment after
  which it starts to fade, set by the caster's mastery, losing strength bit by
  bit until it is gone. For example, a buff of +20 health for 6 hours: cast by
  a weak mage, it starts to fade after 2 hours, losing 1 health every few
  minutes; cast by a strong mage, it holds full for 5 hours.
- **Backfire.** Besides failing, a spell can backfire: it does the opposite of
  what was meant (a +20 health buff becomes a −20 debuff; a bolt meant for a
  foe strikes the caster). About 5% by default, made likelier by lack of
  experience or arcane power, by curses, by debuffs and the like, and less
  likely the more power and experience a mage has. It never goes away
  entirely: a deterrent against using magic casually. (This is apart from the
  backlash of today's system, a failure that costs double.)
- **Herbalists and alchemists:** the trades' own magic is of a higher average
  quality than an adventurer's, which justifies the trade (what they brew and
  tend is worth buying even for those who cast).

#### Performance

- Agreed: effects are statuses with an end time, checked lazily; casting
  outside combat is one more option in the existing decisions, not a separate
  pass; speed is measured at every step.

#### Old spells and content packs

- **The eight spells keep their names,** so saves, deeds and old live-feed
  events still read. Each is catalogued under a kind of magic (a first
  proposal is in "Affinities by culture" above; the four generic ones under
  high magic).
- **Content packs** are dealt with as they come: new fields get defaults.

#### Townsfolk's magic, in aggregate

- Townsfolk aren't simulated moment to moment, so wise folk are a town-level
  count, as the trades are, set by the culture's low-magic affinity. They act
  as the town: toward a visiting outlaw, a famous or well-liked adventurer.

#### Mastery

- **Mastery is per spell,** and grows with study, use and the passage of time.
- **Breadth costs depth:** an experienced mage may learn many spells of many
  kinds, but is then unlikely to master any.
- **Passive means reach about half:** up to about 50% of a spell's mastery
  comes from study and time; beyond that, only from actively casting it.
- **Disuse wears it down:** years without casting a spell lower a mage's
  proficiency with it, so nobody keeps full mastery of a spell they have long
  stopped using.

#### Faith

- Tied to what exists: faith grows by prayer at shrines, to the gods of the
  character's culture. This is the springboard for a future "Religion and
  Cults" update. (Faith itself is built in 0.4.0.)

#### Dark magic's victims

- **Through the crime system:** most sacrifices are unnamed people taken from
  towns or the roads, a crime like those of 0.3.0, raising notoriety and
  bounties; named victims now and then.
- **Kidnapping is hard,** much harder than murder.
- **A rescued victim makes a bounty:** if someone kidnapped is rescued, a
  bounty on the kidnapper has a good chance of being posted at once.
- **A dark mage may capture an adventurer,** very rarely, after beating them in
  a fight: like a bounty hunter taking an outlaw alive, but a little more
  dangerous for the dark mage.
- **The worth of a sacrifice:** an adventurer gives far more power than a
  townsperson; a mage far more still; a divine mage most of all.

#### Tone

- Restrained, as the crime lines are, but the player must be able to tell
  what happened: the common word may be "they were never seen again", but the
  live feed makes it clear the person was sacrificed.
- A dark mage's life story counts their sacrifices ("sacrificed seven people
  to the dark gods", or whatever fits the lore).

#### Divine casters against the dread

- Divine casters are central to bands against the dread, and more vulnerable
  for it: the dread target them first.

#### Illusions and outlaws

- Illusion magic can help outlaws (slipping into a town that bars them, going
  unrecognized at a crime), but must not let an outlaw go uncaught forever:
  it costs, can be seen through, wears off, and a failure gives them away.

#### Weather

- Local, never a whole region, and quite costly.

#### Summoned beasts and beast forms

- Built on the combat engine as it is: beasts join the caster's side as
  ordinary fighters, and a beast form swaps the caster's fighting numbers for
  a while. (The mechanisms are built in 0.4.1.)

### Third round (2026-12-03)

The last open questions, and seven that came up once 0.4 was built, settled
with the split into three releases.

- **Which kind a blessing is:** the chance of a blessing is by people, and its
  kind is drawn from the culture's affinities (a blessed elf is most likely
  druidic). The dread and bosses are apart from it.
- **What an affinity does:** it makes someone likelier to take up a kind
  (study it, seek it out), quicker to learn it, and likelier to be blessed in
  it.
- **How many blessings:** at most one at birth; any number of kinds may be
  learned later, never both holy and dark.
- **Backlash and backfire:** both kept, backfire the rarer.
- **The spell list for each kind** is drafted in 0.5.0, with costs and
  durations, and reviewed before it is built.
- **Today's mages:** the gifted become blessed in the kind their culture leans
  to; the arcana skill becomes high magic; the spells they know keep working
  under their new kinds. Old saves load so.
- **Dark magic and lingering souls (0.4.2):** a dark caster can feed on the
  souls lingering at a place, emptying it, so haunted places become dark
  mages' feeding grounds; they also take the souls of those they kill.
  Feeding on a haunting is a dark act, counted toward shunning if known.
- **Summoned beasts:** a temporary ally (0.4.1's allies), fighting for the
  spell's duration, then gone; one at a time, beside a kept hound or hawk.
- **Druids' weather:** calm, fog and downpour over one place (0.4.1's local
  weather), local and costly; gloom stays the dread's, and storms stay
  natural for now.
- **Magic and the werewolf's curse (0.4.1):** divine magic can cure it as a
  priest does, by the caster's power and the afflicted's faith, with the same
  limits (harder after three moons, never after a year); low magic can try,
  and seldom succeeds.
- **Sacrifice through kidnapping (0.4.2):** a dark mage uses the same
  machinery but asks no ransom: the captive is held a few days, then
  sacrificed (a murder), unless rescued or escaped; the soul feeds them,
  worth more for an adventurer, a mage, a divine mage.

#### Three releases

0.5.0 is split into three releases, each playable and released on its own,
built on one branch and sent to `main` in one release pull request, as 0.4
was; each keeps large worlds no more than about 10% slower than the release
before.

- **0.5.0, the five kinds:** who holds each kind, learning and mastery, the
  spell list, effects and costs, and casting on others, in battle and in
  daily life.
- **0.5.1, magic in the world:** the townsfolk's low magic, curses laid and
  lifted by magic, cures (sickness, the werewolf's curse), summoned beasts,
  beast forms, druids' weather, and the trades' better magic.
- **0.5.2, holy and dark:** shunning dark casters, dark magic fed by souls and
  sacrifice, divine power and sin, holy and dark at odds, divine casters
  against the dread, illusions and outlaws, and creatures that cast.

## 5. Open questions

All settled (§4, third round). The questions below are kept as they were read
before they were settled.

- **Which kind a blessing is.** Read as: the chance of a blessing is by people
  (second round), and its kind is drawn by the culture's affinities (so a
  blessed elf is most likely druidic). The dread and bosses are apart from it
  (see creatures that cast).
- **What an affinity does exactly.** Read as: it makes a character likelier to
  take an interest in a kind (to study it, to seek it out), quicker to learn
  it, and likelier to be blessed in it.
- **How many blessings one person may have.** Read as: at most one at birth;
  any number of kinds may be learned later (never both holy and dark).
- **Backlash and backfire.** Today's backlash (a failure that costs double
  and burns) and the new backfire (the opposite effect) are both kept, or
  backfire replaces backlash. Read as: both kept, backfire the rarer.
- **The spell list for each kind.** To be drafted at step 4, with costs and
  durations, and reviewed before it is built. (Settled: drafted in 0.5.0,
  reviewed before it is built.)

## 6. The baseline for 0.5.0

Magic as 0.4.2 leaves it, before any of 0.5.0's systems:
`npm run audit:magic` for eight 20-adventurer worlds over 30 years and four
200-adventurer worlds over 10 years.

|                                                            | 8 × 20, 30 years             | 4 × 200, 10 years           |
| ---------------------------------------------------------- | ---------------------------- | --------------------------- |
| Gifted, by people: human / elf / dwarf / centaur           | 6.0% / 18.0% / 3.9% / 9.6%   | 3.8% / 17.1% / 2.1% / 10.6% |
| Casters, by culture: sylvan / norse                        | 27% / 16% of those who lived | 20% / 15%                   |
| Casters, by culture: steppe / generic / deephold / japonic | 9% / 10% / 9% / 6%           | 9% / 6% / 2% / 5%           |
| Casters among the living adventurers, at a look            | 2–7 of 20                    | 15–32 of 197                |
| Casters who learned by study, not the gift                 | 31 of 89                     | 61 of 188                   |
| Fights with a spell cast                                   | 5–24%                        | 6–8%                        |
| Casts by the three busiest casters, in a world             | 54–92%                       | 22–77%                      |
| Casts on a creature / on themselves / on a person          | 41,027 / 16,589 / 17         | 7,934 / 2,780 / 76          |
| Casts outside a fight                                      | none                         | none                        |
| Spells known: one / two / three / four or more             | 9 / 7 / 12 / 61 casters      | 32 / 29 / 16 / 111          |
| Casts that drew blood / left the caster dizzy / drained    | 11% / 74% / 5%               |                             |
| Ember Bolt's share of all casts                            | 63%                          | 61%                         |
| Living casters' arcana at the end, median                  | 85                           | 64                          |

What it means for 0.5.0:

- **Magic belongs to a few.** In most small worlds three casters cast most of
  the spells, and Ember Bolt is three casts in five: the kinds and the spell
  list must spread magic over more people and more spells.
- **Nobody casts on anyone else, or outside a fight:** both start at nothing.
- **Mastery is already near the top:** half the living casters have arcana of
  85 or more after thirty years, and most know four spells or more. Per-spell
  mastery, and breadth costing depth, will pull that down on purpose.
- **Costs are felt in the moment and gone in minutes:** three casts in four
  leave the caster dizzy, but no caster is ever found carrying a cost at a
  monthly look. Costs lasting as long as the effect will change that.
- **The sylvan and the norse already lead** (elves by the gift, the norse by
  their runes), close to the affinities settled for them.

## 7. After the five kinds (0.5.0 step 2)

The same eight 20-adventurer worlds over 30 years, once magic had its five
kinds and the blessings were drawn by culture:

|                                                          | Baseline                   | Step 2                                                                 |
| -------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------- |
| Blessed (gifted), by people: human / elf / dwarf / cent. | 6.0% / 18.0% / 3.9% / 9.6% | 9.2% / 20.4% / 3.9% / 3.6%                                             |
| Casters who ever lived                                   | 89                         | 36                                                                     |
| Blessed / holding any skill, by kind                     | (one kind)                 | high 11 / 35, divine 14 / 14, druidic 24 / 58, dark 3 / 3, low 13 / 27 |
| Casts by kind: high / divine / druidic / low             | all high but a few         | 53% / 21% / 15% / 11%                                                  |
| Ember Bolt's share of all casts                          | 63%                        | 43%                                                                    |
| Living casters' best skill at the end, median            | 85                         | 74                                                                     |

- **Fewer casters, for now.** Most of the blessed are blessed in a kind that
  has no spell for their culture yet: a sylvan blessed in druidic magic has
  nothing to learn until step 4's spell list, so sylvan casters fell from 27%
  of those who lived to under 3%. A year of one world may now see no magic at
  all, so the event-text test samples `magic.cast`, `magic.learn` and
  `magic.backlash` (`src/text/describe.test.ts`) until step 4, which must
  take those samples out again and bring casters back above the baseline.
- **Already spread wider.** Casts are no longer nearly all high magic, and
  Ember Bolt's share fell from 63% to 43%.

## 8. Ways to learn, and mastery (0.5.0 step 3)

The same eight worlds, with the ways to learn and per-spell mastery.

**The first try let divine magic run wild.** With faith of 0.6 enough to
hold it, devotion at the shrines made 506 people divine casters-to-be, and
over half of the japonic and norse who ever lived cast: most people believe
(median faith is about 0.9 everywhere but among the sylvan, the steppe and
the dead). Unblessed divine magic now needs faith of 0.9 _and_ a spiritual
nature (spirit 14 or more), and folk learning and a bond with nature take
someone only so far (35 and 50 skill) unless they are blessed in the kind.

|                                                  | Step 2                | Step 3                |
| ------------------------------------------------ | --------------------- | --------------------- |
| Casters who ever lived                           | 36                    | about 37              |
| Holding any skill: high / divine / druidic / low | 35 / 14 / 58 / 27     | 16 / 30 / 234 / 185   |
| ... of them not blessed in the kind              |                       | 9 / 12 / 210 / 164    |
| Casts by kind: high / divine / druidic / low     | 53% / 21% / 15% / 11% | 27% / 25% / 22% / 26% |
| Spells living casters know: mastery up to 50     |                       | 61%                   |
| ... 51 to 74 / 75 and up                         |                       | 22% / 17%             |
| Best spell's mastery, casters aged 60–120 / 120+ |                       | median 69 / 96        |

- **Magic of each kind in fair shares.** Casts are now split nearly evenly
  between the four kinds with spells; dark has no spell yet.
- **Mastery comes down from the top.** Most spells sit at half mastery or
  below: spells cast seldom slip back to the floor of 20 after a year. Only
  long-lived casters, elves above all, reach the top in their best spell.
- **Many hold a little, few cast.** Folk learning and nature give many
  people a little low or druidic magic, short of any spell there is today.
  Step 4's spell list decides how many of them become casters.

## 9. The spell list (0.5.0 step 4)

The same eight worlds with the 41 spells of `SPELLS-0.5.0.md`, of which the
17 that today's fights can carry are learned and cast.

**The first try overdid low magic.** Every deephold and norse adventurer who
sat in a tavern picked up enough folk magic for Poultice Chant (skill 10): 79%
of the deephold and 66% of the norse who ever lived became casters, and Rune
of Warding, lowered to 30, was half of all casts. Now only the curious
(curiosity 0.6 and up) take up folk or nature learning unprompted, unless
blessed in the kind or already in it; folk learning is slower; and Rune of
Warding needs 35.

|                                                     | Baseline        | Step 2  | Step 4                                         |
| --------------------------------------------------- | --------------- | ------- | ---------------------------------------------- |
| Casters who ever lived                              | 89              | 36      | 132                                            |
| Casters among 20 adventurers, at a look             | 2–7             |         | 2.5–9                                          |
| Casters by culture: sylvan / norse                  | 27% / 16%       | 3% / 9% | 42% / 26%                                      |
| ... deephold / japonic / generic / steppe           | 9 / 6 / 10 / 9% |         | 18 / 12 / 10 / 6%                              |
| Casts by kind: high / divine / druidic / dark / low |                 |         | 15 / 28 / 8 / 21 / 28%                         |
| Busiest spells' share of casts                      | Ember Bolt 63%  | 43%     | Smite 26%, Rune of Warding 25%, Ember Bolt 13% |

- **Casters are back above the baseline,** in every culture but the steppe,
  whose druidic spells are mostly party buffs and binding (step 5). A year of
  one world sees magic again, so the event-text test no longer samples it.
- **No spell above about a quarter of all casts.**
- **Dark casts are the dread's:** 21% of all casts, by liches blessed in
  dark magic; no living mortal yet holds it.
- Casts on another person are still few (392); casting on allies and out of
  fights is steps 5 and 6.

## 10. Spells on others (0.5.0 step 5)

The same eight worlds with every spell cast in a fight learned and cast (33
of the 41), boons and banes, backfire and casting time.

**The first try let Thornlash take 44% of all casts.** Druidic magic has the
most holders, and Thornlash (skill 10, two stamina) is their first spell; with
its lasting cost unweighed, druids cast it every round in place of a swing.
Now a spell's lasting cost weighs on choosing it (0.25, and up to 1 more as
the caster nears its cap), so a druid casts Thornlash once or twice a fight.
That also made healing rare, Mend Flesh having gained a round of casting time;
healing someone badly hurt is now worth more: 4 times the share of health they
have lost, where it was 3 times that share to the power 1.25.

|                                                     | Step 4                                         | Step 5                                        |
| --------------------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| Casters who ever lived                              | 132                                            | 167                                           |
| Casters among 20 adventurers, at a look             | 2.5–9                                          | 2.8–12.5                                      |
| Casters by culture: sylvan / norse                  | 42% / 26%                                      | 42% / 31%                                     |
| ... deephold / japonic / generic / steppe           | 18 / 12 / 10 / 6%                              | 25 / 10 / 10 / 15%                            |
| Casts by kind: high / divine / druidic / dark / low | 15 / 28 / 8 / 21 / 28%                         | 10 / 10 / 49 / 7 / 23%                        |
| Busiest spells' share of casts                      | Smite 26%, Rune of Warding 25%, Ember Bolt 13% | Thornlash 34%, Rune of Warding 19%, Swarm 10% |
| Casts at all foes / over the party / on an ally     |                                                | 5,964 / 31 / 74 of 58,396                     |
| Backfires; spells broken off by a blow              |                                                | about 2,100 (3.6% of casts); 77               |

- **Druids cast now.** With Thornlash and Swarm learnable, druidic casts go
  from 8% to about half, and the steppe, whose druidic spells waited for this
  step, are back above their 9% baseline. Per caster, Thornlash is cast less
  often than Smite, Ember Bolt or Rune of Warding; its share is that of the
  druids among casters. It stands at about a third, the roadmap's ceiling.
- **Spells on all foes are a real share** (10% of casts, mostly Swarm).
  Spells over the party and on an ally stay few: party spells are learned
  late (Shield of Faith 40, Oath Rune 45), and the one a healer finds worst
  hurt is most often themselves. Casting out of a fight (step 6) brings the
  party's boons that last hours.
- **No caster is yet found carrying a lasting cost** at a monthly look: a cost
  "for the fight" lasts a quarter hour, less with mastery. The costs that last
  hours come with the spells cast out of a fight (step 6).
- Worlds of 200 adventurers run about 5% slower (9.6 s a world-year against
  9.1 s), with more casting.

## 11. Magic in daily life (0.5.0 step 6)

The same eight worlds with all 41 spells learned and cast out of a fight
where the party already decides something: going into a delve, after a won
fight, at each stop on a journey, and as one of the day's choices. The
audit's monthly looks now fall at a different hour each month, from 6 in the
morning to 7 in the evening; always at dawn, they never saw anything that
lasts hours.

|                                                     | Step 5                                        | Step 6                                       |
| --------------------------------------------------- | --------------------------------------------- | -------------------------------------------- |
| Casters who ever lived                              | 167                                           | 160                                          |
| Casters among 20 adventurers, at a look             | 2.8–12.5                                      | 2.9–10.1                                     |
| Casts; of them out of a fight                       | 58,396; none                                  | 159,955; 97,362 (61%)                        |
| Casts on an ally / over the party / at all foes     | 74 / 31 / 5,964                               | 1,817 / 5,554 / 8,428                        |
| Casts by kind: high / divine / druidic / dark / low | 10 / 10 / 49 / 7 / 23%                        | 7 / 5 / 45 / 1 / 42%                         |
| Busiest spells' share of casts                      | Thornlash 34%, Rune of Warding 19%, Swarm 10% | Barkskin 28%, Hedge Charm 26%, Thornlash 11% |
| Casters carrying a cost / adventurers under a boon  | 0% / —                                        | 1% / 1%                                      |
| Spells mastered 75 and up                           | 5%                                            | 9%                                           |

- **Most magic is cast out of fights now,** and most of that going into a
  delve: in one world's first eight years, Barkskin and Hedge Charm before a
  delve were three casts in four out of a fight, then breath after a fight
  (Knot of Breath), then healing and breath on the road and at rest. A
  world's adventurers delve about two thousand times a year; a boon lasts a
  few hours, so about one adventurer in a hundred carries one at a look.
- **Casting on others is a real share at last:** 7,400 casts on an ally or
  over the party, from about a hundred.
- **No spell above about a third of all casts.** Low magic rises to 42% of
  casts with Hedge Charm, cheap and cast by the many who know folk magic.
- **Costs that last are still rarely seen** (1% of casters at a look): the
  spells cast most out of a fight cost little that lasts (Hedge Charm none,
  Barkskin two hours of being sapped, less with mastery). Benediction's six
  hours of weariness is cast a few hundred times. Step 8 weighs whether costs
  should last longer.
- **Mastery climbs with use:** casting before every delve hones those spells,
  and 9% of the spells casters know are mastered 75 and up, from 5%.
- Worlds of 200 adventurers run as fast as after step 5 (9.5 s a world-year).

## 12. Seen and told (0.5.0 step 7)

Each kind of magic has a colour, in both themes: high blue, divine yellow,
druidic green, dark purple and low teal (`src/ui/styles.css`). A spell's name
and a blessing are drawn in it wherever they're told: the log
(`src/text/describe.ts`, `spellPart`), the character card's skills and its new
Spells list with each spell's mastery (`src/ui/components/CharacterCard.tsx`),
and life stories, which name the kinds a character casts, the spells they
learned and those mastered 75 and up (`src/text/biography.ts`).

The chronicle gets a cast by its own importance: an event's importance may now
be given where it is emitted, beside the default for its type
(`SimContext.emit`). A success is told there if it is great: one of the
mightiest spells cast in a fight (arcana 55 and up), or a blow or healing of 13
or more by its caster's power, more than common spells can roll at all. Wards
roll as high every time and don't count, and neither does the doubling of a
smite on the undead. A backfire is told there if it wounds: a blow on the
caster, healing that wounds, or one that falls on a whole side.

Three worlds over five years:

| World | Notable events | Of them casts | Great casts | Backfires that wound |
| ----- | -------------- | ------------- | ----------- | -------------------- |
| golf  | 292            | 43            | 3           | 40                   |
| alpha | 362            | 65            | 21          | 44                   |
| delta | 308            | 37            | 16          | 21                   |

- **Casts are 12–18% of the chronicle**, besides the spells learned:
  some eight to thirteen events a year, mostly backfires of spells cast at all
  foes (Thornlash, Swarm) and of healing out of a fight (Poultice Chant).
- **Great casts are rare**: the mightiest spells are learned by a handful in a
  decade, and rolls of 13 or more come from the most skilled casters' bolts
  and heals.
- **A smite is told as dealt**: doubled on the undead and demons, as the log
  said only half of before. A backfiring smite strikes its caster at its plain
  strength and is told so.

## 13. Balance and release (0.5.0 step 8)

The same eight small worlds over 30 years for magic, two sets of eight over a
century and four large worlds over 20 years against 0.4.2 for deaths and
delves, and four large worlds over ten years for magic.

**What the measurements found, and what changed:**

- **Casters swung at anything sturdy.** A damage spell was worth the share of
  a foe's health it took, against a fixed worth for a swing, so even a master
  cast only to finish the weak. It is now worth as many swings as it deals,
  with the caster's power counted, or a foe finished, whichever is more
  (`chooseSpell`). Fights with a cast went from 5–25% to 11–30% of a small
  world's fights.
- **Starfire Lance was cast once in eight worlds.** At 4d6 over three rounds
  it dealt less than three swings. It now rolls 6d6 in two rounds, and a
  master chooses it against most foes. It is still rare in the worlds: only
  long-studied scholars reach it, and they seldom fight.
- **Weighing spells at rest** is skipped for the whole and rested with no boon
  that speeds mending or breath; worlds run the same.

**Against the targets:**

| Target                                 | Measured                                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mages in every world, of every kind    | Every small world has three to five kinds: druidic and low in all, high and divine in seven of eight, dark in two (its peoples are the dread). Large: four or five |
| Blessing rates                         | Humans 6–8%, elves 18–19%, dwarves 2–3%, centaurs 5–8% (targets 7.5, 20, 3, 4)                                                                                     |
| A fair share of fights and daily life  | A cast in 11–30% of fights (large worlds 8–21%); half of all casts out of a fight (large worlds 82%)                                                               |
| Costs that bite                        | 20% of casts draw blood, 10% leave the caster dizzy, 3–5% backfire; magic killed 0–3 people per 800 world-years in small worlds, 2 in 40 in large ones             |
| A lifelong mage outclasses a young one | Best spell's median mastery: under 30, 32 (large worlds 20); over 120, 84 (large worlds 60)                                                                        |
| No power creep in deaths and delves    | Adventurer deaths 425, 990, 848 against 0.4.2's 383, 792, 764; a death in 6,587 delves against 7,372                                                               |
| No power creep in the healing trade    | Healing draughts 6–7 gold, as in 0.4.2                                                                                                                             |
| Large worlds no more than 10% slower   | 10,386 ms a world-year against 0.4.2's 9,510 (9%); small worlds about 15%                                                                                          |

- **Magic made the world no easier.** More adventurers die than in 0.4.2,
  but more live too: over 50 years in three worlds, 59% died by violence
  against 58%. What changed is who: in 0.4.2 the few gifted died less often
  than others (47% against 60%); now casters are as mortal as anyone (60%).
- **The dread** fall about as often as before; one set of worlds saw liches
  fall sooner, the other later.
- **Left for 0.5.1:** lasting costs are rarely carried at a look (they last
  hours, and the spells cast most cost none or little); Hedge Charm is half
  the casts in young large worlds, where most casters know only folk magic;
  and the mightiest spells are reached by a handful in a lifetime.
