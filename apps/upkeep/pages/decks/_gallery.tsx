// The cards a search finds, as their pictures: the search's field and its filters, and under them a gallery that fills what room there is and scrolls by itself. Beside a deck (its editor), a card found is added to it, and the deck stays where it is while the cards scroll; with no deck (pages/cards/index.tsx), a card found is opened to be read. The search is the card index's own (@mtgkit/scrykit/dataset), run in a worker of the page (src/search.worker.ts) over a file the page fetches once, so every letter typed is answered here, with nothing asked of the server.
// The pictures are Scryfall's, loaded from Scryfall's own image host by the id of the printing that stands for each card: a search shows hundreds that nobody adds, and the app's own copy of a picture (src/pictures.ts) is a write to R2 and bytes kept for good, which only a card on a deck's page is worth.
import {
  formatName,
  type Completion,
  type Found,
  type Sort
} from "@mtgkit/scrykit/dataset";
import { formats as RULED } from "@mtgkit/formats";
import { Mana } from "@mtgkit/react";
import { useHotkey, useHotkeys } from "@tanstack/react-hotkeys";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import {
  ArrowDownNarrowWide,
  ArrowDownWideNarrow,
  CircleHelp,
  Info,
  Minus,
  SlidersHorizontal,
  X
} from "lucide-react";
import { flushSync } from "react-dom";
import {
  Button,
  GridList,
  GridListItem,
  GridListLoadMoreItem,
  type Key,
  type PressEvent
} from "react-aria-components";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  COLOURS,
  GAME_NAMES,
  NO_FILTERS,
  RECENT_KEY,
  SHOWN,
  SHOWN_KEY,
  SORTS,
  TYPES,
  descends,
  lookedAt,
  copiesSaid,
  narrowing,
  pictureOf,
  readFilters,
  readRecent,
  readShown,
  remembered,
  toggled,
  turnedTo,
  unordered,
  wayOf,
  withinOf
} from "../../src/finding.ts";
import { Ends } from "../../src/ends.tsx";
import { appHotkeys, copiesAsked } from "../../src/hotkeys.ts";
import { byKeys, dataOf } from "../../src/pressed.ts";
import { stopOf } from "../../src/keys/stop.ts";
import type { SearchAddresses, SearchPaths } from "../../src/search.ts";
import type { Answered } from "../../src/search.worker.ts";
import { askCards, stopCards } from "../../src/searching.ts";
import { useSettled } from "./_arena";
import { useKept } from "./_kept";
import { Syntax } from "./_syntax";
import { Drawn } from "./_view";
import styles from "./workspace.module.css";

/** How many cards are asked for at a time: about three screens of them. */
const PAGE = 60;

/** What a search has found so far. */
export interface Results {
  /** No search file to search; still being fetched or searched; found; or it could not be had. */
  status: "none" | "searching" | "found" | "failed";
  total: number;
  cards: readonly Found[];
  /** The search as it was read, filters and all, said in words; nothing for a search that asks nothing. */
  said: string;
  /** What of the query could not be read, as sentences. */
  problems: readonly string[];
  /** How many more it would have found among the cards no deck holds (planes, schemes and the like). */
  apart: number;
  /** The formats a search may ask for, by Scryfall's keys; none until the cards are had. */
  formats: readonly string[];
  /** The query these are the results of, and how its last term could be finished. */
  of: string;
  offers: readonly Completion[];
  /** The order the query asks for itself, where it does: the order these are in, whatever was chosen. */
  sort?: Sort;
  /** The way the query asks for itself, or the way of the order it asks for: whether these come the greatest first, whatever was chosen. */
  descending?: boolean;
  /** Whether these were found among a list's cards alone: said of what is shown, which for a moment is not yet what was asked for. */
  among: boolean;
  /** The search the cards are of, where the query found nothing as it was spelt. */
  respelt?: string;
  /** The query with the slips in its terms' values put right, where the cards are of the query as it was typed and it finds some so written too. */
  meant?: string;
  /** Whether the query has a term this search has no word for, which Scryfall's own search may read. */
  foreign: boolean;
  /** Whether the search as it is now has gone unanswered for longer than a moment: what is shown is still the answer to the one before. */
  waiting: boolean;
  /** Asks for the next cards of the same results, when there are more. */
  more: () => void;
  /** Asks the search as it is now once more, after it could not be had. */
  anew: () => void;
}

/** How long a search goes unanswered before the page says it is searching. Nearly every search is answered in a few milliseconds, and saying so for those would flash at every letter; one that first has a part of the search file to fetch takes as long as the connection does. */
const SLOW = 400;

const NO_FORMATS: readonly string[] = [];
const NO_OFFERS: readonly Completion[] = [];
const NO_NAMES: readonly string[] = [];
const NO_COPIES: ReadonlyMap<string, ReadonlyMap<string, number>> = new Map();
const NO_BOARDS: ReadonlyArray<{ key: string; title: string }> = [];

/** One answer of the worker's that has cards, with the search it answers. */
type Page = Extract<Answered, { total: number }> & {
  of: string;
  among: boolean;
};

/**
 * The cards `query` finds in the search file at `parts` among those `within` finds, in the order `sort`, the first of them at once and more as they are asked for. The page's worker does the fetching and the searching (src/searching.ts); one that cannot start, or a file that cannot be had, leaves the page with no search and says so.
 */
