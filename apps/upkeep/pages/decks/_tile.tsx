// A deck as a tile, in a list of them: a person's own on the front page, and everyone's (pages/decks/index.tsx).
import { band } from "@mtgkit/decklist-tile/view";
import { resolveSymbol } from "@mtgkit/mana";
import { Mana } from "@mtgkit/react";
import { Link } from "@void/react";
import { Lock, Star } from "lucide-react";
import { useMemo } from "react";
import { keyOf, readKept } from "../../src/draft.ts";
import type { Look } from "../../src/look.ts";
import { useBroken } from "./_broken";
import { Credit } from "./_credit";
import { useKept } from "./_kept";
import styles from "./tile.module.css";

/** What a tile is of. A record this app cannot read as a deck, which a person's own list still has so that it can be deleted, has a key and nothing else. */
export interface Tiled extends Partial<Look> {
  did: string;
  rkey: string;
  path: `/at/${string}/${string}`;
  name?: string | undefined;
  cards?: number | undefined;
  /** Whose it is, where the list is not one person's: their handle, or their DID when they have none. */
  by?: string;
  /** The cards a search found in it, where it is in a list for having them (src/browse.ts). */
  matched?: string[] | undefined;
  /** How it stands with those who rated it, where anyone has (pages/decks/_everyone.tsx). */
  stars?: { mean: string; of: number; count: number } | undefined;
  /** Who may see it, in a person's own list: a deck only they can see says so. */
  visibility?: "public" | "private" | undefined;
}

/** One deck of the list, told from the others at a glance: the art of the card that stands for it, the band of its colours, and under its name its colours, its size and the format it is built for. The whole tile is the link to the deck, but for the brush in its corner, which says whose art it is. A deck whose art does not arrive is a tile with no art. A deck this browser has unsaved changes to says so, since the list is where someone comes back to: after signing in again when a save found them signed out, or days after leaving an editor by the back button, and the changes are otherwise out of sight until that deck is opened. It is the browser's to say, so the server draws nothing. */
export const Tile = ({
  did,
  rkey,
  path,
  name,
  cards,
  cover: art,
  colours,
  format,
  by,
  matched,
  stars,
  visibility
}: Tiled): React.JSX.Element => {
  const [draft] = useKept(keyOf(did, rkey), readKept);
  const stripe = useMemo(() => {
    const colour = band(colours ?? []);
    return colour === undefined ? undefined : { borderImage: `${colour} 1` };
  }, [colours]);
  const { broken, ref, onError } = useBroken(art?.url);
  const cover = broken ? undefined : art;
  return (
    <li
      className={cover ? styles.deck : `${styles.deck} ${styles.plain}`}
      style={stripe}
    >
      {cover ? (
        <img
          ref={ref}
          src={cover.url}
          data-framed={cover.framed}
          alt=""
          loading="lazy"
          // Scryfall is not told whose decks its art is shown among.
          referrerPolicy="no-referrer"
          onError={onError}
        />
      ) : null}
      <div className={styles.plate}>
        <h2>
          <Link
            href={path}
            className={styles.link}
            aria-describedby={draft ? `unsaved-${rkey}` : undefined}
          >
            {name ?? "A record this app cannot read"}
          </Link>
        </h2>
        <p className={styles.meta}>
          {colours && colours.length > 0 ? (
            <span className={styles.pips}>
              {colours.map((colour) => (
                <Mana
                  key={colour}
                  symbol={`{${colour}}`}
                  cost
                  title={resolveSymbol(`{${colour}}`)?.name ?? colour}
                />
              ))}
            </span>
          ) : null}
          {name === undefined
            ? `Record ${rkey}`
            : [
                `${cards} cards`,
                ...(format === undefined ? [] : [format])
              ].join(" · ")}
          {/* That only its owner can see it, at the line's end, where a deck anyone can see has how it is rated: a private deck is rated by nobody. */}
          {visibility === "private" ? (
            <span className={styles.kept}>
              <Lock aria-hidden />
              Private
            </span>
          ) : null}
          {/* What those who rated it think of it, at the line's end: one star, the mean, and how many they are. */}
          {stars === undefined ? null : (
            <span className={styles.stars}>
              <span className={styles.word}>
                {`Rated ${stars.mean} of ${stars.of} stars by ${stars.count} ${stars.count === 1 ? "person" : "people"}`}
              </span>
              <Star aria-hidden />
              <span aria-hidden>{stars.mean}</span>
              <span className={styles.count} aria-hidden>
                ({stars.count})
              </span>
            </span>
          )}
        </p>
        {by === undefined ? null : <p className={styles.by}>{by}</p>}
        {/* Why a deck is in a list that was searched, where its name does not say. */}
        {matched === undefined ? null : (
          <p className={styles.plays}>Plays {matched.join(", ")}</p>
        )}
      </div>
      {draft ? (
        <p id={`unsaved-${rkey}`} className={styles.unsaved}>
          Unsaved changes
        </p>
      ) : null}
      {cover ? (
        <Credit
          id={`credit-${rkey}`}
          className={styles.credit}
          name={cover.name}
          artist={cover.artist}
        />
      ) : null}
    </li>
  );
};
