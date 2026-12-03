import { describe, expect, it } from 'vitest';

import { DAY, YEAR, type Ally, type Character, type CharacterId } from '../sim';
import { allyLine, curseLine } from './beasts';
import { biography } from './biography';
import type { NameResolver } from './names';

const names = {
  character: () => ({ name: 'Bran Ashby' }),
  location: () => ({ name: 'Concordale', article: null }),
} as unknown as NameResolver;

const grip: Ally = {
  name: 'Grip',
  species: 'war-hound',
  since: YEAR,
  how: 'bought',
  hp: 9.4,
  maxHp: 16,
  fights: 12,
  owed: 0,
};

describe('allies and the curse in words', () => {
  it('tells an ally for the card', () => {
    expect(allyLine(grip, 3 * YEAR)).toEqual({
      name: 'Grip',
      kind: 'a war hound',
      note: 'devoted · 12 fights',
      detail: 'Bought in the Thaw of Year 2 · health 10/16',
    });
    expect(allyLine({ ...grip, fights: 0, waiting: true }, YEAR + DAY).note).toBe(
      'new to them · 0 fights · left at the inn',
    );
  });

  it('tells the curse: before they know, and after', () => {
    const c = {
      lycanthropy: { since: YEAR, moons: 0, kills: 0, lastSeenAt: 'x', hunted: false },
    } as unknown as Character;
    expect(curseLine(c, YEAR + 2 * DAY)).toBe("Bitten about 2 days ago · they don't know it yet");
    c.lycanthropy = { ...c.lycanthropy!, moons: 4, kills: 2, hunted: true };
    expect(curseLine(c, 2 * YEAR)).toBe(
      'Bitten in the Thaw of Year 2 · 4 full moons · 2 killed as the beast · hunted, with a bounty on them',
    );
  });

  it('tells a lifted curse and the allies kept in a life story', () => {
    const c = {
      id: 'c1' as CharacterId,
      givenName: 'Ada',
      familyName: 'Fenn',
      species: 'human',
      culture: 'generic',
      calling: 'adventurer',
      homeId: 'concordale',
      born: 0,
      arrivedAt: 0,
      parents: [],
      children: [],
      spouseId: null,
      traits: {
        bravery: 0.5,
        greed: 0.5,
        sociability: 0.5,
        curiosity: 0.5,
        patience: 0.5,
        honor: 0.5,
        compassion: 0.5,
      },
      faith: 0.5,
      faithPeak: 0.5,
      crimes: [],
      level: 3,
      kills: {},
      expectations: {},
      goldEarned: 0,
      deeds: [{ kind: 'cured', at: 2 * YEAR, since: YEAR, moons: 3, kills: 1 }],
      spells: [],
      opinions: {},
      memories: [],
      allies: [grip],
      justice: [],
      notoriety: {},
      effects: [],
      illness: null,
      lycanthropy: null,
      outlaw: null,
      languages: {},
      death: null,
      occupation: null,
      gifted: false,
    } as unknown as Character;
    const text = biography(c, [], names, new Set(), 3 * YEAR)
      .map((p) => p.map((s) => s.text).join(''))
      .join('\n');
    expect(text).toContain('They keep Grip, a war hound.');
    expect(text).toContain(
      "In the Thaw of Year 2 a werewolf's bite cursed them. They ran as the beast under 3 full moons and killed one. In the Thaw of Year 3 they were freed of it.",
    );
  });
});
