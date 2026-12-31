// A deck's report, under its charts (src/report.ts): a score for the deck, a score for each part that asks one question of it, and under each part its checks, the ones that are short first, each with what was found and what would put it right, and the ones that passed folded away. Laid out as Lighthouse's report of a web page is, since that is a report people already know how to read: a ring filled to its score, in the colour and with the mark of how it reads, and a press on a part's ring goes to its checks.
// A score is read with what it came from. Each check says the figures it was worked out from, and where they are from is a press away, so that whoever knows better can judge: the figures are rules of thumb, and a deck can be right to break one.
import type { Board } from "@mtgkit/decklist-tile/decks";
import { resolveSymbol } from "@mtgkit/mana";
import { Mana } from "@mtgkit/react";
import { Check as Tick, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { useCallback, useMemo } from "react";
import type { Legality } from "../../src/legality.ts";
import { LANDS_ARTICLE, SOURCES_ARTICLE } from "../../src/mana.ts";
import {
  reportOf,
  type Band,
  type Check,
  type Scored,
  type Status
} from "../../src/report.ts";
import deck from "./deck.module.css";
import styles from "./report.module.css";

// How a score reads, in words: said with every score, so that none is told by its colour.
const bands: Record<Band, string> = {
  good: "Good",
  fair: "Needs work",
  poor: "Poor"
};

// How a check came out, as a mark and in a word: the mark is for the eye and the word is what is read out.
const statuses: Record<Status, { word: string; Icon: typeof Tick }> = {
  pass: { word: "Passed", Icon: Tick },
  warning: { word: "Close", Icon: CircleAlert },
  error: { word: "Worth a look", Icon: TriangleAlert },
  note: { word: "Note", Icon: Info }
};

const RADIUS = 24;
const AROUND = 2 * Math.PI * RADIUS;

/** A score as a ring filled to it, with the score in its middle where the ring is large enough to read it in (`bare`: where it is not, and the score is beside it). What it says is said in words by whatever it is in, so it is not read out. */
const Gauge = ({
  score,
  band,
  bare = false
}: {
  score: number;
  band: Band;
  bare?: boolean;
}): React.JSX.Element => (
  <svg
    className={styles.gauge}
    data-band={band}
    viewBox="0 0 56 56"
    aria-hidden="true"
  >
    <circle className={styles.track} cx="28" cy="28" r={RADIUS} />
    <circle
      className={styles.arc}
      cx="28"
      cy="28"
      r={RADIUS}
      strokeDasharray={`${(score / 100) * AROUND} ${AROUND}`}
    />
    {bare ? null : (
      <text x="28" y="28">
        {score}
      </text>
    )}
  </svg>
);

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

/** One check: how it came out, what it is of, what was found, and under that what would put it right. */
const Checked = ({
  check: { title, status, finding, cost, fix }
}: {
  check: Check;
}): React.JSX.Element => {
  const { word, Icon } = statuses[status];
  return (
    <li>
      <span className={styles.mark} data-status={status} title={word}>
        <Icon aria-hidden />
        <span className={styles.word}>{word}:</span>
      </span>
      <div>
        <p>
          <b>{title}</b> {finding}
          {cost ? (
            <>
              {" "}
              <span className={styles.cost}>
                {keyed(cost).map(([key, code]) => (
                  <Glyph key={key} code={code} />
                ))}
              </span>
            </>
          ) : null}
        </p>
        {fix === undefined ? null : (
          <p className={styles.fix}>
            <b>To put right</b> {fix}
          </p>
        )}
      </div>
    </li>
  );
};

// The worst first, and among equals the one that counts most; a note after everything that is scored.
const worstFirst = (a: Check, b: Check): number =>
  (a.score ?? 2) - (b.score ?? 2) || b.weight - a.weight;

/** A part of the report: its score and its question, its checks that are short or are notes, and the ones that passed behind a line that says how many. It is open while anything in it is short. */
const Section = ({ part }: { part: Scored }): React.JSX.Element => {
  const { look, passed } = useMemo(() => {
    const ordered = part.checks.toSorted(worstFirst);
    return {
      look: ordered.filter(({ status }) => status !== "pass"),
      passed: ordered.filter(({ status }) => status === "pass")
    };
  }, [part.checks]);
  return (
    <details
      id={`report-${part.part}`}
      className={styles.part}
      open={part.band !== "good"}
    >
      <summary>
        <Gauge score={part.score} band={part.band} bare />
        <span className={styles.title}>{part.title}</span>
        <span className={styles.band}>
          {part.score} of 100, {bands[part.band].toLowerCase()}
        </span>
      </summary>
      <p className={styles.question}>{part.question}</p>
      {look.length > 0 ? (
        <ul className={styles.checks} aria-label={`${part.title}: to look at`}>
          {look.map((check) => (
            <Checked key={check.id} check={check} />
          ))}
        </ul>
      ) : null}
      {passed.length > 0 ? (
        <details className={styles.passed}>
          <summary>Passed ({passed.length})</summary>
          <ul className={styles.checks} aria-label={`${part.title}: passed`}>
            {passed.map((check) => (
              <Checked key={check.id} check={check} />
            ))}
          </ul>
        </details>
      ) : null}
    </details>
  );
};

/** What is said of the deck, or nothing of a deck too small to say it of. `built` is the format the deck is being built for, where the page knows one. */
export const Report = ({
  boards,
  formats,
  built
}: {
  boards: readonly Board[];
  formats: readonly Legality[];
  built?: string | undefined;
}): React.JSX.Element | null => {
  const report = useMemo(
    () => reportOf(boards, formats, built),
    [boards, formats, built]
  );
  // A part's ring is the way to its checks: it opens them and brings them into sight.
  const go = useCallback((event: React.MouseEvent<HTMLAnchorElement>) => {
    const part = document.getElementById(event.currentTarget.hash.slice(1));
    if (part instanceof HTMLDetailsElement) {
      event.preventDefault();
      part.open = true;
      part.scrollIntoView({ block: "nearest", behavior: "smooth" });
      part.querySelector("summary")?.focus({ preventScroll: true });
    }
  }, []);
  if (report === undefined) {
    return null;
  }
  return (
    <section className={styles.report} aria-labelledby="report-title">
      <header>
        <p id="report-title">Report</p>
        <button
          // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
          tabIndex={0}
          type="button"
          className={deck.why}
          popoverTarget="report-how"
        >
          How is this worked out?
        </button>
      </header>
      <div className={styles.scores}>
        <p className={styles.overall}>
          <Gauge score={report.score} band={report.band} />
          <span>
            <b>
              {report.score} <span>of 100</span>
            </b>
            <span data-band={report.band}>{bands[report.band]}</span>
          </span>
        </p>
        <ul aria-label="The parts of the score">
          {report.parts.map(({ part, title, score, band }) => (
            <li key={part}>
              <a href={`#report-${part}`} onClick={go}>
                <Gauge score={score} band={band} />
                <span>{title}</span>
                <span className={styles.word}>
                  : {score} of 100, {bands[band].toLowerCase()}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      {report.parts.map((part) => (
        <Section key={part.part} part={part} />
      ))}
      <div id="report-how" popover="auto" className={deck.reasons}>
        <div className={styles.how}>
          <p>
            <b>The score.</b> Each check is scored from 0 to 100 by how far the
            deck is from what the check holds it against. A part&apos;s score is
            its checks&apos;, the ones that matter more counting for more, and
            the deck&apos;s is the average of its parts&apos;. From 90 a score
            is good, from 50 it needs work, and under that it is poor. The
            figures behind the checks are rules of thumb, and a deck can be
            right to break one.
          </p>
          <p>
            <b>Lands</b> are held against{" "}
            <a href={LANDS_ARTICLE} target="_blank" rel="noreferrer">
              Frank Karsten&apos;s formula
            </a>{" "}
            from winning tournament decks: 19.59 lands in sixty cards, 1.9 more
            for each mana of the average spell, and 0.28 fewer for each spell of
            one or two mana that draws a card or makes mana, scaled to the
            deck&apos;s size. A deck with a commander has the formula he gives
            for Commander. A spell with a land on its back is part of a land.
            The formula is within about three lands of most of the decks it was
            drawn from, so only more than that loses anything.
          </p>
          <p>
            <b>Sources</b> are held against{" "}
            <a href={SOURCES_ARTICLE} target="_blank" rel="noreferrer">
              his table
            </a>
            : enough to cast a spell on the first turn it can be, going first,
            nine times in ten or better. A land counts for each colour it makes
            or can search for, a creature that makes mana for half and an
            artifact for three quarters, for spells that cost more than they do.
            A spell of two colours asks one more of each. Each colour is shown
            against the spell it is shortest for. Not counted: cards that draw
            or search, Treasures, costs that can be paid two ways, and whether a
            land enters tapped.
          </p>
          <p>
            <b>Format</b> is each format&apos;s own rules and what Scryfall says
            of each card today. The deck is read as a deck of the format it is
            being built for, or of the first it is legal in, or of the one it is
            nearest to. A deck over its format&apos;s fewest cards loses 15 for
            each card over, and a sideboard that is begun and not full scores
            70: both are this app&apos;s own reckoning, of advice most players
            give.
          </p>
        </div>
      </div>
    </section>
  );
};
