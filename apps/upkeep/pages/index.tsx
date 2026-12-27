import { action, Link } from "@void/react";
import { Search } from "lucide-react";
import { useActionState } from "react";
import { answered } from "../src/answered.ts";
import { busy } from "../src/busy.ts";
import { anyKept } from "../src/draft.ts";
import browse from "./decks/browse.module.css";
import { Everyone, Nobody } from "./decks/_everyone";
import { useKeptAny } from "./decks/_kept";
import { Tile } from "./decks/_tile";
import tiles from "./decks/tile.module.css";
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

const Home = ({ problem, did, decks, everyone }: Props): React.JSX.Element => (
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
          <ul className={tiles.decks}>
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
      // Signing in beside what there is to see without it: everyone's decks, which are public (pages/decks/index.tsx).
      <div className={styles.out}>
        <SignIn />
        <section aria-labelledby="everyone">
          <div className={styles.everyone}>
            <h2 id="everyone">Public decks</h2>
            {/* The list's own search (pages/decks/_browse.tsx), asked from here: a form sent to the list's address, which answers it with or without the page's script. */}
            {everyone.length > 0 ? (
              <search aria-label="Public decks">
                <form method="get" action="/decks" className={browse.seek}>
                  <Search aria-hidden />
                  <input
                    type="search"
                    name="q"
                    className={browse.field}
                    aria-label="Search the decks"
                    placeholder="Search by deck, card or player"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={200}
                  />
                </form>
              </search>
            ) : null}
          </div>
          {everyone.length > 0 ? <Everyone decks={everyone} /> : <Nobody />}
        </section>
      </div>
    )}
  </>
);

export default Home;
