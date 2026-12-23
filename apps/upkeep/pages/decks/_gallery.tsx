// The cards a search finds, as their pictures, beside the deck they are added to: the search's field and its filters, and under them a gallery that fills what room there is and scrolls by itself, so that the deck beside it stays where it is. The search is the card index's own (@mtgkit/scrykit/dataset), run in a worker of the page (src/search.worker.ts) over a file the page fetches once, so every letter typed is answered here, with nothing asked of the server.
// The pictures are Scryfall's, loaded from Scryfall's own image host by the id of the printing that stands for each card: a search shows hundreds that nobody adds, and the app's own copy of a picture (src/pictures.ts) is a write to R2 and bytes kept for good, which only a card on a deck's page is worth.
import type { Found, SearchPart } from "@mtgkit/scrykit/dataset";
import { Mana } from "@mtgkit/react";
import { useHotkey, useHotkeys } from "@tanstack/react-hotkeys";
import { Info, Minus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { appHotkeys } from "../../src/hotkeys.ts";
import { stopOf, useRoving, type Direction } from "../../src/keys/roving.ts";
import type { SearchAddresses } from "../../src/search.ts";
import type { Answered, Asked } from "../../src/search.worker.ts";
import { useSettled } from "./_arena";
import styles from "./workspace.module.css";

/** How many cards are asked for at a time: about three screens of them. */
const PAGE = 60;

/** What a search has found so far. */
export interface Results {
  /** No search file to search; still being fetched or searched; found; or it could not be had. */
  status: "none" | "searching" | "found" | "failed";
  total: number;
  cards: readonly Found[];
  /** What of the query could not be read, as sentences. */
  problems: readonly string[];
  /** Asks for the next cards of the same results, when there are more. */
  more: () => void;
}

/**
 * The cards `query` finds in the search file at `parts`, the first of them at once and more as they are asked for. A worker of the page's own does the fetching and the searching; one that cannot start, or a file that cannot be had, leaves the page with no search and says so.
 */
export const useCardSearch = (
  parts: Record<SearchPart, string> | null,
  query: string
): Results => {
  const [found, setFound] = useState<{
    total: number;
    cards: Found[];
    problems: string[];
  }>();
  const [failed, setFailed] = useState(false);
  // Not started yet, started, or not to be.
  const worker = useRef<Worker | null>(undefined);
  // The answers still wanted: the one to the query as it is now, and the one to the last call for more of it. Any other is to a query since replaced.
  const wanted = useRef({ last: 0, first: 0, more: 0, from: -1 });

  const ask = useCallback(
    (from: number): void => {
      if (parts === null || worker.current === null) {
        return;
      }
      if (worker.current === undefined) {
        try {
          const started = new Worker(
            new URL("../../src/search.worker.ts", import.meta.url),
            { type: "module" }
          );
          started.addEventListener(
            "message",
            ({ data }: MessageEvent<Answered>) => {
              const { first, more } = wanted.current;
              if ("failed" in data) {
                setFailed((before) => before || data.id === first);
                return;
              }
              if (data.id === first) {
                setFailed(false);
                setFound({
                  total: data.total,
                  cards: data.cards,
                  problems: data.problems
                });
              } else if (data.id === more) {
                setFound((before) =>
                  before?.cards.length === data.from
                    ? { ...before, cards: [...before.cards, ...data.cards] }
                    : before
                );
              }
            }
          );
          started.addEventListener("error", () => {
            started.terminate();
            worker.current = null;
            setFailed(true);
          });
          worker.current = started;
        } catch {
          worker.current = null;
          setFailed(true);
          return;
        }
      }
      wanted.current.last += 1;
      const id = wanted.current.last;
      if (from === 0) {
        wanted.current = { ...wanted.current, first: id, more: 0, from: -1 };
      } else {
        wanted.current = { ...wanted.current, more: id, from };
      }
      const asking: Asked = { id, parts, query, from, count: PAGE };
      worker.current.postMessage(asking);
    },
    [parts, query]
  );
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- it sets state only when the worker cannot start, which happens once.
    ask(0);
  }, [ask]);
  // The worker goes with the page.
  useEffect(
    () => (): void => {
      worker.current?.terminate();
      worker.current = undefined;
    },
    []
  );
  const more = useCallback(() => {
    // Once for each place the results end at, however often the end comes into view.
    if (
      found !== undefined &&
      found.cards.length < found.total &&
      wanted.current.from !== found.cards.length
    ) {
      ask(found.cards.length);
    }
  }, [found, ask]);

  return useMemo<Results>(() => {
    const status =
      parts === null
        ? "none"
        : failed
          ? "failed"
          : found === undefined
            ? "searching"
            : "found";
    return {
      status,
      total: found?.total ?? 0,
      cards: found?.cards ?? [],
      problems: found?.problems ?? [],
      more
    };
  }, [parts, failed, found, more]);
};

