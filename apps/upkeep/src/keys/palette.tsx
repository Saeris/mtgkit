// One field that finds anything by typing, over the page, as Spotlight is over a desktop: what the page's shortcuts do, by their names, and whatever else the app says can be found (its pages, a person's own things, what the page in hand works on). Enter does the first answer until the arrows are on another, so the way to anything is the keys that open this, a few letters, and Enter.
// It is React Aria's command palette: a dialog over the page, a search field, and a list of options the field's keys go through with the focus left in the field (`Autocomplete`). What is typed, what was chosen before and what is being done are the machine's (choosing.ts), and the answers are asked for by TanStack Query.
// The commands are the app's declared shortcuts that something on the page is listening for, run as their keys would run them (`trigger`), so a page that registers a shortcut has a command by doing so, and a person who has turned single keys off still has every one of them here. Everything else is given by the app (`useFinds`), and nothing here knows what any of it is.
import {
  useAppHotkeyList,
  useAppHotkeys,
  useHotkey,
  type AppHotkeyId
} from "@tanstack/react-hotkeys";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useActor } from "@xstate/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from "react";
import {
  Autocomplete,
  Button,
  Dialog,
  Header,
  Input,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Modal,
  ModalOverlay,
  SearchField
} from "react-aria-components";
import { chosenFor } from "./chosen.ts";
import { choosing, type Shown } from "./choosing.ts";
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
  /** Set by what the page in hand gives of a group the app gives on every page too, under the same title: while both are given, the page's is the one asked, and the app's is not. A deck's editor finds cards to add them, where every other page finds them to open them. */
  own?: boolean;
  /** What `query` finds, the best answer first; with nothing typed, what is worth showing before anything is. */
  find: (query: string) => readonly Find[] | Promise<readonly Find[]>;
}

