# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
The public notes players see under "What's new" are kept in `src/ui/releases.ts`.

## [Unreleased]

## [0.5.0] - 2026-12-04

### Added

- The magic audit (`tools/magic-audit.ts`) reports what 0.5.0 changes: who holds magic by culture, casts by target and in or out of a fight, how many spells each caster knows, what casts cost, and how many casters of each kind each world has.
- Five kinds of magic (`src/content/magic.ts`): high, divine, druidic, dark and low, each with its own skill, which the character card lists (`src/text/items.ts`). Each culture leans to its own kinds: the sylvan to druidic, the deephold to low and high, the grave and infernal to dark, and so on. Its people are likelier to be blessed in those kinds, to take them up, and to learn them quickly (`src/sim/systems/magic.ts`, `src/sim/systems/behavior.ts`, `src/sim/systems/decide.ts`). Each spell belongs to a kind and is learned and cast with that kind's skill. Divine magic needs a divine blessing, or strong faith and a spiritual nature. Nobody holds both holy and dark, and the grave and infernal never hold divine. The magic audit reports magic by kind.
- Ways to learn magic, and mastery (`src/sim/systems/mastery.ts`). Each kind is learned its own way:
  - high magic only by study at an academy, slowly, faster with wits and spirit;
  - divine by devotion at a shrine, for the divinely blessed or the deeply faithful and spiritual, and only while clean of crime and sin;
  - druidic by study or by a bond with nature, foraging and hunting in the wilds;
  - dark by study;
  - low by folk learning at the tavern.

  Learning by nature or folk ways goes only so far without a blessing. A long-lived scholar deep in one kind turns to a second. Each spell now has its own mastery, which sets how well it is cast, what it costs and how strong it is. Study and devotion bring a spell up to half mastery; the rest comes only from casting it. Every spell known slows the mastery of all of them, and a spell left uncast for over a year slips. The magic audit reports mastery by caster's age.

- The spell list (`src/content/spells.ts`, `docs/SPELLS-0.5.0.md`): 41 spells across the five kinds. Every kind has common spells, and cultures have their own: Song of Leaves and Heartwood for the sylvan, Harae for the japonic, Oath Rune for the norse, Forge-Luck for the deephold, Spirit of the Herd for the steppe, Bone Ward for the grave and Hellfire for the infernal. Every culture leaning to a kind has a first spell of it at skill 20 or below. Each spell says whom it is cast on, how long it lasts, what it costs, and, for high magic, how long it takes to cast. Divine, druidic and dark spells leave lasting costs on the caster: weary, sapped and withered (`src/content/effects.ts`). Smite the Unholy strikes the undead and demons twice as hard, and Drain Life heals its caster. Content packs' spells may use the new targets and effects.
- Magic in daily life (`src/sim/systems/daily-magic.ts`). Spells cast out of a fight are learned and cast: a party's casters lay boons that last hours on them going into a delve, heal them after a won fight, and ease the weary at each stop on the road (`src/sim/systems/delve.ts`, `src/sim/systems/combat.ts`, `src/sim/systems/travel.ts`). Anyone hurt or spent may choose to cast on themselves and their companions rather than wait for rest (`src/sim/systems/decide.ts`). No spell cast out of a fight can kill its caster. The magic audit looks at a different hour each month, and reports casters carrying a cost and adventurers under a boon (`tools/magic-audit.ts`).
- Spells on others (`src/sim/systems/magic.ts`, `src/sim/systems/combat.ts`). Casters heal, ward and quicken whichever of their side needs it most, cast over their whole party, lay banes on a foe, and strike all foes at once, and they strike a sturdy foe with a spell whenever it outdoes a swing of their weapon. Boons and banes are one of each at a time, the stronger winning, and fade before they end, later the better the spell is mastered (`src/content/effects.ts`). A creature under a bane hits and defends worse and flees sooner. Any spell that works may backfire, 2% to 7% of the time by mastery: a bolt strikes its caster, a heal wounds, a ward falls on a foe. High magic's casting time takes rounds, and a wound can break the spell. The log tells of backfires and broken spells (`src/text/describe.ts`), and the magic audit counts both and casts by target (`tools/magic-audit.ts`).
- Magic seen and told. Each kind of magic has its own colour, and every spell and blessing is drawn in it in the log, the character card and life stories (`src/text/describe.ts`, `src/ui/components/Prose.tsx`, `src/ui/styles.css`). The character card lists each spell with its mastery (`src/ui/components/CharacterCard.tsx`). Life stories name the kinds a character casts, the spells they learned and those they mastered (`src/text/biography.ts`). Great spells and backfires that wound go to the chronicle (`src/sim/systems/magic.ts`), and a smite is told as dealt, doubled on the undead and demons.