/** A printing's picture on Scryfall's image host, which is named by the printing's id alone. */
const pictureOf = (id: string, size: "small" | "normal"): string =>
  `https://cards.scryfall.io/${size}/front/${id.charAt(0)}/${id.charAt(1)}/${id}.jpg`;

/** A picture that did not arrive leaves the card's name, cost and type, which are under it, to be read. */
const hide = (event: React.SyntheticEvent<HTMLImageElement>): void => {
  event.currentTarget.hidden = true;
};

/** A card being read is what the opened card is placed by. */
const READ = { anchorName: "--reading" };

const COLOURS = ["W", "U", "B", "R", "G", "C"] as const;
const COLOUR_NAMES: Record<(typeof COLOURS)[number], string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
  C: "Colourless"
};
const TYPES = [
  "Creature",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Planeswalker",
  "Battle",
  "Land"
];

/** The query a search is sent: what was typed, and what the filters add to it, in the syntax a person could have typed. The colours are those a deck is being built in, so a card is found when all its colours are among them: a deck of two colours plays the cards of each, of both, and of neither. */
const queryOf = (
  text: string,
  colours: ReadonlySet<string>,
  type: string
): string =>
  [
    text.trim(),
    colours.size === 0
      ? ""
      : `id<=${[...colours].join("").toLowerCase() || "c"}`,
    type === "" ? "" : `t:${type.toLowerCase()}`
  ]
    .filter((part) => part !== "")
    .join(" ");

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

export interface FinderProps {
  search: SearchAddresses | null;
  /** How many copies the deck has of each card, by its name, on each board. */
  copies: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** The board cards are added to, and the one a card goes to instead when Shift is held. */
  board: string;
  other: string;
  boards: ReadonlyArray<{ key: string; title: string }>;
  onAdd: (card: Found, board: string) => void;
  onRemove: (card: Found, board: string) => void;
  /** Opens the card to be read, placed by its picture. */
  onRead: (card: Found) => void;
  /** The card being read, whose picture the opened card is placed by. */
  reading: number | undefined;
  /** The search's field and the gallery, for the page to send the focus to. */
  field: React.RefObject<HTMLInputElement | null>;
  list: React.RefObject<HTMLUListElement | null>;
}

