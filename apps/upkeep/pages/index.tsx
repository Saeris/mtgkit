import { band } from "@mtgkit/decklist-tile/view";
import { resolveSymbol } from "@mtgkit/mana";
import { Mana } from "@mtgkit/react";
import { action, Link } from "@void/react";
import { useActionState, useMemo } from "react";
import { answered } from "../src/answered.ts";
import { busy } from "../src/busy.ts";
import { anyKept, keyOf, readKept } from "../src/draft.ts";
import { useBroken } from "./decks/_broken";
import { useKept, useKeptAny } from "./decks/_kept";
import { Credit } from "./decks/_credit";
import styles from "./index.module.css";
import type { Props } from "./index.server";

/** The two ways a deck begins: with no cards, saved at once and opened in its editor to be built by searching, or from a list pasted on the import's page. */
const Start = (): React.JSX.Element => {
  // What went wrong, when the deck could not be made. When it could, the action answers with the way to its editor, and the router follows it.
  const [problem, start, starting] = useActionState(async () => {
    const result = await answered(action("/?start"));
    return result.ok ? undefined : result.error.message;
  }, undefined);
  return (
    <form action={start} className={styles.ways}>
      {problem ? (
        <p className="problem" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="button" {...busy(starting)}>
        {starting ? "Starting…" : "New deck"}
      </button>
      <Link href="/decks/new" className="button quiet">
        Import a deck
      </Link>
    </form>
  );
};

/** One deck of the list, told from the others at a glance: the art of the card that stands for it, the band of its colours, and under its name its colours, its size and the format it is built for. The whole tile is the link to the deck, but for the brush in its corner, which says whose art it is. A deck whose art does not arrive is a tile with no art. A deck this browser has unsaved changes to says so, since the list is where someone comes back to: after signing in again when a save found them signed out, or days after leaving an editor by the back button, and the changes are otherwise out of sight until that deck is opened. It is the browser's to say, so the server draws nothing. */
const Tile = ({
  did,
  rkey,
  path,
  name,
  cards,
  cover: art,
  colours,
  format
}: NonNullable<Props["decks"]>[number] & {
  did: string;
}): React.JSX.Element => {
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
        </p>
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

/** What someone signed out is shown. Where this browser keeps changes to a deck that were never saved, it says so first: a save that finds its person signed out sends them here with nothing saved, and so does signing out with an editor left open, and that the changes are not gone is what they need to hear before anything else. Whose they are is not known here, so no deck is named. */
const SignIn = (): React.JSX.Element => {
  const waiting = useKeptAny(anyKept);
  return (
    <div className={styles.intro}>
      <h1>Your decks, in your own account</h1>
      {waiting ? (
        <p className={styles.waiting}>
          Changes to a deck that were not saved are kept in this browser. Sign
          in to go on with them.
        </p>
      ) : null}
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
          You sign in on your own account’s server, never here. This app asks
          only to save and delete its deck records. It cannot post or read
          anything else.
        </p>
      </form>
    </div>
  );
};

const Home = ({ problem, did, decks }: Props): React.JSX.Element => (
  <>
    {problem ? (
      <p className={`problem ${styles.sent}`} role="alert">
        {problem}
      </p>
    ) : null}
    {decks ? (
      <>
        <div className={styles.head}>
          <h1>Your decks</h1>
          <Start />
        </div>
        {decks.length > 0 ? (
          <ul className={styles.decks}>
            {decks.map((deck) => (
              <Tile key={deck.rkey} did={did} {...deck} />
            ))}
          </ul>
        ) : (
          <p className={`${styles.empty} muted`}>
            No decks yet. Start a new one, or import one from MTG Arena.
          </p>
        )}
      </>
    ) : (
      <SignIn />
    )}
  </>
);

export default Home;
