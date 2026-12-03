import type { SimHost } from '../../host';
import { DAY } from '../../sim';
import {
  chargesPhrase,
  deathLine,
  formatTimestamp,
  SPECIES_NAMES,
  type NameResolver,
} from '../../text';
import { formatCount, lifeYears } from '../format';
import { creatureDef } from '../../content';
import type { KidnapEntry } from '../../host';
import { Prose, type ProseLinks } from '../components/Prose';
import { useQuery } from '../useHost';
import type { CharacterId } from '../../sim';

/**
 * Hall of Heroes, the Dread, Legends, Great Houses, Most Wanted, Behind Bars,
 * the Gallows, the Plagues, the Haunted, Taken for Ransom, and the Graveyard.
 */
export function HallsPage({
  host,
  names,
  time,
  ...links
}: { host: SimHost; names: NameResolver; time: number } & ProseLinks) {
  const halls = useQuery(host, { kind: 'halls' }, Math.floor(time / DAY));
  if (!halls) return <p className="muted page-loading">Opening the halls…</p>;
  const who = (id: CharacterId, name: string) =>
    links.onCharacter ? (
      <button
        type="button"
        className="ref ref-character"
        data-character={id}
        onClick={(e) => links.onCharacter!(id, e)}
      >
        {name}
      </button>
    ) : (
      name
    );
  const place = (id: Parameters<NameResolver['location']>[0]) => {
    const l = names.location(id);
    const text = l ? `${l.article ? `${l.article} ` : ''}${l.name}` : 'the wilds';
    return links.onLocation ? (
      <button
        type="button"
        className="ref ref-location"
        data-location={id}
        onClick={(e) => links.onLocation!(id, e)}
      >
        {text}
      </button>
    ) : (
      text
    );
  };

  return (
    <div className="page halls-page">
      <section className="hall">
        <h2>Hall of Heroes</h2>
        <p className="muted">The greatest of the living.</p>
        {halls.heroes.length === 0 ? (
          <p className="muted">No heroes yet.</p>
        ) : (
          <table className="hall-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Level</th>
                <th>Kills</th>
                <th>Legends</th>
                <th>Gold earned</th>
              </tr>
            </thead>
            <tbody>
              {halls.heroes.map((h) => (
                <tr key={h.id}>
                  <td>
                    {who(h.id, h.name)}{' '}
                    <span className="muted">{SPECIES_NAMES[h.species].singular}</span>
                  </td>
                  <td>{h.level}</td>
                  <td className="mark mark-death">{formatCount(h.kills)}</td>
                  <td>{h.legends || '—'}</td>
                  <td className="mark mark-wealth">{formatCount(h.goldEarned)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {halls.dread.length > 0 && (
        <section className="hall">
          <h2>The Dread</h2>
          <p className="muted">
            Liches, revenants and demon lords: those who still lair, and those brought down.
          </p>
          <table className="hall-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Lair</th>
                <th>Level</th>
                <th>Lives claimed</th>
                <th>Fate</th>
              </tr>
            </thead>
            <tbody>
              {halls.dread.map((d) => (
                <tr key={d.id} className={d.dead ? 'muted' : undefined}>
                  <td>
                    {who(d.id, d.name)}{' '}
                    <span className="muted">{SPECIES_NAMES[d.species].singular}</span>
                  </td>
                  <td>{place(d.lairId)}</td>
                  <td>{d.level}</td>
                  <td className="mark mark-death">{formatCount(d.slain)}</td>
                  <td>
                    {d.dead ? (
                      d.slayers.length > 0 ? (
                        <>
                          destroyed by{' '}
                          {d.slayers.map((s, i) => (
                            <span key={s.id}>
                              {i > 0 && (i === d.slayers.length - 1 ? ' and ' : ', ')}
                              {who(s.id, s.name)}
                            </span>
                          ))}
                        </>
                      ) : (
                        'destroyed'
                      )
                    ) : (
                      <>lurking since {lifeYears(d.rose, null).replace('b. ', 'Year ')}</>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="hall">
        <h2>Legends</h2>
        <p className="muted">The great dead, whose tales are still told in the taverns.</p>
        {halls.legends.length === 0 ? (
          <p className="muted">No legends yet. They take a lifetime.</p>
        ) : (
          <table className="hall-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Lived</th>
                <th>Level</th>
                <th>Kills</th>
                <th>Legends</th>
              </tr>
            </thead>
            <tbody>
              {halls.legends.map((h) => (
                <tr key={h.id}>
                  <td>
                    ★ {who(h.id, h.name)}{' '}
                    <span className="muted">{SPECIES_NAMES[h.species].singular}</span>
                  </td>
                  <td>{lifeYears(h.born, h.died)}</td>
                  <td>{h.level}</td>
                  <td className="mark mark-death">{formatCount(h.kills)}</td>
                  <td>{h.legends || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="hall">
        <h2>Great Houses</h2>
        <p className="muted">Families that have lasted generations, or bred legends.</p>
        {halls.houses.length === 0 ? (
          <p className="muted">No family has yet seen its grandchildren.</p>
        ) : (
          <table className="hall-table">
            <thead>
              <tr>
                <th>House</th>
                <th>Generations</th>
                <th>Living</th>
                <th>Legends</th>
                <th>Greatest</th>
              </tr>
            </thead>
            <tbody>
              {halls.houses.map((h) => (
                <tr key={h.familyName}>
                  <td>{h.familyName}</td>
                  <td>{h.generations}</td>
                  <td>
                    {h.living} <span className="muted">of {h.members}</span>
                  </td>
                  <td>{h.legends || '—'}</td>
                  <td>
                    {h.greatest.legend && '★ '}
                    {who(h.greatest.id, h.greatest.name)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="hall">
        <h2>Most Wanted</h2>
        <p className="muted">Outlaws with a price on their heads.</p>
        {halls.wanted.length === 0 ? (
          <p className="muted">The roads are safe, for now.</p>
        ) : (
          <ul className="wanted">
            {halls.wanted.map((w) => (
              <li key={w.id} className="wanted-poster">
                <div className="wanted-bounty mark mark-wealth">{formatCount(w.bounty)} gold</div>
                <div>{who(w.id, w.name)}</div>
                <div className="muted">
                  Level {w.level} {SPECIES_NAMES[w.species].singular} · {w.crimes}{' '}
                  {w.crimes === 1 ? 'crime' : 'crimes'}
                  {w.murders > 0 && `, ${w.murders} ${w.murders === 1 ? 'murder' : 'murders'}`}
                </div>
                <div className="muted">Last seen in {place(w.lastSeenAt)}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="hall">
        <h2>Behind Bars</h2>
        <p className="muted">
          Outlaws brought in alive: serving their years, or awaiting their execution.
        </p>
        {halls.prisoners.length === 0 ? (
          <p className="muted">The jails stand empty.</p>
        ) : (
          <table className="hall-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Held in</th>
                <th>Sentence</th>
                <th>For</th>
                <th>Until</th>
              </tr>
            </thead>
            <tbody>
              {halls.prisoners.map((p) => (
                <tr key={p.id}>
                  <td>
                    {who(p.id, p.name)}{' '}
                    <span className="muted">
                      level {p.level} {SPECIES_NAMES[p.species].singular}
                    </span>
                  </td>
                  <td>{place(p.townId)}</td>
                  <td className={p.sentence === 'death' ? 'mark mark-death' : 'mark mark-crime'}>
                    {p.sentence === 'death'
                      ? 'death'
                      : p.sentence === 'trial'
                        ? 'awaiting trial'
                        : `${Math.max(1, Math.round((p.until - p.since) / (360 * DAY)))} years`}
                  </td>
                  <td className="muted">{chargesPhrase(p.charges) || '—'}</td>
                  <td>{formatTimestamp(p.until)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="hall">
        <h2>The Gallows</h2>
        <p className="muted">
          Murderers put to death for their crimes, by each town's custom, the latest first.
        </p>
        {halls.hanged.length === 0 ? (
          <p className="muted">Nobody has been put to death yet.</p>
        ) : (
          <ol className="graveyard">
            {halls.hanged.map((f) => (
              <li key={f.id}>
                <div>
                  {who(f.id, f.name)}{' '}
                  <span className="muted">
                    level {f.level} {SPECIES_NAMES[f.species].singular}
                  </span>
                </div>
                <div className="epitaph">
                  <Prose segments={deathLine(f.cause, f.diedIn, names)} {...links} />
                  <span className="muted"> · {formatTimestamp(f.diedAt)}</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="hall">
        <h2>The Plagues</h2>
        <p className="muted">Plagues that have swept the towns, the latest first.</p>
        {halls.plagues.length === 0 ? (
          <p className="muted">No plague has come yet.</p>
        ) : (
          <ol className="graveyard">
            {halls.plagues.map((p) => (
              <li key={`${p.townId}-${p.startedAt}`}>
                <div>
                  {p.severity >= 0.7 ? 'A great plague' : 'Plague'} in {place(p.townId)}
                  {p.fromId && <span className="muted"> (from {place(p.fromId)})</span>}
                </div>
                <div className="epitaph">
                  <span className={p.raging ? 'mark mark-death' : undefined}>
                    {p.raging ? 'Raging' : 'Over'}
                  </span>
                  <span className="muted">
                    {' '}
                    · {formatCount(p.dead)} townsfolk lost · from {formatTimestamp(p.startedAt)}
                    {!p.raging && ` to ${formatTimestamp(p.until)}`}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="hall">
        <h2>The Haunted</h2>
        <p className="muted">Places where the dead have risen, the most restless first.</p>
        {halls.haunted.length === 0 ? (
          <p className="muted">The dead rest, for now.</p>
        ) : (
          <ol className="graveyard">
            {halls.haunted.map((h) => (
              <li key={h.placeId}>
                <div>
                  {place(h.placeId)}
                  <span className="muted">
                    {' '}
                    · {creatureDef(h.ghost).plural} · {formatCount(h.souls)}{' '}
                    {h.souls === 1 ? 'soul' : 'souls'}
                  </span>
                </div>
                {h.named.length > 0 && (
                  <div className="epitaph muted">
                    Among them{' '}
                    {h.named.map((c, i) => (
                      <span key={c.id}>
                        {i > 0 && (i === h.named.length - 1 ? ' and ' : ', ')}
                        {who(c.id, c.name)}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="hall">
        <h2>Taken for Ransom</h2>
        <p className="muted">Those held now, then how the latest kidnappings ended.</p>
        {halls.kidnappings.length === 0 ? (
          <p className="muted">Nobody has been taken.</p>
        ) : (
          <ol className="graveyard">
            {halls.kidnappings.map((k) => (
              <li key={`${k.kidnapper.id}-${k.at}`}>
                <div>
                  {k.victim ? (
                    who(k.victim.id, k.victim.name)
                  ) : (
                    <>A captive from {place(k.townId)}</>
                  )}
                  <span className="muted">, taken by </span>
                  {who(k.kidnapper.id, k.kidnapper.name)}
                </div>
                <div className="epitaph">
                  <span className={OUTCOME_MARKS[k.outcome]}>{OUTCOME_WORDS[k.outcome]}</span>
                  {k.rescuer && <> by {who(k.rescuer.id, k.rescuer.name)}</>}
                  <span className="muted">
                    {k.gold !== null &&
                      ` · ${formatCount(k.gold)} gold${k.outcome === 'held' ? ' asked' : ''}`}{' '}
                    · {place(k.hideoutId)} · {formatTimestamp(k.at)}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="hall">
        <h2>The Graveyard</h2>
        <p className="muted">The most recently fallen.</p>
        {halls.fallen.length === 0 ? (
          <p className="muted">Nobody has died yet.</p>
        ) : (
          <ol className="graveyard">
            {halls.fallen.map((f) => (
              <li key={f.id}>
                <div>
                  {who(f.id, f.name)}{' '}
                  <span className="muted">
                    level {f.level} {SPECIES_NAMES[f.species].singular}
                    {f.outlaw && ', outlaw'}
                  </span>
                </div>
                <div className="epitaph">
                  <Prose segments={deathLine(f.cause, f.diedIn, names)} {...links} />
                  {f.hidden && <span className="muted">; the body was never found</span>}
                  <span className="muted"> · {formatTimestamp(f.diedAt)}</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

/** How a kidnapping stands, in a word or two, and its mark (0.4.2). */
const OUTCOME_WORDS: Record<KidnapEntry['outcome'], string> = {
  held: 'Held now',
  ransomed: 'Ransomed',
  'let go': 'Let go, unransomed',
  killed: 'Killed',
  rescued: 'Rescued',
  escaped: 'Escaped',
};
const OUTCOME_MARKS: Partial<Record<KidnapEntry['outcome'], string>> = {
  held: 'mark mark-crime',
  killed: 'mark mark-death',
  rescued: 'mark mark-living',
  escaped: 'mark mark-living',
};