### Changed

- The gift for magic becomes a blessing in one kind (`src/sim/gen/people.ts`): humans 7.5%, elves 20%, centaurs 4% and dwarves 3% are born blessed, in a kind drawn by their culture, and half the children of the blessed share their parent's blessing. The log, character card and life stories say which kind (`src/text/describe.ts`, `src/ui/components/CharacterCard.tsx`, `src/text/biography.ts`); old events still tell of the gift. Arcana becomes high magic's skill.
- Saves move to version 11 for the five kinds and mastery (`src/sim/save.ts`): the gifted of older saves become blessed in their culture's strongest kind, and keep their skill and mastery for every spell they knew, and a 0.4.2 save is kept as a test fixture (`src/sim/fixtures/save-0.4.2.json.gz`).
- Worlds turn out differently from their seed than in 0.4.2 (`src/host/version.ts`).

## [0.4.2] - 2026-12-03

### Added

- The world audit (`tools/world-audit.ts`) reports what 0.4.2 touches: where people die and how many bodies are hidden, murders by place, the dread by kind (risen, fallen, years held, raids led, people killed by them and their hordes, levels), myths, and robbery.
- Souls and the restless dead (`src/sim/systems/souls.ts`): about half of those who die unburied in a dungeon or the wilds leave a soul lingering where they fell, the murdered always, and faith helps a soul pass on. Named souls haunt until their killer is dead. Where enough souls gather, the restless dead rise: ghosts, a new creature, or yūrei and draugar in their own lands, walking a haunted dungeon's chambers or a wild place, until the last soul is laid to rest, and haunted places may lay curses. Liches feed on the souls their hordes take, growing stronger and their hordes faster up to a cap; a town sacked by any other horde keeps its dead's souls until they are buried. Priests from the nearest towns, faithful travelers and the fall of one of the dread lay souls to rest. The log tells of each (`src/text/describe.ts`).
- Kidnapping (`src/sim/systems/kidnapping.ts`): greedy, hard-hearted outlaws, gangs above all, take people for ransom: mostly the nameless, a traveler off the road or someone from their house in town, and now and then a named adventurer or merchant beaten in an ambush and taken alive instead of killed; never children. Captives are held at a hideout in a wild place near by, the kidnapper keeping watch, and a ransom is asked of their family, or their town for the nameless, with two weeks to pay. Paid, they go home; unpaid, most are let go broken by it (badly wounded and weakened for weeks: `src/content/effects.ts`), and a few are killed. Hunters who bring the kidnapper down free the captive, a kidnapper who flees a rescue has their bounty raised, and a named captive may slip away. Kidnapping is a heavy crime: years more in prison for each (`src/sim/systems/justice.ts`). The log, charges and life stories tell of it (`src/text/describe.ts`, `src/text/justice.ts`, `src/text/biography.ts`), and the character card says who holds a captive (`src/text/activity.ts`).
- Seen and told (`src/ui/map/stage.ts`, `src/ui/components/Restless.tsx`, `src/ui/pages/HallsPage.tsx`, `src/ui/components/CharacterCard.tsx`, `src/text/biography.ts`): the map rings haunted places, with a legend; place cards and pages say how many souls linger there, which named souls are among them, and who is held there for ransom. The Halls list the Haunted and those Taken for Ransom, held now or how it ended. A lich's card counts the souls it has fed on. Life stories tell of being taken and how it ended, of a soul that found no rest, and of what a lich fed on.

### Changed

- The moon symbols beside the date are drawn lighter, so every phase shows on the dark clock, the new moon too (`src/ui/styles.css`).
- Saves move to version 10 for souls and kidnapping (`src/sim/save.ts`); saves from every earlier release still load, and a 0.4.1 save is kept as a test fixture (`src/sim/fixtures/save-0.4.1.json.gz`).
- Worlds turn out differently from their seed than in 0.4.1 (`src/host/version.ts`), so links from 0.4.1 open with a note that history differs.

## [0.4.1] - 2026-12-02

### Added

