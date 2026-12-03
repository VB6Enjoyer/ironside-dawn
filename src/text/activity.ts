import { SICKNESSES, type PastimeId } from '../content';
import type { Character, Deed, LocationId, Occupation } from '../sim';
import { EXECUTED } from './justice';
import type { NameResolver } from './names';
import type { Segment } from './describe';
import { SKILL_PHRASES, spellName } from './items';
import { aCreature, article, capitalize } from './words';

const PASTIME_PLACES: Record<PastimeId, string> = {
  tavern: 'At a tavern in ',
  market: 'At the market in ',
  training: 'Training in ',
  shrine: 'At a shrine in ',
  study: 'Studying the arcane in ',
  scout: 'Waiting outside ',
  forage: 'Foraging in ',
  hunt: 'Hunting in ',
  lurk: 'Lying in wait by the road in ',
};

/** What townsfolk do with their days. */
export const OCCUPATION_PLACES: Record<Occupation, string> = {
  innkeeper: 'Keeping an inn in ',
  smith: 'Working a forge in ',
  trainer: 'Training young fighters in ',
  farmer: 'Farming the fields of ',
  clerk: 'Keeping accounts at the trading house in ',
};

/** What a character is doing right now, for the character card. */
export function describeActivity(character: Character, names: NameResolver): Segment[] {
  const place = (id: LocationId | null): Segment => {
    const location = id === null ? undefined : names.location(id);
    if (!location || id === null) return { text: 'the wilds' };
    const text = location.article ? `${location.article} ${location.name}` : location.name;
    return { text, ref: { kind: 'location', id } };
  };
  const here = place(character.locationId);
  const activity = character.activity;

  switch (activity.kind) {
    case 'idle':
      return [{ text: 'In ' }, here];
    case 'living':
      if (character.calling === 'child') return [{ text: 'Growing up in ' }, here];
      return [
        { text: character.occupation ? OCCUPATION_PLACES[character.occupation] : 'Living in ' },
        here,
      ];
    case 'pastime':
      return [{ text: PASTIME_PLACES[activity.pastime] }, here];
    case 'resting':
      return activity.paid
        ? [{ text: 'Asleep at an inn in ' }, here]
        : [{ text: 'Sleeping rough in ' }, here];
    case 'convalescing':
      return [{ text: 'Recovering from wounds in ' }, here];
    case 'traveling':
      return [{ text: 'On the road to ' }, place(activity.destinationId)];
    case 'delving':
      return [{ text: 'Delving in ' }, here, { text: `, chamber ${activity.room}` }];
    case 'fighting':
      return [{ text: 'Fighting for their life in ' }, here];
    case 'held': {
      const name = names.character(activity.kidnapperId)?.name ?? 'outlaws';
      return [
        { text: 'Held for ransom by ' },
        { text: name, ref: { kind: 'character', id: activity.kidnapperId } },
        { text: ' in ' },
        here,
      ];
    }
    case 'jailed':
      if (activity.sentence === 'trial') return [{ text: 'In jail awaiting trial in ' }, here];
      return activity.sentence === 'death'
        ? [{ text: 'Awaiting the hangman in ' }, here]
        : [{ text: 'In prison in ' }, here];
    case 'accompanying': {
      const name = names.character(activity.leaderId)?.name ?? 'their party';
      if (character.captive) {
        return [
          { text: 'A captive, led under guard by ' },
          { text: name, ref: { kind: 'character', id: activity.leaderId } },
        ];
      }
      return character.locationId
        ? [
            { text: `With ` },
            { text: name, ref: { kind: 'character', id: activity.leaderId } },
            { text: ' in ' },
            here,
          ]
        : [
            { text: 'On the road with ' },
            { text: name, ref: { kind: 'character', id: activity.leaderId } },
          ];
    }
    case 'dead': {
      const death = character.death;
      if (!death) return [{ text: 'Dead' }];
      const where = place(death.locationId);
      switch (death.cause.kind) {
        case 'trap':
          return [{ text: 'Killed by a trap in ' }, where];
        case 'magic':
          return [{ text: `Killed by a backfiring ${spellName(death.cause.spell)} in ` }, where];
        case 'character': {
          const name = names.character(death.cause.characterId)?.name ?? 'someone';
          return [
            { text: death.cause.murder ? 'Murdered by ' : 'Killed by ' },
            { text: name, ref: { kind: 'character', id: death.cause.characterId } },
            { text: ' in ' },
            where,
            ...(death.hidden ? [{ text: '; the body was never found' }] : []),
          ];
        }
        case 'creature':
          return [{ text: `Slain by ${aCreature(death.cause.creature)} in ` }, where];
        case 'age':
          return [{ text: `Died of old age, ${death.cause.age} years old, in ` }, where];
        case 'illness':
          return [{ text: `Died of ${SICKNESSES[death.cause.sickness].caught} in ` }, where];
        case 'executed':
          return [
            { text: `${capitalize(EXECUTED[death.cause.method ?? 'hanging'])} for murder in ` },
            where,
          ];
        case 'prison':
          return [{ text: 'Died in prison in ' }, where];
        case 'departed':
          return [
            {
              text: death.cause.fled
                ? 'Fled for distant lands from '
                : 'Left for distant lands from ',
            },
            where,
          ];
      }
    }
  }
}

/** One line for a remembered deed: "Slew an enraged warg". */
export function describeDeed(deed: Deed): string {
  switch (deed.kind) {
    case 'level':
      return `Reached level ${deed.level}`;
    case 'legend':
      return `Found ${deed.name}`;
    case 'slay':
      return `Slew ${aCreature(deed.creature)}`;
    case 'spell':
      return `Learned ${spellName(deed.spell)}`;
    case 'rank':
      return `Became ${article(deed.rank)} ${deed.rank} ${SKILL_PHRASES[deed.skill]}`;
    case 'vanquish':
      return `Helped destroy ${deed.name}`;
    case 'cured':
      return "Freed of the werewolf's curse";
  }
}
