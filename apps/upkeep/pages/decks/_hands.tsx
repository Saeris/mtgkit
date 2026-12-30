// What a deck's builder asks of it before it is played: a hand dealt off the top of it, taken again as the rule has it, and drawn on from; and how likely each of its cards is to be in that hand, or drawn by a turn. Over the editor, which stays as it was under it. The counting is src/hands.ts; this is what shows it.
import type { Row } from "@mtgkit/decklist-tile/view";
import { useHotkey } from "@tanstack/react-hotkeys";
import {
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from "react";
import { Button, Dialog, Modal, ModalOverlay } from "react-aria-components";
import {
  bottomed,
  canDraw,
  canMulligan,
  dealt,
  drew,
  HAND,
  handOf,
  mulliganed,
  oddsOf,
  owed,
  spread,
  type Chance,
  type Sample
} from "../../src/hands.ts";
import { appHotkeys } from "../../src/hotkeys.ts";
import { useRoving } from "../../src/keys/roving.ts";
import styles from "./workspace.module.css";

const percent = new Intl.NumberFormat("en", {
  style: "percent",
  maximumFractionDigits: 0
});
/** A chance in words a glance takes in: a whole percentage, and not "0%" for what can happen or "100%" for what may not. */
const chanceOf = (chance: number): string => {
  if (chance > 0 && chance < 0.005) {
    return "<1%";
  }
  if (chance < 1 && chance > 0.995) {
    return ">99%";
  }
  return percent.format(chance);
};

/** The turns the odds are said for, on the play: the opening hand, and then a card a turn from the second. */
const TURNS = [1, 3, 5] as const;
const seenBy = (turn: number): number => HAND + turn - 1;

/** A table of chances: a row for each kind of card, or each card, with how many the deck has and the chance of at least one by each turn. The cards the deck has one of, where they are many, are its last row, said once. */
const Chances = ({
  caption,
  of,
  count,
  rows,
  singles
}: {
  caption: string;
  of: string;
  count: string;
  rows: readonly Chance[];
  singles?: { count: number; by: readonly number[] };
}): React.JSX.Element => (
  <table>
    <caption>{caption}</caption>
    <thead>
      <tr>
        <th scope="col">{of}</th>
        <th scope="col">{count}</th>
        {TURNS.map((turn) => (
          <th key={turn} scope="col">
            {turn === 1 ? "Opening hand" : `By turn ${turn}`}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map(({ name, quantity, by }) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          <td>{quantity}</td>
          {by.map((chance, at) => (
            <td key={TURNS[at]}>{chanceOf(chance)}</td>
          ))}
        </tr>
      ))}
      {singles === undefined ? null : (
        <tr>
          <th scope="row">
            Each of the {singles.count} cards the deck has one of
          </th>
          <td>1</td>
          {singles.by.map((chance, at) => (
            <td key={TURNS[at]}>{chanceOf(chance)}</td>
          ))}
        </tr>
      )}
    </tbody>
  </table>
);

/** A picture that did not arrive leaves the card's name, which is under it, to be read. */
const hide = (event: React.SyntheticEvent<HTMLImageElement>): void => {
  event.currentTarget.hidden = true;
};

/** What a hand is, said for whoever has the page read to them and under the cards for whoever does not. */
const saidOf = (sample: Sample, pile: readonly Row[]): string => {
  const hand = handOf(sample);
  const due = owed(sample);
  if (due > 0) {
    return `A hand of ${HAND - sample.mulligans}: choose ${due === 1 ? "a card" : `${due} cards`} to put on the bottom.`;
  }
  const last = sample.order[sample.drawn - 1];
  const draws = sample.drawn - Math.min(HAND, sample.order.length);
  return draws > 0 && last !== undefined
    ? `Drew ${pile[last]?.name ?? "a card"}: ${hand.length} cards on turn ${draws + 1}.`
    : `${hand.length} cards${sample.mulligans > 0 ? `, after ${sample.mulligans === 1 ? "a mulligan" : `${sample.mulligans} mulligans`}` : ""}.`;
};

/**
 * A hand of the deck, over the page, dealt by its key or by whatever is given `deal`. It is not in the deck's part of the page with the button that deals it: where the cards found and the deck take turns, that part is not shown while the cards are, and a hand dealt by its key from there would be over the page with nothing of it to see.
 * @param rows the deck's cards, as its list shows them: the main deck only, which is what is drawn from.
 * @param deal given what deals a hand, for a button elsewhere on the page.
 */
export const Hands = ({
  rows,
  deal
}: {
  rows: readonly Row[];
  deal: React.Ref<() => void>;
}): React.JSX.Element => {
  const cards = useRef<HTMLUListElement>(null);
  // The deck as it was when the hand was dealt, a card a copy, and what has been done with it since.
  const [dealing, setDealing] = useState<{
    pile: readonly Row[];
    sample: Sample;
  }>();
  const size = useMemo(
    () => rows.reduce((count, { quantity }) => count + quantity, 0),
    [rows]
  );

  const open = useCallback(() => {
    // Not over something else that is open over the page, and not of a deck with nothing in it.
    if (
      size === 0 ||
      document.querySelector("dialog[open], [data-over]") !== null
    ) {
      return;
    }
    const pile = rows.flatMap((row) =>
      Array.from({ length: row.quantity }, () => row)
    );
    setDealing({ pile, sample: dealt(pile.length, Math.random) });
  }, [rows, size]);
  useHotkey(appHotkeys["deck.hand"], open);
  useImperativeHandle(deal, () => open, [open]);
  const shown = useCallback((still: boolean) => {
    if (!still) {
      setDealing(undefined);
    }
  }, []);

  const again = useCallback(() => {
    setDealing(
      (before) =>
        before && { ...before, sample: dealt(before.pile.length, Math.random) }
    );
  }, []);
  const mulligan = useCallback(() => {
    setDealing(
      (before) =>
        before && { ...before, sample: mulliganed(before.sample, Math.random) }
    );
  }, []);
  const draw = useCallback(() => {
    setDealing(
      (before) => before && { ...before, sample: drew(before.sample) }
    );
    // The card drawn is the last of the hand, which scrolls where it is taller than the window has room for: it is brought into sight, once it is there.
    requestAnimationFrame(() => {
      cards.current?.scrollTo({ top: cards.current.scrollHeight });
    });
  }, []);
  // A card of the hand, pressed while one is owed to the bottom, is the one put there. It goes from the hand, and the focus with it unless it is given somewhere: to the card that took its place while more are owed, and then to the draw, which is what comes next.
  const next = useRef<HTMLButtonElement>(null);
  const under = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      if (dealing === undefined || owed(dealing.sample) === 0) {
        return;
      }
      const card = Number(event.currentTarget.dataset["card"]);
      const at = handOf(dealing.sample).indexOf(card);
      const sample = bottomed(dealing.sample, card);
      setDealing({ ...dealing, sample });
      requestAnimationFrame(() => {
        if (owed(sample) === 0) {
          next.current?.focus();
        } else {
          const left = cards.current?.querySelectorAll("button") ?? [];
          left[Math.min(at, left.length - 1)]?.focus();
        }
      });
    },
    [dealing]
  );
  useRoving(cards);

  // The odds are of the deck, and not of the hand: they are the same however often it is dealt.
  const odds = useMemo(() => {
    if (dealing === undefined) {
      return undefined;
    }
    const total = dealing.pile.length;
    const lands = dealing.pile.filter(({ group }) => group === "Lands").length;
    const chances = spread(total, lands, HAND);
    return {
      lands,
      expected: (Math.min(HAND, total) * lands) / total,
      // The tallest bar is the whole width, so that the shape is read and not the room it was given.
      peak: Math.max(...chances),
      chances: chances.map((chance, count) => ({ count, chance })),
      ...oddsOf(dealing.pile, TURNS.map(seenBy))
    };
  }, [dealing]);

  const due = dealing === undefined ? 0 : owed(dealing.sample);
  return (
    // React Aria's dialog over the page, open while there is a hand: the keys stay in it, Escape or a press beside it shuts it, and what dealt it has the focus back.
    <ModalOverlay
      isDismissable
      isOpen={dealing !== undefined}
      onOpenChange={shown}
      className="shade"
      data-over=""
    >
      <Modal>
        <Dialog className={styles.hands ?? ""} aria-labelledby="hands-title">
          {dealing && odds ? (
            <>
              <header>
                <h2 id="hands-title">A sample hand</h2>
                <Button slot="close" className="button quiet">
                  Close
                </Button>
              </header>
              <ul ref={cards} className={styles.hand} aria-label="The hand">
                {handOf(dealing.sample).map((card) => {
                  const row = dealing.pile[card];
                  const picture = row?.card?.faces[0]?.image;
                  return (
                    <li key={card}>
                      <button
                        type="button"
                        data-nav=""
                        data-card={card}
                        aria-label={
                          due > 0
                            ? `${row?.name}: put it on the bottom`
                            : row?.name
                        }
                        aria-disabled={due === 0}
                        onClick={under}
                      >
                        {picture === undefined ? null : (
                          <img
                            src={picture}
                            alt=""
                            // Scryfall is not told whose deck its picture is dealt from.
                            referrerPolicy="no-referrer"
                            onError={hide}
                          />
                        )}
                        <span>{row?.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className={styles.dealt}>
                <output>{saidOf(dealing.sample, dealing.pile)}</output>
                <button
                  type="button"
                  className="button"
                  onClick={again}
                  // oxlint-disable-next-line jsx-a11y/no-autofocus -- the next hand is what Enter is for, the moment this one has been looked at.
                  autoFocus
                >
                  New hand
                </button>
                {/* Not disabled when there is no hand left to take or no card left to draw, which would take the keys off the button whose last press that was: each says it cannot be pressed, and a press of it does nothing (src/hands.ts). */}
                <button
                  type="button"
                  className="button quiet"
                  aria-disabled={canMulligan(dealing.sample) ? undefined : true}
                  onClick={mulligan}
                >
                  Mulligan
                </button>
                <button
                  ref={next}
                  type="button"
                  className="button quiet"
                  aria-disabled={canDraw(dealing.sample) ? undefined : true}
                  onClick={draw}
                >
                  Draw a card
                </button>
              </div>
              <section className={styles.odds} aria-labelledby="hands-odds">
                <h3 id="hands-odds">The odds</h3>
                <div>
                  <h4 id="hands-lands">Lands in the opening hand</h4>
                  <ol aria-labelledby="hands-lands">
                    {odds.chances.map(({ count, chance }) => (
                      <li key={count}>
                        <span>{count}</span>
                        <meter min={0} max={odds.peak} value={chance}>
                          {chanceOf(chance)}
                        </meter>
                        <span>{chanceOf(chance)}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="muted">
                    {`${odds.lands} of the deck’s ${dealing.pile.length} cards are lands: ${odds.expected.toFixed(1)} in a hand, on average.`}
                  </p>
                </div>
                <div>
                  {/* What is asked first of a deck is whether a hand of it has a creature, a land, an answer: the kinds before the cards. */}
                  <Chances
                    caption="At least one of a kind, on the play"
                    of="Kind"
                    count="Cards"
                    rows={odds.kinds}
                  />
                  <Chances
                    caption="At least one copy of a card"
                    of="Card"
                    count="Copies"
                    rows={odds.cards}
                    {...(odds.singles === undefined
                      ? {}
                      : { singles: odds.singles })}
                  />
                </div>
              </section>
            </>
          ) : null}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
};