- `npm run bench` (`tools/bench.ts`): how long worlds take to run, built the way the app ships them, for comparing versions fairly. The world audit (`tools/world-audit.ts`) also reports fights by the size of the side, journeys, raids and the dread, deaths by night and by day, failed harvests and the regions' weather, and for 0.4.1 allies, werewolves and the afflicted, and local weather.
- Allies in battle (`src/sim/systems/allies.ts`, `src/content/allies.ts`): adventurers doing well now and then buy a war hound or a hawk at the trading house, and those who hunt with a keen eye may tame a wolf or a warg. A hound or beast fights at its owner's side, breaks off when they fall or flee, and grows better and more loyal with every fight it lives through; a hawk spots outlaws lying in wait and creatures on the road in time to steer clear. Each costs a little food money a day, paid in town, and is given up after a month and a half unpaid; a hound may be left at the inn before a dangerous lair. Allies are hurt and killed like anyone and grow old after some eight years, their owners mourn them, and at the owner's death a hound or hawk goes to a spouse or grown child, or runs off. Their kills are not counted as their owner's. Lords send two of their garrison to fight beside a town's defenders against a raid, and sometimes to ride with hunters in their lands. The log tells of each (`src/text/describe.ts`).

- The moon (`src/sim/core/moon.ts`): one 30-day cycle for the whole world, twelve moons a year, full on the nights of the 14th to the 16th.
- Werewolves and lycanthropy (`src/sim/systems/lycanthropy.ts`): now and then a werewolf comes to a wild place in the forests or hills, stronger by night. A bite that wounds can pass its curse, about one time in five (more in a harsh world). Under the full moon the afflicted take the werewolf's shape until dawn and may fall on whoever is about; once they know what they are, the compassionate and the faithful often lock themselves away instead. A killing is the beast's, not a murder: the nearest town, if it learns whose the beast was, holds them suspected, and a second brings a bounty and hunters, though they are no outlaw. A priest may cure them, likelier the more faith they have, or now and then the wise folk; it grows harder after three moons, and after a year nothing helps. The log tells of each, and of deaths by the beast (`src/text/describe.ts`). Characters can now fight in another shape (`src/sim/systems/condition.ts`), which the druids of 0.5.0 will use.
- Local weather (`src/sim/systems/weather.ts`, `src/content/biomes.ts`): weather over one place for a while, over its region's. A few times a year in each region a squall brings a storm or a downpour, fog rolls in, or a calm clears foul weather, for hours to two days. The dread keep an unnatural gloom over their lairs while they live, and their hordes bring it over the towns they raid. Storms and downpours slow the roads into a place and a calm speeds them; fog emboldens outlaws lying in wait, blinds hawks and makes escapes easier; storms make fights out in the open a little harder; downpours help the harvest while crops grow and hurt it otherwise; and the gloom shakes nerve and strengthens the undead. The log tells of each (`src/text/describe.ts`).
- Seen and told (`src/ui/components/Controls.tsx`, `src/ui/map/stage.ts`, `src/ui/components/CharacterCard.tsx`, `src/text/biography.ts`): the clock shows the moon's phase beside the date, and "full moon" on its nights. The map rings places under weather of their own with a soft halo by kind, with a legend, and place cards and pages say what lies over them. The character card lists allies (their kind, loyalty, fights and health, and whether left at the inn) and marks the werewolf's curse, with its full moons and killings on hover, and the beast's shape on its nights. Life stories tell of allies kept and lost, and of the curse, carried or lifted. The log names allies going into a fight ("with Grip at their side").

### Changed

- Saves move to version 9 for allies, lycanthropy and local weather (`src/sim/save.ts`); saves from every earlier release still load, and a 0.4.0 save is kept as a test fixture (`src/sim/fixtures/save-0.4.0.json.gz`).
- Worlds turn out differently from their seed than in 0.4.0 (`src/host/version.ts`), so links from 0.4.0 open with a note that history differs.
- A harsh world brings curses 1.4 times as often as a normal one, where before only sickness and plague grew (`src/sim/systems/hardship.ts`); a gentle one still halves them.

## [0.4.0] - 2026-11-22

### Added

