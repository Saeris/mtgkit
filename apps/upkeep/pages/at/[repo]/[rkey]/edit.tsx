import { exportArena, type SetCode } from "@mtgkit/arena/deck";
import type { Card } from "@mtgkit/decklist-tile/decks";
import { viewDeck, type Row } from "@mtgkit/decklist-tile/view";
import { DECK, type Deck as Record, type Slot } from "@mtgkit/lexicons";
import type { Found } from "@mtgkit/scrykit/dataset";
import { valibotResolver } from "@hookform/resolvers/valibot";
import { useHotkey, useHotkeys } from "@tanstack/react-hotkeys";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { action, getValidationErrors, Link, useParams } from "@void/react";
import {
  Keyboard,
  MessageSquarePlus,
  MessageSquareText,
  Minus,
  Plus,
  Redo2,
  Undo2
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from "react";
import { Button, Dialog, Modal, ModalOverlay } from "react-aria-components";
import { useController, useForm, useWatch } from "react-hook-form";
import {
  added,
  begin,
  changed,
  copies,
  keyOf,
  moved,
  nameAt,
  printingOf,
  keeping,
  madeFrom,
  readKept,
  redone,
  draftOf,
  same,
  savedAt,
  withFormat,
  numbered,
  taken,
  undone,
  withQuantity,
  type Draft,
  type History,
  type Kept
} from "../../../../src/draft.ts";
import { ago } from "../../../../src/ago.ts";
import { answered, bodyOf } from "../../../../src/asking.ts";
import { edited, unlisted } from "../../../../src/edit.ts";
import {
  listFields,
  noteFields,
  refuse,
  submitting
} from "../../../../src/forms.ts";
import { Ends } from "../../../../src/ends.tsx";
import { appHotkeys, copiesAsked, SHORTCUTS } from "../../../../src/hotkeys.ts";
import { toggleShortcuts } from "../../../../src/keys/drawer.tsx";
import { Legend, type Hint } from "../../../../src/keys/legend.tsx";
import {
  useFinds,
  type Find,
  type Finds
} from "../../../../src/keys/palette.tsx";
import { stopOf, useRoving } from "../../../../src/keys/roving.ts";
import {
  besideOf,
  checkOf,
  declaredOf,
  legalityOf
} from "../../../../src/legality.ts";
import {
  counted,
  filtersKey,
  inWords,
  likeOf,
  pictureOf,
  readFilters,
  readRecent,
  RECENT_KEY,
  sketchOf
} from "../../../../src/finding.ts";
import { askCards } from "../../../../src/searching.ts";
import { resolutions } from "../../../../src/unknown.ts";
import {
  ArenaField,
  useNameAnswers,
  useSettled,
  judgedBy
} from "../../../decks/_arena";
import { Finder, useFinderKeys } from "../../../decks/_gallery";
import { useKept } from "../../../decks/_kept";
import { Hands } from "../../../decks/_hands";
import { Move } from "../../../decks/_move";
import { Deck, Drawn, Oracle, type Editor } from "../../../decks/_view";
import styles from "../../../decks/deck.module.css";
import form from "../../../decks/new.module.css";
import space from "../../../decks/workspace.module.css";
import type { Props } from "./edit.server";

/** Whether something is open over the page, as the list as text is: the page's own shortcuts are not for what is under it. */
const over = (): boolean =>
  document.querySelector("dialog[open], [data-over]") !== null;

/** Opens the list of every shortcut, which the layout draws on every page. */
const shortcuts = (): void => {
  toggleShortcuts(SHORTCUTS);
};

/** Where a card opened from the gallery is placed: by its picture there. */
const PLACED = { positionAnchor: "--reading" };

/** How long a card's record may take, in milliseconds, before the card is opened without it. Longer than the server takes to answer where the connection is good, so that a card there opens once and whole: one that opened with less and was filled in a moment later would be drawn twice, and would move as it grew, since it is placed by its middle. */
const SOON = 400;

/** The boards a card can be moved to, in the order a deck is read. */
const BOARDS = [
  { key: "commander", title: "Commander" },
  { key: "companion", title: "Companion" },
  { key: "mainboard", title: "Deck" },
  { key: "sideboard", title: "Sideboard" },
  { key: "maybeboard", title: "Maybeboard" }
] as const;

const NO_ROWS: readonly Row[] = [];

/** What a board is called, by its key. */
const titleOf = (key: string): string =>
  BOARDS.find((board) => board.key === key)?.title ?? key;

/** What the keys do where the focus is, said along the foot of the editor (src/keys/legend.tsx): in the cards found, in the deck's list, in the search's field, and anywhere else. */
const hintsFor = (
  where: string | undefined,
  board: string,
  other: string
): Hint[] => {
  if (where === "cards") {
    return [
      { keys: "↵", does: `Add to the ${titleOf(board).toLowerCase()}` },
      { id: "card.add.other", does: titleOf(other) },
      { keys: "1–9", does: "That many" },
      { id: "card.remove", does: "Take away" },
      { id: "card.inspect", does: "Read" },
      { id: "cards.shown", does: "List view" },
      { id: "board.switch", does: "Other board" },
      { id: "go.deck", does: "Deck" },
      { id: "go.search", does: "Search" }
    ];
  }
  if (where === "deck") {
    return [
      { keys: "↵", does: "Read" },
      { id: "card.add", does: "One more" },
      { id: "card.remove", does: "One fewer" },
      { keys: "1–9", does: "That many" },
      { id: "card.move", does: "Move" },
      { id: "deck.stats", does: "Statistics" },
      { id: "deck.hand", does: "Sample hand" },
      { id: "go.cards", does: "Cards" },
      { id: "go.search", does: "Search" }
    ];
  }
  if (where === "search") {
    return [
      { keys: "↵", does: "To the cards found" },
      { id: "deck.save", does: "Save" }
    ];
  }
  return [
    { id: "go.search", does: "Search" },
    { id: "go.filters", does: "Filters" },
    { id: "go.cards", does: "Cards" },
    { id: "go.deck", does: "Deck" },
    { id: "deck.undo", does: "Undo" },
    { id: "deck.save", does: "Save" }
  ];
};

/** `cards` with those of `more` it does not have. */
const joined = (cards: readonly Card[], more: readonly Card[]): Card[] => [
  ...cards,
  ...more.filter((card) => !cards.some(({ id }) => id === card.id))
];

/** The searches a card was added from (src/finding.ts), from a browser that may refuse to say. */
const recentSearches = (): string[] => {
  try {
    return readRecent(localStorage.getItem(RECENT_KEY));
  } catch {
    return [];
  }
};

/** The draft the browser kept under `key`, from a browser that may refuse to say, as it may refuse to keep: then there is no draft, and the page is the deck. */
const keptAt = (key: string): Kept | undefined => {
  try {
    return readKept(localStorage.getItem(key));
  } catch {
    return undefined;
  }
};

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
  /** The deck was moved to where only its owner sees it, or back (pages/decks/_move.tsx): the version of its record that was moved, and the one that is there now. */
  | { type: "moved"; was: string; cid: string }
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
  if (change.type === "moved") {
    // A move changes nothing of what the deck is, so a draft made from the version that was moved is made from the one that is there now. One made from any other is left as it is: the deck was changed elsewhere, and a save is still to be refused.
    return state.from === change.was ? { ...state, from: change.cid } : state;
  }
  // What the browser kept, once asked: a draft that differs from the deck is the draft, and the person is told so.
  const { base, kept, typed } = change;
  const drafted = kept && draftOf(kept, base);
  if (kept !== undefined && drafted !== undefined && !same(drafted, base)) {
    return {
      ...state,
      history: changed(state.history, drafted),
      cards: joined(state.cards, kept.cards),
      brought: { ...kept, cid: madeFrom(kept, base, state.from) },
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
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  // The form is react-hook-form's, as the import's is (pages/decks/new.tsx), with the list its one field.
  const {
    control,
    handleSubmit,
    reset: fill,
    setError,
    formState: { errors }
  } = useForm({
    resolver: valibotResolver(listFields),
    defaultValues: { arena: "" }
  });
  const {
    field: { value: text, onChange: setText }
  } = useController({ control, name: "arena" });
  const settled = useSettled(text, 300);
  const answerOf = useNameAnswers(names, settled);
  const kept = useMemo(() => unlisted(record), [record]);
  // As an import's: what the server says is of the text as it was sent (the request's own `variables`), with the card each line named by a name the list reads otherwise was read as.
  const {
    mutate: apply,
    variables: sent,
    error,
    isPending: reading,
    reset
  } = useMutation({
    mutationFn: async (arena: string) =>
      answered(
        action("/at/[repo]/[rkey]/edit?read", {
          params: { repo, rkey },
          data: { arena, resolved: resolutions(arena, answerOf) }
        })
      ),
    onSuccess: ({ result }) => {
      if (result) {
        onRead(result);
      }
      setOpen(false);
    },
    onError: (refused) => {
      refuse(refused, ["arena"], setError);
    }
  });
  const judged = useMemo(() => judgedBy(error, sent), [error, sent]);
  const problem = errors.arena?.message ?? errors.root?.["server"]?.message;
  const show = useCallback(() => {
    // What was said of the list as it was last sent is not said of this one.
    fill({ arena: exportArena(record, { sets: [...codes] }) });
    reset();
    setOpen(true);
  }, [record, codes, fill, reset]);
  const submit = useMemo(
    () =>
      submitting(
        handleSubmit(({ arena }) => {
          apply(arena);
        })
      ),
    [handleSubmit, apply]
  );
  return (
    <>
      <Button className="button quiet" onPress={show}>
        Edit as text
      </Button>
      {/* React Aria's dialog over the page: the keys stay in it, Escape shuts it, and what opened it has the focus back. A press beside it does not shut it, which would lose what was typed to a slip of the hand. */}
      <ModalOverlay
        isOpen={open}
        onOpenChange={setOpen}
        className="shade"
        data-over=""
      >
        <Modal className={styles.text ?? ""}>
          <Dialog aria-labelledby="as-text">
            <form className={form.form} onSubmit={submit}>
              <h2 id="as-text">The deck as text</h2>
              <label htmlFor="arena">The deck&rsquo;s list</label>
              <p className="muted" id="arena-help">
                A card to a line, as MTG Arena exports it. Change a count, add
                or take away a line, or paste a new export over it all.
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
                first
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
                <Button type="submit" className="button" isPending={reading}>
                  {reading ? "Reading…" : "Apply"}
                </Button>
                <Button slot="close" className="button quiet">
                  Cancel
                </Button>
              </div>
            </form>
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
};

/**
 * How many of a card a board has, as a field: a number typed is that many. A finger has no number keys, and a tap a copy is seventeen taps for a deck's Islands; the keys 1 to 9 stop at nine. Done when the field is left, so that 17 is one change to undo and not two, and until then it shows what is typed and not what the board has. Enter leaves it, by `onEnter`, which puts the focus somewhere: leaving is then the one way a number is done, where Enter doing it too would do it twice, and the keys that undo are the deck's again and not the field's. A window left for another is not the field left: the 1 on the way to 17 stays in the field. A field taken away before it is left, as what it is in may be shut by a press a browser does not move the focus for, is done as it goes.
 */
const Many = ({
  held,
  label,
  onCount,
  onEnter
}: {
  held: number;
  label: string;
  onCount: (count: number) => void;
  onEnter: () => void;
}): React.JSX.Element => {
  // What is typed, while it is being typed.
  const [typing, setTyping] = useState<string>();
  // The same, for when the field is taken away: what is typed and not yet done.
  const pending = useRef<string>(undefined);
  // Whether the whole number is still chosen as the focus chose it, with nothing typed and no press since.
  const chosen = useRef(false);
  const begun = useCallback(
    (event: React.FocusEvent<HTMLInputElement>) => {
      // Come back to, from another window, it is as it was left.
      if (typing === undefined) {
        const { target: field } = event;
        setTyping(field.value);
        // Chosen whole, to be typed over: now, and again once the press that gave it the focus is done with, since Safari puts the caret where it was pressed after the focus is given, which undoes a choice made as it was. A finger's press is done with by the next frame; a mouse's when its button is let go, which is kept from moving the caret (`pressed`).
        field.select();
        chosen.current = true;
        requestAnimationFrame(() => {
          if (document.activeElement === field && chosen.current) {
            field.select();
          }
        });
      }
    },
    [typing]
  );
  const typed = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    // Three digits, which no deck needs of a card and a list pasted in may have.
    const digits = event.target.value.replaceAll(/\D/gu, "").slice(0, 3);
    setTyping(digits);
    pending.current = digits;
    chosen.current = false;
  }, []);
  // The button let go after the press that gave the focus: it does not put the caret where it is, which would be in place of the whole number chosen. Any press after that is the field's own.
  const pressed = useCallback((event: React.MouseEvent<HTMLInputElement>) => {
    if (chosen.current) {
      chosen.current = false;
      event.preventDefault();
    }
  }, []);
  const done = useCallback(
    (text: string | undefined): void => {
      if (text !== undefined && text !== "" && Number(text) !== held) {
        onCount(Number(text));
      }
    },
    [held, onCount]
  );
  const left = useCallback(
    (event: React.FocusEvent<HTMLInputElement>) => {
      // The window was left, and not the field, which the page still has the focus in.
      if (document.activeElement === event.target) {
        return;
      }
      done(typing);
      setTyping(undefined);
      pending.current = undefined;
    },
    [done, typing]
  );
  const last = useRef(done);
  useEffect(() => {
    last.current = done;
  }, [done]);
  useEffect(
    () => (): void => {
      last.current(pending.current);
    },
    []
  );
  const keyed = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        event.preventDefault();
        onEnter();
      }
    },
    [onEnter]
  );
  return (
    <input
      // Digits, by a phone's number keys: not a number field, whose arrows are a second pair of the buttons beside it.
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      enterKeyHint="done"
      aria-label={label}
      value={typing ?? String(held)}
      onFocus={begun}
      onChange={typed}
      onBlur={left}
      onKeyDown={keyed}
      onMouseUp={pressed}
    />
  );
};

