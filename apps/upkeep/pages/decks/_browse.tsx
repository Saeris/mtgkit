// What the list of everyone's decks is asked by (src/browse.ts): words to search for, a format, colours and an order. It is a form that asks the list's own address, so it works before the page's script has loaded, and without it; with it, the list answers as each thing is chosen and as the words are typed, and the address is always that of the search shown.
import { Mana } from "@mtgkit/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useRouter } from "@void/react";
import { Search, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components";
import {
  addressOf,
  COLOURS,
  coloursOf,
  PAGE,
  SORTS,
  type Asked,
  type Found
} from "../../src/browse.ts";
import { appHotkeys } from "../../src/hotkeys.ts";
import styles from "./browse.module.css";

const COLOUR_NAMES: Record<string, string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
  C: "Colourless"
};

// How long the typing has to pause before the list is asked: long enough that a word is not asked for letter by letter, and short enough that the list seems to follow it.
const PAUSE = 250;

export const Browse = ({
  asked,
  formats,
  rated
}: {
  asked: Asked;
  formats: Found["formats"];
  /** Whether decks are rated here, and the list can be put in the order of their ratings. */
  rated: boolean;
}): React.JSX.Element => {
  const router = useRouter();
  const field = useRef<HTMLInputElement>(null);
  // The words as they are being typed, which the address has a moment later.
  const [typed, setTyped] = useState(asked.q);
  // What has been chosen here, which the controls say at once: a colour ticked is seen ticked before the list has answered, and a second one ticked meanwhile is added to the first and not to what the list last answered.
  const [want, setWant] = useState(asked);
  // The addresses the list has been asked from here and has not answered yet, and the address it last answered. An answer to one of them leaves the controls alone, which may have more chosen and more typed by now: so does one that comes late, after a later one was asked. An address gone to some other way (the back button, a link) is none of them, and the controls then say what it does.
  const [sent, setSent] = useState<string[]>([]);
  const here = addressOf(asked);
  const [drawn, setDrawn] = useState(here);
  if (drawn !== here) {
    setDrawn(here);
    const answered = sent.indexOf(here);
    setSent(answered === -1 ? [] : sent.slice(answered + 1));
    if (answered === -1) {
      setWant(asked);
      setTyped(asked.q);
    }
  }
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => (): void => {
      clearTimeout(waiting.current);
    },
    []
  );

  // The same page at another address: nothing of the page is put down and taken up again, so the field keeps the focus and what is in it, and the list stays where it was scrolled to. It takes the place of the address before it, as one search refined and not a history of every letter.
  const ask = useCallback(
    (next: Partial<Asked>) => {
      clearTimeout(waiting.current);
      // A list narrowed again is shown from its first page.
      const to = { ...want, ...next, shown: PAGE };
      setWant(to);
      const address = addressOf(to);
      // What is asked for is what is shown, as when a space is typed after a word.
      if (address === drawn && sent.length === 0) return;
      setSent([...sent, address]);
      void router.visit(address, {
        replace: true,
        preserveScroll: true,
        preserveState: true
      });
    },
    [drawn, router, sent, want]
  );

  const type = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const q = event.target.value;
      setTyped(q);
      clearTimeout(waiting.current);
      waiting.current = setTimeout(() => {
        ask({ q });
      }, PAUSE);
    },
    [ask]
  );
  const empty = useCallback(() => {
    setTyped("");
    ask({ q: "" });
    field.current?.focus();
  }, [ask]);
  // Enter asks at once, for whoever does not wait for the pause.
  const submit = useCallback(
    (event: React.SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      ask({ q: typed });
    },
    [ask, typed]
  );
  const pick = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      ask({ [event.target.name]: event.target.value, q: typed });
    },
    [ask, typed]
  );
  const colour = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const { value, checked } = event.target;
      ask({
        // The one just ticked is the last, which is the one meant where a colour and no colour are both asked for.
        colours: checked
          ? coloursOf(`${want.colours.join("")}${value}`)
          : want.colours.filter((one) => one !== value.toUpperCase()),
        q: typed
      });
    },
    [ask, typed, want.colours]
  );
  const only = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      ask({ only: event.target.checked, q: typed });
    },
    [ask, typed]
  );
  useHotkey(appHotkeys["go.decks"], () => {
    field.current?.focus();
    field.current?.select();
  });

  return (
    <search aria-label="Public decks">
      <form
        method="get"
        action="/decks"
        className={styles.browse}
        onSubmit={submit}
      >
        <div className={styles.seek}>
          <Search aria-hidden />
          <input
            ref={field}
            type="search"
            name="q"
            className={styles.field}
            aria-label="Search the decks"
            placeholder="Search by deck, card or player"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={200}
            value={typed}
            onChange={type}
          />
          {typed === "" ? null : (
            <Button
              className={styles.empty ?? ""}
              aria-label="Clear the search"
              onPress={empty}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
        <div className={styles.filters}>
          {/* The two menus together, and the colours with what is said of them: on a narrow window each pair has a line of its own. */}
          <div className={styles.picks}>
            <select
              name="format"
              className={styles.pick}
              aria-label="Format"
              value={want.format}
              onChange={pick}
            >
              <option value="">Any format</option>
              {formats.map(({ key, name, count }) => (
                <option key={key} value={key}>
                  {name} ({count})
                </option>
              ))}
            </select>
            <select
              name="sort"
              className={styles.pick}
              aria-label="Order"
              value={want.sort}
              onChange={pick}
            >
              {SORTS.filter(
                // An address may ask for the order all the same, and what was asked for is there to be seen chosen.
                ({ key }) => key !== "rated" || rated || want.sort === key
              ).map(({ key, name }) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.hues}>
            <fieldset aria-label="Colours" className={styles.colours}>
              {COLOURS.map((one) => (
                <label
                  key={one}
                  className={styles.colour}
                  title={COLOUR_NAMES[one]}
                >
                  <input
                    type="checkbox"
                    name="c"
                    value={one.toLowerCase()}
                    aria-label={COLOUR_NAMES[one]}
                    checked={want.colours.includes(one)}
                    onChange={colour}
                  />
                  <Mana symbol={`{${one}}`} cost />
                </label>
              ))}
            </fieldset>
            {/* With it, a deck has the colours chosen and no other: "blue and red" is then Izzet, and not every deck with both in it. */}
            <label className={styles.only}>
              <input
                type="checkbox"
                name="only"
                value="1"
                checked={want.only && want.colours.length > 0}
                disabled={
                  want.colours.length === 0 || want.colours.includes("C")
                }
                onChange={only}
              />
              Only these
            </label>
          </div>
          {/* For a browser that runs no script, which the list does not answer until it is sent. */}
          <noscript>
            <Button type="submit" className="button quiet">
              Search
            </Button>
          </noscript>
        </div>
      </form>
    </search>
  );
};
