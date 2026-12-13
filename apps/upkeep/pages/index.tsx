import { band } from "@mtgkit/decklist-tile/view";
import { resolveSymbol } from "@mtgkit/mana";
import { Mana } from "@mtgkit/react";
import { Link } from "@void/react";
import { useMemo } from "react";
import { routeUrl } from "void/routes";
import { useBroken } from "./decks/_broken";
import { Credit } from "./decks/_credit";
import styles from "./index.module.css";
import type { Props } from "./index.server";

/** One deck of the list, told from the others at a glance: the art of the card that stands for it, the band of its colours, and under its name its colours, its size and the format it is built for. The whole tile is the link to the deck, but for the brush in its corner, which says whose art it is. A deck whose art does not arrive is a tile with no art. */
const Tile = ({
  rkey,
  name,
  cards,
  cover: art,
  colours,
  format
}: NonNullable<Props["decks"]>[number]): React.JSX.Element => {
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
            href={routeUrl("/decks/[rkey]", { params: { rkey } })}
            className={styles.link}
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
        </p>
      </div>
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

const SignIn = (): React.JSX.Element => (
  <div className={styles.intro}>
    <h1>Your decks, in your own account</h1>
    <p>
      Paste a deck exported from MTG Arena and it is saved to your Atmosphere
      account, the one you use on Bluesky, as a record you own. Any app that
      reads the same format can open it, and it stays yours if this one goes
      away.
    </p>
    {/* An ordinary form to an ordinary address: signing in works before the page's script has loaded. */}
    <form method="get" action="/oauth/login" className={styles.signin}>
      <label htmlFor="handle">Your handle</label>
      <div className={styles.field}>
        <input
          id="handle"
          name="handle"
          required
          placeholder="alice.bsky.social"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <button type="submit" className="button">
          Sign in
        </button>
      </div>
      <p className="muted">
        You sign in on your own account’s server, never here. This app asks only
        to save and delete its deck records. It cannot post or read anything
        else.
      </p>
    </form>
  </div>
);

const Home = ({ problem, decks }: Props): React.JSX.Element => (
  <>
    {problem ? (
      <p className="problem" role="alert">
        {problem}
      </p>
    ) : null}
    {decks ? (
      <>
        <div className={styles.head}>
          <h1>Your decks</h1>
          <Link href="/decks/new" className="button">
            Import a deck
          </Link>
        </div>
        {decks.length > 0 ? (
          <ul className={styles.decks}>
            {decks.map((deck) => (
              <Tile key={deck.rkey} {...deck} />
            ))}
          </ul>
        ) : (
          <p className={`${styles.empty} muted`}>
            No decks yet. Import one from MTG Arena to start.
          </p>
        )}
      </>
    ) : (
      <SignIn />
    )}
  </>
);

export default Home;
