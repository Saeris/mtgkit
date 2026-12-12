import { action, useForm, useParams, useShared } from "@void/react";
import { Pencil, Trash2 } from "lucide-react";
import { useActionState, useCallback } from "react";
import styles from "./deck.module.css";
import type { Props } from "./[rkey].server";
import { Share } from "./_share";
import { Banner, Deck } from "./_view";

const day = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  // The same day on the server as in the browser, whose clocks differ.
  timeZone: "UTC"
});

const DeckPage = ({
  uri,
  path,
  name,
  createdAt,
  updatedAt,
  view,
  formats,
  arena
}: Props): React.JSX.Element => {
  const { rkey } = useParams<"/decks/[rkey]">();
  const { account } = useShared();
  // The new name is written to the record, and the page comes back with it. A refusal stays beside the field.
  const rename = useForm(
    "/decks/[rkey]?rename",
    { name },
    {
      params: { rkey },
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
    const result = await action("/decks/[rkey]?delete", { params: { rkey } });
    return result.ok ? undefined : result.error.message;
  }, undefined);

  return (
    <>
      <Banner view={view}>
        <div className={styles.title}>
          <p className="muted">
            Saved {day.format(new Date(createdAt))}
            {updatedAt === undefined
              ? null
              : ` · changed ${day.format(new Date(updatedAt))}`}
          </p>
          <div className={styles.buttons}>
            <Share
              view={view}
              arena={arena}
              path={path}
              by={account ? `@${account.handle}` : undefined}
            />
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
          </div>
        </div>
      </Banner>
      {problem ? (
        <p className="problem" role="alert">
          {problem}
        </p>
      ) : null}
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
      <Deck view={view} formats={formats} />
      {/* The record itself, for whoever is working on the app: the dev server shows where it is. */}
      {import.meta.env.DEV ? (
        <p className={styles.uri}>
          <a href={`https://pdsls.dev/${uri}`} rel="noreferrer">
            {uri}
          </a>
        </p>
      ) : null}
      <div id="confirm-delete" popover="auto" className={styles.confirm}>
        <p>
          Delete <strong>{name}</strong> from your account? This cannot be
          undone.
        </p>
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

export default DeckPage;