- `npm run audit:world`, a headless world audit over several worlds (`tools/world-audit.ts`): deaths by cause, by calling (the retired apart) and by stage of life; how often adventurers are hurt, weary or laid up; how fights and delves go; the living by people and calling and the towns' counts every ten years; healing draught and herb prices; and how long each world took. It measures what the Body and Soul releases change.
- Lasting effects from the world (`src/content/effects.ts`, `src/sim/systems/behavior.ts`, `shopping.ts`, `delve.ts`, `combat.ts`, `travel.ts`): the best room at the finest inn leaves someone well rested; the married sleep at home in their own town, at ease and for free; a feast stood at the tavern puts them in good spirits, and a particularly fine meal leaves them well fed; a great find feels like luck; a near death leaves them weakened for days, and a long march worn out. Each is told in the live log when watching closely.
- Tonics of vigor and calming draughts, two new goods brewed by alchemists (`src/content/economy.ts`): the well-off carry one of each, drinking the tonic going into a delve and the draught when a master waits within or their nerve is low. Townsfolk buy them too, so they keep a price.
- Faith (`src/sim/systems/faith-core.ts`, `faith.ts`): everyone has a faith, set by their culture, their town and their nature, and handed down to children; the grave, infernal and dread have none. Prayer at shrines, memorable deeds, great finds and narrow escapes strengthen it; crimes, grief, poverty and long years away from shrines wear it down. It steadies nerve a little, prayer leaves a blessing as strong as one's faith, and priests can give back what crimes took, though never to an outlaw on the run. Life stories name it: devout, believer, doubter, skeptic, faithless or corrupted (`src/text/biography.ts`).
- Illness (`src/content/illness.ts`, `src/sim/systems/illness.ts`): fever, winter cough and infected wounds. Sickness is commoner in winter and in towns where many are sick; some are born hardier than others, and the old and children are frailer. The sick are weakened, stay out of dungeons and rest until well if they can afford it; sick outlaws are easier to capture and readier to pay restitution. Most get over it, but it can kill, the very old above all: about one death in fifteen, and one in six of the retired. Life stories and the log tell of deaths by sickness.
- Remedies, a new good made by alchemists (`src/content/economy.ts`, `src/sim/systems/illness.ts`): the sick buy them where they can afford them, and they shorten a sickness and make it far less deadly. Some towns' healers are better, and charge more; wealthy towns with good remedies suffer far less sickness than poor ones.
- Plague (`src/sim/systems/plague.ts`): two or three times a century a plague breaks out, likelier in a poor, crowded town in winter. For months it takes the townsfolk and sickens the named folk there, and it travels the roads to nearby towns; a town it has passed through is spared for years, and its trade recovers as its people do. Rich towns that care well for their sick weather it best. Outbreaks, their spread and their end are told in the chronicle.
- Curses (`src/sim/systems/curses.ts`): ill luck, a wasting, a weakness, or the mark that makes people wary (harder to befriend, far harder to love). They come from cursed armor and trinkets found in dungeons, from places with dark tales told of them, from the touch of the undead, from the dread, and from a murder victim's dying breath. The cursed notice after a while and seek a priest, likelier to help the faithful, or the town's wise folk; a cursed thing is thrown away once noticed. Lesser curses pass with time.
- A hardship setting at world creation and in links (`src/ui/components/worlds.tsx`, `src/ui/seed.ts`, `?hardship=gentle|harsh`): gentle halves sickness, plague and curses; harsh brings more sickness and plague. Worlds made before read as normal.
- The Halls list the Plagues: where each struck, whence it came, how long it lasted and how many townsfolk it took (`src/ui/pages/HallsPage.tsx`). Life stories say when someone is sick or cursed (`src/text/biography.ts`).
- The character card shows the lasting effects someone carries, good in green and bad in red, with the time left and what each does on hover (`src/ui/components/CharacterCard.tsx`, `src/text/effects.ts`).

### Changed

- Dizziness and drained attributes are now lasting effects (`src/sim/systems/effects.ts`, `src/content/effects.ts`), the groundwork for the good and bad effects to come: each acts on health, stamina, attack, defense, an attribute, recovery or nerve, holds for a while and may fade. Nerve now steadies or shakes a character's bravery when they decide to flee, press on, delve, hunt or cast. Saves move to version 8; saves from every earlier release still load, and a 0.3.2 save is kept as a test fixture (`src/sim/fixtures/save-0.3.2.json.gz`).
- Worlds turn out differently from their seed than in 0.3.2 (`src/host/version.ts`), so links from 0.3.2 open with a note that history differs.

## [0.3.2] - 2026-11-22

### Added

