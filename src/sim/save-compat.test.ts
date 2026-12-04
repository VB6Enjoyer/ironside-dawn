import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { kindSkill, MAGIC_KINDS, spellDef, strongestKind } from '../content';
import { readSaveFile } from '../host/saved-game';
import { savedGame } from '../host/views';
import { DAY } from './core/time';
import { SAVE_VERSION } from './save';
import { createSimulation } from './simulation';

/**
 * Save files exported by each release, kept so every later version is tested
 * against them: drop a new one in when a release changes the shape of saves.
 */
const FIXTURES = new URL('./fixtures/', import.meta.url);
const fixtures = readdirSync(FIXTURES).filter((f: string) => /^save-.+\.json\.gz$/.test(f));

/** A character as a 0.4.1 save holds them, before magic had kinds. */
interface OldCharacter {
  readonly gifted: boolean;
  readonly skills: { readonly arcana: number };
}

const open = (name: string) =>
  readSaveFile(gunzipSync(readFileSync(new URL(name, FIXTURES))).toString('utf8'));

describe('save files from earlier releases', () => {
  it('include one from the first release', () => {
    expect(fixtures).toContain('save-0.1.0.json.gz');
  });

  it.each(fixtures)('%s opens, carries on, and saves again', (name: string) => {
    const game = open(name);
    expect(game.world.version).toBe(SAVE_VERSION);
    expect(game.madeWith).toBeDefined();

    const sim = createSimulation({ seed: game.seed, restore: game.world, watch: 'none' });
    expect(sim.world.time).toBe(game.time);
    expect(sim.world.settings).toEqual(game.world.settings);
    const living = [...sim.world.characters.values()].filter((c) => !c.death).length;
    expect(living).toBe(game.living);

    sim.advance(sim.world.time + 10 * DAY);
    const again = savedGame(sim, game.madeWith!);
    // Carried on in this version, the world still remembers where it began.
    expect(again.madeWith).toBe(game.madeWith);
    expect(
      readSaveFile(JSON.stringify({ format: 'ironside-dawn/save-file', game: again })).time,
    ).toBe(sim.world.time);
  });

  it('carry 0.2.0 standing over as what each town has heard of someone', () => {
    const game = open('save-0.2.0.json.gz');
    expect(game.madeWith).toBe('0.2.0');
    const sim = createSimulation({ seed: game.seed, restore: game.world, watch: 'none' });
    const everyone = [...sim.world.characters.values()];
    expect(sim.world.news).toEqual([]);
    expect(sim.world.unsolved).toEqual([]);
    for (const c of everyone) {
      expect(c.crimes).toEqual([]);
      expect(c.justice).toEqual([]);
      expect(c.heads).toEqual([]);
      // Standing keeps only good deeds; ill repute became word in the towns.
      for (const r of Object.values(c.reputation)) expect(r).toBeGreaterThanOrEqual(0);
    }
    expect(everyone.some((c) => Object.keys(c.notoriety).length > 0)).toBe(true);
  });

  it('say which version began a world from the first release', () => {
    expect(open('save-0.1.0.json.gz').madeWith).toBe('0.1.0');
  });

  it('read the version once called 0.1.2 as 0.1.1, as it was renumbered', () => {
    const game = open('save-0.1.0.json.gz');
    const file = JSON.stringify({
      format: 'ironside-dawn/save-file',
      game: { ...game, madeWith: '0.1.2', appVersion: '0.1.2' },
    });
    const read = readSaveFile(file);
    expect(read.madeWith).toBe('0.1.1');
    expect(read.appVersion).toBe('0.1.1');
  });

  it('carry 0.3.2 dizziness and drains over as lasting effects', () => {
    const game = open('save-0.3.2.json.gz');
    expect(game.madeWith).toBe('0.3.2');
    const sim = createSimulation({ seed: game.seed, restore: game.world, watch: 'none' });
    const everyone = [...sim.world.characters.values()];
    for (const c of everyone) {
      expect(c.effects).toBeInstanceOf(Array);
      expect('statuses' in c).toBe(false);
    }
    // The save was made while someone reeled from a spell's cost or a trap.
    const dizzy = everyone.flatMap((c) => c.effects).find((e) => e.kind === 'dizzy')!;
    expect(dizzy.mods).toEqual({ attack: -2, defense: -2 });
    expect(dizzy.fadeFrom).toBe(dizzy.until);
    expect(dizzy.until).toBeGreaterThan(sim.world.time);
    // Nobody carries the alchemists' new draughts yet, and every market knows their worth.
    for (const c of everyone) expect(c.draughts).toEqual({ vigor: 0, calm: 0 });
    for (const market of sim.world.markets.values()) {
      for (const agent of [...market.agents, market.house]) {
        expect(agent.beliefs.vigor).toBeDefined();
        expect(agent.beliefs.calm).toBeDefined();
      }
    }
  });

  it('carry a 0.4.0 world on with nobody keeping allies or cursed to turn, and clear skies', () => {
    const game = open('save-0.4.0.json.gz');
    expect(game.madeWith).toBe('0.4.0');
    const sim = createSimulation({ seed: game.seed, restore: game.world, watch: 'none' });
    const everyone = [...sim.world.characters.values()];
    for (const c of everyone) {
      expect(c.allies).toEqual([]);
      expect(c.lycanthropy).toBeNull();
      expect(c.form).toBeNull();
    }
    for (const place of sim.world.locations.values()) expect(place.localWeather).toBeNull();
    // What 0.4.0 carried comes along: the save was made with people sick and cursed.
    expect(everyone.some((c) => c.illness !== null)).toBe(true);
    expect(everyone.some((c) => c.effects.some((e) => e.kind === 'ill-luck'))).toBe(true);
  });

  it('carry a 0.4.1 world on with its allies and curse, and no souls or captives yet', () => {
    const game = open('save-0.4.1.json.gz');
    expect(game.madeWith).toBe('0.4.1');
    const sim = createSimulation({ seed: game.seed, restore: game.world, watch: 'none' });
    const everyone = [...sim.world.characters.values()];
    // What 0.4.1 carried comes along: the save was made with allies kept, the curse
    // carried, and weather over a place.
    expect(everyone.some((c) => c.allies.length > 0)).toBe(true);
    expect(everyone.some((c) => c.lycanthropy !== null)).toBe(true);
    expect([...sim.world.locations.values()].some((l) => l.localWeather !== null)).toBe(true);
    for (const c of everyone) expect(c.soulsFed).toBe(0);
    for (const place of sim.world.locations.values()) {
      expect(place.souls).toBe(0);
      expect(place.haunted).toBe(false);
    }
    expect(sim.world.namedSouls).toEqual([]);
    expect(sim.world.kidnappings).toEqual([]);
  });

  it('carry the 0.4.1 gifted over as blessed in their culture’s kind, as skilled as before', () => {
    const raw = JSON.parse(
      gunzipSync(readFileSync(new URL('save-0.4.1.json.gz', FIXTURES))).toString('utf8'),
    ) as { game: { world: { world: { characters: { $map: [string, OldCharacter][] } } } } };
    const before = new Map(raw.game.world.world.characters.$map);
    const game = open('save-0.4.1.json.gz');
    const sim = createSimulation({ seed: game.seed, restore: game.world, watch: 'none' });
    let blessed = 0;
    for (const c of sim.world.characters.values()) {
      const old = before.get(c.id)!;
      expect('gifted' in c).toBe(false);
      for (const kind of MAGIC_KINDS) expect(c.skills[kindSkill(kind)]).toBeGreaterThanOrEqual(0);
      expect(c.skills.arcana).toBe(old.skills.arcana);
      if (!old.gifted) {
        expect(c.blessing).toBeNull();
        continue;
      }
      blessed++;
      expect(c.blessing).toBe(strongestKind(c.culture));
      expect(c.skills[kindSkill(c.blessing!)]).toBeGreaterThanOrEqual(old.skills.arcana);
      // Every spell they knew, they can still cast as well as they did.
      for (const spell of c.spells) {
        expect(c.skills[kindSkill(spellDef(spell).kind)]).toBeGreaterThanOrEqual(old.skills.arcana);
        expect(c.mastery[spell]?.level).toBe(old.skills.arcana);
      }
    }
    expect(blessed).toBeGreaterThan(0);
  });

  it('carry a 0.4.2 world on with its souls, its captive and its casters', () => {
    const raw = JSON.parse(
      gunzipSync(readFileSync(new URL('save-0.4.2.json.gz', FIXTURES))).toString('utf8'),
    ) as { game: { world: { world: { characters: { $map: [string, OldCharacter][] } } } } };
    const before = new Map(raw.game.world.world.characters.$map);
    const game = open('save-0.4.2.json.gz');
    expect(game.madeWith).toBe('0.4.2');
    const sim = createSimulation({ seed: game.seed, restore: game.world, watch: 'none' });
    const everyone = [...sim.world.characters.values()];
    // What 0.4.2 carried comes along: the save was made with a place haunted and someone held.
    expect([...sim.world.locations.values()].some((l) => l.haunted)).toBe(true);
    expect(sim.world.kidnappings.length).toBeGreaterThan(0);
    // The gifted are blessed, and every caster, gifted or not, keeps their spells, mastered.
    const casters = everyone.filter((c) => c.spells.length > 0);
    expect(casters.some((c) => before.get(c.id)!.gifted)).toBe(true);
    expect(casters.some((c) => !before.get(c.id)!.gifted)).toBe(true);
    for (const c of casters) {
      expect(c.blessing === null).toBe(!before.get(c.id)!.gifted);
      for (const spell of c.spells) expect(c.mastery[spell]).toBeDefined();
    }
    // And they carry on casting under this version's rules.
    let cast = 0;
    sim.events.subscribe((e) => {
      if (e.type === 'magic.cast') cast++;
    });
    sim.advance(sim.world.time + 30 * DAY);
    expect(cast).toBeGreaterThan(0);
  });

  it('refuse, saying why, what this version cannot load', () => {
    const game = open('save-0.1.0.json.gz');
    const file = (world: object) =>
      JSON.stringify({ format: 'ironside-dawn/save-file', game: { ...game, world } });
    expect(() => readSaveFile(file({ ...game.world, version: SAVE_VERSION + 1 }))).toThrow(
      /newer version/,
    );
    expect(() => readSaveFile(file({ ...game.world, version: 5 }))).toThrow(/before 0\.1\.0/);
    expect(() => readSaveFile('{"format":"something else"}')).toThrow(/not an Ironside Dawn save/);
  });
});
