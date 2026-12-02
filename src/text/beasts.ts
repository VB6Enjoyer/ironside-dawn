import { creatureDef } from '../content';
import { loyaltyOf, toCalendar, type Ally, type Character } from '../sim';
import { describeDuration, seasonName } from './calendar';
import { article } from './words';

/**
 * Allies and the werewolf's curse in words (0.4.1), for the character card
 * and life stories.
 */

/** "a war hound": what kind of creature an ally is. */
export function allyKind(ally: Ally): string {
  const kind = creatureDef(ally.species).name;
  return `${article(kind)} ${kind}`;
}

/** How loyal an ally has grown, in a word. */
export function loyaltyWord(ally: Ally, now: number): string {
  const loyalty = loyaltyOf(ally, now);
  if (loyalty < 0.45) return 'new to them';
  if (loyalty < 0.7) return 'trusting';
  if (loyalty < 0.95) return 'loyal';
  return 'devoted';
}

const HOW: Record<Ally['how'], string> = {
  bought: 'Bought',
  tamed: 'Tamed out hunting',
  inherited: 'Taken in',
};

/** An ally for the card: who, how it stands, and how it came to them. */
export function allyLine(
  ally: Ally,
  now: number,
): {
  readonly name: string;
  readonly kind: string;
  readonly note: string;
  readonly detail: string;
} {
  const fights = ally.fights === 1 ? '1 fight' : `${ally.fights} fights`;
  return {
    name: ally.name,
    kind: allyKind(ally),
    note: `${loyaltyWord(ally, now)} · ${fights}${ally.waiting ? ' · left at the inn' : ''}`,
    detail: `${HOW[ally.how]} in ${when(ally.since)} · health ${Math.ceil(ally.hp)}/${ally.maxHp}`,
  };
}

/** "the Thaw of Year 3". */
function when(time: number): string {
  const c = toCalendar(time);
  return `the ${seasonName(c.season)} of Year ${c.year}`;
}

/** The werewolf's curse, for the card: what it has come to, or null for those free of it. */
export function curseLine(c: Character, now: number): string | null {
  const curse = c.lycanthropy;
  if (!curse) return null;
  const parts = [
    now - curse.since < 30 * 86_400
      ? `Bitten ${describeDuration(now - curse.since)} ago`
      : `Bitten in ${when(curse.since)}`,
  ];
  if (curse.moons === 0) parts.push("they don't know it yet");
  else parts.push(`${curse.moons} ${curse.moons === 1 ? 'full moon' : 'full moons'}`);
  if (curse.kills > 0) parts.push(`${curse.kills} killed as the beast`);
  if (curse.hunted) parts.push('hunted, with a bounty on them');
  return parts.join(' · ');
}
