// How a deck stands with those who rated it, on its page, and the rating of whoever is looking (src/rating.ts): the stars under whose deck it is, which open what they are made of and, for someone signed in who is not its owner, the stars to give it. A rating is a record in the rater's own repository, written by the page's action (pages/at/[repo]/[rkey].server.ts, `rate`).
import { useMutation } from "@tanstack/react-query";
import { action, Link, useParams } from "@void/react";
import { Star } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent
} from "react";
import { Button } from "react-aria-components";
import { answered } from "../../src/asking.ts";
import { meanOf, said, starsOf } from "../../src/rating.ts";
import deck from "./deck.module.css";
import styles from "./rating.module.css";

/** The stars a deck is rated in and how it stands in them, as its page is sent them. */
export interface Rated {
  min: number;
  max: number;
  unitsPerWhole: number;
  count: number;
  sum: number;
  spread: number[];
  earlier: number;
  mine?: number;
}

const people = (count: number): string =>
  `${count} ${count === 1 ? "person" : "people"}`;

/** So many stars of a row of them, filled from its start: a mean fills part of a star. Drawn for the eye; what it says is said in words beside it. */
export const Stars = ({
  value,
  of
}: {
  /** How many stars are filled. */
  value: number;
  of: number;
}): React.JSX.Element => {
  const row = Array.from({ length: of }, (_, at) => <Star key={at} />);
  const filled = useMemo(
    () => ({ inlineSize: `${(value / of) * 100}%` }),
    [value, of]
  );
  return (
    <span className={styles.stars} aria-hidden>
      {row}
      <span className={styles.filled} style={filled}>
        {row}
      </span>
    </span>
  );
};

/** One bar of the spread: as tall as its share of the tallest, and said in words to whoever does not see it. */
const Bar = ({
  label,
  share
}: {
  label: string;
  share: number;
}): React.JSX.Element => {
  const tall = useMemo(() => ({ blockSize: `${share * 100}%` }), [share]);
  return (
    <li title={label} style={tall}>
      <span className={styles.word}>{label}</span>
    </li>
  );
};

/** How many gave the deck each value of the scale, as bars over a line from the least to the most: where its ratings agree and where they do not, which a mean hides. */
const Spread = ({
  rating
}: {
  rating: Pick<Rated, "min" | "max" | "unitsPerWhole" | "spread">;
}): React.JSX.Element => {
  const most = Math.max(1, ...rating.spread);
  return (
    <>
      <ol className={styles.spread} aria-label="How many gave it each rating">
        {rating.spread.map((count, at) => (
          <Bar
            // oxlint-disable-next-line react/no-array-index-key -- a value of the scale, which is where it is in the list.
            key={at}
            label={`${said(rating.min + at, rating)}: ${count}`}
            share={count / most}
          />
        ))}
      </ol>
      <p className={styles.ends} aria-hidden>
        <span>{said(rating.min, rating)}</span>
        <span>{said(rating.max, rating)}</span>
      </p>
    </>
  );
};

