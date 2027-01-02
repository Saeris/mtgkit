// The cards the palette (src/keys/palette.tsx) finds from any page: the search the page of every card makes (pages/cards/index.tsx), by the page's one worker (src/searching.ts), a few rows of it, each leading to the card's own page (pages/cards/[oracle].tsx). Loaded the first time a card is searched for from the palette and not with every page, since most pages are left without one: the worker, what draws a cost and this are then fetched together.
import type { Found } from "@mtgkit/scrykit/dataset";
import type { QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { fetch as ask } from "void/client";
import { cardPath } from "../src/card.ts";
import { Ends } from "../src/ends.tsx";
import { pictureOf } from "../src/finding.ts";
import type { Find } from "../src/keys/palette.tsx";
import { addressesOf, type SearchAddresses } from "../src/search.ts";
import { askCards, askOracle } from "../src/searching.ts";
import { Drawn } from "./decks/_view";
import space from "./decks/workspace.module.css";

/** How many cards the palette shows of a search: a name typed finds its card among the first few, and a search that is more than a name is looked through on the page of every card. */
const SHOWN = 6;

// Where the search file's parts are (routes/cards/search/addresses.ts), as Query keeps them: for as long as the Worker and the browser each keep them, so that a palette left open over a day's new cards finds them. Where there are none, the index cannot answer just now, and it is asked again at the next search.
const ADDRESSES = {
  queryKey: ["card-search", "addresses"],
  queryFn: async (): Promise<SearchAddresses | null> => {
    const answer: unknown = await ask("/cards/search/addresses");
    return (
      addressesOf(
        typeof answer === "object" && answer !== null && "search" in answer
          ? answer.search
          : undefined
      ) ?? null
    );
  },
  staleTime: 300_000
};

// What types a search into the field of the page of every card, while that page is the one open.
let typed: ((query: string) => void) | undefined;

/** Has the palette's way to every card a search finds make that search in the page's own field, for as long as the page that has the field is open: the page is there already, and the search is what its field then holds, to be read and changed. From any other page the way leads here, by the search's address. */
export const useSearchField = (type: (query: string) => void): void => {
  useEffect(() => {
    typed = type;
    return (): void => {
      typed = undefined;
    };
  }, [type]);
};

/** What a row of the palette shows of a card found, whatever choosing it does: its name, which a narrow row cuts in the middle, its cost at the row's end, and its picture beside the palette while it is the one chosen. */
export const shownAs = (
  card: Found
): Pick<Find, "id" | "name" | "label" | "aside" | "preview"> => ({
  id: String(card.row),
  name: card.name,
  label: <Ends of={card.name} />,
  ...(card.cost === "" ? {} : { aside: <Drawn text={card.cost} /> }),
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
      })
});

/**
 * The cards `query` finds, each opening its own page, and last the way to all of them on the page of every card. Nothing where it finds none, so that what is typed for a deck or a page is not answered with a search of the cards for it.
 * @param visit goes to a page of the app.
 */
export const cardFinds = async (
  query: string,
  {
    requests,
    visit
  }: {
    requests: QueryClient;
    visit: (path: `/cards/${string}` | `/cards?${string}`) => void;
  }
): Promise<Find[]> => {
  const search = await requests.query(ADDRESSES);
  if (search === null) {
    return [];
  }
  const { parts } = search;
  const found = await askCards({ parts, query, from: 0, count: SHOWN });
  if ("failed" in found || found.cards.length === 0) {
    return [];
  }
  const all = `/cards?q=${encodeURIComponent(query)}` as const;
  return [
    ...found.cards.map((card): Find => ({
      ...shownAs(card),
      detail: card.type,
      does: "Open the card’s page",
      // A card's page is named by the card's id, which is a part of the search file of its own, fetched the first time a card is chosen: the palette says so while it comes.
      slow: "Opening the card…",
      run: async (): Promise<string | undefined> => {
        try {
          const oracle = card.oracle ?? (await askOracle(parts, card.row));
          // Cards laid out before their ids were have no page to be led to by: the search for the card is as near.
          visit(
            oracle === null
              ? `/cards?q=${encodeURIComponent(card.name)}`
              : cardPath(oracle)
          );
          return undefined;
        } catch {
          return "The card’s page could not be found just now.";
        }
      }
    })),
    {
      id: "all",
      name: `Search the cards for “${query}”`,
      detail:
        found.total > found.cards.length
          ? `${new Intl.NumberFormat("en").format(found.total)} found`
          : "On the Cards page",
      does: "Show them on the Cards page",
      run: (): void => {
        if (typed === undefined) {
          visit(all);
        } else {
          typed(query);
        }
      }
    }
  ];
};