export const useCardSearch = (
  parts: SearchPaths | null,
  query: string,
  within = "",
  sort: Sort = "rank",
  among?: string,
  descending?: boolean
): Results => {
  // What the search is, for TanStack Query to tell one from another by: an answer to a search since replaced is never shown.
  const key = useMemo(
    () =>
      [
        "cards",
        parts,
        query,
        within,
        sort,
        among ?? null,
        descending ?? null
      ] as const,
    [parts, query, within, sort, among, descending]
  );
  const {
    data,
    isError,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    isPlaceholderData,
    hasNextPage,
    fetchNextPage,
    refetch
  } = useInfiniteQuery({
    queryKey: key,
    queryFn: async ({ pageParam }): Promise<Page> => {
      if (parts === null) {
        throw new Error("There is no search file to search.");
      }
      const answer = await askCards({
        parts,
        query,
        within,
        ...(among === undefined
          ? {}
          : { among: among === "" ? [] : among.split("\n") }),
        sort,
        ...(descending === undefined ? {} : { descending }),
        from: pageParam,
        count: PAGE
      });
      if ("failed" in answer) {
        throw new Error("The search file could not be had.");
      }
      return { ...answer, of: query, among: among !== undefined };
    },
    initialPageParam: 0,
    // The next cards are the ones after those already had, while the search finds more than that.
    getNextPageParam: (last, pages) => {
      const had = pages.reduce((count, { cards }) => count + cards.length, 0);
      return had < last.total ? had : undefined;
    },
    enabled: parts !== null,
    // What was found last stays until the next answer replaces it: a gallery emptied for the moment a search takes would flash at every letter.
    placeholderData: keepPreviousData,
    // Nothing is kept of a search once it is no longer the one shown: what the worker answers depends on how much of the search file it has fetched by then (what a slip in a term is offered as, say), so the same search asked later may be answered otherwise. And the file is searched on this machine: nothing is asked again of itself, or waits for a network.
    gcTime: 0,
    retry: false,
    networkMode: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  const found = useMemo(() => {
    const first = data?.pages[0];
    return (
      first && { ...first, cards: data.pages.flatMap(({ cards }) => cards) }
    );
  }, [data]);
  // And stays where the next answer could not be had, marked as what it is: the cards of the search before.
  const [last, setLast] = useState(found);
  if (found !== undefined && found !== last) {
    setLast(found);
  }
  const shown = found ?? last;
  // More cards that could not be had leave the ones there are; a search that could not be had at all is said.
  const failed = isError && !isFetchNextPageError;

  // Said of the search as it is now, and of no other: a question since replaced is late for nobody.
  const asking = JSON.stringify(key);
  const searching = parts !== null && isFetching && !isFetchingNextPage;
  const [lateFor, setLateFor] = useState<string>();
  useEffect(() => {
    if (!searching) {
      return undefined;
    }
    const slow = setTimeout(() => {
      setLateFor(asking);
    }, SLOW);
    return (): void => {
      clearTimeout(slow);
    };
  }, [searching, asking]);
  const late = searching && lateFor === asking;

  // The worker goes with the page.
  useEffect(() => stopCards, []);
  const more = useCallback(() => {
    // Of the search as it is now, and once for each place its results end at, however often the end comes into view.
    if (
      hasNextPage &&
      !isPlaceholderData &&
      !isFetchingNextPage &&
      !isFetchNextPageError
    ) {
      void fetchNextPage();
    }
  }, [
    hasNextPage,
    isPlaceholderData,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage
  ]);
  // Said to be searching from the press, and not once it has been slow: the press is answered by that, where the sentence that it failed would stay as it was until the cards came.
  const anew = useCallback(() => {
    setLateFor(asking);
    void refetch();
  }, [asking, refetch]);

  return useMemo<Results>(() => {
    const status =
      parts === null
        ? "none"
        : failed
          ? "failed"
          : shown === undefined
            ? "searching"
            : "found";
    return {
      status,
      total: shown?.total ?? 0,
      cards: shown?.cards ?? [],
      said: shown?.said ?? "",
      problems: shown?.problems ?? [],
      apart: shown?.apart ?? 0,
      formats: shown?.formats ?? NO_FORMATS,
      of: shown?.of ?? "",
      among: shown?.among ?? false,
      offers: shown?.offers ?? NO_OFFERS,
      ...(shown?.sort === undefined ? {} : { sort: shown.sort }),
      ...(shown?.descending === undefined
        ? {}
        : { descending: shown.descending }),
      ...(shown?.respelt === undefined ? {} : { respelt: shown.respelt }),
      ...(shown?.meant === undefined ? {} : { meant: shown.meant }),
      foreign: shown?.foreign === true,
      waiting: late && status === "found",
      more,
      anew
    };
  }, [parts, failed, shown, late, more, anew]);
};

/** A picture that did not arrive leaves the card's name, cost and type, which are under it, to be read. */
const hide = (event: React.SyntheticEvent<HTMLImageElement>): void => {
  event.currentTarget.hidden = true;
};

/** A card being read is what the opened card is placed by, and a row of the list that a mouse rests on, or the arrows came to, is what its picture is placed by. */
const READ = { anchorName: "--reading" };
const PEEKED = { anchorName: "--peek" };

/** How long a mouse rests on a row before its card's picture is shown: one crossing the list on its way elsewhere shows none. */
const RESTS = 140;

/** The row of the list something is in, by the number the search gave its card. */
const rowOf = (target: EventTarget): number | undefined => {
  const row =
    target instanceof Element
      ? target.closest<HTMLElement>("[data-row]")?.dataset["row"]
      : undefined;
  return row === undefined ? undefined : Number(row);
};

const COLOUR_NAMES: Record<(typeof COLOURS)[number], string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
  C: "Colourless"
};

/** What a card's picture is called for whoever has the page read to them: the card, what it is, and how many of it the deck has. */
const said = (
  card: Found,
  held: ReadonlyMap<string, number> | undefined,
  titles: ReadonlyMap<string, string>
): string =>
  [
    `${card.name}.`,
    `${card.type}, mana value ${card.mv}.`,
    ...[...(held ?? [])].map(
      ([board, count]) => `${count} in the ${titles.get(board) ?? board}.`
    )
  ].join(" ");

/** The deck the cards are found for: what the search reads of it, and what a card found does to it. */
export interface FinderDeck {
  /** The format the deck is for, by Scryfall's key, or empty for none: the search is kept to it, and it is the deck's own and no filter, so choosing one changes the deck. */
  format: string;
  onFormat: (format: string) => void;
  /** How many copies the deck has of each card, by its name, on each board. */
  copies: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** The board cards are added to, and the one a card goes to instead when Shift is held. */
  board: string;
  other: string;
  boards: ReadonlyArray<{ key: string; title: string }>;
  onAdd: (card: Found, board: string) => void;
  onRemove: (card: Found, board: string) => void;
  /** Leaves the board with that many of the card. */
  onCount: (card: Found, board: string, count: number) => void;
}

export interface FinderProps {
  search: SearchAddresses | null;
  /** Where the browser keeps this search's filters (src/finding.ts): a deck's own, for each deck. */
  filtersAt: string;
  /** The deck the cards are found for. Without one they are only looked at: a press on a card opens it to be read, the format is a filter as the others are, and nothing is said of copies or boards. */
  deck?: FinderDeck;
  /** What the field holds as the page opens, where the page was asked for with a search. */
  asked?: string;
  /** Told each search as it is made, once the typing pauses: what a page keeps in its address. */
  onAsked?: (query: string) => void;
  /** Opens the card to be read, placed by its picture. */
  onRead: (card: Found) => void;
  /** The card being read, whose picture the opened card is placed by. */
  reading: number | undefined;
  /** Given what searches for something from elsewhere on the page, as the palette does: it is typed into the field, which gets the focus unless it is asked for `quietly`, as a finger asks, whose keyboard would come up over what was found. Every card is searched, whichever were being looked through: what is asked for from elsewhere is asked of the cards, and among the deck's own it would find only what the deck has. Unless that is what is asked (`held`), as a column of the deck's curve asks for the deck's cards it counts. */
  searches: React.RefObject<
    ((text: string, quietly?: boolean, held?: boolean) => void) | null
  >;
  /** The search's field and the gallery, for the page to send the focus to. */
  field: React.RefObject<HTMLInputElement | null>;
  list: React.RefObject<HTMLDivElement | null>;
  /** Shows the search and the cards found, where a narrow window has them behind the deck: the focus cannot go to what is not shown. */
  reveal?: () => void;
}

export const Finder = ({
  search,
  filtersAt,
  deck,
  asked: opening = "",
  onAsked,
  onRead,
  reading,
  searches,
  field,
  list,
  reveal
}: FinderProps): React.JSX.Element => {
  const {
    copies = NO_COPIES,
    board = "",
    other = "",
    boards = NO_BOARDS
  } = deck ?? {};
  const [text, setText] = useState(opening);
  // What was typed in the field before the page's script took over, which the server drew the field for: React leaves it in the field and says nothing of it, and the next time the field is drawn it would be emptied. Taken as typed, once, before anything is drawn again.
  useLayoutEffect(() => {
    const early = field.current?.value ?? "";
    if (early !== "") {
      setText(early);
    }
  }, [field]);
  // The filters are the deck's, kept by the browser: a deck is built in its colours from one sitting to the next. The searches a card was found by are kept for every deck.
  const [filters, keepFilters] = useKept(filtersAt, readFilters);
  // The format the search is kept to: the deck's own, or with no deck the one chosen among the filters.
  const format = deck?.format ?? filters.format;
  const [recent, keepRecent] = useKept(RECENT_KEY, readRecent);
  // As their pictures, or as a list: how a person likes to look, whichever deck it is for.
  const [shownAs, keepShown] = useKept(SHOWN_KEY, readShown);
  // Whether the filters are shown where there is no room to always show them.
  const [open, setOpen] = useState(false);
  // Searched once the typing pauses: each search is a few milliseconds, and a gallery redrawn for every letter is what would be seen.
  const query = useSettled(text, 120).trim();
  useEffect(() => {
    onAsked?.(query);
  }, [onAsked, query]);
  // The search the deck's format was set aside for, as it was typed: the format is the deck's and no filter to clear, and a search it leaves nothing of (a card the format has banned, looked up to be read) would otherwise have no way on but to say the deck is for no format. It is back with the next search typed.
  const [beyond, setBeyond] = useState<string>();
  const apart = format !== "" && beyond === query;
  const within = useMemo(
    () => withinOf({ ...filters, format: apart ? "" : format }),
    [filters, format, apart]
  );
  // The deck's format is not among the filters counted, since clearing them leaves it.
  const narrowed = narrowing(deck ? { ...filters, format: "" } : filters);
  // Among the deck's cards, the names the search is kept to: the deck's, and those it had since its cards were first shown, so that a card whose last copy is taken away stays where the keys are on it, to be added again, and is not gone from under them.
  const [since, setSince] = useState(NO_NAMES);
  // Whether the deck's own cards are looked through because a search from elsewhere asked for them, as a column of the deck's curve does, and not because the person chose it: that is a look at the column, and emptying its search is the way back from it. It is of the page as it is open, and not one of the deck's filters: those the browser keeps and every tab shares, and a look kept would still be on at the next visit, with no column's search in the field to empty.
  const [looking, setLooking] = useState(false);
  // Its search emptied, the look is over.
  if (looking && text.trim() === "") {
    setLooking(false);
  }
  const deckOnly = deck !== undefined && (filters.held || looking);
  const names = useMemo(
    () =>
      deckOnly
        ? [
            ...new Set([
              ...since,
              // Every board's where the person chose the deck's cards, and the main deck's where a column is looked at.
              ...(filters.held ? copies.keys() : lookedAt(copies))
            ])
          ].toSorted()
        : NO_NAMES,
    [deckOnly, filters.held, since, copies]
  );
  // More of them as cards are added, and none once every card is searched again.
  if (names.length !== since.length) {
    setSince(names);
  }
  // One name to a line: the same names are the same search, however often the deck that has them is drawn again.
  const among = deckOnly ? names.join("\n") : undefined;
  const results = useCardSearch(
    search?.parts ?? null,
    query,
    within,
    filters.sort,
    among,
    // Said only where it is turned round: an order left as it runs of itself is the search's own to run.
    filters.reversed ? descends(filters) : undefined
  );
  const { cards, more } = results;
  // The search to make in place of the one typed, where there is one: the one the cards are already of, or the one that may have been meant.
  const better = results.respelt ?? results.meant;
  // The order the cards are in and the way it runs, which are the ones typed into the search where it types them: of the answer to what is in the field now, whose spaces at its ends are not searched for.
  const answered = results.of === text.trim() && !results.waiting;
  const sortShown = (answered ? results.sort : undefined) ?? filters.sort;
  const falls =
    (answered ? results.descending : undefined) ??
    descends({ ...filters, sort: sortShown });
  const titles = useMemo(
    () => new Map(boards.map(({ key, title }) => [key, title])),
    [boards]
  );

  // The search whose cards the keys asked to go to while the cards shown were still those of the search before. Kept as what was in the field then, and not as that they were asked for: the field is changed by more than typing (Escape empties it, a search made before is put in it), and the cards of what it holds next were asked for by nobody.
  const going = useRef<string>(undefined);
  const typed = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setText(event.target.value);
  }, []);
  // One listener for every filter that is chosen from a list, each named for what it sets.
  const picked = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const { name, value } = event.target;
      const sort = SORTS.find(({ key }) => key === value)?.key;
      if (name === "sort" && sort !== undefined) {
        // As that order runs of itself, whichever way the last one was turned: "Power" turned round because "Mana value" was would begin with the weakest.
        keepFilters({ ...filters, sort, reversed: false });
        // An order typed into the search is the order whatever is chosen here: it is taken out, so that what was chosen is the order.
        setText(unordered);
      } else if (name === "shown") {
        keepShown(value === "list" ? "list" : "pictures");
      } else if (name === "format") {
        if (deck) {
          deck.onFormat(value);
        } else {
          keepFilters({ ...filters, format: value });
        }
      } else if (name === "type" || name === "game") {
        keepFilters({ ...filters, [name]: value });
      } else if (name === "among") {
        // The person's own choice from here on, whatever led to it.
        setLooking(false);
        keepFilters({ ...filters, held: value === "deck" });
      }
    },
    [filters, keepFilters, keepShown, deck]
  );
  // The order the cards are in, turned round. What the search types of its order is taken out as it is when an order is chosen, and the order it typed is kept as the one chosen: turning round is not choosing another.
  const turned = useCallback(() => {
    keepFilters({
      ...filters,
      sort: sortShown,
      reversed: turnedTo(sortShown, !falls)
    });
    setText(unordered);
  }, [filters, keepFilters, sortShown, falls]);
  // To the filters from anywhere, shown first where a narrow window has them put away.
  useHotkey(appHotkeys["go.filters"], () => {
    // Drawn before the focus is sent, which cannot go to what is not there yet.
    flushSync(() => {
      reveal?.();
      setOpen(true);
    });
    document
      .getElementById("search-filters")
      ?.querySelector<HTMLElement>("button:enabled, select:enabled")
      ?.focus();
  });
  useHotkey(appHotkeys["cards.shown"], () => {
    // Shown first, where a narrow window has the deck in their place: a change to what is not in sight is one nobody saw made.
    reveal?.();
    keepShown(shownAs === "list" ? "pictures" : "list");
  });
  // Whether the keys were on a card when the cards shown were changed for others.
  const onCard = useRef(false);
  useHotkey(
    appHotkeys["cards.held"],
    () => {
      onCard.current = list.current?.contains(document.activeElement) ?? false;
      reveal?.();
      // The other of what is shown, which a look is part of, and the person's own choice from here on.
      setLooking(false);
      keepFilters({ ...filters, held: !deckOnly });
    },
    // There are a deck's cards to show only where there is a deck.
    { enabled: deck !== undefined }
  );
  // Once the other cards are shown, the keys are on a card still: the one they were on where it is among them, and the first of them where it is not, since a card no longer drawn leaves the keys on nothing. On nothing is where they are put from: the answer comes a moment after the key, and whoever has gone to the search's field or to the deck in that moment keeps the keys there, where taken to a card they would make the next letter typed one of a card's own keys.
  useEffect(() => {
    if (onCard.current && results.among === deckOnly) {
      onCard.current = false;
      if (document.activeElement === document.body) {
        (stopOf(list.current) ?? field.current)?.focus();
      }
    }
  }, [results, deckOnly, list, field]);
  const coloured = useCallback(
    (event: PressEvent) => {
      keepFilters({
        ...filters,
        colours: toggled(filters.colours, dataOf(event, "colour") ?? "")
      });
    },
    [filters, keepFilters]
  );
  // Whether the search found nothing, which is when what clears the filters is the way on from it.
  const nothing = results.status === "found" && results.total === 0;
  // The order is not a filter: it is kept when the filters are cleared.
  const cleared = useCallback(
    (event: PressEvent) => {
      // A search that found nothing is made again past the deck's format too, which may be all that kept its cards out.
      if (nothing) {
        setBeyond(query);
      }
      // Which cards are searched is not one of the filters, and is left as it is, as the order is.
      keepFilters({
        ...NO_FILTERS,
        held: filters.held,
        sort: filters.sort,
        reversed: filters.reversed
      });
      // The button is gone once there is nothing to clear, and the focus the keys had on it would be nowhere: it goes to the field. A pointer's press is left alone, which on a phone would bring the keyboard up over the cards.
      if (byKeys(event)) {
        field.current?.focus();
      }
    },
    [
      filters.held,
      filters.sort,
      filters.reversed,
      keepFilters,
      field,
      nothing,
      query
    ]
  );
  // Every card again, from a search the deck's own cards had nothing for.
  const widened = useCallback(
    (event: PressEvent) => {
      setLooking(false);
      if (filters.held) {
        keepFilters({ ...filters, held: false });
      }
      if (byKeys(event)) {
        field.current?.focus();
      }
    },
    [filters, keepFilters, field]
  );
  const { anew } = results;
  const retried = useCallback(
    (event: PressEvent) => {
      anew();
      // Gone once it is pressed, as what clears the filters is.
      if (byKeys(event)) {
        field.current?.focus();
      }
    },
    [anew, field]
  );
  const shown = useCallback(() => {
    setOpen((before) => !before);
  }, []);
  // A search made before is made again, and a term pressed in the help is added to what is typed; either way the field has the focus, to go on typing or down to the cards.
  const again = useCallback(
    (event: PressEvent) => {
      setText(dataOf(event, "search") ?? "");
      field.current?.focus();
    },
    [field]
  );
  const forgotten = useCallback(() => {
    keepRecent([]);
    field.current?.focus();
  }, [keepRecent, field]);
  const termed = useCallback(
    (term: string) => {
      setText((before) => [before.trim(), term].filter(Boolean).join(" "));
      field.current?.focus();
    },
    [field]
  );
  useImperativeHandle(
    searches,
    () =>
      (asked: string, quietly = false, held = false): void => {
        setText(asked);
        // A look, where every card was being looked through, and still one where a column is pressed after another. Where the deck's own cards were, by the person's choice, they still are, and it is no look.
        setLooking(held && !filters.held);
        // Among every card, as a search from elsewhere is of every card, unless it is one of the deck's own, as a column of its curve is.
        if (filters.held && !held) {
          keepFilters({ ...filters, held: false });
        }
        if (!quietly) {
          field.current?.focus();
        }
      },
    [field, filters, keepFilters]
  );
  // How the term being typed could be finished, once the search of exactly what is in the field has answered: an answer to what was there a letter ago would finish it without that letter.
  const offers = results.of === text ? results.offers : NO_OFFERS;
  const finish = useCallback(
    (whole: string) => {
      // With a space after it, so that the next term can be typed at once.
      setText(`${whole} `);
      field.current?.focus();
    },
    [field]
  );
  const offered = useCallback(
    (event: PressEvent) => {
      finish(dataOf(event, "search") ?? "");
    },
    [finish]
  );
  // The right arrow at the end of what is typed, where it has nowhere to go, takes the first.
  const [first] = offers;
  const keyed = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      const { selectionStart, selectionEnd, value } = event.currentTarget;
      if (
        first !== undefined &&
        // An arrow that is choosing a letter is the keyboard's own.
        !event.nativeEvent.isComposing &&
        event.key === "ArrowRight" &&
        !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) &&
        selectionStart === value.length &&
        selectionEnd === value.length
      ) {
        event.preventDefault();
        finish(first.text);
      }
      // Escape empties the field, which one engine does to a search field by itself and the others do not. Not while a letter is being composed, where it is the keyboard's own, and not from an empty field, where it is left to whatever else it shuts.
      if (
        event.key === "Escape" &&
        !event.nativeEvent.isComposing &&
        value !== ""
      ) {
        event.preventDefault();
        setText("");
      }
    },
    [first, finish]
  );
  const emptied = useCallback(() => {
    setText("");
    field.current?.focus();
  }, [field]);
  // The cards no deck holds are asked for as a person could have typed it.
  const extras = useCallback(() => {
    termed("include:extras");
  }, [termed]);
  // A search is worth keeping once it found a card that was added.
  const noted = useCallback(() => {
    // As the search that found it: one spelt again is kept as it was spelt to find the card.
    const next = remembered(
      recent,
      results.of === query ? (results.respelt ?? query) : query
    );
    if (next.join("\n") !== recent.join("\n")) {
      keepRecent(next);
    }
  }, [recent, query, results.of, results.respelt, keepRecent]);
  // The formats the cards know, or before they are had, and where there are none to search, the ones whose rules are known here: what a deck is for is the deck's to say whether or not its cards can be searched. And the deck's own where it is none of them (another app's, a cube), so that what the deck says shows as chosen.
  const formats = useMemo(() => {
    const known =
      results.formats.length > 0
        ? results.formats
        : RULED.map(({ key }) => key);
    return format === "" || known.includes(format) ? known : [format, ...known];
  }, [format, results.formats]);

  // That the cards shown are of the search before is said of the list, to whoever has the page read to them. React Aria's list takes no such word of its own.
  useEffect(() => {
    list.current?.setAttribute("aria-busy", String(results.waiting));
  }, [list, results.waiting]);
  // A new search starts at its top.
  useEffect(() => {
    list.current?.scrollTo({ top: 0 });
  }, [query, within, deckOnly, filters.sort, list]);

  const byRow = useMemo(
    () => new Map(cards.map((card) => [String(card.row), card])),
    [cards]
  );
  /** The card whose picture has the focus, or the one an event came from. */
  const cardAt = useCallback(
    (from: Element | null): Found | undefined =>
      byRow.get(from?.closest<HTMLElement>("[data-row]")?.dataset["row"] ?? ""),
    [byRow]
  );
  // A press on a card, or Enter on it, adds it: the card is a row of React Aria's list, which says that a row was pressed and not what was held with the press. Whether Shift was, for a pointer's press, is kept from the press's start to its end; Shift with Enter is a shortcut of its own (`card.add.other`).
  const shifted = useRef(false);
  const shift = useCallback((event: React.PointerEvent) => {
    shifted.current = event.shiftKey;
  }, []);
  const unshift = useCallback(() => {
    shifted.current = false;
  }, []);
  const added = useCallback(
    (row: Key) => {
      const card = byRow.get(String(row));
      if (card !== undefined) {
        // With no deck to add it to, a card pressed is opened to be read: the search found what was looked for either way.
        if (deck) {
          deck.onAdd(card, shifted.current ? other : board);
        } else {
          onRead(card);
        }
        noted();
      }
      shifted.current = false;
    },
    [byRow, deck, onRead, board, other, noted]
  );
  // One listener for the two small buttons of every card, which take one away and open it.
  const tooled = useCallback(
    (event: PressEvent) => {
      const card = cardAt(event.target);
      if (card === undefined) {
        return;
      }
      if (event.target.matches('[data-act="less"]')) {
        deck?.onRemove(card, board);
      } else {
        onRead(card);
      }
    },
    [cardAt, deck, onRead, board]
  );

  // A list has no pictures, so the card of the row a mouse rests on, or the arrows came to, is shown beside it: its picture, which is all a card says. Which row that is, for each of the two; the mouse's is the one shown when both have one.
  const [rested, setRested] = useState<number>();
  const [reached, setReached] = useState<number>();
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const over = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    clearTimeout(resting.current);
    const row = event.pointerType === "mouse" ? rowOf(event.target) : undefined;
    if (row === undefined) {
      setRested(undefined);
    } else {
      resting.current = setTimeout(() => {
        setRested(row);
      }, RESTS);
    }
  }, []);
  const left = useCallback(() => {
    clearTimeout(resting.current);
    setRested(undefined);
    // A press let go of outside the list is no press of a card.
    shifted.current = false;
  }, []);
  const unreached = useCallback(() => {
    setReached(undefined);
  }, []);
  useEffect(
    () => (): void => {
      clearTimeout(resting.current);
    },
    []
  );
  const peeked =
    shownAs === "list" && reading === undefined
      ? (rested ?? reached)
      : undefined;
  const peek = cards.find(({ row }) => row === peeked);

  // While a card is open to be read, the one the focus comes to is the one shown: reading through what a search found is then one arrow a card.
  const followed = useCallback(
    (event: React.FocusEvent) => {
      const card = cardAt(event.currentTarget);
      if (reading !== undefined && card && card.row !== reading) {
        onRead(card);
      }
      // Only the focus the keys moved: a card pressed by a mouse has it too, and the mouse has gone on.
      setReached(
        event.currentTarget.matches(":focus-visible") ? card?.row : undefined
      );
    },
    [cardAt, onRead, reading]
  );

  // Past the gallery's top is the search's field. The arrows are the list's own (React Aria's), which stop at its first line of cards: from a card of that line, up goes on to the field. Heard and not kept from the list, whose key it is.
  const above = useCallback(() => {
    const at = document.activeElement?.closest("[data-row]");
    const top = list.current?.querySelector("[data-row]");
    if (
      at &&
      top &&
      at.getBoundingClientRect().top === top.getBoundingClientRect().top
    ) {
      field.current?.focus();
    }
  }, [list, field]);
  useHotkeys([{ hotkey: "ArrowUp", callback: above }], {
    target: list,
    preventDefault: false,
    stopPropagation: false
  });
  const focused = useCallback(
    (): Found | undefined => cardAt(document.activeElement),
    [cardAt]
  );
  useHotkeys(
    [
      // What changes a deck, where there is one.
      ...(deck
        ? [
            {
              hotkey: appHotkeys["card.add"],
              callback: (): void => {
                const card = focused();
                if (card) {
                  deck.onAdd(card, board);
                  noted();
                }
              }
            },
            {
              hotkey: appHotkeys["card.add.other"],
              callback: (): void => {
                const card = focused();
                if (card) {
                  deck.onAdd(card, other);
                  noted();
                }
              }
            },
            {
              hotkey: appHotkeys["card.remove"],
              callback: (): void => {
                const card = focused();
                if (card) {
                  deck.onRemove(card, board);
                }
              }
            },
            {
              hotkey: appHotkeys["card.count"],
              callback: (event: KeyboardEvent): void => {
                const card = focused();
                if (card) {
                  deck.onCount(card, board, copiesAsked(event));
                  noted();
                }
              }
            }
          ]
        : []),
      {
        hotkey: appHotkeys["card.inspect"],
        callback: (): void => {
          const card = focused();
          if (card) {
            onRead(card);
          }
        }
      }
    ],
    // Heard before the list hears them: React Aria takes Enter with any key held for a press of the card, which is what Enter alone is, and lets nobody after it hear the key. A shortcut that has Enter in it, as the one that adds to the other board has, was then a press and never the shortcut.
    { target: list, capture: true }
  );
  // From the field, down or Enter goes to the cards found: type, Enter, Enter adds the first of them. Of what was typed, that is: keys faster than the answer, which a search that first has a part to fetch can be by seconds, wait for it, where they would have gone to the first card of the search before and added that.
  const toCards = useCallback(() => {
    if (results.status === "failed") {
      // A search that could not be had is asked again by the key that asks for its cards: the press that says so is a dozen stops of the Tab key from here. And the key still asks for the cards, which it goes to when they come: the search in the field may be one typed since the failure, which is said until its own answer comes.
      anew();
      going.current = text.trim();
    } else if (answered) {
      stopOf(list.current)?.focus();
    } else {
      going.current = text.trim();
    }
  }, [list, answered, results.status, anew, text]);
  useEffect(() => {
    if (going.current === undefined) {
      return;
    }
    if (going.current !== text.trim() || results.status === "failed") {
      // Asked of a search since replaced, or of one that could not be had: a press that tries that one again later is not the key that asked for its cards.
      going.current = undefined;
    } else if (answered) {
      going.current = undefined;
      // Only from the field, where the key was pressed: someone who has gone on to something else while the search was slow is left where they are, where the next key they pressed would be a card's.
      if (document.activeElement === field.current) {
        stopOf(list.current)?.focus();
      }
    }
  }, [answered, list, field, text, results.status]);
  useHotkeys(
    [
      { hotkey: "ArrowDown", callback: toCards },
      { hotkey: "Enter", callback: toCards }
    ],
    { target: field, ignoreInputs: false }
  );

  const count = new Intl.NumberFormat("en");
  const heldCopies =
    results.among && results.cards.length === results.total
      ? copiesSaid(
          results.cards.map(({ name }) => name),
          copies,
          !filters.held
        )
      : undefined;
  return (
    <>
      <search className={styles.search}>
        <div className={styles.ask}>
          <div className={styles.box}>
            <input
              ref={field}
              type="search"
              className={styles.field}
              aria-label="Search the cards"
              aria-describedby="search-said"
              placeholder="Search the cards: a name, t:elf, o:draw, mv<=2, pow>=4…"
              autoComplete="off"
              spellCheck={false}
              disabled={search === null}
              value={text}
              onChange={typed}
              onKeyDown={keyed}
            />
            {/* The field's own, in every browser: one draws none of its own, and the others draw theirs too small for a finger. It is not a stop for the Tab key, as theirs is not: the keys have Escape. */}
            {text === "" ? null : (
              <Button
                className={`${styles.empty} tip end`}
                excludeFromTabOrder
                aria-label="Clear the search"
                data-tip="Clear the search"
                onPress={emptied}
              >
                <X aria-hidden />
              </Button>
            )}
          </div>
          {/* Said to whoever has the page read to them, from an element that is always here: one that arrived with its words in it would not be read. */}
          <output className={styles.heard}>
            {first === undefined
              ? ""
              : `Right arrow finishes it as ${first.term}: ${first.says}`}
          </output>
          {/* Over what is under the field, and only while the field has the focus: it is of what is being typed. A press on one must not take the focus from the field, which would hide them before the press was done. */}
          {offers.length > 0 ? (
            <fieldset
              className={styles.offers}
              aria-label="Ways to finish the search"
            >
              {offers.map(({ text: whole, term, says }, at) => (
                <Button
                  key={term}
                  excludeFromTabOrder
                  data-search={whole}
                  // The first says what it makes in words beside it. The others say it to a pointer that rests on them, and in their name to whoever has the page read to them.
                  {...(at === 0
                    ? {}
                    : {
                        className: "tip",
                        "data-tip": says,
                        "aria-label": `${term}: ${says}`
                      })}
                  preventFocusOnPress
                  onPress={offered}
                >
                  {at === 0 ? <kbd aria-label="Right arrow">→</kbd> : null}
                  <code>{term}</code>
                  {at === 0 ? <span>{says}</span> : null}
                </Button>
              ))}
            </fieldset>
          ) : null}
          <Button
            className={styles.more ?? ""}
            aria-expanded={open}
            aria-controls="search-filters"
            onPress={shown}
          >
            <SlidersHorizontal aria-hidden />
            Filters
            {narrowed > 0 ? <b>{narrowed}</b> : null}
          </Button>
          <button
            // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
            tabIndex={0}
            type="button"
            className={styles.help}
            popoverTarget="search-how"
            aria-label="How to search"
            title="How to search"
          >
            <CircleHelp aria-hidden />
          </button>
        </div>
        <div
          id="search-filters"
          className={styles.filters}
          data-open={open ? "" : undefined}
        >
          <fieldset
            aria-label={
              deck ? "Colours the deck may play" : "Colours a deck may play"
            }
            className={styles.colours}
          >
            {COLOURS.map((colour) => (
              <Button
                key={colour}
                className={`${styles.colour} tip`}
                data-colour={colour}
                aria-pressed={filters.colours.includes(colour)}
                aria-label={COLOUR_NAMES[colour]}
                data-tip={COLOUR_NAMES[colour]}
                isDisabled={search === null}
                onPress={coloured}
              >
                <Mana symbol={`{${colour}}`} cost />
              </Button>
            ))}
          </fieldset>
          <select
            name="type"
            className={styles.pick}
            aria-label="Card type"
            disabled={search === null}
            value={filters.type}
            onChange={picked}
          >
            <option value="">Any type</option>
            {TYPES.map((one) => (
              <option key={one} value={one}>
                {one}
              </option>
            ))}
          </select>
          <select
            name="format"
            className={styles.pick}
            aria-label="Format"
            value={format}
            onChange={picked}
          >
            <option value="">Any format</option>
            {formats.map((one) => (
              <option key={one} value={one}>
                {formatName(one)}
              </option>
            ))}
          </select>
          <select
            name="game"
            className={styles.pick}
            aria-label="Game"
            disabled={search === null}
            value={filters.game}
            onChange={picked}
          >
            <option value="">Any game</option>
            {Object.entries(GAME_NAMES).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
          {/* The order and which way it runs are one thing chosen in two parts, and go to the next line together where the line is full. */}
          <span className={styles.order}>
            <select
              name="sort"
              className={styles.pick}
              aria-label="Order"
              disabled={search === null}
              value={sortShown}
              onChange={picked}
            >
              {SORTS.map(({ key, name }) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            {/* Which way that order runs, which its name does not say, and what turns it round. Said in words where there is room for them, and to whoever rests on it or hears it where there is not. */}
            <Button
              className={`${styles.way} tip`}
              aria-label="Reverse the order"
              aria-pressed={turnedTo(sortShown, falls)}
              aria-describedby="search-way"
              data-tip={wayOf(sortShown, falls)}
              isDisabled={search === null}
              onPress={turned}
            >
              {falls ? (
                <ArrowDownWideNarrow aria-hidden />
              ) : (
                <ArrowDownNarrowWide aria-hidden />
              )}
              <span id="search-way">{wayOf(sortShown, falls)}</span>
            </Button>
          </span>
        </div>
        <p className={styles.told}>
          <span className={styles.found}>
            <output id="search-said" className={styles.said}>
              {results.status === "none" ? (
                deck ? (
                  "There are no cards to search here just now. The deck can still be changed as text."
                ) : (
                  "There are no cards to search here just now."
                )
              ) : results.status === "failed" ? (
                "The cards could not be loaded."
              ) : results.status === "searching" ? (
                "Loading the cards…"
              ) : results.waiting ? (
                // In place of what was found, which is the answer to the search before this one.
                "Searching…"
              ) : (
                <>
                  <b>
                    {results.total === 0
                      ? "No cards"
                      : `${count.format(results.total)} ${results.total === 1 ? "card" : "cards"}`}
                  </b>
                  {/* Said before what was asked of them, and not as part of it: the deck's cards are what is searched, and not something a card is asked. */}
                  {/* And how many copies they are, where every one of them is here to be counted: what a column of the curve counted, which is why its eight spells are two cards. */}
                  {heldCopies === undefined ? "" : ` (${heldCopies})`}
                  {results.among ? " in the deck" : ""}
                  {results.said === "" ? "" : ` where ${results.said}`}
                  {results.problems.map((problem) => (
                    <span key={problem} className={styles.problem}>
                      {problem}
                    </span>
                  ))}
                  {/* What this search has no word for is most likely a word of Scryfall's, whose syntax this is as much of as a file of cards can answer: its own search may read the rest (a price, an artist, its tags), and this is the way there with the search as it was typed. Under what could not be read, which it is about, and said with it. */}
                  {results.foreign ? (
                    <a
                      className={styles.clear}
                      href={`https://scryfall.com/search?q=${encodeURIComponent(results.of)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Try it on Scryfall
                    </a>
                  ) : null}
                  {/* Said, and not done quietly: the cards are of another search than the one typed. */}
                  {results.respelt === undefined ? null : (
                    <span className={styles.respelt}>
                      Nothing is spelt that way: these are for{" "}
                      <q>{results.respelt}</q>.
                    </span>
                  )}
                  {/* Asked, and not done: cards were found for what was typed, which may be what was meant. */}
                  {results.meant === undefined ? null : (
                    <span className={styles.respelt}>
                      Did you mean <q>{results.meant}</q>?
                    </span>
                  )}
                </>
              )}
            </output>
            {/* The same search once more: the field has not changed, and so asks nothing again of itself. */}
            {results.status === "failed" ? (
              <Button className={styles.clear ?? ""} onPress={retried}>
                Try again
              </Button>
            ) : null}
            {/* Only of something typed: with nothing typed they are every plane and scheme there is, which nobody asked after. */}
            {results.status === "found" && results.apart > 0 && query !== "" ? (
              <Button className={styles.clear ?? ""} onPress={extras}>
                {`Show ${count.format(results.apart)} more that no deck holds (planes, schemes and the like)`}
              </Button>
            ) : null}
            {results.status === "found" && better !== undefined ? (
              <Button
                className={styles.clear ?? ""}
                data-search={better}
                onPress={again}
              >
                Search for that
              </Button>
            ) : null}
            {/* Beside the sentence that says what the filters are, and not among them: one more thing in their line is a second line of them on a laptop, taken from the cards. Where they found nothing, it says what pressing it is for. */}
            {narrowed > 0 || (nothing && format !== "" && !apart) ? (
              <Button className={styles.clear ?? ""} onPress={cleared}>
                {nothing
                  ? narrowed > 0
                    ? "Search without the filters"
                    : "Search every format"
                  : "Clear filters"}
              </Button>
            ) : null}
            {/* A search the deck has nothing for is as often one for a card to add to it. */}
            {results.among &&
            results.status === "found" &&
            results.total === 0 ? (
              <Button className={styles.clear ?? ""} onPress={widened}>
                Search every card
              </Button>
            ) : null}
          </span>
          {/* How the cards found are shown is of the cards and not of what is searched for: at the end of the line that says how many there are, where a narrow window has it without opening the filters. */}
          <span className={styles.views}>
            {/* Which cards are looked through is beside how they are shown, and not among the filters: the deck as its pictures is a way of looking at the deck, which a narrow window has here without opening them. */}
            {deck ? (
              <select
                name="among"
                className={`${styles.pick} ${styles.view}`}
                aria-label="Search among"
                disabled={search === null}
                value={deckOnly ? "deck" : ""}
                onChange={picked}
              >
                <option value="">Every card</option>
                <option value="deck">In the deck</option>
              </select>
            ) : null}
            <select
              name="shown"
              className={`${styles.pick} ${styles.view}`}
              aria-label="Show as"
              value={shownAs}
              onChange={picked}
            >
              {SHOWN.map(({ key, name }) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </span>
        </p>
        {text === "" && recent.length > 0 ? (
          <div className={styles.recent}>
            <span id="search-recent">Searched before</span>
            <ul aria-labelledby="search-recent">
              {recent.map((one) => (
                <li key={one}>
                  <Button data-search={one} onPress={again}>
                    {one}
                  </Button>
                </li>
              ))}
            </ul>
            <Button className={styles.clear ?? ""} onPress={forgotten}>
              Forget
            </Button>
          </div>
        ) : null}
        <Syntax id="search-how" onPick={termed} />
      </search>
      {/* React Aria's grid of things: one stop for Tab, which comes back to the card the focus last had, and the arrows move between the cards by where they are. A letter is one of the page's shortcuts here, and not the start of a card's name to go to. */}
      <GridList
        ref={list}
        className={styles.gallery ?? ""}
        data-shown={shownAs}
        aria-label="Cards found"
        layout="grid"
        disallowTypeAhead
        data-stale={results.status === "failed" ? "" : undefined}
        onAction={added}
        onPointerDown={shift}
        onClick={unshift}
        onPointerOver={over}
        onPointerLeave={left}
      >
        {cards.map((card) => {
          const held = copies.get(card.name);
          const here = held?.get(board) ?? 0;
          const elsewhere = [...(held ?? [])]
            .filter(([key]) => key !== board)
            .reduce((total, [, copiesThere]) => total + copiesThere, 0);
          return (
            <GridListItem
              key={card.row}
              id={card.row}
              textValue={said(card, held, titles)}
              data-row={card.row}
              className={styles.card ?? ""}
              {...(reading === card.row
                ? { style: READ }
                : peek?.row === card.row
                  ? { style: PEEKED }
                  : {})}
              onFocus={followed}
              onBlur={unreached}
            >
              <span className={styles.tile}>
                <span className={styles.words} aria-hidden>
                  {/* In a list a name is one line, cut in the middle where the row is short of room. Over a picture that has not come, it is as many lines as it needs. */}
                  <b>
                    {shownAs === "list" ? <Ends of={card.name} /> : card.name}
                  </b>
                  <span>{card.type}</span>
                  <span>
                    <Drawn text={card.cost} />
                  </span>
                </span>
                {/* A list asks Scryfall for no pictures: the one of a card opened to be read is the app's own. */}
                {card.id === undefined || shownAs === "list" ? null : (
                  <img
                    src={pictureOf(card.id, "normal")}
                    srcSet={`${pictureOf(card.id, "small")} 146w, ${pictureOf(card.id, "normal")} 488w`}
                    sizes="(width < 40rem) 30vw, 11rem"
                    alt=""
                    width={488}
                    height={680}
                    loading="lazy"
                    decoding="async"
                    // Scryfall is not told which deck its picture is shown beside.
                    referrerPolicy="no-referrer"
                    onError={hide}
                  />
                )}
              </span>
              {here + elsewhere > 0 ? (
                <span className={styles.held} aria-hidden>
                  {here > 0 ? here : null}
                  {elsewhere > 0 ? <small>+{elsewhere}</small> : null}
                </span>
              ) : null}
              {/* Beside a deck, where a press on the card adds it: with none, the press itself opens the card. */}
              {deck ? (
                <span className={styles.tools}>
                  {here > 0 ? (
                    <Button
                      data-act="less"
                      excludeFromTabOrder
                      aria-label={`Take one ${card.name} away`}
                      onPress={tooled}
                    >
                      <Minus aria-hidden />
                    </Button>
                  ) : null}
                  <Button
                    data-act="read"
                    excludeFromTabOrder
                    aria-label={`Read ${card.name}`}
                    onPress={tooled}
                  >
                    <Info aria-hidden />
                  </Button>
                </span>
              ) : null}
            </GridListItem>
          );
        })}
        {/* More cards are asked for as the end of those shown comes near, by scrolling or by the arrow keys. */}
        {cards.length < results.total ? (
          <GridListLoadMoreItem
            className={styles.end ?? ""}
            onLoadMore={more}
            isLoading
          >
            More…
          </GridListLoadMoreItem>
        ) : null}
      </GridList>
      {/* Not read out: the row has said the card's name, cost and type, and the card is opened to be read by its own button and key. */}
      {peek?.id === undefined ? null : (
        <img
          key={peek.id}
          className={styles.peek}
          src={pictureOf(peek.id, "normal")}
          alt=""
          width={488}
          height={680}
          referrerPolicy="no-referrer"
          onError={hide}
        />
      )}
    </>
  );
};

/** Registered by the page for the whole editor: the keys that send the focus to the search or to the cards found, from wherever it is. */
export const useFinderKeys = (
  field: React.RefObject<HTMLInputElement | null>,
  list: React.RefObject<HTMLDivElement | null>,
  reveal?: () => void
): void => {
  // Shown first, and drawn, where a narrow window has them behind the deck: the focus cannot go to what is not shown.
  const shown = useCallback(() => {
    if (reveal) {
      flushSync(reveal);
    }
  }, [reveal]);
  useHotkey(appHotkeys["go.search"], () => {
    shown();
    field.current?.focus();
    field.current?.select();
  });
  useHotkey(appHotkeys["go.cards"], () => {
    shown();
    stopOf(list.current)?.focus();
  });
};
