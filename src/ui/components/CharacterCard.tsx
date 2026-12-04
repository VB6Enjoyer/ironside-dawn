import { Fragment, useEffect } from 'react';

import type { SimHost, WorldSlice } from '../../host';

import {
  creatureDef,
  LANGUAGES,
  MAGIC,
  MAGIC_KINDS,
  SKILLS,
  spellDef,
  STATS,
  TRAIT_POLES,
  TRAITS,
  type CreatureId,
  type LanguageId,
  type MagicKind,
  type SkillId,
  type StatId,
} from '../../content';
import {
  ageOf,
  conditionsOf,
  fearOf,
  standingIn,
  vividMemories,
  vividness,
  statValue,
  xpForLevel,
  type Character,
  type Expectation,
  type Item,
  type LocationId,
  type Opinion,
  type CharacterId,
} from '../../sim';
import {
  allyLine,
  curseLine,
  describeGoal,
  describeMemory,
  describeWhy,
  personalitySummary,
  anItem,
  chargesPhrase,
  describeActivity,
  describeDeed,
  describeEvent,
  effectLines,
  formatTimestamp,
  goodsList,
  lootList,
  SKILL_NAMES,
  peopleName,
  spellName,
  type NameResolver,
} from '../../text';
import { callingTitle, formatCount } from '../format';
import { useQuery } from '../useHost';
import { Prose, type LinkClick, type ProseLinks } from './Prose';

/** The kind of magic a skill is, if it is one (0.5.0). */
function kindOfSkill(skill: SkillId): MagicKind | undefined {
  return MAGIC_KINDS.find((kind) => MAGIC[kind].skill === skill);
}

/** A character's spells, by kind in the kinds' order, the best mastered first within each. */
function spellsByKind(character: Character) {
  return character.spells
    .map((id) => ({ id, kind: spellDef(id).kind, mastery: character.mastery[id]?.level ?? 0 }))
    .sort(
      (a, b) => MAGIC_KINDS.indexOf(a.kind) - MAGIC_KINDS.indexOf(b.kind) || b.mastery - a.mastery,
    );
}

const STAT_LABELS: Record<StatId, string> = {
  might: 'Might',
  agility: 'Agility',
  toughness: 'Toughness',
  wits: 'Wits',
  spirit: 'Spirit',
  presence: 'Presence',
};

const RECENT_EVENTS = 8;

interface Props extends ProseLinks {
  host: SimHost;
  characterId: CharacterId;
  /** Changes whenever the world moves on, to fetch the character again. */
  refresh: unknown;
  names: NameResolver;
  following: boolean;
  onCharacter(id: CharacterId, click?: LinkClick): void;
  onFollow(follow: boolean): void;
  onProfile(): void;
  /** Shows them on the world map. */
  onMap?: () => void;
  onClose(): void;
}