// A deck, changed by its owner on a page that is its page with a way to change each card: the counts, the boards the cards are on, its name, and the whole list as text. Each change is worked out here and shown at once, can be undone, and is kept by the browser until it is saved, as one change, or thrown away.
const Editor = ({
  did,
  rkey,
  cid,
  visibility,
  hidden,
  name,
  slots,
  format,
  createdAt,
  codes,
  cards: loaded,
  names,
  search
}: Props): React.JSX.Element => {
  const { repo } = useParams<"/at/[repo]/[rkey]/edit">();
  const base = useMemo<Draft>(
    () => withFormat({ name, slots }, format),
    [name, slots, format]
  );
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
  // What the person says changed, kept with the version this save makes, which the deck's history shows. Nothing, unless they open the note and write one.
  const {
    control: noting,
    register,
    handleSubmit: whenNoted
  } = useForm({
    resolver: valibotResolver(noteFields),
    defaultValues: { note: "" }
  });
  const note = useWatch({ control: noting, name: "note" });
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

  const rebase = useCallback((versions: { was: string; cid: string }) => {
    dispatch({ type: "moved", ...versions });
  }, []);

  // The browser is asked once for a draft it kept of this deck.
  useEffect(() => {
    if (asked) {
      return;
    }
    const kept = keptAt(key);
    const typed = nameField.current?.value;
    dispatch({
      type: "asked",
      base,
      ...(kept === undefined ? {} : { kept }),
      ...(typed === undefined ? {} : { typed })
    });
  }, [asked, key, base]);

  // The draft this page last had saved, while the page is still here: the router leaves for the deck's page a moment after a save, and until it has, the deck is that draft and no longer the one the page was given.
  const saved = useRef<Draft | undefined>(undefined);
  // Every change is kept by the browser, with the version of the deck it was made to: a page closed, reloaded or left has it again. A draft that is the deck as saved is nothing to keep.
  useEffect(() => {
    if (asked) {
      keep(key, keeping(draft, cards, from, new Date(), base, saved.current));
    }
  }, [asked, key, base, draft, cards, from]);

  // Which board a card found is added to, and the one it goes to with Shift held: the board beside the deck, or the deck while that one is added to.
  const [board, setBoard] = useState<string>("mainboard");
  // The format the deck is for, which is the deck's own and saved with it: the search is kept to it, the deck is checked against it in sight, as cards are added, and what is beside the deck is what that format has there.
  const builtFor = draft.format ?? "";
  const declare = useCallback(
    (to: string) => {
      change((now) => withFormat(now, to));
    },
    [change]
  );
  // The format this browser kept the search to, from when that was all a format chosen here was: the first to offer a deck that does not yet say.
  const [{ format: once }] = useKept(filtersKey(did, rkey), readFilters);
  const beside = besideOf(builtFor);
  const other = board === beside ? "mainboard" : beside;
  // What was just done, said where it is seen and read out: a card added shows in the deck beside it, and a card that could not be added shows nowhere.
  const [said, setSaid] = useState("");
  const held = useMemo(() => copies(draft), [draft]);
  // The draft and the cards as they are now, for what is worked out after something was waited for.
  const latest = useRef(draft);
  const known = useRef(cards);
  const building = useRef(builtFor);
  useEffect(() => {
    latest.current = draft;
    known.current = cards;
    building.current = builtFor;
  });
  /** What the format the deck is built for has against a card, once the draft is `next`: said with what was just done to it, since a second copy in a deck of singletons is a slip nine times in ten. */
  const against = useCallback(
    (next: Draft, called: string, card?: Card): string => {
      const wrong = checkOf(
        { $type: DECK, name: next.name, slots: next.slots, createdAt },
        card === undefined ? known.current : [...known.current, card],
        building.current
      )?.wrong.get(called);
      return wrong === undefined ? "" : ` ${wrong}`;
    },
    [createdAt]
  );
  const deckList = useRef<HTMLElement>(null);
  // What goes from the list (a row whose last copy was taken, a card moved to another board) leaves the focus on the row that took its place. Left nowhere, the next arrow would start again from the top of the page.
  const stay = useCallback((): void => {
    const group = deckList.current;
    const row = document.activeElement?.closest("[data-row]");
    if (!group || !row) {
      return;
    }
    const at = [...group.querySelectorAll("[data-nav]")].findIndex((stop) =>
      row.contains(stop)
    );
    requestAnimationFrame(() => {
      if (!group.contains(document.activeElement)) {
        const left = [...group.querySelectorAll<HTMLElement>("[data-nav]")];
        left[Math.min(at, left.length - 1)]?.focus();
      }
    });
  }, []);
  const editor = useMemo<Editor>(
    () => ({
      quantity: (off, nth, quantity): void => {
        const called = nameAt(latest.current, off, nth) ?? "the card";
        stay();
        change((now) => withQuantity(now, off, nth, quantity));
        setSaid(
          quantity > 0
            ? `${quantity} ${called} in the ${titleOf(off).toLowerCase()}.`
            : `Took ${called} out of the ${titleOf(off).toLowerCase()}.`
        );
      },
      move: (off, nth, to): void => {
        const called = nameAt(latest.current, off, nth) ?? "the card";
        stay();
        change((now) => moved(now, off, nth, to));
        setSaid(`Moved ${called} to the ${titleOf(to).toLowerCase()}.`);
      },
      boards: BOARDS,
      roving: true
    }),
    [change, stay]
  );
  // What the page asks of its server is asked one thing at a time: the router has one request in hand, and a second asked of it ends the first unanswered, which was a card pressed and never added, or a save that ended a card's looking up.
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback(async <T,>(ask: () => Promise<T>): Promise<T> => {
    const before = turn.current;
    const mine = (async (): Promise<T> => {
      try {
        await before;
      } catch {
        // What became of the one before is for whoever asked it.
      }
      return ask();
    })();
    turn.current = mine;
    return mine;
  }, []);
  // A card a search found, as Scryfall has it: asked of the server once, however many times it is wanted while that is on its way, and kept by Query for as long as the page is, with the deck's own. One the server did not have, or could not be asked for, is no answer to keep: it is asked for again the next time, when the server may have it.
  const requests = useQueryClient();
  const lookUp = useCallback(
    async (id: string): Promise<Card | undefined> => {
      try {
        return await requests.query({
          queryKey: ["card", id],
          staleTime: Infinity,
          queryFn: async (): Promise<Card> => {
            const { result: { cards: [card] = [] } = {} } = await answered(
              inTurn(async () =>
                action("/at/[repo]/[rkey]/edit?cards", {
                  params: { repo, rkey },
                  data: { ids: [id] }
                })
              )
            );
            if (card === undefined) {
              throw new Error(`No card ${id}`);
            }
            dispatch({ type: "cards", more: [card] });
            return card;
          }
        });
      } catch {
        // No card, as when the server has none: the page was left while it was asked, or it could not be.
        return undefined;
      }
    },
    [repo, rkey, inTurn, requests]
  );
  // The card as the page already has it, where it does: one of the deck's, or one looked up before.
  const had = useCallback(
    ({ id, name: called }: Found): Card | undefined =>
      known.current.find((card) => card.id === id || card.name === called),
    []
  );
  const cardOf = useCallback(
    async (found: Found): Promise<Card | undefined> => {
      const have = had(found);
      const { id } = found;
      if (have !== undefined || id === undefined) {
        return have;
      }
      return lookUp(id);
    },
    [lookUp, had]
  );
  // What adding a card says once it is done, to whoever waits to say it: the palette, while it stays open over the page.
  const adding = useCallback(
    async (found: Found, to: string): Promise<string> => {
      const told = await (async (): Promise<string> => {
        // A card the deck has is one more of its own printing; one it has not is looked up first, for all a slot says of a printing.
        const card =
          added(latest.current, to, found.name) === undefined
            ? await cardOf(found)
            : undefined;
        if (
          card === undefined &&
          added(latest.current, to, found.name) === undefined
        ) {
          return `${found.name} could not be looked up just now, so it was not added.`;
        }
        const one = (before: Draft): Draft =>
          added(
            before,
            to,
            found.name,
            card === undefined ? undefined : printingOf(card)
          ) ?? before;
        // The draft as it now is, for the next thing done before the page has drawn it: a second copy pressed at once is counted with the first.
        const next = one(latest.current);
        change(one);
        latest.current = next;
        return `Added ${found.name} to the ${titleOf(to).toLowerCase()}.${against(next, found.name, card)}`;
      })();
      setSaid(told);
      return told;
    },
    [cardOf, change, against]
  );
  const add = useCallback(
    (found: Found, to: string): void => {
      void adding(found, to);
    },
    [adding]
  );
  // A number pressed on a card found: that many of it on the board, in one change, which is one step to undo.
  const numbering = useCallback(
    async (found: Found, to: string, many: number): Promise<string> => {
      const told = await (async (): Promise<string> => {
        const card =
          added(latest.current, to, found.name) === undefined
            ? await cardOf(found)
            : undefined;
        if (
          card === undefined &&
          added(latest.current, to, found.name) === undefined
        ) {
          return `${found.name} could not be looked up just now, so it was not added.`;
        }
        const so = (before: Draft): Draft =>
          numbered(
            before,
            to,
            found.name,
            many,
            card === undefined ? undefined : printingOf(card)
          ) ?? before;
        const next = so(latest.current);
        change(so);
        latest.current = next;
        return `${many === 0 ? "No" : many} ${found.name} in the ${titleOf(to).toLowerCase()}.${against(next, found.name, card)}`;
      })();
      setSaid(told);
      return told;
    },
    [cardOf, change, against]
  );
  const setCopies = useCallback(
    (found: Found, to: string, many: number): void => {
      void numbering(found, to, many);
    },
    [numbering]
  );
  const remove = useCallback(
    (found: Found, off: string): void => {
      if (copies(latest.current).get(found.name)?.get(off) === undefined) {
        setSaid(`The ${titleOf(off).toLowerCase()} has no ${found.name}.`);
        return;
      }
      change((before) => taken(before, off, found.name));
      setSaid(`Took one ${found.name} from the ${titleOf(off).toLowerCase()}.`);
    },
    [change]
  );

  // On a narrow window, which of the two halves is shown.
  const [show, setShow] = useState<"cards" | "deck">("cards");
  // What types a search into the gallery's field, which the gallery gives.
  const searches = useRef<
    ((text: string, quietly?: boolean, held?: boolean) => void) | null
  >(null);
  // The gallery searches for it, on a narrow window from behind the deck: the palette's way to a search that finds more than a few rows can show.
  const inGallery = useCallback(
    (text: string, quietly = false, among = false): void => {
      setShow("cards");
      requestAnimationFrame(() => {
        searches.current?.(text, quietly, among);
      });
    },
    []
  );

  // The palette finds cards while a deck is edited, in the search file the gallery searches, and adds the one chosen: a card whose name is known is in the deck without the gallery being gone to.
  const parts = search?.parts;
  const cardFinds = useMemo<Finds | null>(
    () =>
      parts === undefined
        ? null
        : {
            title: "Cards",
            find: async (query): Promise<Find[]> => {
              const written = query.trim();
              if (written === "") {
                // With nothing typed, the searches a card was added from, to make again.
                return recentSearches().map((made, at) => ({
                  id: `again${at}`,
                  name: made,
                  detail: "Searched before",
                  does: "Search the cards for it",
                  run: (): void => {
                    inGallery(made);
                  }
                }));
              }
              // A number first is how many are meant, as a line of a decklist is written: `4 lightning bolt` leaves the board with four, as the key 4 does on a card found.
              const { count: many, rest } = counted(written);
              const found = await askCards({
                parts,
                query: rest,
                from: 0,
                count: 8
              });
              if ("failed" in found) {
                return [];
              }
              const have = (on: string): string =>
                many === undefined
                  ? `Add to the ${titleOf(on).toLowerCase()}`
                  : `Have ${many} in the ${titleOf(on).toLowerCase()}`;
              return [
                ...found.cards.map((card) => ({
                  id: String(card.row),
                  name: card.name,
                  label: <Ends of={card.name} />,
                  // What it is, and how many of it the deck already has, which is what says whether another is wanted.
                  detail: [
                    card.type,
                    ...[...(copies(latest.current).get(card.name) ?? [])].map(
                      ([on, count]) =>
                        `${count} in the ${titleOf(on).toLowerCase()}`
                    )
                  ].join(" · "),
                  ...(card.cost === ""
                    ? {}
                    : { aside: <Drawn text={card.cost} /> }),
                  ...(card.id === undefined
                    ? {}
                    : {
                        preview: (
                          <img
                            className={space.shown}
                            src={pictureOf(card.id, "normal")}
                            alt=""
                            width={488}
                            height={680}
                            referrerPolicy="no-referrer"
                          />
                        )
                      }),
                  does: have(board),
                  otherwise: have(other),
                  run: ({ other: instead }: { other: boolean }): void => {
                    const to = instead ? other : board;
                    if (many === undefined) {
                      add(card, to);
                    } else {
                      setCopies(card, to, many);
                    }
                  },
                  // A list is entered a line at a time, and each line is typed where the last one was.
                  next: {
                    does: "Then find another",
                    run: async ({
                      other: instead
                    }: {
                      other: boolean;
                    }): Promise<string> => {
                      const to = instead ? other : board;
                      return many === undefined
                        ? adding(card, to)
                        : numbering(card, to, many);
                    }
                  }
                })),
                // Always the last, whatever was found: a search that is more than a name (`t:elf mv<=2`) finds more than these rows show, and is looked through in the gallery.
                {
                  id: "all",
                  name: `Search the cards for “${rest}”`,
                  detail:
                    found.total > found.cards.length
                      ? `${new Intl.NumberFormat("en").format(found.total)} found`
                      : "In the gallery",
                  does: "Show them in the gallery",
                  run: (): void => {
                    inGallery(rest);
                  }
                }
              ];
            }
          },
    [parts, board, other, add, setCopies, adding, numbering, inGallery]
  );
  useFinds(cardFinds);

  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // A deck with no cards is opened to be built, and it is built by searching: the search has the focus, where the page is used with a keyboard. Not where it is used with a finger, whose keyboard would come up over the page that was opened to be seen.
  useEffect(() => {
    // And not from someone already in a field, who got there before the page's script did and is writing in it, as on the page a list is pasted into (pages/decks/new.tsx).
    if (
      copies(latest.current).size === 0 &&
      matchMedia("(hover: hover) and (pointer: fine)").matches &&
      document.activeElement === document.body
    ) {
      field.current?.focus();
    }
  }, []);

  // A card found, opened to be read: its picture and what it says, as a row of the deck opens, placed by the card's picture in the gallery. Its record, where the page has not got it, is asked of the server, and the card opens when that comes, whole. Where it is slow to come the card opens without it (`SOON`), with as much as the search knows of it: a press that showed nothing until the server answered was a press that seemed not to have been made, for as long as that took.
  const [reading, setReading] = useState<{
    row: number;
    found: Found;
    card?: Card;
  }>();
  // The card last asked for, by its row, until it is shut: a record that comes after another card was asked for, or after its own was shut, opens nothing.
  const wanted = useRef<number | undefined>(undefined);
  const read = useCallback(
    (found: Found): void => {
      // A card shut from inside it (its Close, or Escape after its buttons were pressed) sends the focus back to the picture it was first opened from, which the gallery takes for the next card to read: it is not, while the card is shut.
      const shut = document.getElementById("reading");
      if (shut !== null && !shut.matches(":popover-open")) {
        return;
      }
      wanted.current = found.row;
      const have = had(found);
      if (have !== undefined) {
        setReading({ row: found.row, found, card: have });
        return;
      }
      // Not one found before the ids of the search file were read: it has no picture to show, and no record to wait for.
      const sketch =
        found.id === undefined
          ? undefined
          : setTimeout(() => {
              if (wanted.current === found.row) {
                setReading({ row: found.row, found });
              }
            }, SOON);
      void (async (): Promise<void> => {
        const card = await cardOf(found);
        clearTimeout(sketch);
        if (card === undefined) {
          setSaid(`${found.name} could not be looked up just now.`);
          return;
        }
        if (wanted.current === found.row) {
          setReading({ row: found.row, found, card });
        }
      })();
    },
    [cardOf, had]
  );
  // Shown once it is drawn, with the card it now is.
  useEffect(() => {
    const shown = document.getElementById("reading");
    if (reading === undefined || !shown) {
      return undefined;
    }
    if (!shown.matches(":popover-open")) {
      shown.showPopover();
    }
    // Forgotten once it is shut, by Escape or a press anywhere else: the gallery reads whether a card is open from this.
    const toggled = (event: Event): void => {
      if (event instanceof ToggleEvent && event.newState === "closed") {
        setReading(undefined);
        wanted.current = undefined;
        // The focus, where the browser sent it back into the gallery, goes to the card that was being read and not to the one reading began at.
        const tiles = list.current;
        if (tiles?.contains(document.activeElement) === true) {
          tiles
            .querySelector<HTMLElement>(`li[data-row="${reading.row}"] button`)
            ?.focus();
        }
      }
    };
    shown.addEventListener("toggle", toggled);
    return (): void => {
      shown.removeEventListener("toggle", toggled);
    };
  }, [reading]);
  const readingAs = useMemo(() => {
    if (reading === undefined) {
      return undefined;
    }
    if (reading.card === undefined) {
      return sketchOf(reading.found);
    }
    // As a row of a deck of this one card, which is what knows how to show a card.
    const [first] = viewDeck(
      {
        $type: DECK,
        name: "",
        slots: [
          {
            card: printingOf(reading.card),
            quantity: 1,
            section: "mainboard"
          }
        ],
        createdAt
      },
      { sets: codes, cards: [reading.card] }
    ).boards;
    return first?.rows[0]?.card;
  }, [reading, codes, createdAt]);

  // The card being read is added and taken away from where it is read: a finger has no key for it, and the picture it would press is under what it is reading.
  const readFound = reading?.found;
  const readMore = useCallback(() => {
    if (readFound) {
      add(readFound, board);
    }
  }, [readFound, add, board]);
  const readMany = useCallback(
    (count: number) => {
      if (readFound) {
        setCopies(readFound, board, count);
      }
    },
    [readFound, setCopies, board]
  );
  // The searches the card read opens onto: a card is as often the way to the next search as the end of one.
  const readLike = useMemo(
    () =>
      readFound === undefined ? [] : likeOf(readFound, reading?.card?.keywords),
    [readFound, reading]
  );
  // A search that something pressed leads to, with the focus in the search to go on from, where there are keys to go on with, which is where it was pressed by one or a mouse is what points: a finger's keyboard would come up over the cards it asked to see.
  const seek = useCallback(
    (sought: string, pressed: HTMLElement, among = false) => {
      inGallery(
        sought,
        !(
          pressed.matches(":focus-visible") ||
          matchMedia("(hover: hover) and (pointer: fine)").matches
        ),
        among
      );
    },
    [inGallery]
  );
  const pivot = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      // Shut first, so that the focus the browser gives back as it shuts is given before the search takes it.
      document.getElementById("reading")?.hidePopover();
      seek(event.currentTarget.dataset["term"] ?? "", event.currentTarget);
    },
    [seek]
  );
  const readHeld =
    readFound === undefined ? 0 : (held.get(readFound.name)?.get(board) ?? 0);
  const oneMore = useRef<HTMLButtonElement>(null);
  const readOn = useCallback(() => {
    oneMore.current?.focus();
  }, []);
  const readLess = useCallback(() => {
    if (readFound) {
      remove(readFound, board);
      // The last copy taken leaves this button with nothing to take, and the focus on a button that cannot be pressed is lost: it goes to the one beside it.
      if (readHeld <= 1 && document.activeElement?.closest("#reading")) {
        oneMore.current?.focus();
      }
    }
  }, [readFound, remove, board, readHeld]);

  useRoving(deckList);
  const showCards = useCallback(() => {
    setShow("cards");
  }, []);
  useFinderKeys(field, list, showCards);
  const showDeck = useCallback(() => {
    setShow("deck");
  }, []);
  useHotkey(appHotkeys["go.deck"], () => {
    setShow("deck");
    // After the list is shown, where it was hidden.
    requestAnimationFrame(() => {
      stopOf(deckList.current)?.focus();
    });
  });
  useHotkey(appHotkeys["deck.stats"], () => {
    const stats = deckList.current?.querySelector("details");
    if (stats) {
      // Shown or put away where the deck is in sight. From behind the cards, where a narrow window shows one half at a time, shown, however they were left: the key asked to see them, and putting away what was not in sight is the opposite.
      stats.open = stats.offsetParent === null || !stats.open;
      setShow("deck");
    }
  });
  useHotkey(appHotkeys["board.switch"], () => {
    setBoard(other);
    setSaid(`Cards are added to the ${titleOf(other).toLowerCase()}.`);
  });
  // A row's controls, by the keys: each presses the button a pointer would. The boards a card can be moved to take the focus when they open, so that the arrows and Enter choose one, and Escape gives it back to the row.
  const press = useCallback((act: string): void => {
    const row = document.activeElement?.closest("[data-row]");
    row?.querySelector<HTMLElement>(`[data-act="${act}"]`)?.click();
    row?.querySelector<HTMLElement>("[popover]:popover-open button")?.focus();
  }, []);
  useHotkeys(
    [
      {
        hotkey: appHotkeys["card.add"],
        callback: (): void => {
          press("more");
        }
      },
      {
        hotkey: appHotkeys["card.remove"],
        callback: (): void => {
          press("less");
        }
      },
      {
        hotkey: appHotkeys["card.move"],
        callback: (): void => {
          press("move");
        }
      },
      {
        hotkey: appHotkeys["card.count"],
        callback: (event): void => {
          const { board: on, nth } =
            document.activeElement?.closest<HTMLElement>("[data-row]")
              ?.dataset ?? {};
          if (on !== undefined && nth !== undefined) {
            editor.quantity(on, Number(nth), copiesAsked(event));
          }
        }
      }
    ],
    { target: deckList }
  );
  // Where the focus is, for what the legend says of the keys.
  const [where, setWhere] = useState<string>();
  const focused = useCallback((event: React.FocusEvent) => {
    setWhere(
      event.target.closest<HTMLElement>("[data-region]")?.dataset["region"]
    );
  }, []);
  const hints = useMemo(
    () => hintsFor(where, board, other),
    [where, board, other]
  );
  const chosen = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
    setBoard(event.target.value);
  }, []);
  const rename = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = event.target;
      change((now) => ({ ...now, name: value }), "name");
    },
    [change]
  );
  const undo = useCallback(() => {
    dispatch({ type: "undo" });
    setSaid("Undone.");
  }, []);
  const redo = useCallback(() => {
    dispatch({ type: "redo" });
    setSaid("Redone.");
  }, []);
  // The draft, saved over the deck. That it is being saved, and what went wrong where it could not be, are the request's own to say.
  const {
    mutate: save,
    error: unsaved,
    isPending: saving,
    reset: forgiven
  } = useMutation({
    mutationFn: async () => {
      const sent = draft;
      const reply = await answered(
        inTurn(async () =>
          action("/at/[repo]/[rkey]/edit?default", {
            params: { repo, rkey },
            data: {
              name: sent.name,
              slots: sent.slots,
              // Always said, and empty for none: a format taken away is a change as one chosen is.
              format: sent.format ?? "",
              cid: from,
              ...(note.trim() === "" ? {} : { message: note.trim() })
            }
          })
        )
      );
      // Saved: the router is on its way to the deck's page, and the deck is the draft that was sent. A change made while it was on its way is not in the deck, so it is kept as a draft is, here and now, since the page may be gone before anything later is run: the editor has it back the next time it is opened, where clearing what was kept would lose it with nothing said.
      // Unless the answer is some other page than the deck's: the front page, for someone whose sign-in ended while they edited, who is sent there to sign in again as from any page. Nothing was saved then, and the draft the browser keeps is all there is of the changes, so it is left as it is; the deck's page says it is waiting once they are back.
      if (savedAt(reply.pageData?.url, did, rkey)) {
        saved.current = sent;
        keep(
          key,
          keeping(latest.current, known.current, from, new Date(), base, sent)
        );
      }
    }
  });
  const problem = useMemo(() => {
    if (unsaved === null) {
      return undefined;
    }
    const errors = getValidationErrors(bodyOf(unsaved));
    return errors?.["name"] ?? errors?.["slots"] ?? unsaved.message;
  }, [unsaved]);
  // Thrown away as any change is: it can be undone.
  const discard = useCallback(() => {
    change(() => base);
    dispatch({ type: "dismiss" });
    forgiven();
  }, [change, base, forgiven]);
  const dismiss = useCallback(() => {
    dispatch({ type: "dismiss" });
  }, []);

  // The keys every editor undoes and redoes with, wherever on the page the person is, except in a field, which undoes its own typing, and under the list as text, which is over the page.
  useHotkeys([
    {
      hotkey: appHotkeys["deck.undo"],
      callback: (): void => {
        if (!over()) {
          undo();
        }
      }
    },
    {
      hotkey: appHotkeys["deck.redo"],
      callback: (): void => {
        if (!over()) {
          redo();
        }
      }
    }
  ]);

  // The deck as the draft has it, shown as its page shows it, and checked against every format as it changes.
  const record = useMemo<Record>(
    () => ({
      $type: DECK,
      name: draft.name,
      slots: draft.slots,
      ...(builtFor === "" ? {} : { format: builtFor }),
      createdAt
    }),
    [draft, builtFor, createdAt]
  );
  const view = useMemo(
    () => viewDeck(record, { sets: codes, cards }),
    [record, codes, cards]
  );
  const formats = useMemo(() => legalityOf(record, cards), [record, cards]);
  const check = useMemo(
    () => checkOf(record, cards, builtFor),
    [record, cards, builtFor]
  );
  const declared = useMemo(() => declaredOf(record), [record]);
  // What a deck that does not say what it is for is offered: the format this browser kept its search to, or else the first it is legal in, which is the one with the fewest cards to choose from and so the likeliest to be meant.
  const suggest = useMemo(() => {
    const offered =
      builtFor === ""
        ? declaredOf({
            format:
              once === "" ? formats.find(({ legal }) => legal)?.format : once
          })
        : undefined;
    return (
      offered && {
        name: offered.name,
        pick: (): void => {
          declare(offered.format);
        }
      }
    );
  }, [builtFor, once, formats, declare]);
  // What a hand is dealt from: the main deck, and not what is beside it.
  const main = useMemo(
    () =>
      view.boards.find(({ key: board_ }) => board_ === "mainboard")?.rows ??
      NO_ROWS,
    [view]
  );
  // The button that deals one is with the deck, and the hand is over the whole page (pages/decks/_hands.tsx).
  const deal = useRef<() => void>(null);
  const dealHand = useCallback(() => {
    deal.current?.();
  }, []);

  // A list read from text: its cards are the draft's, each kept where it was keeping what another app wrote of it, and its name, when it has one, the deck's.
  const read_ = useCallback(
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
          ...now,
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

  const send = useCallback(() => {
    save();
  }, [save]);
  // The note's own form, sent by Enter in its field or by its button: the deck is saved, with the note.
  const sendNoted = useMemo(
    () =>
      submitting(
        whenNoted(() => {
          if (!saving) {
            send();
          }
        })
      ),
    [whenNoted, saving, send]
  );
  // Asked for by the keys, which work from inside a field: a number still in its field is done first, by the field being left and come back to, and the deck is saved a frame later, as the deck it is once it has that number.
  const saves = useRef<() => void>(undefined);
  useEffect(() => {
    saves.current = (): void => {
      if (dirty && !saving && !over()) {
        send();
      }
    };
  }, [dirty, saving, send]);
  useHotkey(appHotkeys["deck.save"], () => {
    const { activeElement: active } = document;
    if (active instanceof HTMLInputElement && active.closest("#reading")) {
      active.blur();
      active.focus();
    }
    requestAnimationFrame(() => {
      saves.current?.();
    });
  });

  // The deck's name, where the deck's page has it, as a field.
  const heading = useMemo(
    () => (
      <h1>
        <input
          ref={nameField}
          className={space.rename}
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

  const total = useMemo(
    () =>
      new Map(
        view.boards.map(({ key: board_, rows }) => [
          board_,
          rows.reduce((count, row) => count + row.quantity, 0)
        ])
      ),
    [view]
  );

  return (
    <div
      className={space.workspace}
      data-workspace=""
      data-show={show}
      onFocus={focused}
    >
      <header className={space.bar}>
        {heading}
        <div className={space.buttons}>
          {/* Not disabled when there is nothing left to undo or redo, which would take the keys off the button the last press was on and leave the other one, a press away, to be found again from the top of the page: each says it cannot be pressed, and is not. */}
          <button
            type="button"
            className="button quiet icon"
            aria-label="Undo"
            aria-disabled={history.past.length === 0 ? true : undefined}
            onClick={history.past.length === 0 ? undefined : undo}
          >
            <Undo2 aria-hidden />
          </button>
          <button
            type="button"
            className="button quiet icon"
            aria-label="Redo"
            aria-disabled={history.future.length === 0 ? true : undefined}
            onClick={history.future.length === 0 ? undefined : redo}
          >
            <Redo2 aria-hidden />
          </button>
          <AsText record={record} codes={codes} names={names} onRead={read_} />
        </div>
        <div className={space.buttons}>
          {/* Who may see the deck, where its state is said, and to change here as on its page: a deck begun from nothing is on this page before it is anything, and is made private here before it is. What is saved from here is saved where the deck is. */}
          <Move
            did={did}
            rkey={rkey}
            name={draft.name === "" ? "this deck" : draft.name}
            value={visibility}
            hidden={hidden}
            end
            next={`/at/${did}/${rkey}/edit`}
            onMoved={rebase}
          />
          <output className={space.state}>
            {dirty ? "Unsaved changes" : "No changes"}
          </output>
          {dirty ? (
            <>
              <button type="button" className="button quiet" onClick={discard}>
                Discard
              </button>
              {/* A word on what changed, for the deck's history, which most saves go without: behind a button, so that it is no line of the page and nothing to get past on the way to saving. The button says whether there is one. */}
              <button
                type="button"
                className="button quiet icon end"
                aria-label={
                  note.trim() === ""
                    ? "Add a note to this save"
                    : "Change the note on this save"
                }
                popoverTarget="save-note"
              >
                {note.trim() === "" ? (
                  <MessageSquarePlus aria-hidden />
                ) : (
                  <MessageSquareText aria-hidden />
                )}
              </button>
              <div id="save-note" popover="auto" className={styles.share}>
                <form className={space.noting} onSubmit={sendNoted}>
                  <label htmlFor="note">What changed?</label>
                  <input
                    id="note"
                    maxLength={300}
                    autoComplete="off"
                    aria-describedby="note-help"
                    {...register("note")}
                  />
                  <p id="note-help" className="muted">
                    Optional. Kept with this version in the deck’s history,
                    which anyone can read.
                  </p>
                  <button
                    type="submit"
                    className="button"
                    aria-disabled={saving ? true : undefined}
                  >
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                </form>
              </div>
              {/* Not disabled while it saves, which would take the keys off it: it says it cannot be pressed, and is not. */}
              <button
                type="button"
                className="button"
                aria-disabled={saving ? true : undefined}
                onClick={saving ? undefined : send}
              >
                {saving ? (
                  "Saving…"
                ) : (
                  <>
                    Save<span className={space.rest}> changes</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <Link href={`/at/${did}/${rkey}`} className="button">
              Done
            </Link>
          )}
        </div>
      </header>
      <div className={space.note}>
        {brought ? (
          <div className={styles.notice}>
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
        {problem ? (
          <p className="problem" role="alert">
            {problem}
          </p>
        ) : null}
      </div>
      <section
        className={space.find}
        data-region="cards"
        aria-label="Find cards"
      >
        <Finder
          search={search}
          filtersAt={filtersKey(did, rkey)}
          format={builtFor}
          onFormat={declare}
          searches={searches}
          copies={held}
          board={board}
          other={other}
          boards={BOARDS}
          onAdd={add}
          onRemove={remove}
          onCount={setCopies}
          onRead={read}
          reading={reading?.row}
          field={field}
          list={list}
          reveal={showCards}
        />
        {readingAs && readFound ? (
          <Oracle
            id="reading"
            card={readingAs}
            style={PLACED}
            wanted
            heading="h2"
            sameAs={String(readFound.row)}
          >
            {/* With the record, and not before it: what the card says comes over these, and a button that moved down as it came would be gone from under the press meant for it. */}
            {reading.card === undefined ? null : (
              <>
                <div className={space.counted}>
                  <span>In the {titleOf(board).toLowerCase()}</span>
                  <button
                    type="button"
                    className="button quiet"
                    aria-label={`Take one ${readFound.name} away`}
                    disabled={readHeld === 0}
                    onClick={readLess}
                  >
                    <Minus aria-hidden />
                  </button>
                  <Many
                    held={readHeld}
                    label={`How many ${readFound.name} in the ${titleOf(board).toLowerCase()}`}
                    onCount={readMany}
                    onEnter={readOn}
                  />
                  <button
                    type="button"
                    className="button quiet"
                    ref={oneMore}
                    aria-label={`One more ${readFound.name}`}
                    onClick={readMore}
                  >
                    <Plus aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="button quiet"
                    popoverTarget="reading"
                    popoverTargetAction="hide"
                  >
                    Close
                  </button>
                </div>
                {/* After what is done with the card, which is what it was opened for: on a phone a card that says much is taller than the screen, and it is these that are scrolled to. */}
                {readLike.length > 0 ? (
                  <div className={space.like}>
                    <span id="reading-like">More like it</span>
                    <ul aria-labelledby="reading-like">
                      {readLike.map((term) => (
                        <li key={term}>
                          {/* In a player's words, with the search it makes for whoever rests a pointer on it: the search is what the field then has, to be read and changed there. */}
                          <button
                            type="button"
                            data-term={term}
                            title={term}
                            aria-label={`Search for ${inWords(term)}`}
                            onClick={pivot}
                          >
                            {inWords(term)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            )}
          </Oracle>
        ) : null}
      </section>
      <section
        ref={deckList}
        className={space.deck}
        data-region="deck"
        aria-label="The deck"
      >
        <div className={space.adding}>
          <label>
            Add to
            <select value={board} onChange={chosen}>
              {BOARDS.map(({ key: board_, title }) => (
                <option key={board_} value={board_}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button quiet"
            disabled={main.length === 0}
            onClick={dealHand}
          >
            Sample hand
          </button>
        </div>
        <Deck
          view={view}
          formats={formats}
          declared={declared}
          check={check}
          suggest={suggest}
          editor={editor}
          find={seek}
        />
      </section>
      <footer className={space.foot}>
        <output>{said}</output>
        <Legend hints={hints} label="What the keys do here" />
        <button type="button" className={space.all} onClick={shortcuts}>
          <Keyboard aria-hidden />
          All shortcuts
        </button>
      </footer>
      <div className={space.tabs}>
        <button
          type="button"
          aria-pressed={show === "cards"}
          onClick={showCards}
        >
          Cards
        </button>
        <button type="button" aria-pressed={show === "deck"} onClick={showDeck}>
          {`Deck ${total.get("mainboard") ?? 0}${total.has("sideboard") ? ` + ${total.get("sideboard")}` : ""}`}
        </button>
      </div>
      <Hands rows={main} deal={deal} />
    </div>
  );
};

// One editor a deck: the router shows another deck's editor by giving this page that deck, and an editor given another deck would go on with the first one's draft, show it as the other's and keep it as the other's, to be saved over it. Made again for each, it begins from the deck it is given.
const EditDeck = (props: Props): React.JSX.Element => (
  <Editor key={`${props.did}/${props.rkey}`} {...props} />
);

export default EditDeck;
