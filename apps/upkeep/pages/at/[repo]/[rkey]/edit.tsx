import { exportArena, type SetCode } from "@mtgkit/arena/deck";
import type { Card } from "@mtgkit/decklist-tile/decks";
import { viewDeck } from "@mtgkit/decklist-tile/view";
import { DECK, type Deck as Record, type Slot } from "@mtgkit/lexicons";
import { action, getValidationErrors, Link, useParams } from "@void/react";
import { Redo2, Undo2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from "react";
import {
  begin,
  changed,
  keyOf,
  moved,
  readKept,
  redone,
  same,
  toKeep,
  undone,
  withQuantity,
  type Draft,
  type History,
  type Kept
} from "../../../../src/draft.ts";
import { edited, unlisted } from "../../../../src/edit.ts";
import { legalityOf } from "../../../../src/legality.ts";
import { resolutions, unknownIn } from "../../../../src/unknown.ts";
import {
  ArenaField,
  useNameAnswers,
  useSettled,
  type Judged
} from "../../../decks/_arena";
import { Banner, Deck, type Editor } from "../../../decks/_view";
import styles from "../../../decks/deck.module.css";
import form from "../../../decks/new.module.css";
import type { Props } from "./edit.server";

/** The boards a card can be moved to, in the order a deck is read. */
const BOARDS = [
  { key: "commander", title: "Commander" },
  { key: "companion", title: "Companion" },
  { key: "mainboard", title: "Deck" },
  { key: "sideboard", title: "Sideboard" },
  { key: "maybeboard", title: "Maybeboard" }
] as const;

const since = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** How long ago `at` was, said as a person says it. */
const ago = (at: string): string => {
  const minutes = Math.round((Date.parse(at) - Date.now()) / 60_000);
  // Where the format would say "this minute", which reads as a time still going on.
  if (minutes > -1) {
    return "a moment ago";
  }
  if (minutes > -60) {
    return since.format(minutes, "minute");
  }
  const hours = Math.round(minutes / 60);
  return hours > -24
    ? since.format(hours, "hour")
    : since.format(Math.round(hours / 24), "day");
};

/** `cards` with those of `more` it does not have. */
const joined = (cards: readonly Card[], more: readonly Card[]): Card[] => [
  ...cards,
  ...more.filter((card) => !cards.some(({ id }) => id === card.id))
];

/** What the browser is asked to keep, which it may refuse: it may have no room left, or keep nothing for this page. */
const keep = (key: string, kept: Kept | undefined): void => {
  try {
    if (kept === undefined) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(kept));
    }
  } catch {
    // The draft is still on the page, to save; it is only not kept for later.
  }
};

/** What the editing page holds: the draft and its history, the cards it can show, a draft this browser kept from before and brought back (until the person does something about it), and whether the browser has been asked for one yet, until when there is nothing to keep, or the kept draft would be lost under the deck as saved. */
interface State {
  /** The version of the deck the draft is made from, which a save names: the one this page was opened at. A refused save reads the page again, with the deck as it is now, and its version; the draft is still made from the one before, and saved with that it would be refused again rather than replace a change the person has not seen. Opened again, the page has the deck as it is now, and says that the draft it brings back replaces it. */
  from: string;
  history: History;
  cards: Card[];
  brought?: Kept;
  asked: boolean;
}

type Change =
  | { type: "change"; next: (draft: Draft) => Draft; typing?: string }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "cards"; more: readonly Card[] }
  | { type: "dismiss" }
  /** What the browser kept, once asked, and what was typed in the name's field before the page's script took over, which the draft does not have. */
  | { type: "asked"; base: Draft; kept?: Kept; typed?: string };