export function CharacterCard({
  host,
  characterId,
  refresh,
  names,
  following,
  onCharacter: onSelect,
  onLocation,
  onFollow,
  onProfile,
  onMap,
  onClose,
}: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const view = useQuery(host, { kind: 'character', id: characterId }, refresh);
  if (!view) {
    return (
      <aside className="character-card" aria-busy="true">
        <p className="muted">Looking for them…</p>
      </aside>
    );
  }
  const { character, slice: world } = view;

  const home = world.locations.get(character.homeId);
  const species = peopleName(character.species, character.culture).singular;
  const dead = character.death !== null;
  const recent = view.events.slice(-RECENT_EVENTS).reverse();

  return (
    <aside className="character-card" aria-label={`${character.givenName} ${character.familyName}`}>
      <header className="card-header">
        <div>
          <h2>
            {character.givenName} {character.familyName}
          </h2>
          <p className="card-subtitle">
            {callingTitle(character)} · {species} of {home?.name ?? 'nowhere'} · aged{' '}
            {ageOf(character, character.death?.at ?? world.time)}
            {character.blessing && (
              <>
                {' · '}
                <span className={`mark magic-${character.blessing}`}>
                  blessed in {MAGIC[character.blessing].name}
                </span>
              </>
            )}
          </p>
        </div>
        <button type="button" className="card-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </header>

      <div className="card-actions">
        <button type="button" onClick={onProfile}>
          Life story
        </button>
        {onMap && (
          <button type="button" onClick={onMap} title="Where they are on the world map">
            Show on map
          </button>
        )}
        {!dead && (
          <button
            type="button"
            aria-pressed={following}
            onClick={() => onFollow(!following)}
            title="Log everything they do, blow by blow"
          >
            {following ? 'Following' : 'Follow'}
          </button>
        )}
      </div>

      <p className={`card-status${dead ? ' card-status-dead' : ''}`}>
        <Prose segments={describeActivity(character, names)} onLocation={onLocation} />
        {dead && character.death && <> · {formatTimestamp(character.death.at)}</>}
      </p>
      {!dead && character.goal && (
        <p className="card-goal">
          {describeGoal(character.goal, names)}{' '}
          <span className="aside">{describeWhy(character.goal.why, names)}</span>
        </p>
      )}

      {!dead && (
        <section className="card-section" aria-label="Condition">
          <Bar label="Health" value={character.hp} max={character.maxHp} kind="hp" />
          <Bar
            label="Stamina"
            value={character.stamina}
            max={character.maxStamina}
            kind="stamina"
          />
          {character.calling === 'adventurer' && (
            <Bar
              label="Experience"
              value={character.xp - xpForLevel(character.level)}
              max={xpForLevel(character.level + 1) - xpForLevel(character.level)}
              kind="xp"
            />
          )}
          <Conditions character={character} now={world.time} />
        </section>
      )}

      <section className="card-section">
        <h3>Personality</h3>
        <p className="card-summary">{personalitySummary(character.traits)}</p>
        <dl className="traits">
          {TRAITS.map((trait) => (
            <div key={trait}>
              <dt>{TRAIT_POLES[trait][0]}</dt>
              <dd>
                <span className="trait-track">
                  <span
                    className="trait-marker"
                    style={{ left: `${character.traits[trait] * 100}%` }}
                  />
                </span>
              </dd>
              <dt>{TRAIT_POLES[trait][1]}</dt>
            </div>
          ))}
        </dl>
      </section>

      <section className="card-section">
        <h3>Attributes</h3>
        <dl className="stat-grid">
          {STATS.map((stat) => (
            <div key={stat}>
              <dt>{STAT_LABELS[stat]}</dt>
              <dd>
                {statValue(character, stat)}
                {statValue(character, stat) !== character.stats[stat] && (
                  <span className="muted"> ({character.stats[stat]})</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card-section">
        <h3>Equipment</h3>
        <dl className="facts">
          <dt>Weapon</dt>
          <dd>
            <ItemName item={character.equipment.weapon} />
          </dd>
          <dt>Armor</dt>
          <dd>
            {character.equipment.armor ? (
              <ItemName item={character.equipment.armor} />
            ) : (
              <span className="muted">none</span>
            )}
          </dd>
          <dt>Trinket</dt>
          <dd>
            {character.equipment.trinket ? (
              <ItemName item={character.equipment.trinket} />
            ) : (
              <span className="muted">none</span>
            )}
          </dd>
        </dl>
      </section>

      {!dead && character.allies.length > 0 && (
        <section className="card-section">
          <h3>Allies</h3>
          <ul className="allies">
            {character.allies.map((ally) => {
              const line = allyLine(ally, world.time);
              return (
                <li key={ally.name} title={line.detail}>
                  <strong>{line.name}</strong>, {line.kind}{' '}
                  <span className="muted">· {line.note}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card-section">
        <h3>Skills</h3>
        <dl className="skills">
          {SKILLS.filter((skill) => character.skills[skill] >= 1).map((skill) => (
            <div key={skill}>
              <dt className={kindOfSkill(skill) ? `magic-${kindOfSkill(skill)}` : undefined}>
                {SKILL_NAMES[skill]}
              </dt>
              <dd>
                <span className="skill-track">
                  <span className="skill-fill" style={{ width: `${character.skills[skill]}%` }} />
                </span>
                {Math.floor(character.skills[skill])}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {character.spells.length > 0 && (
        <section className="card-section">
          <h3>Spells</h3>
          {/* Each spell in its kind's colour, with its mastery out of 100 (0.5.0). */}
          <dl className="skills">
            {spellsByKind(character).map(({ id, kind, mastery }) => (
              <div key={id}>
                <dt className={`magic-${kind}`}>{spellName(id)}</dt>
                <dd>
                  <span className="skill-track">
                    <span
                      className="skill-fill"
                      style={{ width: `${mastery}%`, background: `var(--magic-${kind})` }}
                    />
                  </span>
                  {Math.floor(mastery)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="muted card-note">Mastery of each, out of 100.</p>
        </section>
      )}

      <section className="card-section">
        <dl className="facts">
          <dt>Gold</dt>
          <dd>
            <span className="mark mark-wealth">{formatCount(character.gold)}</span>{' '}
            <span className="muted">({formatCount(character.goldEarned)} earned)</span>
          </dd>
          {character.calling === 'merchant' ? (
            <>
              <dt>Cargo</dt>
              <dd>
                {Object.keys(character.cargo).length > 0 ? (
                  <>
                    {goodsList(character.cargo)}{' '}
                    <span className="muted">
                      ({formatCount(Math.round(character.cargoPaid))} gold paid)
                    </span>
                  </>
                ) : (
                  <span className="muted">an empty wagon</span>
                )}
              </dd>
            </>
          ) : (
            <>
              <dt>Draughts</dt>
              <dd>
                {character.potions > 0 ? (
                  `${character.potions} healing ${character.potions === 1 ? 'draught' : 'draughts'}`
                ) : (
                  <span className="muted">none</span>
                )}
              </dd>
            </>
          )}
          <dt>Pack</dt>
          <dd>
            {character.pack.length > 0 ? (
              lootList(character.pack)
            ) : (
              <span className="muted">empty</span>
            )}
          </dd>
          <dt>Kills</dt>
          <dd>
            <Kills kills={character.kills} />
          </dd>
          {character.soulsFed > 0 && (
            <>
              <dt>Souls fed on</dt>
              <dd>
                <span className="mark mark-death">{formatCount(character.soulsFed)}</span>{' '}
                <span className="muted">taken by its horde</span>
              </dd>
            </>
          )}
        </dl>
      </section>

      <Bonds character={character} world={world} onSelect={onSelect} />
      <Memories character={character} now={world.time} names={names} />
      <Places character={character} now={world.time} names={names} />

      {character.deeds.length > 0 && (
        <section className="card-section">
          <h3>Deeds</h3>
          <ol className="card-recent">
            {[...character.deeds]
              .reverse()
              .slice(0, 10)
              .map((deed, i) => (
                <li key={i}>
                  <time>{formatTimestamp(deed.at)}</time>
                  <span>{describeDeed(deed)}</span>
                </li>
              ))}
          </ol>
        </section>
      )}

      {recent.length > 0 && (
        <section className="card-section">
          <h3>Recently</h3>
          <ol className="card-recent">
            {recent.map((event) => (
              <li key={event.id}>
                <time>{formatTimestamp(event.t)}</time>
                <span>
                  <Prose
                    segments={describeEvent(event, names)}
                    onCharacter={onSelect}
                    onLocation={onLocation}
                  />
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </aside>
  );
}

/** Party, friends, rivals, languages, and any criminal record. */
function Bonds({
  character,
  world,
  onSelect,
}: {
  character: Character;
  world: WorldSlice;
  onSelect(id: CharacterId, click?: LinkClick): void;
}) {
  const link = (id: CharacterId) => {
    const other = world.characters.get(id);
    if (!other) return null;
    return (
      <button
        type="button"
        className={`ref ref-character${other.dead ? ' ref-dead' : ''}`}
        data-character={id}
        onClick={(e) => onSelect(id, e)}
      >
        {other.name}
      </button>
    );
  };
  const list = (ids: readonly CharacterId[]) =>
    ids.map((id, i) => (
      <Fragment key={id}>
        {i > 0 && ', '}
        {link(id)}
      </Fragment>
    ));
  const party = character.partyId ? world.parties.get(character.partyId) : undefined;
  const living = (ids: readonly CharacterId[]) => ids.filter((id) => world.characters.has(id));
  const parents = living(character.parents);
  const children = living(character.children);
  const bonds = Object.entries(character.opinions) as [CharacterId, Opinion][];
  const friends = bonds.filter(([, o]) => o.bond === 'friend').map(([id]) => id);
  // A lover not (yet) wed; the latest, if more than one over the years.
  const beloved = bonds
    .filter(
      ([id, o]) => o.lovers !== undefined && id !== character.spouseId && world.characters.has(id),
    )
    .sort((a, b) => b[1].lovers! - a[1].lovers!)[0]?.[0];
  const rivals = bonds.filter(([, o]) => o.bond === 'rival').map(([id]) => id);
  const languages = (Object.entries(character.languages) as [LanguageId, number][])
    .filter(([, level]) => level >= 5)
    .sort((a, b) => b[1] - a[1]);
  const record = character.outlaw;
  const bounty = world.bounties.get(character.id);
  const celebrated = (Object.entries(character.reputation) as [LocationId, number][])
    .filter(([, r]) => r >= 0.2)
    .map(([id]) => id);
  // What word of their crimes has done to them, town by town, worst first.
  const STANDING_ORDER = { barred: 0, unwelcome: 1, suspected: 2, welcome: 3 } as const;
  const notorious = (Object.keys(character.notoriety) as LocationId[])
    .map((id) => [id, standingIn(character, id)] as const)
    .filter(([, s]) => s !== 'welcome')
    .sort((a, b) => STANDING_ORDER[a[1]] - STANDING_ORDER[b[1]]);
  const quietCrimes = !record ? character.crimes.length : 0;
  const sentenced = [...character.justice].reverse().find((j) => j.kind === 'sentenced');
  const charges = sentenced?.kind === 'sentenced' ? chargesPhrase(sentenced.charges) : '';
  const leader = party ? world.characters.get(party.leaderId) : undefined;

  return (
    <section className="card-section">
      <h3>Bonds</h3>
      <dl className="facts">
        {party && (
          <>
            <dt>{record ? 'Gang' : 'Party'}</dt>
            <dd>
              {list(party.members.filter((id) => id !== character.id))}
              <span className="muted">
                {party.leaderId === character.id
                  ? ' (they lead)'
                  : ` (led by ${leader?.name.split(' ')[0]})`}
              </span>
            </dd>
          </>
        )}
        {character.spouseId && world.characters.has(character.spouseId) && (
          <>
            <dt>Spouse</dt>
            <dd>{link(character.spouseId)}</dd>
          </>
        )}
        {beloved && (
          <>
            <dt>Beloved</dt>
            <dd>{link(beloved)}</dd>
          </>
        )}
        {character.expecting && !character.death && (
          <>
            <dt>Expecting</dt>
            <dd>
              a child with {link(character.expecting.withId)}, due{' '}
              {formatTimestamp(character.expecting.dueAt)}
            </dd>
          </>
        )}
        {parents.length > 0 && (
          <>
            <dt>Parents</dt>
            <dd>{list(parents)}</dd>
          </>
        )}
        {children.length > 0 && (
          <>
            <dt>Children</dt>
            <dd>{list(children)}</dd>
          </>
        )}
        <dt>Friends</dt>
        <dd>{friends.length > 0 ? list(friends) : <span className="muted">none yet</span>}</dd>
        {rivals.length > 0 && (
          <>
            <dt>Rivals</dt>
            <dd>{list(rivals)}</dd>
          </>
        )}
        <dt>Speaks</dt>
        <dd>
          {languages
            .map(([language, level]) => `${LANGUAGES[language].name}${fluency(level)}`)
            .join(', ')}
        </dd>
        {record && (
          <>
            <dt>Outlaw</dt>
            <dd className="outlaw">
              since {formatTimestamp(record.since)}; {record.crimes}{' '}
              {record.crimes === 1 ? 'crime' : 'crimes'}
              {record.murders > 0 &&
                `, ${record.murders} ${record.murders === 1 ? 'murder' : 'murders'}`}
              {bounty && `; ${bounty.amount} gold on their head`}
            </dd>
          </>
        )}
        {character.activity.kind === 'jailed' && (
          <>
            <dt>Sentence</dt>
            <dd className="outlaw">
              {character.activity.sentence === 'trial'
                ? `awaiting trial, on ${formatTimestamp(character.activity.until)}`
                : character.activity.sentence === 'death'
                  ? `death, on ${formatTimestamp(character.activity.until)}`
                  : `prison, until ${formatTimestamp(character.activity.until)}`}
              {character.activity.sentence !== 'trial' && charges && `, for ${charges}`}
            </dd>
          </>
        )}
        {character.heads.length > 0 && (
          <>
            <dt>Carries</dt>
            <dd>the head of {list(character.heads.map((h) => h.outlawId))}, for the bounty</dd>
          </>
        )}
        {character.escorting && world.characters.has(character.escorting) && (
          <>
            <dt>Captive</dt>
            <dd>{link(character.escorting)}, to be handed over</dd>
          </>
        )}
        {quietCrimes > 0 && (
          <>
            <dt>Crimes</dt>
            <dd className="outlaw">{quietCrimes} on their conscience, though no outlaw</dd>
          </>
        )}
        {celebrated.length > 0 && (
          <>
            <dt>Celebrated in</dt>
            <dd>{celebrated.map((id) => world.locations.get(id)?.name ?? id).join(', ')}</dd>
          </>
        )}
        {notorious.length > 0 && (
          <>
            <dt>Word of crimes</dt>
            <dd className="outlaw">
              {notorious
                .map(([id, s]) => `${world.locations.get(id)?.name ?? id}: ${s}`)
                .join(', ')}
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}

function fluency(level: number): string {
  if (level >= 100) return '';
  if (level >= 70) return ' (fluent)';
  if (level >= 30) return ' (conversational)';
  return ' (a little)';
}

function Memories({
  character,
  now,
  names,
}: {
  character: Character;
  now: number;
  names: NameResolver;
}) {
  const memories = vividMemories(character, now, 5);
  if (memories.length === 0) return null;
  return (
    <section className="card-section">
      <h3>Remembers</h3>
      <ul className="memories">
        {memories.map((memory, i) => (
          <li key={i} style={{ opacity: 0.45 + 0.55 * vividness(memory, now) }}>
            {describeMemory(memory, names)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What each dungeon has been like for them: their favorite, and the one they fear. */
function Places({
  character,
  now,
  names,
}: {
  character: Character;
  now: number;
  names: NameResolver;
}) {
  const entries = Object.entries(character.expectations) as [LocationId, Expectation][];
  if (entries.length === 0) return null;
  return (
    <section className="card-section">
      <h3>Dungeons, in their experience</h3>
      <dl className="facts">
        {entries
          .sort((a, b) => b[1].reward - a[1].reward)
          .map(([id, e]) => {
            const place = names.location(id);
            const fear = fearOf(character, id, now);
            return (
              <Fragment key={id}>
                <dt>{place?.name ?? id}</dt>
                <dd>
                  <span className="mark mark-delve">
                    {e.trips} {e.trips === 1 ? 'trip' : 'trips'}
                  </span>
                  , about <span className="mark mark-wealth">{Math.round(e.reward)} gold</span> each
                  {fear >= 0.5 ? (
                    <span className="muted"> · feared</span>
                  ) : fear >= 0.25 ? (
                    <span className="muted"> · wary of it</span>
                  ) : null}
                </dd>
              </Fragment>
            );
          })}
      </dl>
    </section>
  );
}

function ItemName({ item }: { item: Item }) {
  return <span className={`rarity-${item.rarity}`}>{anItem(item)}</span>;
}

function Bar({
  label,
  value,
  max,
  kind,
}: {
  label: string;
  value: number;
  max: number;
  kind: 'hp' | 'stamina' | 'xp';
}) {
  const shown = Math.max(0, Math.ceil(value));
  const fraction = Math.max(0, Math.min(1, value / max));
  return (
    <div className="bar">
      <div className="bar-label">
        <span>{label}</span>
        <span>
          {shown} / {max}
        </span>
      </div>
      <div
        className={`bar-track bar-${kind}`}
        role="img"
        aria-label={`${label}: ${shown} of ${max}`}
      >
        <div className="bar-fill" style={{ width: `${fraction * 100}%` }} />
      </div>
    </div>
  );
}

/**
 * How they are: wounded or spent, and the lasting effects they carry (0.4.0),
 * each with the time left and, on hover, what it does.
 */
function Conditions({ character, now }: { character: Character; now: number }) {
  // Dizziness and drains are lasting effects now, shown with the rest.
  const conditions = conditionsOf(character, now).filter((c) => c !== 'dizzy' && c !== 'drained');
  const effects = effectLines(character, now);
  // The werewolf's curse, and its shape on the nights it has them (0.4.1).
  const curse = curseLine(character, now);
  const beast = character.form !== null && character.form.until > now;
  if (conditions.length === 0 && effects.length === 0 && !curse) return null;
  return (
    <ul className="chips" aria-label="Conditions and lasting effects">
      {conditions.map((c) => (
        <li key={c} className="chip">
          {c}
        </li>
      ))}
      {effects.map((e) => (
        <li
          key={e.kind}
          className={`chip ${e.good ? 'chip-good' : 'chip-bad'}`}
          title={`${e.detail} · ${e.left}`}
        >
          {e.name} <span className="chip-note">· {e.left.replace(/^about /, '')}</span>
        </li>
      ))}
      {curse && (
        <li className="chip chip-bad" title={curse}>
          werewolf&rsquo;s curse
        </li>
      )}
      {beast && <li className="chip chip-bad">in a werewolf&rsquo;s shape</li>}
    </ul>
  );
}

function Kills({ kills }: { kills: Character['kills'] }) {
  const entries = (Object.entries(kills) as [CreatureId, number][]).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <span className="muted">none yet</span>;
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  return (
    <>
      <span className="mark mark-death">{total}</span>{' '}
      <span className="muted">
        (
        {entries
          .map(([id, n]) => `${n} ${n === 1 ? creatureDef(id).name : creatureDef(id).plural}`)
          .join(', ')}
        )
      </span>
    </>
  );
}
