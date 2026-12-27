// The list of everyone's decks (src/listing.ts), as tiles: on its own page, and on the front page of whoever is not signed in.
import { formats } from "@mtgkit/formats";
import type { FoundDeck } from "../../src/browse.ts";
import type { Listed } from "../../src/listing.ts";
import { meanOf, starsOf, type Prompt } from "../../src/rating.ts";
import { Tile } from "./_tile";
import styles from "./tile.module.css";

/** What a page is sent of each deck of the list. */
export type Shown = Pick<
  Listed,
  "did" | "handle" | "rkey" | "name" | "cards" | "cover" | "colours" | "format"
> &
  Pick<FoundDeck, "matched"> & {
    /** How it stands with those who rated it, where anyone has: the mean of what they gave it, in stars, out of how many, and how many they are. */
    stars?: { mean: string; of: number; count: number };
  };

/** A deck of the list as a page is sent it: without what only the list's keeping needs, and with its ratings in the stars of `prompt`, where the instance rates decks. Where the list was asked for the decks of one format, each is said to be of that one, which is why it is there, and not of the first it is legal in. */
export const shown = (
  {
    did,
    handle,
    rkey,
    name,
    cards,
    cover,
    colours,
    format,
    formats: legal,
    matched,
    rated
  }: FoundDeck,
  asked = "",
  prompt?: Prompt
): Shown => {
  const said = legal?.includes(asked)
    ? formats.find(({ key }) => key === asked)?.name
    : format;
  return {
    did,
    ...(handle === undefined ? {} : { handle }),
    rkey,
    name,
    cards,
    ...(cover === undefined ? {} : { cover }),
    colours,
    ...(said === undefined ? {} : { format: said }),
    ...(matched === undefined ? {} : { matched }),
    ...(rated === undefined || prompt === undefined
      ? {}
      : {
          stars: {
            mean: meanOf(rated, prompt),
            of: starsOf(prompt),
            count: rated.count
          }
        })
  };
};

/** The decks, each a link to its page and said to be whose it is: by its account's handle, or by its DID where it has no handle that leads back to it. */
export const Everyone = ({
  decks
}: {
  decks: readonly Shown[];
}): React.JSX.Element => (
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
);

/** What is said where the list has no decks at all. */
export const Nobody = (): React.JSX.Element => (
  <p className="muted">
    No decks have been found yet. One saved here is listed as soon as it is
    legal in a format.
  </p>
);
