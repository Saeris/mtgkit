// One field that finds anything by typing, over the page, as Spotlight is over a desktop: what the page's shortcuts do, by their names, and whatever else the app says can be found (its pages, a person's own things, what the page in hand works on). The first answer is chosen, so the way to anything is the keys that open this, a few letters, and Enter.
// The commands are the app's declared shortcuts that something on the page is listening for, run as their keys would run them (`trigger`), so a page that registers a shortcut has a command by doing so, and a person who has turned single keys off still has every one of them here. Everything else is given by the app (`useFinds`), and nothing here knows what any of it is.
import {
  useAppHotkeyList,
  useAppHotkeys,
  useHotkey,
  type AppHotkeyId
} from "@tanstack/react-hotkeys";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from "react";
import { chose, chosenFor, forgot, readChosen, type Chosen } from "./chosen.ts";
import { read, write } from "./kept.ts";
import { Keys, useKeysOf } from "./legend.tsx";
import { ranked } from "./match.ts";

/** What every thing found has, whatever choosing it does. */
interface Found {
  /** What tells it from the others its source finds, with no spaces in it. */
  id: string;
  name: string;
  /** Shown for the name, where that is more than its letters set down: the name in parts that a row cuts between, say. What is found by, read out and said of the thing is `name`. */
  label?: React.ReactNode;
  /** Said after the name, more quietly: what kind of thing it is. */
  detail?: string;
  /** Shown at the row's end, before its keys: something small that tells it from the answers beside it, as a price or a cost does. */
  aside?: React.ReactNode;
  /** Shown beside the answers while this one is chosen, where the window has room beside the palette: what the thing looks like. It is not read out, so `detail` has to say what matters of it. */
  preview?: React.ReactNode;
  /** The keys that do the same from the page, each as written on its cap. */
  keys?: readonly string[];
  /** What choosing it does, in a few words. */
  does: string;
  /** What choosing it with Shift held does instead, where that is something else. */
  otherwise?: string;
  /** For what is done to one thing after another, as a list is entered a line at a time: with Ctrl held (⌘ on a Mac) it is done with the palette left open and its field emptied for the next. `does` is said beside those keys, and `run` answers what was done, which the palette says: it is over where the page would say it. */
  next?: {
    does: string;
    run: (how: { other: boolean }) => string | Promise<string>;
  };
}

/** One thing found. */
export type Find = Found &
  (
    | {
        /** Does it. The palette has shut, and the focus is back where it was. */
        run: (how: { other: boolean }) => void;
        slow?: never;
      }
    | {
        /** What is said while it is done, for what takes a moment and may not come off, as saving something does: the palette stays open and says this, `run` answers with a promise, and the palette shuts once that is kept. Where it is kept with a sentence, the thing could not be done: the palette stays, and says the sentence. Nowhere on the page is sure to say either, and a palette that shut and did nothing reads as a press that was missed. */
        slow: string;
        /** Does it, and answers with why it could not be done, where it could not. */
        run: (how: { other: boolean }) => Promise<string | undefined>;
      }
  );

/** Something of the app's that can be searched: a group of the palette's answers. */
export interface Finds {
  title: string;
  /** Where its group is among the others, the lower the nearer the top; the commands are always first. Groups of one order are in the order they were given. */
  order?: number;
  /** What `query` finds, the best answer first; with nothing typed, what is worth showing before anything is. */
  find: (query: string) => readonly Find[] | Promise<readonly Find[]>;
}

// What the app has given to be searched, for every palette on the page.
const given = new Set<Finds>();
const NONE: readonly Finds[] = [];
let sources: readonly Finds[] = NONE;
const watching = new Set<() => void>();
const changed = (): void => {
  sources = [...given].toSorted(
    (one, other) => (one.order ?? 0) - (other.order ?? 0)
  );
  for (const tell of watching) {
    tell();
  }
};
const watch = (tell: () => void): (() => void) => {
  watching.add(tell);
  return (): void => {
    watching.delete(tell);
  };
};
const sourcesNow = (): readonly Finds[] => sources;
const noSources = (): readonly Finds[] => NONE;

/** Gives the palette something to search, for as long as the component that has it is on the page. It has to be the same object from one render to the next (`useMemo`), or it is given again each time. */
export const useFinds = (finds: Finds | null): void => {
  useEffect(() => {
    if (finds === null) {
      return undefined;
    }
    given.add(finds);
    changed();
    return (): void => {
      given.delete(finds);
      changed();
    };
  }, [finds]);
};

