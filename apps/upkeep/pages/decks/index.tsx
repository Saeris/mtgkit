import { Link } from "@void/react";
import { addressOf, narrowed, PAGE } from "../../src/browse.ts";
import { Browse } from "./_browse";
import { Everyone, Nobody } from "./_everyone";
import styles from "./browse.module.css";
import type { Props } from "./index.server";

const countOf = (count: number): string =>
  `${count} ${count === 1 ? "deck" : "decks"}`;

/** How many decks answer, in words: all of them, or so many of them. */
const counted = (total: number, all: number, some: boolean): string =>
  some ? `${total} of ${countOf(all)}` : countOf(total);

const Decks = ({
  asked,
  decks,
  total,
  formats,
  all,
  rated
}: Props): React.JSX.Element => (
  // The page fits itself to a window with the room for it (browse.module.css), which the app's frame is told by this (pages/layout.module.css): what the list is asked by stays where it is, and the decks scroll under it.
  <div className={styles.screen} data-fit="">
    <div className={styles.head}>
      <h1>Public decks</h1>
      <p className="muted">
        Decks people have saved to their own accounts that are legal in at least
        one format, each under the format it is built for where it says one.
      </p>
    </div>
    <Browse asked={asked} formats={formats} rated={rated} />
    {/* How many there are is heard as it changes, by whoever cannot see the list change under the field they are typing in. */}
    <p className={styles.count}>
      <output aria-live="polite">
        {all === 0 ? "" : counted(total, all, narrowed(asked))}
      </output>
      {narrowed(asked) ? (
        <Link
          href={addressOf({ sort: asked.sort })}
          replace
          preserveState
          className={styles.clear}
        >
          See every deck
        </Link>
      ) : null}
    </p>
    <section aria-label="The decks found" className={styles.results}>
      {all === 0 ? (
        <Nobody />
      ) : total === 0 ? (
        <p className={`${styles.none} muted`}>
          No deck answers that. Try fewer words, or another format or colour.
        </p>
      ) : (
        <>
          <Everyone decks={decks} />
          {total > decks.length ? (
            <p className={styles.more}>
              <Link
                href={addressOf({ ...asked, shown: asked.shown + PAGE })}
                replace
                preserveScroll
                preserveState
                className="button quiet"
              >
                Show more
              </Link>
              <span className="muted">
                {decks.length} of {total} shown
              </span>
            </p>
          ) : null}
        </>
      )}
    </section>
  </div>
);

export default Decks;
