# The spell list for 0.5.0

ROADMAP.md 0.5.0, step 4: spells for each kind of magic, flavored by
culture, with their effects, targets, costs and durations, drafted here,
reviewed and settled on 2026-12-04 (answers at the end), and built in
`src/content/spells.ts`. Step 5 builds the effects and costs, step 6 the
choices to cast them in battle and in daily life.

Spells that need what 0.5.1 and 0.5.2 bring (curses and cures, summoned
beasts, beast forms, weather, souls and sacrifice, illusions) are listed at
the end of each kind, by name only, so the whole shape of each kind shows.

## How to read it

- **Skill:** skill in the spell's kind needed to learn it. Folk learning
  takes low magic only to 35 and a bond with nature takes druidic magic to 50,
  short of a blessing (step 3), so every culture that leans to low or druidic
  magic has spells below those.
- **Culture:** _generic_ spells are common lore, open to anyone of any
  culture who holds the kind; the others only to those raised in that culture.
- **Target:** _self_; _ally_, one of their side, themselves included;
  _party_, everyone on their side; _foe_, one enemy; _all foes_.
- **Lasts:** _now_ for something done at once (damage, healing, stamina); _the
  fight_ for an effect that ends with the fight it was cast in (at most ten
  minutes); hours for a lasting effect, carried after the fight and into the
  next. Step 5's fading applies to lasting effects: mastery sets when they
  start to fade, as settled (a weak mage's six-hour buff fades from two hours
  in, a strong mage's holds five).
- **Difficulty:** what the casting roll must reach: a d20, plus a tenth of the
  spell's power (mostly mastery), the caster's spirit, and one more if blessed
  in the kind. Today's spells run 11 to 13.
- **Cast time** (high magic only): rounds of casting before the spell goes
  off, during which a blow that wounds the caster may break it.
- **Used:** _battle_, _daily_ (out of a fight: after one, on the road, before
  a delve), or both.

## Costs by kind

Every spell costs something. A spell whose effect lasts leaves its cost on the
caster for as long, as settled. The costs at once are paid as today (stamina,
health, a dizzy spell); the lasting costs are new effects, each stacking up to
a cap like today's drains.

| Kind    | Paid at once                | Lasting cost (as long as the effect)                                   |
| ------- | --------------------------- | ---------------------------------------------------------------------- |
| High    | stamina; dizziness          | **drained** in an attribute (today's), most often wits or spirit       |
| Divine  | a little stamina            | **weary**: 10% less stamina each, at most 30%                          |
| Druidic | stamina                     | **sapped**: slower to mend (recovery −20% each, at most −60%)          |
| Dark    | health (blood), not stamina | **withered**: 10% less health each, at most 30%                        |
| Low     | a little stamina            | none: low magic's cost is that it fails, and does little when it works |

High magic is the costliest and strongest, divine the cheapest but weaker
without deep faith, dark pays in blood, and low is cheap and unreliable, as
the kinds were described.

**Backfire** (step 5) turns any spell on its maker, about one cast in twenty,
less with mastery, never none: damage strikes the caster or an ally, healing
wounds, a buff becomes the matching debuff on its target, a debuff falls on
the caster's own side, and a ward shields a foe.

## High magic

Studied, powerful, costly and slow. The only kind with casting time.

| Spell           | Culture | Skill | Target   | Effect                      | Lasts     | Cost                                            | Diff. | Cast time | Used   |
| --------------- | ------- | ----- | -------- | --------------------------- | --------- | ----------------------------------------------- | ----- | --------- | ------ |
| Ember Bolt      | generic | 15    | foe      | 2d6 damage                  | now       | 3 stamina, dizzy 15 min                         | 12    | none      | battle |
| Mend Flesh      | generic | 25    | ally     | heals 2d6+3                 | now       | 4 stamina, 1 health                             | 11    | 1         | both   |
| Enfeeble        | generic | 30    | foe      | −2 attack, −2 defense       | the fight | 3 stamina, spirit drained 2                     | 13    | 1         | battle |
| Quickening      | generic | 35    | ally     | +2 attack, +2 defense       | the fight | 1 stamina, agility drained 3                    | 13    | 1         | battle |
| Ward of Ash     | generic | 45    | ally     | a ward soaking 2d6+2 damage | the fight | 6 stamina                                       | 12    | 1         | battle |
| Chain of Sparks | generic | 50    | all foes | 1d6 damage to each          | now       | 6 stamina, dizzy 20 min, wits drained 2 for 1 h | 14    | 1         | battle |
| Arcane Bulwark  | generic | 60    | party    | +1 defense, +10% health     | 4 h       | 4 stamina, wits drained 3 for 4 h               | 15    | 2         | daily  |
| Starfire Lance  | generic | 70    | foe      | 6d6 damage                  | now       | 8 stamina, 2 health, dizzy 30 min               | 16    | 1         | battle |

Ember Bolt keeps no casting time, so a young mage has one quick spell. The
four spells of today keep their names, numbers and skill, and Mend Flesh,
Quickening and Ward of Ash may now be cast on an ally.

**Later:** illusions (0.5.2: a borrowed face, a false trail), and high magic's
share of curses (0.5.1).

## Divine magic

By blessing or deep faith, grown by devotion. Healing and protection, and
holy force against the undead and demons. The cheapest kind. How faith and
sin sway its power waits for 0.5.2's divine power and sin.

| Spell              | Culture | Skill | Target   | Effect                                             | Lasts     | Cost                     | Diff. | Used   |
| ------------------ | ------- | ----- | -------- | -------------------------------------------------- | --------- | ------------------------ | ----- | ------ |
| Laying On of Hands | generic | 10    | ally     | heals 2d4+2                                        | now       | 2 stamina                | 10    | both   |
| Smite the Unholy   | generic | 20    | foe      | 2d6 damage, doubled against undead and demons      | now       | 3 stamina                | 12    | battle |
| Benediction        | generic | 25    | party    | +0.15 nerve, +20% recovery                         | 6 h       | 2 stamina, weary for 6 h | 11    | daily  |
| Shield of Faith    | generic | 40    | party    | a ward soaking 1d6+2 damage on each                | the fight | 5 stamina, weary         | 13    | battle |
| Mercy              | generic | 50    | party    | heals 1d6+2 each                                   | now       | 6 stamina, weary for 2 h | 14    | both   |
| Purifying Light    | generic | 55    | all foes | 1d8 damage to each undead or demon, none to others | now       | 6 stamina, dizzy 10 min  | 14    | battle |
| Thunder Rune       | norse   | 30    | foe      | 2d8 damage                                         | now       | 4 stamina, dizzy 10 min  | 13    | battle |
| Oath Rune          | norse   | 45    | party    | +1 attack                                          | the fight | 4 stamina, weary         | 13    | battle |
| Ofuda Ward         | japonic | 40    | ally     | a ward soaking 2d6+3 damage                        | the fight | 5 stamina                | 12    | battle |
| Harae              | japonic | 35    | all foes | −1 attack and −0.15 nerve to undead and demons     | the fight | 3 stamina, weary         | 12    | battle |

Thunder Rune and Ofuda Ward keep their names, numbers and skill; Ofuda Ward
may now be cast on an ally.

**Later:** curing sickness and the werewolf's curse, lifting curses (0.5.1);
holy against dark, divine power and sin, the dread hunting divine casters
first (0.5.2).

## Druidic magic

From nature: blessing, study, or time in the wilds. Healing, binding and
easing, and what turns foes' footing against them.

| Spell              | Culture | Skill | Target   | Effect                            | Lasts     | Cost                      | Diff. | Used   |
| ------------------ | ------- | ----- | -------- | --------------------------------- | --------- | ------------------------- | ----- | ------ |
| Thornlash          | generic | 10    | foe      | 1d6+1 damage, and −1 defense      | the fight | 2 stamina, sapped         | 11    | battle |
| Verdant Mending    | generic | 20    | ally     | heals 1d8+2                       | now       | 3 stamina, sapped for 2 h | 11    | both   |
| Barkskin           | generic | 30    | ally     | +2 defense                        | 2 h       | 3 stamina, sapped for 2 h | 12    | both   |
| Wild Vigor         | generic | 35    | party    | 2d4 stamina back to each          | now       | 3 stamina, sapped for 3 h | 12    | daily  |
| Swarm              | generic | 45    | all foes | 1d4 damage to each, and −1 attack | the fight | 5 stamina, sapped         | 13    | battle |
| Foxfire            | japonic | 20    | foe      | 2d6+1 damage                      | now       | 3 stamina, dizzy 10 min   | 12    | battle |
| Song of Leaves     | sylvan  | 25    | party    | +1 agility, +0.1 nerve            | 4 h       | 3 stamina, sapped for 4 h | 12    | daily  |
| Heartwood          | sylvan  | 40    | ally     | heals 3d6+2                       | now       | 5 stamina, sapped for 4 h | 13    | both   |
| Spirit of the Herd | steppe  | 25    | party    | +15% stamina, +20% recovery       | 6 h       | 3 stamina, sapped for 6 h | 12    | daily  |
| Hawk's Eye         | steppe  | 35    | party    | +1 attack                         | the fight | 3 stamina, sapped         | 12    | battle |

Foxfire keeps its name, numbers and skill.

**Later:** summoned beasts and beast forms, druids' weather (calm, fog,
downpour), curing sickness (0.5.1).

## Dark magic

From death and pain: a dark blessing or study. Few hold it: the grave and
infernal, the dread, and the rare dark-blessed. Destruction, draining and
dread, paid in blood.

| Spell       | Culture  | Skill | Target   | Effect                                | Lasts     | Cost                                     | Diff. | Used   |
| ----------- | -------- | ----- | -------- | ------------------------------------- | --------- | ---------------------------------------- | ----- | ------ |
| Grave Chill | generic  | 10    | foe      | 2d4 damage, and −1 attack             | the fight | 2 health                                 | 11    | battle |
| Drain Life  | generic  | 25    | foe      | 1d8 damage, the caster healed as much | now       | 1 health, withered for 1 h               | 13    | battle |
| Wither      | generic  | 35    | foe      | −20% health, −1 attack                | the fight | 3 health, withered                       | 13    | battle |
| Dread Aura  | generic  | 45    | all foes | −0.2 nerve, −1 attack                 | the fight | 4 health, withered                       | 14    | battle |
| Black Flame | generic  | 60    | foe      | 3d6 damage                            | now       | 5 health, dizzy 20 min                   | 15    | battle |
| Bone Ward   | grave    | 30    | self     | a ward soaking 2d6+2 damage           | the fight | 3 health                                 | 12    | battle |
| Hellfire    | infernal | 55    | all foes | 2d6 damage to each                    | now       | 6 health, dizzy 20 min, withered for 1 h | 15    | battle |

Dark magic does nothing outside a fight in 0.5.0; that comes with souls and
sacrifice.

**Later:** feeding on a haunted place's souls and on those they kill,
sacrifice through kidnapping, restoring the undead and demons, shunning
(0.5.2); dark curses (0.5.1).

## Low magic

Folk magic: simple to learn, cheap, unreliable and slight. Every spell here is
within folk learning's reach, at 35 or below, so the low-leaning deephold and
norse take some up from their taverns. Its difficulties run high for what it
does, so few ever cast it well.

| Spell           | Culture  | Skill | Target | Effect                      | Lasts     | Cost      | Diff. | Used   |
| --------------- | -------- | ----- | ------ | --------------------------- | --------- | --------- | ----- | ------ |
| Hedge Charm     | generic  | 5     | ally   | +0.1 nerve, +1 defense      | 4 h       | 1 stamina | 13    | daily  |
| Poultice Chant  | generic  | 10    | ally   | heals 1d4+1                 | now       | 2 stamina | 13    | both   |
| Evil Eye        | generic  | 15    | foe    | −1 attack                   | the fight | 1 stamina | 13    | battle |
| Knot of Breath  | generic  | 20    | ally   | 1d4+1 stamina back          | now       | 1 health  | 12    | daily  |
| Forge-Luck      | deephold | 20    | ally   | +1 attack                   | 6 h       | 2 stamina | 13    | daily  |
| Rune of Warding | norse    | 30    | ally   | a ward soaking 2d6+3 damage | the fight | 5 stamina | 12    | battle |

Rune of Warding keeps its name and numbers, but its skill drops from 40 to
35, at the very top of folk learning's reach (30 was tried, and made it half
of all casts), and it may now be cast on an ally.

