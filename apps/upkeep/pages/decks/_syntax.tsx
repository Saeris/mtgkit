// How a search is written, for whoever has not learnt Scryfall's syntax and for whoever has forgotten a term: each thing a search can ask by an example of it, which a press adds to the search. It opens over the page from the search's own button, and is closed by a press outside it or Escape, as every other panel of the app is.
import { X } from "lucide-react";
import { useCallback } from "react";
import styles from "./workspace.module.css";

// In the order they are read down the panel's columns, which are three where there is room: the two groups of `is:` end it together, and the rest are so ordered that the columns come out near one length.
const HOW: ReadonlyArray<{
  title: string;
  terms: ReadonlyArray<{ write: string; means: string }>;
}> = [
  {
    title: "What a card is called and says",
    terms: [
      { write: '"lightning bolt"', means: "words together in its name" },
      { write: "!opt", means: "its whole name" },
      { write: "t:elf", means: "letters of its type" },
      { write: "t=elf", means: "a whole word of its type" },
      { write: 'o:"draw a card"', means: "words of its text" },
      { write: "kw:flying", means: "a keyword ability" }
    ]
  },
  {
    title: "Colours and costs",
    terms: [
      { write: "c:rg", means: "at least red and green" },
      { write: "id<=wu", means: "fits a white and blue deck" },
      { write: "c:m", means: "more than one colour" },
      { write: "mv<=2", means: "mana value" },
      { write: "m:{g/u}", means: "a symbol in its cost" },
      { write: "produces:g", means: "it makes green mana" }
    ]
  },
  {
    title: "Power, toughness and loyalty",
    terms: [
      { write: "pow>=4", means: "power" },
      { write: "tou<=2", means: "toughness" },
      { write: "pow>tou", means: "hits harder than it blocks" },
      { write: "loy>=5", means: "loyalty" }
    ]
  },
  {
    title: "Where it is played and printed",
    terms: [
      { write: "f:standard", means: "legal in a format" },
      { write: "banned:modern", means: "banned in one" },
      { write: "game:arena", means: "on Arena" },
      { write: "set:dmu", means: "printed in a set" },
      { write: "r:mythic", means: "printed at a rarity" },
      { write: "year<=1995", means: "first printed by then" }
    ]
  },
  {
    title: "Putting terms together",
    terms: [
      { write: "-t:land", means: "not that" },
      { write: "(t:elf or t:goblin)", means: "either" },
      { write: "order:cmc", means: "sorted by mana value" },
      { write: "direction:desc", means: "the other way round" }
    ]
  },
  {
    title: "What it is",
    terms: [
      { write: "is:commander", means: "can be a commander" },
      { write: "is:partner", means: "one of two commanders" },
      { write: "is:permanent", means: "stays on the battlefield" },
      { write: "is:historic", means: "legendary, artifact or saga" },
      { write: "is:dfc", means: "has two faces" },
      { write: "is:modal", means: "has modes to choose from" },
      { write: "is:frenchvanilla", means: "a creature of keywords only" },
      { write: "is:gamechanger", means: "a Commander game changer" }
    ]
  },
  {
    title: "Lands, by the names players have for them",
    terms: [
      { write: "is:dual", means: "the first lands of two types" },
      { write: "is:fetchland", means: "searches for a land" },
      { write: "is:shockland", means: "two types, for 2 life" },
      { write: "is:checkland", means: "untapped beside its types" },
      { write: "is:fastland", means: "untapped in the first turns" },
      { write: "is:triome", means: "three types, with cycling" },
      { write: "is:creatureland", means: "becomes a creature" }
    ]
  }
];

export const Syntax = ({
  id,
  onPick
}: {
  id: string;
  /** A term was pressed, to be added to the search. */
  onPick: (term: string) => void;
}): React.JSX.Element => {
  const picked = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      onPick(event.currentTarget.dataset["term"] ?? "");
    },
    [onPick]
  );
  return (
    <div id={id} popover="auto" className={styles.how}>
      <header>
        <h2>How to search</h2>
        {/* A press outside it closes it too, and Escape; on a phone it covers the page, and there is no outside. */}
        <button
          // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
          tabIndex={0}
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          aria-label="Close"
        >
          <X aria-hidden />
        </button>
      </header>
      <p>
        Words find a card by its name. Everything else is a term, written as
        below, and a card is found when all of them are so. Press one to add it
        to the search.
      </p>
      <div className={styles.terms}>
        {HOW.map(({ title, terms }) => (
          <section key={title}>
            <h3>{title}</h3>
            <ul>
              {terms.map(({ write, means }) => (
                <li key={write}>
                  <button
                    // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
                    tabIndex={0}
                    type="button"
                    data-term={write}
                    popoverTarget={id}
                    popoverTargetAction="hide"
                    onClick={picked}
                  >
                    <code>{write}</code>
                  </button>
                  <span>{means}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p>
        This is{" "}
        <a
          href="https://scryfall.com/docs/syntax"
          target="_blank"
          rel="noreferrer"
        >
          Scryfall&rsquo;s syntax
        </a>
        , as much of it as these cards can answer. A number takes <code>=</code>
        , <code>&lt;</code>, <code>&gt;</code>, <code>&lt;=</code> and{" "}
        <code>&gt;=</code>.
      </p>
    </div>
  );
};
