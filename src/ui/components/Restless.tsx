import { creatureDef } from '../../content';
import type { CharacterSummary, LocationView } from '../../host';
import { ghostOf } from '../../sim';
import { countWord } from '../../text';
import type { ProseLinks } from './Prose';

/**
 * What lingers at a place (0.4.2): its restless dead, the named souls among
 * them, and anyone held there for ransom. Nothing, if nothing does.
 */
export function Restless({ view, ...links }: { view: LocationView } & ProseLinks) {
  const { souls, haunted, namedSouls, captives, location } = view;
  if (souls === 0 && captives.length === 0) return null;
  const person = (c: CharacterSummary) => (
    <button
      key={c.id}
      type="button"
      className="ref ref-character"
      data-character={c.id}
      onClick={(e) => links.onCharacter?.(c.id, e)}
    >
      {c.name}
    </button>
  );
  const joined = (people: readonly CharacterSummary[]) =>
    people.flatMap((c, i) => [
      ...(i > 0 ? [i === people.length - 1 ? ' and ' : ', '] : []),
      person(c),
    ]);
  const ghosts = creatureDef(ghostOf(location)).plural;
  return (
    <section className="card-section restless">
      <h3>{haunted ? 'Haunted' : 'Lingering souls'}</h3>
      {souls > 0 && (
        <p>
          {haunted
            ? `The restless dead walk here as ${ghosts}: `
            : location.kind === 'town'
              ? 'The dead of a sacking lie unburied here: '
              : 'The dead do not rest easy here: '}
          {souls === 1 ? 'one soul lingers' : `${countWord(souls)} souls linger`}
          {namedSouls.length > 0 && <>, among them {joined(namedSouls)}</>}.
        </p>
      )}
      {captives.map((k) => (
        <p key={k.kidnapper.id}>
          {person(k.kidnapper)} holds {k.victim ? person(k.victim) : <>a captive from their town</>}{' '}
          here for ransom.
        </p>
      ))}
    </section>
  );
}
