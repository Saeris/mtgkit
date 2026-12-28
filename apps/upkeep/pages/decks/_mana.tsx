// Whether the deck's mana can cast its spells, said under its charts (src/mana.ts): its lands against what its costs ask for, the sources of each colour against the most demanding spell of that colour, and how its first turns go. Each is a line with how it came out and the figures it came out of, so that it can be read at a glance and judged by whoever knows better: the figures are rules of thumb, and a deck can be right to break one.
import type { Board } from "@mtgkit/decklist-tile/decks";
import { resolveSymbol } from "@mtgkit/mana";
import { Mana } from "@mtgkit/react";
import { Check, CircleAlert, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import {
  LANDS_ARTICLE,
  manaOf,
  SOURCES_ARTICLE,
  type Verdict
} from "../../src/mana.ts";
import deck from "./deck.module.css";
import styles from "./mana.module.css";

// How a check came out, as a mark and in a word: the mark is for the eye and the word is what is read out, so that neither is told by its colour.
const verdicts: Record<Verdict, { word: string; Icon: typeof Check }> = {
  fine: { word: "Fine", Icon: Check },
  close: { word: "Close", Icon: CircleAlert },
  off: { word: "Worth a look", Icon: TriangleAlert }
};

const Mark = ({ verdict }: { verdict: Verdict }): React.JSX.Element => {
  const { word, Icon } = verdicts[verdict];
  return (
    <span className={styles.mark} data-verdict={verdict} title={word}>
      <Icon aria-hidden />
      <span className={styles.word}>{word}:</span>
    </span>
  );
};

const colours: Record<string, string> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
  C: "colourless"
};

const Glyph = ({ code }: { code: string }): React.JSX.Element => (
  <Mana symbol={code} cost title={resolveSymbol(code)?.name ?? code} />
);

// A cost's symbols, each with a key of its own though two are the same.
const keyed = (cost: readonly string[]): Array<[string, string]> => {
  const seen = new Map<string, number>();
  return cost.map((code) => {
    const before = seen.get(code) ?? 0;
    seen.set(code, before + 1);
    return [`${code} ${before}`, code];
  });
};

/** What is said of the deck's mana, or nothing of a deck too small to say it of. */
export const ManaChecks = ({
  boards
}: {
  boards: readonly Board[];
}): React.JSX.Element | null => {
  const mana = useMemo(() => manaOf(boards), [boards]);
  if (mana === undefined) {
    return null;
  }
  const { lands, sources, draws, size } = mana;
  return (
    <figure className={styles.mana}>
      <figcaption>
        Mana
        <button type="button" className={deck.why} popoverTarget="mana-how">
          How is this worked out?
        </button>
      </figcaption>
      <ul aria-label="Whether the deck's mana can cast its spells">
        <li>
          <Mark verdict={lands.verdict} />
          <span>
            <b>{lands.have} lands</b>, where about <b>{lands.want}</b> suit
            spells that average {lands.average} mana
            {lands.cheap > 0
              ? ` with ${lands.cheap} cheap ${lands.cheap === 1 ? "way" : "ways"} to draw or ramp`
              : ""}
            .
          </span>
        </li>
        {sources.map(({ colour, verdict, have, want, spell, cost }) => (
          <li key={colour}>
            <Mark verdict={verdict} />
            <span>
              <b>
                {have} of {want}
              </b>{" "}
              <span className={styles.pip}>
                <Glyph code={`{${colour}}`} />
              </span>{" "}
              {colours[colour]} sources for {spell}{" "}
              <span className={styles.cost}>
                {keyed(cost).map(([key, code]) => (
                  <Glyph key={key} code={code} />
                ))}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {/* Not a check: there is no figure these are right or wrong against. */}
      <p className={styles.draws}>
        A first seven has two to four lands <b>{draws.keep}</b> times in 100.
        Going first, the third land is on time <b>{draws.third}</b> times in
        100, and the fourth <b>{draws.fourth}</b>.
      </p>
      <div id="mana-how" popover="auto" className={deck.reasons}>
        <div className={styles.how}>
          <p>
            These are rules of thumb from Frank Karsten&apos;s studies of
            tournament decks, not rules. A deck can be right to break one.
          </p>
          <p>
            <b>Lands</b> are held against{" "}
            <a href={LANDS_ARTICLE} target="_blank" rel="noreferrer">
              his formula
            </a>
            : 19.59 lands in sixty cards, 1.9 more for each mana of the average
            spell, and 0.28 fewer for each spell of one or two mana that draws a
            card or makes mana, scaled to the deck&apos;s size. A deck with a
            commander has the formula he gives for Commander. A spell with a
            land on its back is part of a land. The formula is within about
            three lands of most of the decks it was drawn from, so only more
            than that is marked.
          </p>
          <p>
            <b>Sources</b> are held against{" "}
            <a href={SOURCES_ARTICLE} target="_blank" rel="noreferrer">
              his table
            </a>{" "}
            for a deck of {size} cards: enough to cast a spell on the first turn
            it can be, going first, nine times in ten or better. A land counts
            for each colour it makes or can search for, a creature that makes
            mana for half and an artifact for three quarters, for spells that
            cost more than they do. A spell of two colours asks one more of
            each. Each colour is shown against the spell it is shortest for. A
            deck with far fewer or far more lands than the table assumes is
            asked for the same share of them.
          </p>
          <p>
            <b>Not counted:</b> cards that draw or search, Treasures, costs that
            can be paid two ways, and whether a land enters tapped.
          </p>
        </div>
      </div>
    </figure>
  );
};