- Spell kills get their own line (`src/sim/systems/combat.ts`, `src/text/describe.ts`): the log says when a spell deals the killing blow, and felling a strong creature (a troll, a jotunn, an oni) with one is now _Notable_, so it shows at Day speed and up and reaches the chronicle. Someone killed by a spell is "struck down … with an Ember Bolt" in the log, and their life story names the spell (`src/text/biography.ts`).
- The gift for magic is told and marked (`src/text/describe.ts`, `src/text/biography.ts`, `src/ui/components/CharacterCard.tsx`): a birth or an arrival (`family.birth`, `character.introduced` in `src/sim/model/events.ts`) says when someone is born with the gift, and that phrase is set in the Magic colour in the live log, the chronicle, the life story and the card's "gifted". A gifted birth or arrival takes the Magic tint and symbol in the log (`src/text/categories.ts`), so the Magic filter shows it.
- `npm run audit:magic`, a headless magic audit over several worlds (`tools/magic-audit.ts`): the gifted and casters by people, casters at once, fights with a cast, casts by spell and outcome and who knows each spell, the dread's casts, kills by spell, deaths by backlash, how much magic shows at Day speed and up, and the gift by generation (the share of the gifted among those born in each 25 years, by people). `--blessings human=7.5,elf=20` tries other chances of the gift.

### Changed

- A spell that backlashes is its own event (`magic.backlash` in `src/sim/model/events.ts`). It and a Notable spell kill take the Magic tint in the log (`src/text/categories.ts`), so they can be filtered and counted apart from ordinary casts.
- The spells someone knows as they come into the world, an adventurer's or a dread master's, are no longer announced one by one at the start (`src/sim/systems/magic.ts`); their life story still lists them. Spells learned later are.
- Learning a spell is now _Notable_, so it reaches the chronicle.
- Mend Flesh is worth casting (`src/content/spells.ts`, `src/sim/systems/magic.ts`): it costs mostly stamina and a little health, where it cost the caster's own health before, and a caster near half health or lower weighs it higher. Casters now mend themselves when a fight turns against them, about two to three times as often as before, still rarely next to their attack spells.
- Worlds turn out differently from their seed than in 0.3.1 (`src/host/version.ts`), so links from 0.3.1 open with a note that history differs.

## [0.3.1] - 2026-11-22

### Added

- Love comes before marriage, and children after conception (`src/sim/systems/social.ts`, `src/sim/systems/lifecycle.ts`): two who love each other fall in love and become lovers, and lovers may later marry. A couple conceive only on days they are together, and the live feed says when they are expecting; the child is born a gestation later, by their people (nine months for humans, longer for dwarves, centaurs and elves). Unwed lovers can have children too, less often. Life stories tell whom someone fell in love with and whether they married, and the character card shows a beloved and a child on the way (`src/text/biography.ts`, `src/ui/components/CharacterCard.tsx`).

### Changed

- Worlds turn out differently from their seed than in 0.3.0 (`src/host/version.ts`), so links from 0.3.0 open with a note that history differs.

### Fixed

- A captive was handed over and sentenced within a minute of being caught in a town (`src/sim/systems/justice.ts`). The hand-over at the watch-house now takes a few hours, and the prisoner is locked up to await trial, which comes three to ten days later when the court sits mid-morning. The live feed tells of it, and Behind Bars, the character card and life stories show those awaiting trial.

## [0.3.0] - 2026-11-21

### Added

