// A card by itself: its picture, whole, beside what it says, each side of a card that has two; how it stands in each format a deck is built for; and the searches it leads on to. For anyone, at an address that is the card's own (pages/cards/[oracle].server.ts).
import { Link } from "@void/react";
import { useMemo } from "react";
import { inWords } from "../../src/finding.ts";
import { useBroken } from "../decks/_broken";
import { Rules, sidesOf, Symbols } from "../decks/_view";
import styles from "./card.module.css";
import type { Props } from "./[oracle].server";

const CardPage = ({
  name,
  faces,
  scryfall,
  standings,
  like
}: Props): React.JSX.Element => {
  const { broken, ref, onError } = useBroken(scryfall);
  // A card whose pictures do not arrive is shown as a card with none: all it says, with no room kept for a picture.
  const sides = useMemo(
    () => (broken ? [{ image: undefined, faces }] : sidesOf(faces)),
    [faces, broken]
  );
  // A card of one face is named once, by the page: its cost is beside that name, and what it says needs no heading of its own.
  const [only] = faces.length === 1 ? faces : [];
  return (
    <article className={styles.card}>
      <h1>
        {name}
        {only && only.cost.length > 0 ? (
          <span className={styles.cost}>
            <Symbols codes={only.cost} />
          </span>
        ) : null}
      </h1>
      <div className={styles.sides}>
        {sides.map((side) => (
          <div key={side.faces[0]?.name} className={styles.side}>
            {side.image === undefined ? null : (
              <img
                ref={ref}
                className={styles.picture}
                src={side.image}
                // The words are beside it, so the picture says nothing more to whoever has the page read to them.
                alt=""
                width={488}
                height={680}
                // Scryfall is not told which page its picture is shown on.
                referrerPolicy="no-referrer"
                onError={onError}
              />
            )}
            <div className={styles.says}>
              {side.faces.map((face) => (
                <section key={face.name}>
                  {only ? null : (
                    <h2>
                      {face.name}
                      {face.cost.length > 0 ? (
                        <span className={styles.cost}>
                          <Symbols codes={face.cost} />
                        </span>
                      ) : null}
                    </h2>
                  )}
                  {face.type ? (
                    <p className={styles.type}>{face.type}</p>
                  ) : null}
                  {face.text ? <Rules text={face.text} /> : null}
                  {face.stats ? (
                    <p className={styles.stats}>{face.stats}</p>
                  ) : null}
                </section>
              ))}
            </div>
          </div>
        ))}
      </div>
      <aside className={styles.about}>
        <section aria-labelledby="formats">
          <h2 id="formats">Formats</h2>
          <dl className={styles.standings}>
            {standings.map(({ key, name: format, standing }) => (
              <div key={key} data-standing={standing}>
                <dt>{format}</dt>
                <dd>{standing}</dd>
              </div>
            ))}
          </dl>
        </section>
        {like.length > 0 ? (
          <section aria-labelledby="like">
            <h2 id="like">More like it</h2>
            <ul className={styles.like}>
              {like.map((term) => (
                <li key={term}>
                  <Link href={`/cards?q=${encodeURIComponent(term)}`}>
                    {inWords(term)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p>
          <a href={scryfall} rel="noreferrer">
            View on Scryfall
          </a>
        </p>
      </aside>
    </article>
  );
};

export default CardPage;
