// Every card, searched: the search the deck's editor has (pages/decks/_gallery.tsx), with no deck beside it, for anyone. A card found is opened to be looked at where it is, by its picture, with the searches it leads on to and the way to its own page (pages/cards/[oracle].tsx). What is searched for is in the page's address, so that a search can be sent to someone.
import type { Found } from "@mtgkit/scrykit/dataset";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@void/react";
import { useCallback, useMemo, useRef, useState } from "react";
import { Button, type PressEvent } from "react-aria-components";
import { cardPath } from "../../src/card.ts";
import { inWords, likeOf, sketchOf } from "../../src/finding.ts";
import { shutJustNow, useOpened } from "../../src/opened.ts";
import { byKeys, dataOf } from "../../src/pressed.ts";
import { askOracle } from "../../src/searching.ts";
import { useSearchField } from "../_card-finds.tsx";
import { Finder, useFinderKeys } from "../decks/_gallery";
import { Oracle } from "../decks/_view";
import space from "../decks/workspace.module.css";
import styles from "./cards.module.css";
import type { Props } from "./index.server";

/** Where the browser keeps this page's filters, as it keeps each deck's (src/finding.ts). */
const FILTERS = "upkeep:filters:cards";

/** The card opened is placed by its picture among the cards found. */
const PLACED = { positionAnchor: "--reading" };

/** The address of the page with a search made on it, which is the page's own with nothing searched for. */
const addressOf = (query: string): string =>
  query === "" ? "/cards" : `/cards?q=${encodeURIComponent(query)}`;

/** Each search made is the page's address from then on, in place of the one before and not after it: going back leaves the page, as it does a page that was only typed in. */
const told = (query: string): void => {
  const address = addressOf(query);
  // Only once the address is this page's. On the way in from another page of the app the page is drawn, and its first search made, before the address is changed: what was rewritten then was the page before's, which Back led to as this page again, so that the first press of it did nothing to see.
  if (
    location.pathname === "/cards" &&
    address !== `${location.pathname}${location.search}`
  ) {
    history.replaceState(history.state, "", address);
  }
};

const Cards = ({ asked, search }: Props): React.JSX.Element => {
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const searches = useRef<
    ((text: string, quietly?: boolean, held?: boolean) => void) | null
  >(null);
  useFinderKeys(field, list);
  // The palette's search of every card is made here, in the field, while this is the page open. The field has the focus after it where there are keys to go on with: a finger's keyboard would come up over the cards found.
  const type = useCallback((query: string) => {
    searches.current?.(
      query,
      !matchMedia("(hover: hover) and (pointer: fine)").matches
    );
  }, []);
  useSearchField(type);

  const [reading, setReading] = useState<{ found: Found }>();
  const read = useCallback((found: Found): void => {
    if (shutJustNow("reading")) {
      return;
    }
    setReading({ found });
  }, []);
  const shut = useCallback(() => {
    setReading(undefined);
  }, []);
  useOpened("reading", reading, list, shut);
  const found = reading?.found;
  const card = useMemo(
    () => (found === undefined ? undefined : sketchOf(found)),
    [found]
  );
  // The card's own page is named by the card's id, which the cards found do not have until one is asked for: the ids are a part of the search file as large as all the rest a search by name reads, and most searches lead to no card's page. The first card opened fetches it, and every card after that has its id at once.
  const ids = search?.parts.oracles;
  const { data: named } = useQuery({
    queryKey: ["card-oracle", ids, found?.row],
    queryFn: async () =>
      search && found ? askOracle(search.parts, found.row) : null,
    enabled:
      ids !== undefined && found !== undefined && found.oracle === undefined,
    staleTime: Infinity
  });
  const oracle = found?.oracle ?? named ?? undefined;
  // The searches the card opens onto: a card is as often the way to the next search as the end of one.
  const like = useMemo(
    () => (found === undefined ? [] : likeOf(found)),
    [found]
  );
  const pivot = useCallback((event: PressEvent) => {
    // Shut first, so that the focus the browser gives back as it shuts is given before the search takes it.
    document.getElementById("reading")?.hidePopover();
    // The focus goes to the search where there are keys to go on with: a finger's keyboard would come up over the cards found.
    searches.current?.(
      dataOf(event, "term") ?? "",
      !(
        byKeys(event) ||
        matchMedia("(hover: hover) and (pointer: fine)").matches
      )
    );
  }, []);

  return (
    <div className={styles.cards} data-workspace="">
      <h1 className={styles.title}>Cards</h1>
      <section className={space.find} aria-label="Find cards">
        <Finder
          search={search}
          filtersAt={FILTERS}
          asked={asked}
          onAsked={told}
          searches={searches}
          onRead={read}
          reading={found?.row}
          field={field}
          list={list}
        />
        {card && found ? (
          <Oracle
            id="reading"
            card={card}
            style={PLACED}
            wanted
            heading="h2"
            sameAs={String(found.row)}
          >
            {like.length > 0 ? (
              <div className={space.like}>
                <span id="reading-like">More like it</span>
                <ul aria-labelledby="reading-like">
                  {like.map((term, at) => (
                    <li key={term}>
                      {/* In a player's words, with the search it makes for whoever rests a pointer on it: the search is what the field then has, to be read and changed there. */}
                      <Button
                        className="tip above"
                        data-term={term}
                        data-tip={term}
                        aria-label={`Search for ${inWords(term)}`}
                        aria-describedby={`reading-like-${at}`}
                        onPress={pivot}
                      >
                        {inWords(term)}
                      </Button>
                      <span id={`reading-like-${at}`} hidden>
                        {term}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {/* The way on to the card's own page, and the way out, for a finger: after the searches, which are what the card was opened for. Until the card's id is had, the way on has its room and is not there, so that nothing beside it moves when it is; cards laid out before their ids were have none. */}
            <div className={space.counted}>
              {ids === undefined ? null : oracle === undefined ? (
                <div className={`button ${styles.pending}`} aria-hidden="true">
                  Open the card’s page
                </div>
              ) : (
                <Link className="button" href={cardPath(oracle)}>
                  Open the card’s page
                </Link>
              )}
              <button
                // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
                tabIndex={0}
                type="button"
                className="button quiet"
                popoverTarget="reading"
                popoverTargetAction="hide"
              >
                Close
              </button>
            </div>
          </Oracle>
        ) : null}
      </section>
    </div>
  );
};

export default Cards;