// What opens each palette on the page, by its id.
const openers = new Map<string, () => void>();

/** Opens the palette `id` names, or shuts it. */
export const togglePalette = (id: string): void => {
  openers.get(id)?.();
};

interface Answer {
  query: string;
  finds: readonly Find[];
}
const NO_ANSWERS: ReadonlyMap<Finds, Answer> = new Map();

const NO_CHOICES: readonly Chosen[] = [];

// Whether the window has room beside the palette for what the answer chosen looks like: the width keys.css shows it from. Where it has not, the preview is not drawn at all and not merely hidden, since a picture that is drawn is fetched whether or not anyone sees it.
const ROOM = "(width >= 72rem)";
const roomChanged = (tell: () => void): (() => void) => {
  const room = matchMedia(ROOM);
  room.addEventListener("change", tell);
  return (): void => {
    room.removeEventListener("change", tell);
  };
};
const hasRoom = (): boolean => matchMedia(ROOM).matches;
const noRoom = (): boolean => false;

interface Group {
  key: string;
  title: string;
  /** The group its answers are of, by its title: what a choice among them is kept as being from. */
  source: string;
  finds: readonly Find[];
  /** Whether what it shows, and what every group above it shows, answers what is typed now: until then the first answer may still change, and Enter waits. */
  ready: boolean;
}

/** The id of the answer a pointer is on, if it is on one. */
const optionAt = (target: EventTarget): string | undefined =>
  target instanceof Element ? target.closest("[role=option]")?.id : undefined;

const ENTER = ["↵"];
const SHIFT_ENTER = ["⇧", "↵"];
const ARROWS = ["↑", "↓"];
const ESCAPE = ["Esc"];

/**
 * The palette. Drawn once, anywhere inside the `HotkeysProvider` that has the app's shortcuts; shut until `togglePalette(id)` or the shortcut `opens` opens it.
 * @param id the palette's id on the page.
 * @param opens the declared shortcut that opens and shuts it.
 * @param label what it is, for whoever has the page read to them.
 * @param placeholder what the field says can be typed.
 * @param remembers what a person's choices are kept under by their browser, so that what they chose for some typing is the first answer to the same typing again (chosen.ts). Without it nothing is kept.
 */
