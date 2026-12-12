import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import styles from "../../decks/deck.module.css";
import { Share } from "../../decks/_share";
import { Banner, Deck } from "../../decks/_view";
import type { Props } from "./[rkey].server";

const SharedDeck = ({
  did,
  handle,
  rkey,
  mine,
  view,
  formats,
  arena
}: Props): React.JSX.Element => (
  <>
    <Banner view={view}>
      <div className={styles.title}>
        <p className="muted">
          A deck by {handle === undefined ? did : `@${handle}`}
          {mine ? (
            <>
              {" · "}
              <Link href={routeUrl("/decks/[rkey]", { params: { rkey } })}>
                Manage this deck
              </Link>
            </>
          ) : null}
        </p>
        <Share
          view={view}
          arena={arena}
          path={`/at/${did}/${rkey}`}
          by={handle === undefined ? undefined : `@${handle}`}
        />
      </div>
    </Banner>
    <Deck view={view} formats={formats} />
    {/* The record itself, for whoever is working on the app: the dev server shows where it is. */}
    {import.meta.env.DEV ? (
      <p className={styles.uri}>
        <a
          href={`https://pdsls.dev/at://${did}/dev.mtgkit.test.deck/${rkey}`}
          rel="noreferrer"
        >
          at://{did}/dev.mtgkit.test.deck/{rkey}
        </a>
      </p>
    ) : null}
  </>
);

export default SharedDeck;
