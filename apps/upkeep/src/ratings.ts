// The ratings anyone has given a deck (src/rating.ts), gathered and counted. A rating is in its rater's own repository, and nothing on the network adds them up: the app does, the way it gathers everyone's decks (src/listing.ts), beside them and in the same object. A relay says which accounts hold ratings, each account's own server is asked for its latest, a few accounts at a time behind a visit; and a rating given with this app is counted the moment it is, without that wait.
import { deckAt, ratedOf, type Prompt, type Rated } from "./rating.ts";
import { AT_ONCE, dueOf, stale, type Listed } from "./listing.ts";

/** How many of an account's ratings are read, its newest: one page of its records, and so one request. */
export const PER_RATER = 100;

/** An account that holds ratings, as it is kept: those of them that count (`ratedOf`), and when it was last read. Never, for one only heard of. Most are kept with none: the collection is everyone's, for ratings of anything. */
export interface Rater {
  did: string;
  read: number;
  ratings: Rated[];
}

/** Where ratings come from. */
export interface RatingSources {
  /** Some of the accounts that have a rating record, as a relay lists them, and where the next of them start. */
  accounts: (cursor?: string) => Promise<{ dids: string[]; cursor?: string }>;
  /** An account's newest rating records, the newest first, `PER_RATER` at the most. None, for an account that is no longer there; an error, when it cannot be asked just now. */
  records: (did: string) => Promise<Array<{ rkey: string; value: unknown }>>;
}

/**
 * An account's ratings, read again. What its newest records say is how things are, as far back as they go: a rating that was kept and is not among them any more was taken back.
 *
 * They go back a page. Someone with more ratings than that, of whatever, keeps the ratings of decks that are older than the page reaches, as they were when they were read: one of those changed or taken back with another tool is not heard of. One changed with this app is (`afterRating`).
 */
export const raterRead = async (
  did: string,
  before: Rater | undefined,
  now: number,
  prompt: Prompt,
  { records: recordsOf }: Pick<RatingSources, "records">
): Promise<Rater> => {
  const records = await recordsOf(did);
  // Record keys are made from the time, so the page's last is its oldest, and what is kept from before it is older still.
  const oldest = records.at(-1)?.rkey;
  const older =
    records.length < PER_RATER || oldest === undefined
      ? []
      : (before?.ratings ?? []).filter(({ rkey }) => rkey < oldest);
  return {
    did,
    read: now,
    ratings: [
      ...records.flatMap(({ rkey, value }) => {
        const rated = ratedOf(prompt, did, rkey, value, now);
        return rated === undefined ? [] : [rated];
      }),
      ...older
    ]
  };
};

/** Why something could not be read, for the log, as text: the log Cloudflare keeps has an error's stack and not its message. */
const whyNot = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * The accounts kept, with what the relay names next and the accounts due read again, and where the relay's list goes on. As many accounts at a time as decks are read from, for the same reason: each is up to five requests of the fifty a visit may make.
 *
 * Nothing here fails the whole: a relay that does not answer leaves the accounts already known to be read, and an account that cannot be asked keeps the ratings it had, and waits its turn again.
 */
export const ratersRead = async (
  had: readonly Rater[],
  cursor: string | undefined,
  now: number,
  prompt: Prompt,
  sources: RatingSources
): Promise<{ all: Rater[]; cursor?: string }> => {
  let named: Awaited<ReturnType<RatingSources["accounts"]>> = { dids: [] };
  let next = cursor;
  try {
    named = await sources.accounts(cursor);
    // The end of the relay's list is the start of it, the next time.
    next = named.cursor;
  } catch (error) {
    console.error("the relay did not say who has ratings:", whyNot(error));
  }
  const known = new Map(had.map((rater) => [rater.did, rater]));
  const heard = [...new Set(named.dids)]
    .filter((did) => !known.has(did))
    .map((did): Rater => ({ did, read: 0, ratings: [] }));
  const read = new Map(
    await Promise.all(
      dueOf([...had, ...heard], AT_ONCE).map(
        async (did): Promise<[string, Rater]> => {
          const before = known.get(did);
          try {
            return [did, await raterRead(did, before, now, prompt, sources)];
          } catch (error) {
            console.error(
              "an account's ratings were not read:",
              did,
              whyNot(error)
            );
            return [did, { did, read: now, ratings: before?.ratings ?? [] }];
          }
        }
      )
    )
  );
  return {
    all: [...had, ...heard].map((rater) => read.get(rater.did) ?? rater),
    ...(next === undefined ? {} : { cursor: next })
  };
};