/** The stars to give the deck, for whoever is signed in and is not its owner: each value of the scale is a choice of one group, so the arrow keys move along them as a pointer does, and choosing one is giving it. What was chosen is shown as given at once, and as it was again when it could not be. */
const Give = ({
  rating
}: {
  rating: Pick<Rated, "min" | "max" | "unitsPerWhole" | "mine">;
}): React.JSX.Element => {
  const { repo, rkey } = useParams<"/at/[repo]/[rkey]">();
  // What was just chosen, until the deck's page has been read again with it, which the action's answer does. Kept here and not read from the request: a star is a radio button the page says is checked, and Query says a request has begun a moment after the press, in which React would put the star back as it was.
  const [asked, setAsked] = useState<{ value: number | undefined }>();
  // What is on its way to the server, which is not sent again while it is.
  const going = useRef<{ value: number | undefined }>(undefined);
  const {
    mutate,
    error,
    isPending: giving
  } = useMutation({
    mutationFn: async (value: number | undefined) =>
      answered(
        action("/at/[repo]/[rkey]?rate", {
          params: { repo, rkey },
          data: value === undefined ? {} : { value }
        })
      ),
    onSettled: () => {
      going.current = undefined;
      setAsked(undefined);
    }
  });
  const send = useCallback(
    (value: number | undefined): void => {
      // A star pressed just as the page's script arrives is told of twice, by the script's own look at the stars (below) and by the press: sent twice, it would be two ratings in the account, of which one is taken back.
      if (going.current !== undefined && going.current.value === value) {
        return;
      }
      going.current = { value };
      setAsked({ value });
      mutate(value);
    },
    [mutate]
  );
  const choose = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      send(Number(event.currentTarget.value));
    },
    [send]
  );
  const takeBack = useCallback((): void => {
    send(undefined);
  }, [send]);
  // The stars are drawn by the server and can be chosen before the page's script has come: the browser checks a radio button by itself, and React leaves it as it found it and tells nobody, so the star would look chosen and be kept nowhere. What is checked by then and is not what the account gave is given now, once.
  const stars = useRef<HTMLDivElement>(null);
  const looked = useRef(false);
  useEffect(() => {
    if (looked.current) {
      return;
    }
    looked.current = true;
    const early =
      stars.current?.querySelector<HTMLInputElement>("input:checked")?.value;
    if (early !== undefined && Number(early) !== rating.mine) {
      send(Number(early));
    }
  }, [rating.mine, send]);
  const chosen = asked ? asked.value : rating.mine;
  return (
    <fieldset className={styles.give} aria-busy={giving}>
      <legend>Your rating</legend>
      <div
        ref={stars}
        className={styles.pick}
        data-halves={rating.unitsPerWhole === 2 ? "" : undefined}
      >
        {Array.from({ length: rating.max }, (_, at) => at + 1).map((step) =>
          // A scale that starts above its first step has no choice there, and the star is drawn whole all the same.
          step < rating.min ? (
            <span key={step} className={styles.step}>
              <Star aria-hidden />
            </span>
          ) : (
            <label key={step} className={styles.step}>
              <input
                type="radio"
                name="rating"
                value={step}
                // What a browser remembers of a form across a reload is not what the account gave, which the page was just told.
                autoComplete="off"
                aria-label={said(step, rating)}
                checked={chosen === step}
                onChange={choose}
              />
              <Star aria-hidden />
            </label>
          )
        )}
      </div>
      <p className={styles.given}>
        <output>
          {chosen === undefined
            ? "You have not rated it."
            : `You gave it ${said(chosen, rating)}.`}
        </output>
        {chosen === undefined ? null : (
          <Button className={deck.why ?? ""} onPress={takeBack}>
            Take it back
          </Button>
        )}
      </p>
      {error ? (
        <p className="problem" role="alert">
          {error.message}
        </p>
      ) : null}
    </fieldset>
  );
};

/** The deck's stars, the mean of what it was given and how many gave it, which open the rest: how the ratings are spread, how many were of the deck as it was, and the stars to give it. `me` is whether anyone is signed in, and `mine` whether the deck is theirs: a deck is not rated by its owner. */
export const Rating = ({
  rating,
  me,
  mine
}: {
  rating: Rated;
  me: boolean;
  mine: boolean;
}): React.JSX.Element => {
  const of = starsOf(rating);
  const mean = rating.count === 0 ? undefined : meanOf(rating, rating);
  return (
    <>
      <button
        // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
        tabIndex={0}
        type="button"
        className={styles.standing}
        popoverTarget="rating"
        aria-label={
          mean === undefined
            ? mine
              ? "Nobody has rated this deck yet"
              : "Nobody has rated this deck yet. Rate it"
            : `Rated ${mean} of ${of} stars by ${people(rating.count)}. ${mine ? "See the ratings" : rating.mine === undefined ? "Rate this deck" : "Change your rating"}`
        }
      >
        <Stars
          value={rating.sum / (rating.count || 1) / rating.unitsPerWhole}
          of={of}
        />
        {mean === undefined ? (
          <span>{mine ? "No ratings yet" : "Rate this deck"}</span>
        ) : (
          <>
            <strong>{mean}</strong>
            <span className="muted">({rating.count})</span>
          </>
        )}
      </button>
      <div
        id="rating"
        popover="auto"
        className={`${deck.reasons} ${styles.sheet}`}
      >
        {mean === undefined ? (
          <p>Nobody has rated this deck yet.</p>
        ) : (
          <>
            <p>
              <strong>{mean}</strong> of {of} stars, from {people(rating.count)}
              .
            </p>
            <Spread rating={rating} />
            {rating.earlier === 0 ? null : (
              <p className="muted">
                {rating.earlier === rating.count
                  ? rating.count === 1
                    ? "It was given before the deck last changed."
                    : "All of them were given before the deck last changed."
                  : `${rating.earlier} of them ${rating.earlier === 1 ? "was" : "were"} given before the deck last changed.`}
              </p>
            )}
          </>
        )}
        {mine ? null : me ? (
          <Give rating={rating} />
        ) : (
          <p>
            <Link href="/">Sign in</Link> to rate this deck: your rating is
            saved to your own account, where anyone can see it.
          </p>
        )}
      </div>
    </>
  );
};
