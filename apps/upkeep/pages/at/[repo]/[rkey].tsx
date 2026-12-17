import { action, Link, useForm, useParams } from "@void/react";
import { FilePenLine, Pencil, Trash2 } from "lucide-react";
import { useActionState, useCallback } from "react";
import styles from "../../decks/deck.module.css";
import { Share } from "../../decks/_share";
import { Banner, Deck } from "../../decks/_view";
import type { Props } from "./[rkey].server";

const day = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  // The same day on the server as in the browser, whose clocks differ.
  timeZone: "UTC"
});

/** What only the deck's owner is offered: editing its list, on a page of its own, and renaming it and deleting it, each behind a popover of its own. */
const Manage = ({ name }: { name: string }): React.JSX.Element => {
  const { repo, rkey } = useParams<"/at/[repo]/[rkey]">();
  // The new name is written to the record, and the page comes back with it. A refusal stays beside the field.
  const rename = useForm(
    "/at/[repo]/[rkey]?rename",
    { name },
    {
      params: { repo, rkey },
      throwOnError: false,
      onSuccess: () => {
        document.querySelector<HTMLElement>("#rename")?.hidePopover();
      }
    }
  );
  const renameProblem = rename.errors.name ?? rename.error?.message;
  const changeName = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      rename.setData("name", event.target.value);
    },
    [rename]
  );
  // What went wrong, when the deck could not be deleted. When it could, the action answers with the way back to the list, and the router follows it.
  const [problem, remove, deleting] = useActionState(async () => {
    const result = await action("/at/[repo]/[rkey]?delete", {
      params: { repo, rkey }
    });
    return result.ok ? undefined : result.error.message;
  }, undefined);

  return (
    <>
      <Link
        href={`/at/${repo}/${rkey}/edit`}
        className="button quiet icon"
        aria-label="Edit the list"
      >
        <FilePenLine aria-hidden />
      </Link>
      <button
        type="button"
        className="button quiet icon"
        aria-label="Rename"
        popoverTarget="rename"
      >
        <Pencil aria-hidden />
      </button>
      <button
        type="button"
        className="button quiet danger icon"
        aria-label="Delete"
        popoverTarget="confirm-delete"
      >
        <Trash2 aria-hidden />
      </button>
      <div id="rename" popover="auto" className={styles.confirm}>
        <form action={rename.post} className={styles.rename}>
          <label htmlFor="deck-name">Deck name</label>
          <input
            id="deck-name"
            name="name"
            required
            maxLength={128}
            autoComplete="off"
            aria-invalid={renameProblem ? true : undefined}
            value={rename.data.name}
            onChange={changeName}
          />
          {renameProblem ? (
            <p className="problem" role="alert">
              {renameProblem}
            </p>
          ) : null}
          <div className={styles.buttons}>
            <button type="submit" className="button" disabled={rename.pending}>
              {rename.pending ? "Saving…" : "Save name"}
            </button>
            <button
              type="button"
              className="button quiet"
              popoverTarget="rename"
              popoverTargetAction="hide"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
      <div id="confirm-delete" popover="auto" className={styles.confirm}>
        <p>
          Delete <strong>{name}</strong> from your account? This cannot be
          undone.
        </p>
        {/* Where the person pressed, which stays open when the deck could not be deleted. */}
        {problem ? (
          <p className="problem" role="alert">
            {problem}
          </p>
        ) : null}
        <form action={remove} className={styles.actions}>
          <button type="submit" className="button danger" disabled={deleting}>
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

const DeckPage = ({
  did,
  handle,
  rkey,
  mine,
  createdAt,
  updatedAt,
  view,
  formats,
  arena
}: Props): React.JSX.Element => (
  <>
    <Banner view={view}>
      <div className={styles.title}>
        <p className="muted">
          {/* Its owner knows whose it is, and is told when it was saved instead. */}
          {mine
            ? `Saved ${day.format(new Date(createdAt))}${
                updatedAt === undefined
                  ? ""
                  : ` · changed ${day.format(new Date(updatedAt))}`
              }`
            : `A deck by ${handle === undefined ? did : `@${handle}`}`}
        </p>
        <div className={styles.buttons}>
          <Share
            view={view}
            arena={arena}
            path={`/at/${did}/${rkey}`}
            by={handle === undefined ? undefined : `@${handle}`}
          />
          {mine ? <Manage name={view.name} /> : null}
        </div>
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

export default DeckPage;
