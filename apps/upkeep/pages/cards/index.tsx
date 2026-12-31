// Every card, searched: the search the deck's editor has (pages/decks/_gallery.tsx), with no deck beside it, for anyone. A card found is opened to be looked at where it is, by its picture, with the searches it leads on to. What is searched for is in the page's address, so that a search can be sent to someone.
import type { Found } from "@mtgkit/scrykit/dataset";
import { useCallback, useMemo, useRef, useState } from "react";
import { Button, type PressEvent } from "react-aria-components";
import { inWords, likeOf, sketchOf } from "../../src/finding.ts";
import { shutJustNow, useOpened } from "../../src/opened.ts";
import { byKeys, dataOf } from "../../src/pressed.ts";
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
  if (address !== `${location.pathname}${location.search}`) {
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
            {/* The way out, for a finger: after the searches, which are what the card was opened for. */}
            <div className={space.counted}>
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