**Later:** voodoo on someone far away, lifting curses, curing sickness and
the werewolf's curse (seldom), severing a bond, and the townsfolk's wise folk
(0.5.1).

## What it comes to

- **41 spells** against today's 8: high 8, divine 10, druidic 10, dark 7,
  low 6. Every kind has common spells, and every culture with a leaning of
  0.5 or more toward a kind has spells of it from skill 20 or below.
- **For every target:** 12 on a foe, 6 on all foes, 13 on an ally, 1 on the
  caster alone (Bone Ward), 9 on the party.
- **Outside fights:** 15 can be cast out of a fight: healing after one,
  stamina on the road, and party buffs of 2 to 6 hours before a delve.
- **Damage spread over kinds,** so Ember Bolt should no longer be a third of
  all casts (the baseline asks for no spell above about a third).

## Answers (2026-12-04)

1. **Divine power by faith** waits for 0.5.2, for a clearer picture with sin.
2. **Rune of Warding** comes within folk learning's reach, as long as it
   doesn't overdo it: at 30 it did, so it is at 35.
3. **Party buffs** last 2 to 6 hours, as drafted, the cost carried as long.
4. **The lasting costs** weary, sapped and withered are kept, to be tried.
5. **Dark magic outside fights** waits for 0.5.2.