- `npm run audit:crime`, a headless crime audit over several worlds (`tools/crime-audit.ts`): who turns outlaw and when, crimes by kind and how they spread across outlaws, how careers end, how often adventurers are broke, against the targets of the Outlaws Update.
- More ways into crime than being broke (`src/sim/systems/outlaws.ts`): rarely, an adventurer who isn't broke is tempted, but only with a good reason, such as cold ambition, a thief's skills, outlaw friends or a vivid grudge, and never the honorable and kind. The log and life stories say why each outlaw turned (`src/text/describe.ts`, `src/text/biography.ts`).
- Cruel outlaws sometimes fall on their victims without a word instead of demanding their purse.
- Crimes against the nameless (`src/sim/systems/crime.ts`): outlaws hold up caravans on the roads, steal from shops and rob trading houses at blade point, break into houses by night, make farmers pay and spoil stores for spite. What they take comes out of the town's trading house and trades, and stolen goods are sold to fences in other towns. The live feed tells of each crime, and life stories say what kinds of crime someone committed.
- Now and then someone who is no outlaw steals, when they have a reason to be tempted and it looks safe and worth it. A thief caught at it pays a fine on the spot, or is outlawed if they can't.
- Word of a crime travels (`src/sim/systems/notoriety.ts`): it is known first where it happened and reaches other towns along the roads days later; the farthest never hear of petty crimes. What a town has heard sets how it treats someone: _suspected_ (worse prices, kept at arm's length), _unwelcome_ (no inn, no trade) or _barred_ (turned away at the gate, always so for a known murderer). Petty crimes are forgotten over the years.
- The character card lists the towns where word of someone's crimes has got about, and how each treats them (`src/ui/components/CharacterCard.tsx`).
- Restitution (`src/sim/systems/justice.ts`): an outlaw with no blood on their hands who has tired of the life can pay back what they took in every town that knows of it, with interest and a fine, to clear their name and lift the bounty. The towns still eye them warily until time earns their trust back.
- Bounties are paid in town: whoever kills an outlaw takes the head and must carry it to a town that has heard of them, where the reward is split with their party. A head carried too long is lost, and the bounty with it.
- Outlaws can be taken alive: a hunter with the craft may lay a trap where the outlaw lurks, or try a takedown once the outlaw is badly hurt in a fight. Either can fail, and a failed takedown can wound or kill the hunter. A live capture pays two and a half times the bounty. The captive is stripped of gold and gear and led to the nearest town that would pay, and may escape on the road, leaving what was taken from them with the captors. Delivered, they stand trial.
- Trials (`src/sim/systems/justice.ts`): an outlaw brought in alive is tried on what any town knows of them. A known murderer is sentenced to death, and put to death a few days later before a crowd. Anyone else goes to prison for a year or more, longer for more crimes and more taken (fifteen years at most). A prisoner a murder is later pinned on is tried again, for their life. Prisoners can die behind bars; freed, they are no longer outlaws, the towns still eye them for a while, and they go back to adventuring or settle down in town.
- Crimes can go unheard of (`src/sim/systems/notoriety.ts`, `src/sim/systems/outlaws.ts`). Whether anyone can name the culprit of a robbery or murder depends on how many saw it, how well they knew the culprit, and where it happened (a town, the wilds, a dungeon); stealthy outlaws slip by more often, though most crimes are still pinned on someone. A murder with no witnesses is pinned on its killer only months or years later, if ever, and the killer may hide the body, so that as far as anyone knows the victim simply vanished. The live feed shows every crime as it happens, and says when nobody could tell who did it.
- Life stories tell the whole of someone's dealings with justice, kept on the character so they never fade from the record (`src/text/biography.ts`, `src/sim/model/crime.ts`): when they turned outlaw (each time), whom they murdered and whose bodies they hid, going straight at a town's court and what it cost, who took them alive and where, escapes, who handed them over and for how much, where they were tried, on what charges, and the sentence (with the years left for someone still inside), release, and who took their head and who claimed the bounty on it (or that it was lost). A murder victim's story says who murdered them and with what, and whether the body was found or hidden (folk taking them for vanished, or gone to distant lands), and when word got out of who did it. The character card and Behind Bars show the charges.
- Towns put murderers to death by their own custom (`src/sim/systems/justice.ts`): hanging by default, beheading by sword in the Japonic lands, the axe in the Norse north, arrows among the elves, the chasm under the dwarven halls, stoning on the steppe. The live feed, life stories and the Gallows say which.
- The Halls of the world gain **Behind Bars** (prisoners and the condemned, with their sentences) and **The Gallows** (those put to death); the Graveyard notes bodies never found; the character card shows a prisoner's sentence (`src/ui/pages/HallsPage.tsx`, `src/host/views.ts`, `src/ui/components/CharacterCard.tsx`).
- The live feed tells of heads taken and claimed, traps and takedowns, escapes, sentences, executions, deaths in prison, releases, hidden bodies and old crimes coming to light; life stories tell of being taken alive, tried, jailed, put to death or escaping, of restitution paid, and of bodies never found; the character card shows a head carried or a captive led (`src/text/describe.ts`, `src/text/biography.ts`, `src/ui/components/CharacterCard.tsx`).
- The crime audit counts crimes against the nameless by kind, crimes by people who are no outlaws, what the towns lost and fences paid, how word spread, bounties paid, heads lost, capture tries, escapes, sentences, executions and deaths in prison, crimes that went unnamed, hidden or pinned later, and how long outlaw careers last, how they end and what becomes of murderers, against the targets of the Outlaws Update.

### Changed

- Adventurers start with 40–67 gold instead of 7–17 (`src/sim/gen/people.ts`), so new worlds no longer open with a burst of outlaws.
- Being broke turns someone outlaw only after ten days of hardship with nothing left to sell, and sooner after a run of near deaths and flights.
- An outlaw who goes straight isn't tempted again for three years.
- Saves move to save version 7 (`src/sim/save.ts`). Older saves still load, and the old standing in every town becomes what each town has heard of someone's crimes.
- A crime no longer lowers someone's standing in every town at once; towns hear of it as word travels. Standing (`reputation`) now records only good deeds.
- Known outlaws are shunned only where their crimes are known: an outlaw nobody has heard of can make friends like anyone else. Honest folk won't team up with, or answer the call of, someone their town has heard of, and bounty hunters only chase outlaws their own town has posters up for (`src/sim/systems/social.ts`, `src/sim/systems/decide.ts`).
- Outlaws favour towns that haven't heard of them yet, and lie low for a few days after each crime (`src/sim/systems/decide.ts`).
- Crime is balanced so careers end within a few years and no outlaw runs for decades (`src/sim/systems/justice.ts`, `src/sim/systems/outlaws.ts`, `src/sim/systems/decide.ts`):
  - A bounty of 200 gold or more raises a posse: hunters setting out call the able in town to ride along, and weigh the hunt with them.
  - Hunters who find their quarry gone may pick up a fresh trail to somewhere near, and a hunted outlaw finds it harder to slip away from a fight (`src/sim/systems/combat-core.ts`).
  - An outlaw long on the road, whom the towns have shut out (or a murderer, who can buy no pardon), may flee for distant lands with a price on their head; one nobody knows of may simply give it up.
  - Rich outlaws lurk by the road less: each haul matters less to a full purse.
  - Going straight takes at least a year on the road and half a year without a crime.
  - Temptation comes a little more often, and more easily still when no outlaw is at large, so every era has its outlaws.
- Killing an outlaw no longer pays the bounty on the spot (`src/sim/systems/outlaws.ts`). Bounties stop growing at 300 gold, and 150 more for each murder.
- Going straight now takes paying restitution, and is no longer open to murderers; it used to cost half one's purse, paid to one's home town.
- A murder's death now records the killer's weapon and that it was murder, and the live feed says "murdered by" (`src/sim/systems/combat.ts`).
- Worlds now turn out differently from their seed than in 0.2.0, so links from 0.2.0 open with a note that history differs. Worlds begun now are stamped with the coming version, 0.3.0 (`src/host/version.ts`).

## [0.2.0] - 2026-11-20

### Added

- **Skip ahead** offers 50 and 100 years (`src/ui/components/Controls.tsx`). Like any skip, it can be stopped partway.
- A light mode under Display settings (**Theme**), in dark ink on parchment; dark stays the default (`src/ui/styles.css`, `src/ui/display.ts`). Every colour has a light counterpart that keeps its meaning and stays readable.
- The status bar under the log counts the living in green and the gone in red (`src/ui/components/StatusBar.tsx`).
- A main menu, which the bare address opens to: begin a new world (with a random seed ready), **Continue** with the world last saved, or load, export, delete and import saved worlds (`src/ui/pages/MainMenu.tsx`). **Worlds…** keeps the same parts, and a **Main menu** button that saves the world and leaves it (`src/ui/components/worlds.tsx`).
- A **Display settings** panel (⚙ in the header) with a choice of text size, kept in this browser (`src/ui/display.ts`, `src/ui/components/DisplaySettings.tsx`). The one animation in the app stops for those whose system asks for reduced motion.
- A full-width layout, now the default: the app uses the whole window, and wide screens get side columns, with headlines beside the live log and a life story's timeline beside the story (`src/ui/styles.css`, `src/ui/pages/LogPage.tsx`, `src/ui/pages/ProfilePage.tsx`). The narrow single column stays as the **Compact** layout under Display settings.
- Colour cues for what things are about, the same everywhere: red for deaths and kills, gold for wealth, purple for dungeons, pink for love, orange for crime, blue for magic. Life stories colour their figures (`src/text/biography.ts`), as do the character card and the Halls; **Colour cues** under Display settings turns them off.
- The live log tints the events that stand out, each with its colour and a symbol: deaths (✝), marriages and births (♥), crime and bounties (⚖), legendary finds and inheritances (◆), the dread rising (▼) and spells learned (✶) (`src/text/categories.ts`, `src/ui/components/EventLog.tsx`). Chips above the log name them and show only one kind when pressed.
- Ctrl+click (Cmd+click on a Mac) on a character's name opens their life story straight away, without the card. **Clicking a name** under Display settings swaps it, so a plain click opens the life story and Ctrl/Cmd+click the card (`src/ui/App.tsx`, `src/ui/display.ts`).
- Resting the pointer on a character's or place's name (or tabbing to it) shows a glance: who they are, what they're doing and their health, or what a place is and who is there (`src/ui/components/HoverPreview.tsx`). **Previews on hover** under Display settings turns them off.
- Places open in a card too, in the side column like a character's: clicking a place in the log, on the map or anywhere else shows what it is, who holds or haunts it, who is there and what happened lately, with buttons for its page and the map (`src/ui/components/PlaceCard.tsx`). Ctrl/Cmd+click opens its page straight away, and **Clicking a name** under Display settings covers places as well as characters.
- **Show on map** on a character's card and life story, and on a place's page: the map zooms to them and rings them, keeping a traveler in view as they go, and says where they are (`src/ui/map/stage.ts`, `src/ui/pages/MapPage.tsx`). Someone in a party is shown with their leader, the dead where they fell. The map has its own address for it (`#/map/character/…`, `#/map/place/…`), so Back works and it can be linked.

### Changed

- The release that went out as 0.1.2 is numbered 0.1.1, since no 0.1.1 was ever released. Saves and links stamped 0.1.2 are read as 0.1.1 (`src/host/version.ts`).
- Desktop installers are built for Windows and Linux only (`.github/workflows/desktop.yml`): macOS won't open an app that isn't signed with a paid Apple developer certificate.
- The log's timestamps take the same width whatever the day, so its text lines up.
- Opening the app with no world named shows the main menu, instead of carrying on the last world watched (`src/ui/App.tsx`).

### Fixed

- The world map's lands and their names show on every computer: they are drawn as shapes rather than a painted image, which some browsers and graphics drivers failed to show, and if drawing them ever fails the map tries again (`src/ui/map/stage.ts`, `src/ui/map/voronoi.ts`).
- The character card on a life story page closes when its ✕ is pressed, instead of reopening at once (`src/ui/App.tsx`).
- Place names on the Trade page link to their pages: where each merchant is or is bound, the caravans on the road, and the roads in trouble (`src/ui/pages/TradePage.tsx`).

## [0.1.1] - 2026-11-20

### Added

- Saves and exported save files from 0.1.0 onward keep loading in newer versions, brought up to date as they open (`src/sim/save.ts`, `src/host/saved-game.ts`). Saves now record which version wrote them and which version began their world.
- Links to a world carry the version it was begun in (`v=` in the address, `src/ui/seed.ts`), and opening one from a version whose worlds play out differently says so. Each saved world under **Worlds…** has a **Copy link** button for its stamped link, and shows the version it was begun in.
- The version is shown at the top of the page, opening public release notes, "What's new" (`src/ui/releases.ts`, `src/ui/components/WhatsNew.tsx`). They also open once by themselves after each update.
- `CHANGELOG.md`, and a PR template (`.github/pull_request_template.md`) organized by the same categories.
- CI checks that every commit in a PR follows Conventional Commits (`.github/workflows/commitlint.yml`) and that a PR adds a changelog entry unless labeled `skip-changelog` (`.github/workflows/changelog.yml`).
- `npm run lint:commits`, to check this branch's commits locally.

### Changed

- The app is versioned from `package.json`, which the desktop app now reads its version from too (`src-tauri/tauri.conf.json`).
- The PR title check (`.github/workflows/pr-title.yml`) lists the allowed types, requires a lowercase subject without a trailing period, and re-runs when a PR is reopened.

## [0.1.0] - 2026-11-03

### Added

- The first release: procedural worlds with their people, markets, generations, cultures and myths; the observatory to watch them; world settings, content packs, saves and links; and the desktop app. How it was built is told phase by phase in `docs/ROADMAP.md`.

[Unreleased]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.4.2...v0.5.0
[0.4.2]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/VB6Enjoyer/ironside-dawn/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/VB6Enjoyer/ironside-dawn/releases/tag/v0.1.0
