// A card by itself: its picture, whole, beside what it says, each side of a card that has two; how it stands in each format a deck is built for; and the searches it leads on to. For anyone, at an address that is the card's own (pages/cards/[oracle].server.ts).
import { Link } from "@void/react";
import { useCallback, useMemo, useState } from "react";
import { ListBox, ListBoxItem, type Selection } from "react-aria-components";
import { printingPicture } from "../../src/card.ts";
import { inWords } from "../../src/finding.ts";
import { useBroken } from "../decks/_broken";
import { Rules, sidesOf, Symbols } from "../decks/_view";
import styles from "./card.module.css";
import type { Props } from "./[oracle].server";

// A ruling is of a day and of no hour: said as the day it names, wherever it is read, in the words the app says any day in.
const day = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC"
});

/** A printing's rarity as a word of a line: `Mythic`. */
const titled = (word: string): string =>
  `${word.charAt(0).toUpperCase()}${word.slice(1)}`;

const CardPage = ({
  name,
  faces,
  scryfall,
  standings,
  like,
  printings,
  printed,
  everyPrinting,
  rulings
}: Props): React.JSX.Element => {
  // The printing whose picture is shown: the one the card stands by, until another is chosen from the list of them.
  const [first] = printings;
  const [chosen, setChosen] = useState(first?.id);
  const choose = useCallback((keys: Selection) => {
    const [key] = keys === "all" ? [] : keys;
    if (typeof key === "string") {
      setChosen(key);
    }
  }, []);
  const shown = printings.find(({ id }) => id === chosen) ?? first;
  const selected = useMemo(
    () => (shown === undefined ? [] : [shown.id]),
    [shown]
  );
  const page = shown?.scryfall ?? scryfall;
  // Tried afresh for each printing: one whose picture does not arrive says nothing of the next.
  const { broken, ref, onError } = useBroken(page);
  // A card whose pictures do not arrive is shown as a card with none: all it says, with no room kept for a picture.
  const sides = useMemo(
    () =>
      broken
        ? [{ image: undefined, faces }]
        : sidesOf(faces).map((side) =>
            // The card's own pictures are those of the printing it stands by; another printing's are asked for by that printing's id.
            side.image === undefined || shown === undefined || shown === first
              ? side
              : { ...side, image: printingPicture(side.image, shown.id) }
          ),
    [faces, broken, shown, first]
  );
  // Rulings come many to a day, with each set a card is in: the day is said once, over what was ruled on it.
  const ruled = useMemo(() => {
    const days = new Map<string, string[]>();
    for (const { published, comment } of rulings) {
      days.set(published, [...(days.get(published) ?? []), comment]);
    }
    return [...days];
  }, [rulings]);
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
        {first === undefined ? null : (
          <section aria-labelledby="printings">
            <h2 id="printings">Printings</h2>
            <ListBox
              aria-labelledby="printings"
              className={styles.printings ?? ""}
              items={printings}
              layout="grid"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={selected}
              onSelectionChange={choose}
            >
              {({ id, set, numbered, rarity, year }) => (
                <ListBoxItem id={id} textValue={`${set} ${numbered}`}>
                  <span>{set}</span>
                  <span>
                    {[
                      numbered,
                      rarity === undefined ? "" : titled(rarity),
                      year
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </ListBoxItem>
              )}
            </ListBox>
            {printed > printings.length ? (
              <p>
                <a href={everyPrinting} rel="noreferrer">
                  All {printed} printings on Scryfall
                </a>
              </p>
            ) : null}
          </section>
        )}
        <p>
          <a href={page} rel="noreferrer">
            View on Scryfall
          </a>
        </p>
      </aside>
      {ruled.length > 0 ? (
        <section className={styles.rulings} aria-labelledby="rulings">
          <h2 id="rulings">Rulings</h2>
          {ruled.map(([published, comments]) => (
            <section key={published}>
              <h3>
                <time dateTime={published}>
                  {day.format(new Date(published))}
                </time>
              </h3>
              <ul>
                {comments.map((comment) => (
                  <li key={comment}>
                    <Rules text={comment} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      ) : null}
    </article>
  );
};

export default CardPage;
