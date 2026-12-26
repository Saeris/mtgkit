// The list of everyone's decks (src/listing.ts), as tiles: on its own page, and on the front page of whoever is not signed in.
import type { Listed } from "../../src/listing.ts";
import { Tile } from "./_tile";
import styles from "./tile.module.css";

/** What a page is sent of each deck of the list. */
export type Shown = Pick<
  Listed,
  "did" | "handle" | "rkey" | "name" | "cards" | "cover" | "colours" | "format"
>;

/** A deck of the list as a page is sent it: without what only the list's keeping needs. */
export const shown = ({
  did,
  handle,
  rkey,
  name,
  cards,
  cover,
  colours,
  format
}: Listed): Shown => ({
  did,
  ...(handle === undefined ? {} : { handle }),
  rkey,
  name,
  cards,
  ...(cover === undefined ? {} : { cover }),
  colours,
  ...(format === undefined ? {} : { format })
});

/** The decks, each a link to its page and said to be whose it is: by its account's handle, or by its DID where it has no handle that leads back to it. */
export const Everyone = ({
  decks
}: {
  decks: readonly Shown[];
}): React.JSX.Element =>
  decks.length > 0 ? (
    <ul className={styles.decks}>
      {decks.map(({ did, handle, rkey, ...deck }) => (
        <Tile
          key={`${did}/${rkey}`}
          did={did}
          rkey={rkey}
          // The deck's one page, by its account's DID, as its owner's own list links to it (pages/index.server.ts).
          path={`/at/${did}/${rkey}`}
          by={handle === undefined ? did : `@${handle}`}
          {...deck}
        />
      ))}
    </ul>
  ) : (
    <p className="muted">
      No decks have been found yet. One saved here is listed as soon as it is
      legal in a format.
    </p>
  );