## What step 6 builds

All 41 spells are learned now; those cast only out of a fight are never
chosen in one. Out of a fight a caster weighs the spells cast out of one
(`daily` or `both`) by the same reckoning as in a fight, with no dice in the
choosing, and casts the best if it is worth more than its cost by 0.2:

- **Healing** on whoever at hand is worst hurt, or on all of them: worth as in
  a fight.
- **Breath** (Wild Vigor, Knot of Breath) on the spent: twice the share of
  stamina missing, more if the spell gives all of it back.
- **Boons that last hours** on those not under one already: half of what the
  boon does (`modsWorth`), counted in full going into a delve, its breath and
  mending in full on the road (the rest at 0.3), and only its mending at rest
  (breath at half). A boon for a fight only (Oath Rune, Hawk's Eye) is cast
  in a fight.

The moments are those where the party already decides something: going into
a delve, after a won fight, at each stop on a journey (each caster in the
party, up to three spells each, chosen afresh after each), and, for anyone
choosing what to do next, a "cast" option on themselves and the companions
with them, worth 0.8 plus the spell's worth, which takes a quarter hour. A
spell that might kill its caster on a backlash is never chosen out of a
fight. A backfire heals into a wound, takes breath away, or turns a boon into
a bane.

## What step 5 builds

Every spell cast in a fight is now learned and cast: 33 of the 41. The eight
cast only out of a fight (Arcane Bulwark, Benediction, Wild Vigor, Song of
Leaves, Spirit of the Herd, Hedge Charm, Knot of Breath, Forge-Luck) wait for
step 6.

- **Targets.** A spell on an ally goes to the one it would do most for (the
  worst hurt for a heal, the unwarded for a ward); a spell on the party, to
  every character of the caster's side still in the fight; a spell on all
  foes, to every foe standing. Allied creatures (hounds, lent soldiers) are
  not a spell's targets.
- **Boons and banes.** A buff is a boon on each target, a debuff (or a damage
  spell's `mods`) a bane: an effect for a character, a hex for a creature,
  for the fight or the spell's hours. One boon and one bane at a time, the
  stronger winning; a partial success lays it at half strength. It fades from
  a point between a third of its time and five sixths, later the better the
  spell is mastered. A creature's hex changes its attack and defense; a bane's
  nerve makes it flee sooner, if it ever flees; a share of health (Wither)
  takes that share of its hit points at once, never the last.
- **Backfire.** A spell that works backfires 7% of the time at no mastery,
  2% at full, 2% more for the hexed and 3% more for the ill-starred, between
  2% and 15%: a bolt strikes its caster, healing wounds, a ward settles on a
  random foe, quickening and boons turn into banes, and a bane meant for the
  foe falls on the caster (or their whole side, for a spell on all foes). It
  is told as `magic.backfire`.
- **Casting time.** A spell with casting time is chosen, then goes off that
  many rounds later; the caster does nothing else meanwhile, and pays and
  rolls only when it goes off. If its foe has fallen it goes at the weakest
  still standing. A wound through the caster's ward breaks it 60% of the time
  at no mastery, 10% at full (`magic.interrupt`).
- **Choosing.** Each spell is weighed by what it would do for its targets,
  summed over a party or all foes, less for each round of casting time, and
  against its costs, its risk of backlash and backfire, and, for a spell with
  a lasting cost, how near the caster already is to that cost's cap.

## What step 4 builds

Every spell above is content. Only those today's fights can carry are learned
and cast so far: in a fight, on one foe or on the caster (spells meant for an
ally are cast on oneself for now), doing damage (with Smite the Unholy's
double damage against the undead and demons and Drain Life's healing),
healing, a ward or quickening. That is 17 of the 41. The rest come with step 5
(debuffs, spells on the party or all foes, lasting buffs, casting time) and
step 6 (casting out of a fight); until then nobody learns them, so they cost
nobody breadth. The lasting costs are built, and paid by the spells cast now.
Arcane Bulwark drains wits by 3, not wits and spirit by 2 each, so that every
spell has at most one drain.