export const Palette = ({
  id,
  opens,
  label,
  placeholder,
  remembers
}: {
  id: string;
  opens: AppHotkeyId;
  label: string;
  placeholder: string;
  remembers?: string;
}): React.JSX.Element => {
  const dialog = useRef<HTMLDialogElement>(null);
  const typing = useRef<HTMLInputElement>(null);
  // Which thing done with the palette left open is the last, whose answer is the one to say.
  const doing = useRef(0);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The answer the arrows or a pointer chose, by its id on the page; until one is, the first.
  const [chosen, setChosen] = useState<string>();
  const [answers, setAnswers] = useState(NO_ANSWERS);
  // Enter pressed before every answer to what is typed had come: kept, and done when they have.
  const [held, setHeld] = useState<{ other: boolean; stays: boolean }>();
  // What the last thing done with the palette left open answered, said under the field.
  const [done, setDone] = useState("");
  // What was chosen before, as it was kept when the palette was opened.
  const [choices, setChoices] = useState(NO_CHOICES);
  const given_ = useSyncExternalStore(watch, sourcesNow, noSources);
  const roomy = useSyncExternalStore(roomChanged, hasRoom, noRoom);

  const toggle = useCallback(() => {
    const box = dialog.current;
    if (!box) {
      return;
    }
    if (box.open) {
      box.close();
      return;
    }
    setQuery("");
    setChosen(undefined);
    setAnswers(NO_ANSWERS);
    setHeld(undefined);
    setDone("");
    // Whatever is still being done was for a palette since shut, and is not said in this one.
    doing.current += 1;
    setChoices(
      remembers === undefined ? NO_CHOICES : readChosen(read(remembers))
    );
    setOpen(true);
    box.showModal();
  }, [remembers]);
  useEffect(() => {
    openers.set(id, toggle);
    return (): void => {
      openers.delete(id);
    };
  }, [id, toggle]);
  const declared = useAppHotkeys();
  useHotkey(declared[opens], toggle);
  const shut = useCallback(() => {
    setOpen(false);
  }, []);

  // A press beside the palette shuts it, as Escape does. The palette fills its box, so a press on the box itself is one on what is behind it.
  useEffect(() => {
    const box = dialog.current;
    const beside = (event: MouseEvent): void => {
      if (event.target === box) {
        box?.close();
      }
    };
    box?.addEventListener("click", beside);
    return (): void => {
      box?.removeEventListener("click", beside);
    };
  }, []);

  // Each thing the app gave is asked what the typing finds. An answer to typing since replaced is dropped.
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const asking = { replaced: false };
    const ask = async (source: Finds): Promise<void> => {
      let finds: readonly Find[] = [];
      try {
        finds = await source.find(query);
      } catch {
        // A source that cannot answer finds nothing, and the others are still shown.
      }
      if (!asking.replaced) {
        setAnswers((before) => new Map(before).set(source, { query, finds }));
      }
    };
    for (const source of given_) {
      void ask(source);
    }
    return (): void => {
      asking.replaced = true;
    };
  }, [open, query, given_]);

  // The commands: every declared shortcut that something on the page is listening for at the document. One that listens inside a list is the list's own, for whatever has the focus there, which from here is nothing.
  const listed = useAppHotkeyList();
  const keysOf = useKeysOf();
  const commands = useMemo<readonly Find[]>(() => {
    if (!open) {
      return [];
    }
    const here = listed.flatMap(({ appHotkey, status, registrations }) => {
      const live = registrations.find(
        ({ target, options }) =>
          target === document && options.enabled !== false
      );
      return live === undefined || appHotkey.id === opens
        ? []
        : [{ appHotkey, status, live }];
    });
    return ranked(
      query,
      here,
      ({ appHotkey }) => appHotkey.meta?.name ?? appHotkey.id
    ).map(({ appHotkey, status, live }) => ({
      id: appHotkey.id,
      name: appHotkey.meta?.name ?? appHotkey.id,
      ...(appHotkey.meta?.description === undefined
        ? {}
        : { detail: appHotkey.meta.description }),
      // Keys that are turned off, as single keys are when a person has turned them off, are not keys to say.
      keys: status === "suspended" ? [] : keysOf(appHotkey.hotkey),
      does: "Run it",
      run: (): void => {
        live.trigger();
      }
    }));
  }, [open, listed, opens, query, keysOf]);

  const before = useMemo(() => chosenFor(choices, query), [choices, query]);
  const groups = useMemo(() => {
    let ready = true;
    const all: Group[] = [
      {
        key: "commands",
        title: "Commands",
        source: "Commands",
        finds: commands,
        ready
      }
    ];
    // The groups that have answered what is typed now, whatever the ones above them have done.
    const answered = new Set(["Commands"]);
    for (const [at, source] of given_.entries()) {
      const answer = answers.get(source);
      if (answer?.query === query) {
        answered.add(source.title);
      } else {
        ready = false;
      }
      all.push({
        key: `found${at}`,
        title: source.title,
        source: source.title,
        finds: answer?.finds ?? [],
        ready
      });
    }
    // What was chosen for this typing before is the first answer to it, under a heading that says why, and out of the group it was found in. Until that group has answered the typing nothing is the first answer for certain, so nothing is ready and Enter waits, as it waits for any answer above the one chosen. A choice from a group this page has not got, or of something no longer found, changes nothing.
    const from = all.find(({ source }) => source === before?.source);
    const again = from?.finds.find((find) => find.id === before?.id);
    let ordered = all;
    if (from !== undefined && !answered.has(from.source)) {
      ordered = all.map((group) => ({ ...group, ready: false }));
    } else if (from !== undefined && again !== undefined) {
      ordered = [
        {
          key: "before",
          title: "Chosen before",
          source: from.source,
          finds: [again],
          ready: true
        },
        ...all.map((group) =>
          group === from
            ? { ...group, finds: group.finds.filter((find) => find !== again) }
            : group
        )
      ];
    }
    return ordered.filter(({ finds }) => finds.length > 0);
  }, [commands, given_, answers, query, before]);
  // Every answer in the order shown, for the arrows to go through.
  const shown = useMemo(
    () =>
      groups.flatMap(({ key, source, finds, ready }) =>
        finds.map((find) => ({
          at: `${id}-${key}-${find.id}`,
          source,
          find,
          ready
        }))
      ),
    [groups, id]
  );
  const current = shown.find(({ at }) => at === chosen) ?? shown[0];
  // What was chosen for this typing before, where it is an answer now: what there is to forget.
  const again = shown.find(({ at }) => at.startsWith(`${id}-before-`));
  // A choice made by a slip would otherwise be first for those letters for good. Forgotten, the answers are in their own order again, and that is said, since the answer that moves is the one that was being looked at.
  const forget = useCallback(() => {
    if (again === undefined) {
      return;
    }
    const kept = forgot(choices, query);
    if (remembers !== undefined) {
      write(remembers, JSON.stringify(kept));
    }
    setChoices(kept);
    setChosen(undefined);
    setDone(`“${query.trim()}” no longer finds ${again.find.name} first.`);
    typing.current?.focus();
  }, [again, choices, query, remembers]);
  // Whatever the typing or the answers left chosen is in sight.
  useEffect(() => {
    if (current !== undefined) {
      document.getElementById(current.at)?.scrollIntoView({ block: "nearest" });
    }
  }, [current]);

  const typed = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value);
    setChosen(undefined);
    setHeld(undefined);
  }, []);
  const run = useCallback(
    (
      answer: (typeof shown)[number] | undefined,
      other: boolean,
      stays: boolean
    ): void => {
      // Not while the first answer may still change: Enter pressed the moment the typing stops would do what the typing before it found. It is kept instead, and done when the answers to what is typed now have come.
      if (answer?.ready !== true) {
        setHeld({ other, stays });
        return;
      }
      // Kept as what this typing means, in place of whatever it meant before; and here too, for the next thing chosen while the palette stays open.
      const kept = chose(choices, query, answer.source, answer.find.id);
      if (remembers !== undefined) {
        write(remembers, JSON.stringify(kept));
        setChoices(kept);
      }
      const { next } = answer.find;
      if (stays && next !== undefined) {
        // The field is emptied for the next at once, and what was done is said when it has been: a card is looked up before it is added.
        setQuery("");
        setChosen(undefined);
        setHeld(undefined);
        // A press on the answer took the focus from the field, which the next line is typed in.
        typing.current?.focus();
        doing.current += 1;
        const mine = doing.current;
        void (async (): Promise<void> => {
          let told = "That could not be done just now.";
          try {
            told = await next.run({ other });
          } catch {
            // Said as it is: nothing was done.
          }
          // Only of the last thing done: an answer that comes late is not said over a later one.
          if (mine === doing.current) {
            setDone(told);
          }
        })();
        return;
      }
      const { find } = answer;
      if (find.slow !== undefined) {
        const { run: attempt } = find;
        // An Enter that was kept is done by this, once: the palette stays open, and what shuts it is what otherwise says so.
        setHeld(undefined);
        setDone(find.slow);
        doing.current += 1;
        const mine = doing.current;
        void (async (): Promise<void> => {
          let told: string | undefined = "That could not be done just now.";
          try {
            told = await attempt({ other });
          } catch {
            // Said as it is: nothing was done.
          }
          // A palette shut and opened again since is another, which this was not chosen in.
          if (mine !== doing.current) {
            return;
          }
          if (told === undefined) {
            dialog.current?.close();
          } else {
            // Shut meanwhile, it opens to say so: the press was for something that did not happen.
            if (dialog.current?.open === false) {
              toggle();
            }
            setDone(told);
          }
        })();
        return;
      }
      // Shut first, so that the focus is back where it was for whatever is done there.
      dialog.current?.close();
      find.run({ other });
    },
    [remembers, choices, query, toggle]
  );
  // The Enter that was kept, done once the answer chosen is an answer to what is typed. A palette that has shut has done it.
  useEffect(() => {
    if (
      held !== undefined &&
      current?.ready === true &&
      dialog.current?.open === true
    ) {
      run(current, held.other, held.stays);
    }
  }, [held, current, run]);
  const keyed = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      // Keys that are choosing a letter are the keyboard's own.
      if (event.nativeEvent.isComposing) {
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (shown.length > 0) {
          const from = current === undefined ? 0 : shown.indexOf(current);
          const step = event.key === "ArrowDown" ? 1 : -1;
          setChosen(shown[(from + step + shown.length) % shown.length]?.at);
        }
      } else if (event.key === "Enter") {
        event.preventDefault();
        run(current, event.shiftKey, event.ctrlKey || event.metaKey);
      } else if (
        event.key === "Delete" &&
        event.shiftKey &&
        current !== undefined &&
        current === again
      ) {
        // As a browser's address field forgets what it offers: while the answer chosen before is the one chosen now, and otherwise the key is the field's own.
        event.preventDefault();
        forget();
      }
    },
    [shown, current, run, again, forget]
  );
  const pointed = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const at = optionAt(event.target);
    if (at !== undefined) {
      setChosen(at);
    }
  }, []);
  const pressed = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const at = optionAt(event.target);
      // A press on an answer to what was typed before does nothing: it is not what is being pointed at for long.
      const answer = shown.find((one) => one.at === at);
      if (answer?.ready === true) {
        run(answer, event.shiftKey, event.ctrlKey || event.metaKey);
      }
    },
    [shown, run]
  );

  return (
    <dialog
      ref={dialog}
      id={id}
      data-palette=""
      aria-label={label}
      onClose={shut}
    >
      {/* Nothing of it is drawn while it is shut: what it lists is of the page as it is when it opens. */}
      {open ? (
        <div data-palette-box="">
          <input
            ref={typing}
            role="combobox"
            aria-label={label}
            aria-expanded
            aria-controls={`${id}-found`}
            aria-activedescendant={current?.at}
            aria-autocomplete="list"
            placeholder={placeholder}
            value={query}
            onChange={typed}
            onKeyDown={keyed}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- it is what the palette was opened for, and the dialog gives the focus back when it shuts.
            autoFocus
          />
          {/* Read out as it changes, which what the page says behind an open palette is not. */}
          <output data-palette-said="">{done}</output>
          {/* The keys are the field's, which keeps the focus: the arrows choose an answer and Enter does it. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events */}
          <div
            id={`${id}-found`}
            role="listbox"
            aria-label="What was found"
            tabIndex={-1}
            onPointerMove={pointed}
            onClick={pressed}
          >
            {groups.map(({ key, title, finds, ready }) => (
              <div
                key={key}
                role="group"
                aria-labelledby={`${id}-${key}`}
                aria-busy={!ready}
              >
                <div role="presentation">
                  {/* The group is called by its title alone, and not by what is beside it. */}
                  <span id={`${id}-${key}`}>{title}</span>
                  {key === "before" ? (
                    // For a pointer and a finger, which have no keys: not a stop of its own, since the key that does it is said under the answers.
                    <button
                      type="button"
                      tabIndex={-1}
                      data-forget=""
                      onClick={forget}
                    >
                      Forget
                    </button>
                  ) : null}
                </div>
                {finds.map((find) => {
                  const at = `${id}-${key}-${find.id}`;
                  return (
                    <div
                      key={find.id}
                      id={at}
                      role="option"
                      aria-selected={at === current?.at}
                    >
                      <span>{find.label ?? find.name}</span>
                      {find.detail === undefined ? null : (
                        <small>{find.detail}</small>
                      )}
                      {find.aside === undefined ? null : (
                        <span data-aside="">{find.aside}</span>
                      )}
                      {find.keys === undefined ||
                      find.keys.length === 0 ? null : (
                        <Keys parts={find.keys} />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
            {shown.length === 0 ? (
              <p>
                {query.trim() === ""
                  ? "There is nothing to find here yet."
                  : `Nothing found for “${query.trim()}”.`}
              </p>
            ) : null}
          </div>
          {/* What the keys do to the answer chosen, as the legend along a page's foot says what they do there. */}
          <ul data-legend="" aria-label="What the keys do here">
            {current === undefined ? null : (
              <>
                <li>
                  <Keys parts={ENTER} />
                  {current.find.does}
                </li>
                {current.find.otherwise === undefined ? null : (
                  <li>
                    <Keys parts={SHIFT_ENTER} />
                    {current.find.otherwise}
                  </li>
                )}
                {current.find.next === undefined ? null : (
                  <li>
                    <Keys parts={keysOf("Mod+Enter")} />
                    {current.find.next.does}
                  </li>
                )}
                {current === again ? (
                  <li>
                    <Keys parts={keysOf("Shift+Delete")} />
                    Forget this choice
                  </li>
                ) : null}
                <li>
                  <Keys parts={ARROWS} />
                  Choose
                </li>
              </>
            )}
            <li>
              <Keys parts={ESCAPE} />
              Close
            </li>
          </ul>
        </div>
      ) : null}
      {/* What the answer chosen looks like, beside the palette and not in it, so that the answers stay where they are whichever is chosen. */}
      {open && roomy && current?.find.preview !== undefined ? (
        <div data-palette-preview="" aria-hidden>
          {current.find.preview}
        </div>
      ) : null}
    </dialog>
  );
};