/** The accounts, after `did` gave a rating with this app, changed one, or took the one at `rkey` back (no `rated`). An account not known of is from now on, and is read in its turn like any other. */
export const afterRating = (
  raters: readonly Rater[],
  did: string,
  rkey: string,
  rated?: Rated
): Rater[] => {
  const now = (before: readonly Rated[]): Rated[] => [
    ...(rated === undefined ? [] : [rated]),
    ...before.filter((one) => one.rkey !== rkey)
  ];
  return raters.some((rater) => rater.did === did)
    ? raters.map((rater) =>
        rater.did === did ? { ...rater, ratings: now(rater.ratings) } : rater
      )
    : [...raters, { did, read: 0, ratings: now([]) }];
};

/** A rating that counts, and whose it is. */
export interface Counted extends Rated {
  rater: string;
}

/**
 * The ratings that count, by the deck each is of: one for each person who rated it, their last.
 *
 * A rating's key is a time, so nothing stops someone holding several of one deck: another tool may write a new record where this app changes the one there is. A deck is as good as each person thinks it now, once each, and not as good as whoever rates it most often says.
 *
 * They are counted by the deck's address and not by its version. A rating names the version it was given to, and every save makes a new one: counted by version, a deck would lose its ratings to a corrected typo.
 */
export const countedOf = (raters: readonly Rater[]): Map<string, Counted[]> => {
  const counted = new Map<string, Counted[]>();
  for (const { did, ratings } of raters) {
    const last = new Map<string, Rated>();
    for (const rating of ratings) {
      const had = last.get(rating.subject);
      if (
        had === undefined ||
        rating.at > had.at ||
        // Two given in the same instant: the one written later.
        (rating.at === had.at && rating.rkey > had.rkey)
      ) {
        last.set(rating.subject, rating);
      }
    }
    for (const rating of last.values()) {
      counted.set(rating.subject, [
        ...(counted.get(rating.subject) ?? []),
        { ...rating, rater: did }
      ]);
    }
  }
  return counted;
};

/** How a deck stands: how many people rated it and what their ratings add up to, in steps of the scale. */
export interface Tally {
  count: number;
  sum: number;
}

const tallyOf = (counted: readonly Counted[]): Tally => ({
  count: counted.length,
  sum: counted.reduce((sum, { value }) => sum + value, 0)
});

/** The list of everyone's decks, each with how it stands where anyone has rated it, and without where nobody has (any more). */
export const tallied = (
  decks: readonly Listed[],
  counted: ReadonlyMap<string, readonly Counted[]>
): Listed[] =>
  decks.map(({ rated: _, ...deck }) => {
    const ratings = counted.get(deckAt(deck.did, deck.rkey));
    return ratings === undefined ? deck : { ...deck, rated: tallyOf(ratings) };
  });

/** How a deck stands, as its page says it. */
export interface Standing extends Tally {
  /** How many gave it each value of the scale, the least first. */
  spread: number[];
  /** How many of the ratings were given to the deck as it was before it last changed. */
  earlier: number;
  /** What whoever is looking gave it, where they have. */
  mine?: number;
}

/** How a deck stands: `counted` is its ratings, none where nobody has rated it, `cid` the version it is at, and `viewer` whoever is looking, where they are signed in. A rating that does not say which version it was given to is of the deck as it was, for all it says. */
export const standingOf = (
  counted: readonly Counted[],
  { min, max }: Pick<Prompt, "min" | "max">,
  cid: string,
  viewer?: string
): Standing => {
  const mine = counted.find(({ rater }) => rater === viewer);
  return {
    ...tallyOf(counted),
    spread: Array.from(
      { length: max - min + 1 },
      (_, step) => counted.filter(({ value }) => value === min + step).length
    ),
    earlier: counted.filter((rating) => rating.cid !== cid).length,
    ...(mine === undefined ? {} : { mine: mine.value })
  };
};

/** When each of the two things read behind a visit was last read, and whether the relay has named accounts no reading has reached yet. */
export interface Read {
  at: number;
  unread: boolean;
}

/**
 * Which of the two is read behind a visit, if either: the decks, or the ratings, where the instance rates decks at all. Never both: each reading may make most of the requests a visit is allowed, and the two together would be refused the rest.
 *
 * Of two that are both due, the one read longer ago: a relay that goes on naming accounts with decks, each visit, would otherwise keep the ratings waiting for as long as it did.
 */
export const readingDue = (
  now: number,
  decks: Read,
  ratings?: Read
): "decks" | "ratings" | undefined => {
  const due = {
    decks: stale(decks.at, now, decks.unread),
    ratings: ratings !== undefined && stale(ratings.at, now, ratings.unread)
  };
  if (due.decks && due.ratings) {
    return decks.at <= (ratings?.at ?? 0) ? "decks" : "ratings";
  }
  return due.decks ? "decks" : due.ratings ? "ratings" : undefined;
};
