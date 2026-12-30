import { useMutation } from "@tanstack/react-query";
import { action, Link, useParams } from "@void/react";
import { FilePenLine, History, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { ago } from "../../../src/ago.ts";
import { answered, sending } from "../../../src/asking.ts";
import { busy } from "../../../src/busy.ts";
import { deletedAt, keyOf, readKept } from "../../../src/draft.ts";
import { filtersKey } from "../../../src/finding.ts";
import { write } from "../../../src/keys/kept.ts";
import { tileOffer } from "../../../src/tile-offer.ts";
import styles from "../../decks/deck.module.css";
import { Day } from "../../decks/_day";
import { Fork } from "../../decks/_fork";
import { useKept } from "../../decks/_kept";
import { Rating } from "../../decks/_rating";
import { Share } from "../../decks/_share";
import { Move } from "../../decks/_move";
import { Banner, Deck } from "../../decks/_view";
import type { Props } from "./[rkey].server";

/** What only the deck's owner is offered: editing it, its name and its list, on a page of its own, and deleting it, behind a popover that asks first. */
const Manage = ({
  did,
  name
}: {
  did: string;
  name: string;
}): React.JSX.Element => {
  const { repo, rkey } = useParams<"/at/[repo]/[rkey]">();
  // What went wrong, when the deck could not be deleted. When it could, the action answers with the way back to the list, and the router follows it.
  const {
    mutateAsync,
    error,
    isPending: deleting
  } = useMutation({
    mutationFn: async () => {
      const result = await answered(
        action("/at/[repo]/[rkey]?delete", {
          params: { repo, rkey }
        })
      );
      // What this browser kept for the deck goes with it: changes never saved to it, and the filters of its search. Left behind, the changes would be promised to someone signed out ever after (pages/index.tsx), for a deck that is nowhere to go on with.
      // Only with a deck that did go: someone whose sign-in ended is answered with the front page too, to sign in, and their deck is where it was. Its changes went all the same, with nothing said, and were not there when they came back to it.
      if (deletedAt(result.pageData?.url)) {
        write(keyOf(did, rkey), null);
        write(filtersKey(did, rkey), null);
      }
    }
  });
  const remove = useMemo(() => sending(mutateAsync), [mutateAsync]);

  return (
    <>
      <Link
        href={`/at/${repo}/${rkey}/edit`}
        className="button quiet icon"
        aria-label="Edit the deck"
      >
        <FilePenLine aria-hidden />
      </Link>
      <button
        type="button"
        className="button quiet danger icon"
        aria-label="Delete"
        popoverTarget="confirm-delete"
      >
        <Trash2 aria-hidden />
      </button>
      <div id="confirm-delete" popover="auto" className={styles.confirm}>
        <p>
          Delete <strong>{name}</strong> from your account? This cannot be
          undone.
        </p>
        {/* Where the person pressed, which stays open when the deck could not be deleted. */}
        {error ? (
          <p className="problem" role="alert">
            {error.message}
          </p>
        ) : null}
        <form action={remove} className={styles.actions}>
          <button type="submit" className="button danger" {...busy(deleting)}>
            {deleting ? "Deleting…" : "Delete this deck"}
          </button>
          <button
            type="button"
            className="button quiet"
            popoverTarget="confirm-delete"
            popoverTargetAction="hide"
          >
            Keep it
          </button>
        </form>
      </div>
    </>
  );
};

/** What the deck's owner is told when this browser has changes to the deck that were never saved: the page shows the deck as it is saved, and the changes are in the editor only, which says so once it is opened. Left unsaid here, a card added just as a save went off, or an editor left by the back button, is out of sight until then. It is the browser's to say, so the server draws nothing. */
const Unsaved = ({ did }: { did: string }): React.JSX.Element | null => {
  const { repo, rkey } = useParams<"/at/[repo]/[rkey]">();
  const [draft] = useKept(keyOf(did, rkey), readKept);
  return draft === undefined ? null : (
    <div className={styles.notice}>
      <output>Your changes from {ago(draft.at)} are not saved.</output>
      <Link href={`/at/${repo}/${rkey}/edit`} className="button quiet">
        Go on editing
      </Link>
    </div>
  );
};

/** What a copy says it was copied from, under whose it is: the deck it was forked from, by its name as it was then and whose it is, which leads to it. A deck that can no longer be read (deleted, or its account gone, or its server not answering just now) is still said to have been one. */
const Forked = ({
  source
}: {
  source: NonNullable<Props["forked"]>["source"];
}): React.JSX.Element => (
  <p className="muted">
    {source === null ? (
      "Forked from a deck that cannot be found now"
    ) : (
      <>
        {"Forked from "}
        <Link href={`/at/${source.did}/${source.rkey}`}>
          {source.name === "" ? "an unnamed deck" : source.name}
        </Link>
        {` by ${source.handle === undefined ? source.did : `@${source.handle}`}`}
      </>
    )}
  </p>
);

const DeckPage = ({
  did,
  handle,
  rkey,
  me,
  mine,
  at,
  forked,
  createdAt,
  updatedAt,
  view,
  formats,
  declared,
  playable,
  arena,
  tile,
  rating,
  visibility
}: Props): React.JSX.Element => (
  // The page fits itself to a window with the room for it (deck.module.css), which the app's frame is told by this (pages/layout.module.css).
  <div className={styles.sheet} data-fit="">
    <Deck view={view} formats={formats} declared={declared ?? undefined}>
      <Banner view={view}>
        <div className={styles.title}>
          <div className={styles.said}>
            <p className="muted">
              {/* Its owner knows whose it is, and is told when it was saved instead. */}
              {mine && at === null ? (
                <>
                  {"Saved "}
                  <Day of={createdAt} />
                  {updatedAt === undefined ? null : (
                    <>
                      {" · changed "}
                      <Day of={updatedAt} />
                    </>
                  )}
                </>
              ) : (
                `A deck by ${handle === undefined ? did : `@${handle}`}`
              )}
            </p>
            {forked === null ? null : <Forked source={forked.source} />}
            {/* What those who rated the deck think of it, and what whoever is looking does: of the deck, and not of the deck as it was. */}
            {rating === null || at !== null ? null : (
              <Rating rating={rating} me={me} mine={mine} />
            )}
            {/* Who may see the deck is its owner's to know, and to change. */}
            {mine && at === null ? (
              <Move
                did={did}
                rkey={rkey}
                name={view.name}
                value={visibility}
                hidden={forked?.hidden === true}
                next={`/at/${did}/${rkey}`}
              />
            ) : null}
          </div>
          <div className={styles.buttons}>
            {/* The deck as it was is not what its address leads to, so it is not what is shared; nor is it there to be edited or deleted. It can be copied, as the deck can, and the copy is of what the page shows. */}
            {at === null ? (
              <Share
                view={view}
                arena={arena}
                path={`/at/${did}/${rkey}`}
                by={handle === undefined ? undefined : `@${handle}`}
                // A private deck has no tile and is to have none: nothing is said of one.
                tile={
                  visibility === "private"
                    ? undefined
                    : tileOffer({ uri: tile, handle, rkey, mine, playable })
                }
                built={declared?.name}
                linked={visibility === "public"}
              />
            ) : null}
            <Fork
              name={view.name}
              me={me}
              at={at?.key}
              privately={visibility === "private"}
            />
            <Link
              href={`/at/${did}/${rkey}/history`}
              className="button quiet icon"
              aria-label="History"
            >
              <History aria-hidden />
            </Link>
            {mine && at === null ? <Manage did={did} name={view.name} /> : null}
          </div>
        </div>
        {at === null ? null : (
          <div className={styles.notice}>
            <output>
              {"This is the deck as it was saved on "}
              <Day of={at.saved} time />.
            </output>
            <Link href={`/at/${did}/${rkey}`} className="button quiet">
              See it as it is now
            </Link>
          </div>
        )}
        {mine && at === null ? <Unsaved did={did} /> : null}
      </Banner>
    </Deck>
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
  </div>
);

export default DeckPage;