const reduce = (state: State, change: Change): State => {
  if (change.type === "change") {
    return {
      ...state,
      history: changed(
        state.history,
        change.next(state.history.present),
        change.typing
      )
    };
  }
  if (change.type === "undo") {
    return { ...state, history: undone(state.history) };
  }
  if (change.type === "redo") {
    return { ...state, history: redone(state.history) };
  }
  if (change.type === "cards") {
    return { ...state, cards: joined(state.cards, change.more) };
  }
  if (change.type === "dismiss") {
    const { brought: _, ...rest } = state;
    return rest;
  }
  // What the browser kept, once asked: a draft that differs from the deck is the draft, and the person is told so.
  const { base, kept, typed } = change;
  if (kept !== undefined && !same(kept, base)) {
    return {
      ...state,
      history: changed(state.history, { name: kept.name, slots: kept.slots }),
      cards: joined(state.cards, kept.cards),
      brought: kept,
      asked: true
    };
  }
  return {
    ...state,
    history:
      typed === undefined || typed === base.name
        ? state.history
        : changed(state.history, { ...base, name: typed }, "name"),
    asked: true
  };
};

/** The list as text, over the page: the draft as Arena would export it, in the import's field, with the import's help as it is typed. What is applied is read by the server, as an import is, and becomes the draft, as any change does, so that it can be undone. */
const AsText = ({
  record,
  codes,
  names,
  onRead
}: {
  record: Record;
  codes: readonly SetCode[];
  names: string | null;
  onRead: (read: { name?: string; slots: Slot[]; cards: Card[] }) => void;
}): React.JSX.Element => {
  const { repo, rkey } = useParams<"/at/[repo]/[rkey]/edit">();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [judged, setJudged] = useState<Judged>();
  const [problem, setProblem] = useState<string>();
  const [reading, setReading] = useState(false);
  const settled = useSettled(text, 300);
  const answerOf = useNameAnswers(names, settled);
  const kept = useMemo(() => unlisted(record), [record]);
  const open = useCallback(() => {
    setText(exportArena(record, { sets: [...codes] }));
    setJudged(undefined);
    setProblem(undefined);
    dialog.current?.showModal();
  }, [record, codes]);
  const close = useCallback(() => {
    dialog.current?.close();
  }, []);
  // As an import's: what the server says is of the text as it was sent, with the card each line named by a name the list reads otherwise was read as.
  const apply = useCallback(async (): Promise<void> => {
    const sent = text;
    setReading(true);
    setJudged(undefined);
    setProblem(undefined);
    try {
      const reply = await action("/at/[repo]/[rkey]/edit?read", {
        params: { repo, rkey },
        data: { arena: sent, resolved: resolutions(sent, answerOf) }
      });
      if (reply.ok) {
        if (reply.result) {
          onRead(reply.result);
        }
        dialog.current?.close();
        return;
      }
      const errors = getValidationErrors(reply.error.body) ?? {};
      setJudged({ lines: sent.split("\n"), problems: unknownIn(errors) });
      setProblem(
        errors["arena"] ??
          (Object.keys(errors).length === 0 ? reply.error.message : undefined)
      );
    } finally {
      setReading(false);
    }
  }, [text, answerOf, repo, rkey, onRead]);
  const submit = useCallback(
    (event: React.SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      void apply();
    },
    [apply]
  );
  return (
    <>
      <button type="button" className="button quiet" onClick={open}>
        Edit as text
      </button>
      <dialog ref={dialog} className={styles.text} aria-labelledby="as-text">
        <form className={form.form} onSubmit={submit}>
          <h2 id="as-text">The deck as text</h2>
          <label htmlFor="arena">The deck&rsquo;s list</label>
          <p className="muted" id="arena-help">
            A card to a line, as MTG Arena exports it. Change a count, add or
            take away a line, or paste a new export over it all.
          </p>
          {kept.length > 0 ? (
            <p className="muted">
              {`An Arena list has no place for the deck’s ${new Intl.ListFormat(
                "en"
              ).format(
                kept.map(
                  ({ section, count }) =>
                    `${section} (${count} ${count === 1 ? "card" : "cards"})`
                )
              )}. ${kept.length === 1 ? "It is" : "They are"} kept as ${kept.length === 1 ? "it is" : "they are"}.`}
            </p>
          ) : null}
          <ArenaField
            ref={field}
            value={text}
            text={settled}
            onChange={setText}
            answerOf={answerOf}
            judged={judged}
            problem={problem}
          />
          {problem ? (
            <p className="problem" role="alert">
              {problem}
            </p>
          ) : null}
          <div className={form.actions}>
            <button type="submit" className="button" disabled={reading}>
              {reading ? "Reading…" : "Apply"}
            </button>
            <button type="button" className="button quiet" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
};

// A deck, changed by its owner on a page that is its page with a way to change each card: the counts, the boards the cards are on, its name, and the whole list as text. Each change is worked out here and shown at once, can be undone, and is kept by the browser until it is saved, as one change, or thrown away.
const EditDeck = ({
  did,
  rkey,
  cid,
  name,
  slots,
  createdAt,
  codes,
  cards: loaded,
  names
}: Props): React.JSX.Element => {
  const { repo } = useParams<"/at/[repo]/[rkey]/edit">();
  const base = useMemo<Draft>(() => ({ name, slots }), [name, slots]);
  const [{ from, history, cards, brought, asked }, dispatch] = useReducer(
    reduce,
    loaded,
    (shown): State => ({
      from: cid,
      history: begin(base),
      cards: shown,
      asked: false
    })
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const draft = history.present;
  const dirty = !same(draft, base);
  const key = keyOf(did, rkey);
  const nameField = useRef<HTMLInputElement>(null);

  const change = useCallback(
    (next: (draft: Draft) => Draft, typing?: string) => {
      dispatch({
        type: "change",
        next,
        ...(typing === undefined ? {} : { typing })
      });
    },
    []
  );

  // The browser is asked once for a draft it kept of this deck.
  useEffect(() => {
    if (asked) {
      return;
    }
    const kept = readKept(localStorage.getItem(key));
    const typed = nameField.current?.value;
    dispatch({
      type: "asked",
      base,
      ...(kept === undefined ? {} : { kept }),
      ...(typed === undefined ? {} : { typed })
    });
  }, [asked, key, base]);

  // Every change is kept by the browser, with the version of the deck it was made to: a page closed, reloaded or left has it again. A draft that is the deck as saved is nothing to keep.
  useEffect(() => {
    if (asked) {
      keep(key, dirty ? toKeep(draft, cards, from, new Date()) : undefined);
    }
  }, [asked, key, dirty, draft, cards, from]);

  const editor = useMemo<Editor>(
    () => ({
      quantity: (board, nth, quantity): void => {
        change((now) => withQuantity(now, board, nth, quantity));
      },
      move: (board, nth, to): void => {
        change((now) => moved(now, board, nth, to));
      },
      boards: BOARDS
    }),
    [change]
  );
  const rename = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = event.target;
      change((now) => ({ ...now, name: value }), "name");
    },
    [change]
  );
  const undo = useCallback(() => {
    dispatch({ type: "undo" });
  }, []);
  const redo = useCallback(() => {
    dispatch({ type: "redo" });
  }, []);
  // Thrown away as any change is: it can be undone.
  const discard = useCallback(() => {
    change(() => base);
    dispatch({ type: "dismiss" });
    setProblem(undefined);
  }, [change, base]);
  const dismiss = useCallback(() => {
    dispatch({ type: "dismiss" });
  }, []);

  // The keys every editor undoes and redoes with, wherever on the page the person is, except in a field, which undoes its own typing.
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }
      if (
        event.target instanceof Element &&
        event.target.closest("input, textarea, dialog[open]")
      ) {
        return;
      }
      const letter = event.key.toLowerCase();
      if (letter === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((letter === "z" && event.shiftKey) || letter === "y") {
        event.preventDefault();
        redo();
      }
    };
    document.addEventListener("keydown", press);
    return (): void => {
      document.removeEventListener("keydown", press);
    };
  }, [undo, redo]);

  // The deck as the draft has it, shown as its page shows it, and checked against every format as it changes.
  const record = useMemo<Record>(
    () => ({ $type: DECK, name: draft.name, slots: draft.slots, createdAt }),
    [draft, createdAt]
  );
  const view = useMemo(
    () => viewDeck(record, { sets: codes, cards }),
    [record, codes, cards]
  );
  const formats = useMemo(() => legalityOf(record, cards), [record, cards]);

  // A list read from text: its cards are the draft's, each kept where it was keeping what another app wrote of it, and its name, when it has one, the deck's.
  const read = useCallback(
    ({
      name: written,
      slots: listed,
      cards: more
    }: {
      name?: string;
      slots: Slot[];
      cards: Card[];
    }) => {
      dispatch({ type: "cards", more });
      change((now) => {
        const named = written ?? now.name;
        return {
          name: named,
          slots: edited(
            { $type: DECK, name: now.name, slots: now.slots, createdAt },
            listed,
            named
          ).slots
        };
      });
    },
    [change, createdAt]
  );

  const save = useCallback(async () => {
    setSaving(true);
    setProblem(undefined);
    try {
      const reply = await action("/at/[repo]/[rkey]/edit?default", {
        params: { repo, rkey },
        data: { name: draft.name, slots: draft.slots, cid: from }
      });
      // Saved: the router is on its way to the deck's page, and the draft is the deck.
      if (reply.ok) {
        keep(key, undefined);
        return;
      }
      const errors = getValidationErrors(reply.error.body);
      setProblem(errors?.["name"] ?? errors?.["slots"] ?? reply.error.message);
    } finally {
      setSaving(false);
    }
  }, [repo, rkey, draft, from, key]);
  const send = useCallback(() => {
    void save();
  }, [save]);

  // The deck's name, where the deck's page has it, as a field.
  const heading = useMemo(
    () => (
      <h1>
        <input
          ref={nameField}
          className={styles.rename}
          aria-label="Deck name"
          required
          maxLength={128}
          autoComplete="off"
          value={draft.name}
          onChange={rename}
        />
      </h1>
    ),
    [draft.name, rename]
  );

  return (
    <>
      <Banner view={view} heading={heading}>
        <p className="muted">
          Changes are shown as you make them, and kept in this browser until you
          save them.
        </p>
      </Banner>
      <Deck view={view} formats={formats} editor={editor} />
      <div className={styles.toolbar}>
        {/* Where it is seen wherever the page is scrolled to, as a page read again is scrolled to where it was. */}
        {brought ? (
          <div className={`${styles.notice} ${styles.whole}`}>
            <output>
              {brought.cid === from
                ? `Your changes from ${ago(brought.at)} are back, unsaved.`
                : `Your changes from ${ago(brought.at)} are back, unsaved. They were made before the deck was changed somewhere else, and saving them replaces that change.`}
            </output>
            <button type="button" className="button quiet" onClick={dismiss}>
              Dismiss
            </button>
          </div>
        ) : null}
        <div className={styles.buttons}>
          <button
            type="button"
            className="button quiet icon"
            aria-label="Undo"
            disabled={history.past.length === 0}
            onClick={undo}
          >
            <Undo2 aria-hidden />
          </button>
          <button
            type="button"
            className="button quiet icon"
            aria-label="Redo"
            disabled={history.future.length === 0}
            onClick={redo}
          >
            <Redo2 aria-hidden />
          </button>
          <AsText record={record} codes={codes} names={names} onRead={read} />
        </div>
        <div className={`${styles.buttons} ${styles.end}`}>
          <output className={styles.state}>
            {dirty ? "Unsaved changes" : "No changes"}
          </output>
          {dirty ? (
            <>
              <button type="button" className="button quiet" onClick={discard}>
                Discard
              </button>
              <button
                type="button"
                className="button"
                disabled={saving}
                onClick={send}
              >
                {saving ? "Saving…" : "Save changes"}
              </button>
            </>
          ) : (
            <Link href={`/at/${did}/${rkey}`} className="button">
              Done
            </Link>
          )}
        </div>
        {problem ? (
          <p className={`problem ${styles.whole}`} role="alert">
            {problem}
          </p>
        ) : null}
      </div>
    </>
  );
};

export default EditDeck;