export const Finder = ({
  search,
  copies,
  board,
  other,
  boards,
  onAdd,
  onRemove,
  onRead,
  reading,
  field,
  list
}: FinderProps): React.JSX.Element => {
  const [text, setText] = useState("");
  const [colours, setColours] = useState<ReadonlySet<string>>(() => new Set());
  const [type, setType] = useState("");
  // Searched once the typing pauses: each search is a few milliseconds, and a gallery redrawn for every letter is what would be seen.
  const settled = useSettled(text, 120);
  const query = useMemo(
    () => queryOf(settled, colours, type),
    [settled, colours, type]
  );
  const results = useCardSearch(search?.parts ?? null, query);
  const { cards, more } = results;
  const titles = useMemo(
    () => new Map(boards.map(({ key, title }) => [key, title])),
    [boards]
  );

  const typed = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setText(event.target.value);
  }, []);
  const picked = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
    setType(event.target.value);
  }, []);
  const toggled = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    const colour = event.currentTarget.dataset["colour"] ?? "";
    setColours((before) => {
      const next = new Set(before);
      // Colourless is no colour: it is asked for alone, or not at all.
      if (colour === "C" || before.has("C")) {
        next.clear();
      }
      if (!before.has(colour)) {
        next.add(colour);
      }
      return next;
    });
  }, []);

  // More cards are asked for as the end of those shown comes near, by scrolling or by the arrow keys.
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const mark = end.current;
    if (!mark) {
      return undefined;
    }
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          more();
        }
      },
      { root: list.current, rootMargin: "600px" }
    );
    seen.observe(mark);
    return (): void => {
      seen.disconnect();
    };
  }, [more, list, cards.length]);
  // A new search starts at its top.
  useEffect(() => {
    list.current?.scrollTo({ top: 0 });
  }, [query, list]);

  const byRow = useMemo(
    () => new Map(cards.map((card) => [String(card.row), card])),
    [cards]
  );
  /** The card whose picture has the focus, or the one an event came from. */
  const cardAt = useCallback(
    (from: Element | null): Found | undefined =>
      byRow.get(from?.closest("li")?.dataset["row"] ?? ""),
    [byRow]
  );
  // One listener for every button of every picture: a press on the picture adds the card, and its two small buttons take one away and open it.
  const pressed = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      const card = cardAt(event.currentTarget);
      const { act } = event.currentTarget.dataset;
      if (card === undefined) {
        return;
      }
      if (act === "less") {
        onRemove(card, board);
      } else if (act === "read") {
        onRead(card);
      } else {
        onAdd(card, event.shiftKey ? other : board);
      }
    },
    [cardAt, onAdd, onRemove, onRead, board, other]
  );

  // While a card is open to be read, the one the focus comes to is the one shown: reading through what a search found is then one arrow a card.
  const followed = useCallback(
    (event: React.FocusEvent<HTMLButtonElement>) => {
      const card = cardAt(event.currentTarget);
      if (reading !== undefined && card && card.row !== reading) {
        onRead(card);
      }
    },
    [cardAt, onRead, reading]
  );

  // Past the gallery's top is the search's field, and past its end are more cards.
  const edge = useCallback(
    (direction: Direction) => {
      if (direction === "up") {
        field.current?.focus();
      } else if (direction === "down") {
        more();
      }
    },
    [field, more]
  );
  useRoving(list, edge);
  const focused = useCallback(
    (): Found | undefined => cardAt(document.activeElement),
    [cardAt]
  );
  useHotkeys(
    [
      {
        hotkey: appHotkeys["card.add"],
        callback: (): void => {
          const card = focused();
          if (card) {
            onAdd(card, board);
          }
        }
      },
      {
        hotkey: appHotkeys["card.add.other"],
        callback: (): void => {
          const card = focused();
          if (card) {
            onAdd(card, other);
          }
        }
      },
      {
        hotkey: appHotkeys["card.remove"],
        callback: (): void => {
          const card = focused();
          if (card) {
            onRemove(card, board);
          }
        }
      },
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
    { target: list }
  );
  // From the field, down or Enter goes to the cards found: type, Enter, Enter adds the first of them.
  const toCards = useCallback(() => {
    stopOf(list.current)?.focus();
  }, [list]);
  useHotkeys(
    [
      { hotkey: "ArrowDown", callback: toCards },
      { hotkey: "Enter", callback: toCards }
    ],
    { target: field, ignoreInputs: false }
  );

  const count = new Intl.NumberFormat("en");
  return (
    <>
      <search className={styles.search}>
        <input
          ref={field}
          type="search"
          className={styles.field}
          aria-label="Search the cards"
          aria-describedby="search-said"
          placeholder="Search the cards: a name, t:elf, o:draw, mv<=2, f:modern…"
          autoComplete="off"
          spellCheck={false}
          disabled={search === null}
          value={text}
          onChange={typed}
        />
        <div className={styles.filters}>
          <fieldset
            aria-label="Colours the deck may play"
            className={styles.colours}
          >
            {COLOURS.map((colour) => (
              <button
                key={colour}
                type="button"
                className={styles.colour}
                data-colour={colour}
                aria-pressed={colours.has(colour)}
                aria-label={COLOUR_NAMES[colour]}
                title={COLOUR_NAMES[colour]}
                disabled={search === null}
                onClick={toggled}
              >
                <Mana symbol={`{${colour}}`} cost />
              </button>
            ))}
          </fieldset>
          <select
            className={styles.type}
            aria-label="Card type"
            disabled={search === null}
            value={type}
            onChange={picked}
          >
            <option value="">Any type</option>
            {TYPES.map((one) => (
              <option key={one} value={one}>
                {one}
              </option>
            ))}
          </select>
        </div>
        <output id="search-said" className={styles.said}>
          {results.status === "none"
            ? "There are no cards to search here just now. The deck can still be changed as text."
            : results.status === "failed"
              ? "The cards could not be loaded. Search again to try once more."
              : results.status === "searching"
                ? "Loading the cards…"
                : [
                    `${count.format(results.total)} ${results.total === 1 ? "card" : "cards"}`,
                    ...results.problems
                  ].join(". ")}
        </output>
      </search>
      {/* A list, and not a grid of cells: each card is one thing to press, and the arrows move between them by where they are. */}
      <ul ref={list} className={styles.gallery} aria-label="Cards found">
        {cards.map((card) => {
          const held = copies.get(card.name);
          const here = held?.get(board) ?? 0;
          const elsewhere = [...(held ?? [])]
            .filter(([key]) => key !== board)
            .reduce((total, [, copiesThere]) => total + copiesThere, 0);
          return (
            <li
              key={card.row}
              data-row={card.row}
              className={styles.card}
              style={reading === card.row ? READ : undefined}
            >
              <button
                type="button"
                className={styles.tile}
                data-nav=""
                data-act="add"
                tabIndex={-1}
                aria-label={said(card, held, titles)}
                onClick={pressed}
                onFocus={followed}
              >
                <span className={styles.words} aria-hidden>
                  <b>{card.name}</b>
                  <span>{card.cost}</span>
                  <span>{card.type}</span>
                </span>
                {card.id === undefined ? null : (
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
              </button>
              {here + elsewhere > 0 ? (
                <span className={styles.held} aria-hidden>
                  {here > 0 ? here : null}
                  {elsewhere > 0 ? <small>+{elsewhere}</small> : null}
                </span>
              ) : null}
              <span className={styles.tools}>
                {here > 0 ? (
                  <button
                    type="button"
                    data-act="less"
                    tabIndex={-1}
                    aria-label={`Take one ${card.name} away`}
                    onClick={pressed}
                  >
                    <Minus aria-hidden />
                  </button>
                ) : null}
                <button
                  type="button"
                  data-act="read"
                  tabIndex={-1}
                  aria-label={`Read ${card.name}`}
                  onClick={pressed}
                >
                  <Info aria-hidden />
                </button>
              </span>
            </li>
          );
        })}
        {cards.length < results.total ? (
          <li ref={end} className={styles.end} aria-hidden>
            More…
          </li>
        ) : null}
      </ul>
    </>
  );
};

/** Registered by the page for the whole editor: the keys that send the focus to the search or to the cards found, from wherever it is. */
export const useFinderKeys = (
  field: React.RefObject<HTMLInputElement | null>,
  list: React.RefObject<HTMLUListElement | null>
): void => {
  useHotkey(appHotkeys["go.search"], () => {
    field.current?.focus();
    field.current?.select();
  });
  useHotkey(appHotkeys["go.cards"], () => {
    stopOf(list.current)?.focus();
  });
};