// What the app has given to be searched, for every palette on the page.
const given = new Set<Finds>();
const NONE: readonly Finds[] = [];
let sources: readonly Finds[] = NONE;
const watching = new Set<() => void>();
const changed = (): void => {
  const all = [...given];
  sources = all
    .filter(
      (source) =>
        source.own === true ||
        !all.some(({ title, own }) => own === true && title === source.title)
    )
    .toSorted((one, other) => (one.order ?? 0) - (other.order ?? 0));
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

// Which source of answers is which, so that what is asked of one is told from what is asked of another: a source is an object, the same one from one render to the next, and what it is asked is kept by a key that has to be text.
const serials = new WeakMap<Finds, number>();
let lastSerial = 0;
const serialOf = (source: Finds): number => {
  const had = serials.get(source);
  if (had !== undefined) {
    return had;
  }
  lastSerial += 1;
  serials.set(source, lastSerial);
  return lastSerial;
};

const NO_FINDS: readonly Find[] = [];

interface Answer {
  finds: readonly Find[];
  /** Whether they answer what is typed now: until they do they are what the typing before found, still shown so that the answers do not blink. */
  ready: boolean;
}

/** What each source found, in the order the sources are in. */
const answersOf = (
  results: ReadonlyArray<UseQueryResult<readonly Find[]>>
): Answer[] =>
  results.map(({ data, isSuccess, isPlaceholderData, isFetching }) => ({
    finds: data ?? NO_FINDS,
    ready: isSuccess && !isPlaceholderData && !isFetching
  }));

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

const ENTER = ["↵"];
const SHIFT_ENTER = ["⇧", "↵"];
const ARROWS = ["↑", "↓"];
const ESCAPE = ["Esc"];

/** Does `then` once the palette `id` names is off the page and the focus is back where it was. React Aria gives the focus back in the frame after the one the palette is taken away in, so `then` waits for a frame that finds it gone, and then for every other thing that frame was to do. */
const gone = (id: string, then: () => void): void => {
  requestAnimationFrame(() => {
    if (document.querySelector(`[data-palette-over="${id}"]`) === null) {
      setTimeout(then);
    } else {
      gone(id, then);
    }
  });
};

/** What a row shows of an answer. It says when the arrows are on it, which React Aria holds and tells only the row. */
const Row = ({
  find,
  at,
  focused,
  onFocused
}: {
  find: Find;
  at: string;
  focused: boolean;
  onFocused: (at: string | undefined) => void;
}): React.JSX.Element => {
  // Before the row is painted, so that what the legend says is never of the row the arrows have left.
  useLayoutEffect(() => {
    if (!focused) {
      return undefined;
    }
    onFocused(at);
    return (): void => {
      onFocused(undefined);
    };
  }, [focused, at, onFocused]);
  return (
    <>
      <span>{find.label ?? find.name}</span>
      {find.detail === undefined ? null : <small>{find.detail}</small>}
      {find.aside === undefined ? null : (
        <span data-aside="">{find.aside}</span>
      )}
      {find.keys === undefined || find.keys.length === 0 ? null : (
        <Keys parts={find.keys} />
      )}
    </>
  );
};

/** One answer, as an option of the list. */
const Answer = ({
  answer,
  due,
  onAct,
  onPoint,
  onFocused
}: {
  answer: Shown;
  /** Whether it is what Enter does now. */
  due: boolean;
  onAct: (answer: Shown) => void;
  onPoint: (at: string, is: boolean) => void;
  onFocused: (at: string | undefined) => void;
}): React.JSX.Element => {
  const { at, find } = answer;
  const act = useCallback(() => {
    onAct(answer);
  }, [onAct, answer]);
  const point = useCallback(
    (is: boolean) => {
      onPoint(at, is);
    },
    [onPoint, at]
  );
  return (
    <ListBoxItem
      id={at}
      textValue={find.name}
      data-due={due ? "" : undefined}
      onAction={act}
      onHoverChange={point}
    >
      {({ isFocused }) => (
        <Row find={find} at={at} focused={isFocused} onFocused={onFocused} />
      )}
    </ListBoxItem>
  );
};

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
  const typing = useRef<HTMLInputElement>(null);
  // What the palette holds while something is found in it, and what it is doing (choosing.ts), with what that does to the page given here.
  const machine = useMemo(
    () =>
      choosing.provide({
        actions: {
          after: (_, { run }) => {
            gone(id, run);
          },
          focus: () => {
            typing.current?.focus();
          }
        }
      }),
    [id]
  );
  const [state, tell] = useActor(machine, { input: { remembers } });
  const open = state.matches({ box: "open" });
  const { opened, query, held, said, choices } = state.context;
  const given_ = useSyncExternalStore(watch, sourcesNow, noSources);
  const roomy = useSyncExternalStore(roomChanged, hasRoom, noRoom);
  // The answer the arrows are on, which React Aria holds: none until an arrow is pressed or something is typed.
  const [chosen, setChosen] = useState<string>();
  // The answer a pointer is on, and in which opening: what is shown beside the answers follows it.
  const [pointed, setPointed] = useState<{ opened: number; at: string }>();
  // Whether Shift, and Ctrl or ⌘, were held for the key or the press in hand: React Aria says that an answer was chosen, and not how.
  const how = useRef({ other: false, stays: false });

  const toggle = useCallback(() => {
    tell({ type: "toggle" });
  }, [tell]);
  useEffect(() => {
    openers.set(id, toggle);
    return (): void => {
      openers.delete(id);
    };
  }, [id, toggle]);
  const declared = useAppHotkeys();
  useHotkey(declared[opens], toggle);
  // Escape, or a press beside the palette.
  const turned = useCallback(
    (is: boolean) => {
      if (!is) {
        tell({ type: "shut" });
      }
    },
    [tell]
  );
  // Each thing the app gave is asked what the typing finds, by TanStack Query, which drops an answer to typing since replaced. What a source found for the typing before is shown until it has answered this, unless that was in another opening or of another source. Nothing is kept once it is no longer shown: a source finds among what the page has now, and the same letters may find something else a moment later.
  const answers = useQueries({
    queries: given_.map((source) => {
      const from = serialOf(source);
      return {
        queryKey: ["palette", id, opened, from, query],
        queryFn: async (): Promise<readonly Find[]> => {
          try {
            return await source.find(query);
          } catch {
            // A source that cannot answer finds nothing, and the others are still shown.
            return NO_FINDS;
          }
        },
        enabled: open,
        placeholderData: (
          before: readonly Find[] | undefined,
          was: { queryKey: readonly unknown[] } | undefined
        ): readonly Find[] | undefined =>
          was?.queryKey[2] === opened && was.queryKey[3] === from
            ? before
            : undefined,
        gcTime: 0,
        retry: false,
        // What is found may be found on this machine, with no network; and an answer holds what it does and how it is drawn, which are not to be compared part by part with the answer before.
        networkMode: "always" as const,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        structuralSharing: false
      };
    }),
    combine: answersOf
  });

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
      const answer = answers[at];
      if (answer?.ready === true) {
        answered.add(source.title);
      } else {
        ready = false;
      }
      all.push({
        key: `found${at}`,
        title: source.title,
        source: source.title,
        finds: answer?.finds ?? NO_FINDS,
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
  }, [commands, given_, answers, before]);
  // Every answer in the order shown.
  const shown = useMemo<Shown[]>(
    () =>
      groups.flatMap(({ key, source, finds, ready }) =>
        finds.map((find) => ({
          at: `${key}-${find.id}`,
          source,
          find,
          ready
        }))
      ),
    [groups]
  );
  // What Enter does: the answer the arrows are on, and until they are on one, the first.
  const due = shown.find(({ at }) => at === chosen) ?? shown[0];
  // What was chosen for this typing before, where it is an answer now: what there is to forget.
  const again = shown.find(({ at }) => at.startsWith("before-"));
  // A choice made by a slip would otherwise be first for those letters for good, so it can be forgotten.
  const forget = useCallback(() => {
    if (again !== undefined) {
      tell({ type: "forget", answer: again });
    }
  }, [again, tell]);

  const typed = useCallback(
    (value: string) => {
      tell({ type: "typed", query: value });
    },
    [tell]
  );
  // The Enter that was kept, done once the first answer is an answer to what is typed.
  const [first] = shown;
  useEffect(() => {
    if (held !== undefined && first?.ready === true) {
      tell({ type: "enter", answer: first, ...held });
    }
  }, [held, first, tell]);
  // Enter in the field with the arrows on no answer, which React Aria leaves to the field: the first answer is done, or the Enter kept until there is one.
  const submitted = useCallback(() => {
    if (chosen === undefined) {
      tell({ type: "enter", answer: first, ...how.current });
    }
  }, [chosen, first, tell]);
  // Enter on the answer the arrows are on, or a press on any. One that answers what was typed before is not what is being pointed at for long, and does nothing, unless it is the first: Enter pressed the moment the typing stops means the first answer to all of it, and is kept until that has come.
  const act = useCallback(
    (answer: Shown) => {
      if (answer.ready || answer === first) {
        tell({ type: "enter", answer, ...how.current });
      }
    },
    [first, tell]
  );
  const point = useCallback(
    (at: string, is: boolean) => {
      setPointed((was) => {
        if (is) {
          return { opened, at };
        }
        return was?.at === at ? undefined : was;
      });
    },
    [opened]
  );
  const noted = useCallback((event: React.MouseEvent) => {
    how.current = {
      other: event.shiftKey,
      stays: event.ctrlKey || event.metaKey
    };
  }, []);
  const keyed = useCallback(
    (event: React.KeyboardEvent) => {
      how.current = {
        other: event.shiftKey,
        stays: event.ctrlKey || event.metaKey
      };
      // As a browser's address field forgets what it offers: while the answer chosen before is the one Enter does, and otherwise the key is the field's own.
      if (
        event.key === "Delete" &&
        event.shiftKey &&
        due !== undefined &&
        due === again
      ) {
        event.preventDefault();
        event.stopPropagation();
        forget();
      }
    },
    [due, again, forget]
  );
  // Until everything asked has answered what is typed, that nothing was found is not yet so: something asked of the network, as the cards are the first time, answers a moment after the rest.
  const looking = answers.some(({ ready }) => !ready);
  const nothing = useCallback(
    () => (
      <p>
        {query.trim() === ""
          ? "There is nothing to find here yet."
          : looking
            ? `Looking for “${query.trim()}”…`
            : `Nothing found for “${query.trim()}”.`}
      </p>
    ),
    [query, looking]
  );
  const seen =
    (pointed?.opened === opened
      ? shown.find(({ at }) => at === pointed.at)
      : undefined) ?? due;

  return (
    <ModalOverlay
      data-palette-over={id}
      data-over=""
      isOpen={open}
      onOpenChange={turned}
      isDismissable
    >
      <Modal data-palette="">
        <Dialog aria-label={label}>
          {/* The keys and presses are heard here on their way down, for what was held with them. */}
          <div
            data-palette-box=""
            onKeyDownCapture={keyed}
            onPointerDownCapture={noted}
            onClickCapture={noted}
          >
            {/* The keys are the field's, which keeps the focus: the arrows go through the answers and Enter does the one they are on. */}
            <Autocomplete inputValue={query} onInputChange={typed}>
              {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- it is what the palette was opened for, and the dialog gives the focus back when it shuts. */}
              <SearchField aria-label={label} onSubmit={submitted} autoFocus>
                <Input
                  ref={typing}
                  placeholder={placeholder}
                  autoCapitalize="none"
                />
              </SearchField>
              {/* Read out as it changes, which what the page says behind an open palette is not. */}
              <output data-palette-said="">{said}</output>
              <ListBox aria-label="What was found" renderEmptyState={nothing}>
                {groups.map(({ key, title, source, finds, ready }) => (
                  <ListBoxSection
                    key={key}
                    id={key}
                    data-busy={ready ? undefined : ""}
                  >
                    <Header>{title}</Header>
                    {finds.map((find) => {
                      const at = `${key}-${find.id}`;
                      return (
                        <Answer
                          key={at}
                          answer={{ at, source, find, ready }}
                          due={at === due?.at}
                          onAct={act}
                          onPoint={point}
                          onFocused={setChosen}
                        />
                      );
                    })}
                  </ListBoxSection>
                ))}
              </ListBox>
            </Autocomplete>
            {/* What the keys do to the answer Enter does, as the legend along a page's foot says what they do there. */}
            <ul data-legend="" aria-label="What the keys do here">
              {due === undefined ? null : (
                <>
                  <li>
                    <Keys parts={ENTER} />
                    {due.find.does}
                  </li>
                  {due.find.otherwise === undefined ? null : (
                    <li>
                      <Keys parts={SHIFT_ENTER} />
                      {due.find.otherwise}
                    </li>
                  )}
                  {due.find.next === undefined ? null : (
                    <li>
                      <Keys parts={keysOf("Mod+Enter")} />
                      {due.find.next.does}
                    </li>
                  )}
                  <li>
                    <Keys parts={ARROWS} />
                    Choose
                  </li>
                </>
              )}
              {again === undefined ? null : (
                // A button, for a pointer and a finger, which have no keys; the keys are said on it while they do it.
                <li>
                  <Button onPress={forget}>
                    {due === again ? (
                      <Keys parts={keysOf("Shift+Delete")} />
                    ) : null}
                    Forget this choice
                  </Button>
                </li>
              )}
              <li>
                <Keys parts={ESCAPE} />
                {query === "" ? "Close" : "Clear"}
              </li>
            </ul>
          </div>
          {/* What the answer looks like, beside the palette and not in it, so that the answers stay where they are whichever it is of. */}
          {roomy && seen?.find.preview !== undefined ? (
            <div data-palette-preview="" aria-hidden>
              {seen.find.preview}
            </div>
          ) : null}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
};
