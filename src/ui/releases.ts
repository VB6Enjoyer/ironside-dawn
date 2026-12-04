/**
 * The public notes for each release, newest first, shown under "What's new".
 * Add one with every release that changes something players see (alongside
 * CHANGELOG.md, which is for developers): a title, a line or two to introduce
 * it, and what changed, in plain words.
 */

export interface Release {
  readonly version: string;
  /** YYYY-MM-DD. */
  readonly date: string;
  readonly title: string;
  readonly intro: string;
  readonly changes: readonly string[];
}

export const RELEASES: readonly Release[] = [
  {
    version: '0.5.0',
    date: '2026-12-04',
    title: 'The Magic Update: the five kinds',
    intro: 'Magic comes in five kinds, each learned its own way and mastered over a lifetime.',
    changes: [
      'Five kinds of magic: high, divine, druidic, dark and low, each with its own skill and spells, and each people leaning to its own. The gift for magic becomes a blessing in one kind, which half the children of the blessed share. Holy and dark are never held together.',
      'Ways to learn: high magic by study at an academy, divine by devotion at a shrine for the blessed or the deeply faithful, druidic by study or time in the wilds, dark by study, low by folk learning at the tavern. Every spell has its own mastery, raised to half by learning and the rest only by casting, and lost slowly when left unused. A lifelong mage far outclasses a young one.',
      'Forty-one spells, common to each kind or of one culture: Song of Leaves among the elves, Oath Rune in the north, Harae in the islands, Bone Ward among the dead. Divine, druidic and dark spells leave their casters weary, sapped or withered for a while.',
      'Spells on others: casters heal, ward and quicken their companions, cast over the whole party, lay banes on foes and strike all of them at once. High magic takes time to cast and a blow can break it, and any spell may backfire on its caster.',
      "Magic in daily life: a party's casters lay boons going into a delve, heal the hurt after a fight and ease the weary on the road, and anyone hurt may cast rather than wait for rest.",
      'Seen and told: each kind has its colour in the log, the character card and life stories; the card lists every spell with its mastery, and great spells and backfires that wound reach the chronicle.',
    ],
  },
  {
    version: '0.4.2',
    date: '2026-12-03',
    title: 'Body and Soul: the dead and the taken',
    intro: 'The dead do not always rest, and the living can be taken and held for ransom.',
    changes: [
      'Souls: the unburied dead, and the murdered above all, may linger where they fell, though the faithful pass on more readily. Where enough gather the dead rise as ghosts (yūrei in the islands, draugar in the north) and haunt the place until priests, faithful travelers or the fall of the dread lay every soul to rest. A murdered soul finds rest when its killer dies. The map rings haunted places, place cards tell who lingers there, and the Halls list the Haunted.',
      'Liches feed on the souls their hordes take, growing stronger and their hordes swifter, though never past bringing down.',
      'Kidnapping: greedy, hard-hearted outlaws take people for ransom, mostly travelers and townsfolk, now and then an adventurer beaten in an ambush. Paid, the captive comes home; unpaid, most are let go broken by it, and a few are killed. Hunters can free them, and some slip away. The Halls list those Taken for Ransom, and life stories tell of it.',
      'The moon beside the date is drawn lighter, so the new moon shows too.',
    ],
  },
  {
    version: '0.4.1',
    date: '2026-12-02',
    title: 'Body and Soul: beasts and storms',
    intro:
      'Hounds and hawks at people’s sides, werewolves under the full moon, and weather that settles over one place for a while.',
    changes: [
      'Allies: adventurers doing well buy a war hound or a hawk at the trading house, and keen-eyed hunters may tame a wolf or a warg. A hound fights at its owner’s side and grows better and more loyal with every fight; a hawk spots outlaws lying in wait and creatures on the road in time to steer clear. They cost a little food money, are mourned when they fall or grow old, and pass to the family when their owner dies. The character card and life stories show them.',
      'Lords send soldiers down from the walls to fight beside a town’s defenders when it is raided, and now and then to ride with hunters in their lands.',
      'The moon: its phase shows beside the date, and the clock says “full moon” on its nights.',
      'Werewolves roam the forests and hills now and then, stronger by night, and their bite can pass the curse. Under the full moon the afflicted turn beast until dawn and may fall on whoever is about, unless they lock themselves away. A town that learns whose the beast was grows wary of them, and a second killing brings a bounty and hunters. Priests, and now and then wise folk, can cure it, if not too late.',
      'Local weather: squalls bring storms and downpours to one place, fog rolls in, or a calm clears foul weather, and the dread draw an unnatural gloom over their lairs and the towns their hordes raid. It slows or speeds the roads, hides ambushes and covers escapes, makes fights harder, sways the harvest, and emboldens the undead. The map shows it as a halo over the place.',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-11-22',
    title: 'Body and Soul: the body',
    intro:
      'People now carry more than their wounds: good days and bad ones, a faith of their own, sickness, and the occasional curse.',
    changes: [
      'Lasting effects, good and bad, shown on the character card with the time left: well rested after the best room at a fine inn, at ease after a night at home, in good spirits after standing a feast, well fed, lucky after a great find; weakened for days after a brush with death, worn out after a long march. Alchemists brew tonics of vigor and calming draughts for those who can afford them.',
      'Everyone has a faith: devout, believer, doubter or skeptic, or faithless or corrupted for those who lost it. It runs in families and towns, grows with prayer, great deeds and narrow escapes, and wears down with crime, grief and poverty. The faithful hold their nerve a little better and are blessed at the shrines, and priests can give back what crime took. Life stories tell it.',
      'Sickness: fevers, winter coughs and festering wounds, commoner in winter and in poor, crowded towns. The sick are weaker, keep out of the dungeons and rest if they can afford it; remedies and good healers help. Most get well, but sickness carries off about one in fifteen, the very old above all.',
      'Plague, two or three times a century: it breaks out in a town, takes its people for months, and travels the roads to towns nearby. The Halls now list the Plagues.',
      'Curses: ill luck, a wasting, a weakness, or the mark that makes people shy away. They come from cursed things found in the deeps, haunted places, the undead, the dread, and murdered souls. Priests, likelier for the faithful, and wise folk can lift them.',
      'A new Hardship setting when making a world: gentle, normal or harsh.',
    ],
  },
  {
    version: '0.3.2',
    date: '2026-11-22',
    title: 'Magic you can see',
    intro:
      'A small release ahead of the magic to come: the spells already in the world now show where they matter.',
    changes: [
      'Learning a spell, felling a troll or an oni with one, and dying by one now reach the chronicle and show at Day speed and up. The log says which spell dealt a killing blow, and life stories name the spell that killed someone.',
      'Those born with the gift for magic are known for it: their birth or arrival says so in the live log and the chronicle, tinted as magic, and their life story and card mark it in the same colour.',
      'A spell that backlashes has its own line, tinted as magic.',
      'Mend Flesh is worth casting: it now draws mostly on stamina rather than the caster’s own blood, so a mage who is badly hurt in a fight mends their wounds.',
    ],
  },
  {
    version: '0.3.1',
    date: '2026-11-22',
    title: 'Courts and courtships',
    intro: 'Two fixes after the Outlaws Update: justice takes its time, and so does family life.',
    changes: [
      'An outlaw brought in alive is no longer tried the minute they arrive. Handing them over takes a few hours, and they wait in jail for three to ten days before the court sits.',
      'Love before marriage, and children after: people fall in love and become lovers, may marry later, and a couple are expecting for nine months or so (longer for dwarves, centaurs and elves) before a child is born. Only couples who spend time together have children.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-11-21',
    title: 'The Outlaws Update',
    intro:
      'Crime is now a living part of every world, large or small: more reasons to turn to it, more to steal, word that travels, and every way an outlaw’s story can end.',
    changes: [
      'People turn outlaw for more than want: cold ambition, a thief’s skills, outlaw friends, an old grudge. Nobody is broke from the start any more, so worlds no longer open with a rush of bandits, and every era has its outlaws.',
      'Outlaws hold up caravans, steal from shops, rob trading houses at blade point, break into houses by night, make farmers pay and spoil stores for spite. Towns feel it in their stores, and stolen goods turn up with fences far away. Now and then even someone who is no outlaw steals, when it looks safe.',
      'Word of a crime starts where it happened and travels the roads to other towns. A town that has heard of someone eyes them warily, shuts its doors, or bars them outright, as it always does a known murderer. Outlaws go where nobody has heard of them yet.',
      'Some crimes are never pinned on anyone: a robbery nobody could see clearly, a murder far from any witness. A killer may hide the body, and folk think the victim simply vanished. Old crimes can come to light years later.',
      'Every way out: pay back what you took, with interest and a fine; be killed, your head carried to a town that knows the bounty; or be taken alive by trap or takedown, escorted to town (with a chance to escape on the road) and tried.',
      'Trials send thieves to prison for years, where some die; the rest come out to adventure again or settle down. Murderers are put to death on a set day, by their town’s custom: the noose, the sword, the axe, arrows, the chasm or stones.',
      'Life stories tell all of it: why someone turned, what they did, whom they murdered, who caught them and where they were tried, the charges and how long is left to serve, who claimed the bounty on their head, and for victims, who killed them, with what, and whether the body was ever found.',
      'The Halls of the world add Behind Bars and The Gallows; the character card shows where word of someone’s crimes has spread and any sentence; the live log tells of every crime and how justice caught up.',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-11-20',
    title: 'The Interface Update',
    intro:
      'A new look for watching your worlds: more room, more colour where it matters, quicker ways to get around, and a main menu to start from.',
    changes: [
      'A main menu greets you: begin a new world with a seed ready to go, continue the one you left, or load, export and import your saved worlds.',
      'The app now fills the whole window, with headlines beside the live log and a life story’s timeline beside the story. Prefer the old narrow column? Choose Compact under Display settings (⚙).',
      'Display settings also offer a light mode, three text sizes, and switches for everything below.',
      'Colour where it means something: deaths and kills in red, gold in gold, dungeons in purple, love in pink, crime in orange, magic in blue, in life stories, the Halls and the live log.',
      'The live log marks deaths, marriages and births, crime, legendary finds and more with a colour and a symbol, and the chips above it show only one kind at a time.',
      'Places open in a card beside the page, as characters do: click a place in the log or on the map to see who is there and what happened lately.',
      'Rest the pointer on a name for a quick look at who or where it is. Ctrl+click (Cmd+click on a Mac) skips the card and opens the page straight away.',
      'Show on map, on characters and places, zooms the map to them and follows travelers along the road.',
      'Skip ahead 50 or 100 years at a time, and see the living in green and the gone in red below the log.',
      'Fixed: the card beside a life story now closes, and the Trade page’s town names are links.',
    ],
  },
  {
    version: '0.1.1',
    date: '2026-11-20',
    title: 'Worlds that keep',
    intro:
      'Your worlds now outlast updates. Saves made from now on, and since the first release, carry on in every newer version.',
    changes: [
      'Saved worlds and exported save files from 0.1.0 onward open in newer versions, carrying on under the new rules from where you left them.',
      'Links to a world now say which version began it. If a link comes from a version where worlds played out differently, you are told so.',
      'Each saved world under Worlds… shows the version it was begun in, and has a Copy link button for its link.',
      'The version is shown at the top of the page, with these notes behind it. They open once after each update.',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-11-03',
    title: 'First light',
    intro:
      'The first release: a whole fantasy world, made from a seed, that lives its own history while you watch.',
    changes: [
      'Worlds of regions, towns, dungeons, fortresses and roads, drawn on a map you can pan and zoom.',
      'Adventurers who delve, fight, trade, make friends and rivals, marry, raise children, grow old and die.',
      'Town markets where nobody sets the prices, and merchants hauling goods between them.',
      'Seasons and weather, wandering creatures and raids, lords in their fortresses, and the dread lairing in the deepest dungeons.',
      'Japonic and Norse lands, with their own arms, creatures and gods, local legends born of real deaths, and Slavic lands as a content pack.',
      'Follow anyone, read their life story, and browse the chronicle, statistics, halls and places; skip ahead years at a time.',
      'Choose a new world’s size, danger, magic, peoples and population, and add content packs.',
      'Save, load, export and share worlds, here or in the desktop app for Windows, macOS and Linux.',
    ],
  },
];

const SEEN = 'ironside-dawn/seen-version';

/** Whether this version's notes are still to be shown here: once, after each update. */
export function notesUnseen(version: string): boolean {
  try {
    return localStorage.getItem(SEEN) !== version;
  } catch {
    // Without storage there's no remembering; better not to show them every time.
    return false;
  }
}

export function markNotesSeen(version: string): void {
  try {
    localStorage.setItem(SEEN, version);
  } catch {
    // Nothing to remember it in.
  }
}
