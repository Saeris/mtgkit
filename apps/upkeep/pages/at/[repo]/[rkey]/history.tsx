import { useMutation } from "@tanstack/react-query";
import { action, Link, useParams } from "@void/react";
import { useMemo } from "react";
import { Button } from "react-aria-components";
import { answered, sending } from "../../../../src/asking.ts";
import type { Changes, Entry } from "../../../../src/history.ts";
import { Day } from "../../../decks/_day";
import styles from "./history.module.css";
import type { Props } from "./history.server";

/** Where a card is, when it is not in the main deck, which most are and which is then not said. */
const where = (section: string): string =>
  section === "mainboard" ? "" : ` · ${section}`;

/** What a version changed in the one it was made from: the copies that came and went, each a line, and whatever else there is to say of it. The sign before a count says which it is, to whoever reads the page and whoever has it read to them, whatever colour it is drawn in. */
const Changed = ({
  changes: { renamed, added, removed, other }
}: {
  changes: Changes;
}): React.JSX.Element => (
  <ul className={styles.changes}>
    {renamed ? (
      <li className={styles.whole}>
        Renamed from <q>{renamed.from}</q> to <q>{renamed.to}</q>
      </li>
    ) : null}
    {added.map(({ name, quantity, section }) => (
      <li key={`+${section} ${name}`} className={styles.added}>
        +{quantity} {name}
        {where(section)}
      </li>
    ))}
    {removed.map(({ name, quantity, section }) => (
      <li key={`-${section} ${name}`} className={styles.removed}>
        −{quantity} {name}
        {where(section)}
      </li>
    ))}
    {other ? (
      <li className={`muted ${styles.whole}`}>
        {added.length + removed.length === 0 && !renamed
          ? "The same cards, with something else of the list changed: their order, a printing, or what is said of the deck"
          : "And something else of the deck was changed"}
      </li>
    ) : null}
  </ul>
);

/** What is said of a version that has no changes to list. */
const began: Record<Exclude<Entry["from"], "version">, string> = {
  nothing: "The deck as it was first saved.",
  elsewhere: "The deck as it was forked.",
  unread:
    "Made from an earlier version, which is further back than this page reads.",
  gone: "Made from an earlier version, which is no longer there."
};

/** Going back to a version, which only the deck's owner is offered. It is saved as a new version, so nothing is lost by it and nothing is asked first. */
const Restore = ({ at }: { at: string }): React.JSX.Element => {
  const { repo, rkey } = useParams<"/at/[repo]/[rkey]/history">();
  // What went wrong, when the deck could not be put back. When it could, the action answers with the deck's page, and the router follows it.
  const {
    mutateAsync,
    error,
    isPending: restoring
  } = useMutation({
    mutationFn: async () =>
      answered(
        action("/at/[repo]/[rkey]/history?restore", {
          params: { repo, rkey },
          data: { at }
        })
      )
  });
  const restore = useMemo(() => sending(mutateAsync), [mutateAsync]);
  return (
    <form action={restore} className={styles.restore}>
      <Button type="submit" className="button quiet" isPending={restoring}>
        {restoring ? "Restoring…" : "Restore"}
      </Button>
      {error ? (
        <p className="problem" role="alert">
          {error.message}
        </p>
      ) : null}
    </form>
  );
};

const HistoryPage = ({
  did,
  handle,
  rkey,
  name,
  mine,
  whole,
  entries
}: Props): React.JSX.Element => (
  <div className={styles.page}>
    <div className={styles.head}>
      <h1>History</h1>
      <p className="muted">
        {"Every save that changed "}
        <Link href={`/at/${did}/${rkey}`}>
          {name === "" ? "this deck" : name}
        </Link>
        {mine ? "" : ` by ${handle === undefined ? did : `@${handle}`}`}, the
        last first.
      </p>
    </div>
    {entries.length === 0 ? (
      <p>
        This deck has no history yet: it was saved before Upkeep kept one, or by
        another app. Its next change begins one, with the deck as it is now as
        its first version.
      </p>
    ) : (
      <ol className={styles.versions}>
        {entries.map(({ key, at, message, cards, from, changes, current }) => (
          <li key={key} className={styles.version}>
            <div className={styles.when}>
              <Day of={at} time />
              {current ? <span className={styles.current}>Current</span> : null}
              {/* Every section counted, and said so: the deck's own page counts its main deck, and the same deck would otherwise have two numbers of cards. */}
              <span className="muted">
                {cards} {cards === 1 ? "card" : "cards"} in all
              </span>
            </div>
            <div className={styles.what}>
              {message === undefined ? null : (
                <p className={styles.message}>{message}</p>
              )}
              {from === "version" && changes ? (
                <Changed changes={changes} />
              ) : (
                <p className="muted">
                  {began[from === "version" ? "unread" : from]}
                </p>
              )}
            </div>
            <div className={styles.actions}>
              <Link
                href={`/at/${did}/${rkey}?at=${key}`}
                className="button quiet"
              >
                View
              </Link>
              {mine && !current ? <Restore at={key} /> : null}
            </div>
          </li>
        ))}
      </ol>
    )}
    {whole ? null : (
      <p className="muted">
        Older versions are not shown: this account has more versions, across all
        its decks, than this page reads.
      </p>
    )}
  </div>
);

export default HistoryPage;
