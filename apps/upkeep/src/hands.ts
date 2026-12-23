// What a deck's builder asks of it before it is played: what an opening hand of it looks like, dealt off the top of the deck shuffled, and how likely each of its cards is to be drawn. Both are of the deck as a pile of cards and nothing else, so everything here is counting, with no page in it: the dealing takes whatever says the next random number, and the odds are the hypergeometric distribution, which is what drawing without putting back is.

/** How many ways there are to take `taken` of `from` things. */
const ways = (from: number, taken: number): number => {
  if (taken < 0 || taken > from) {
    return 0;
  }
  let count = 1;
  for (let at = 1; at <= Math.min(taken, from - taken); at += 1) {
    count = (count * (from - at + 1)) / at;
  }
  return count;
};

/**
 * How likely each count of a kind of card is among the first `seen` cards of a shuffled deck: the chance of none of them, of one, of two, and so on, up to all the kind's copies or all the cards seen.
 * @param size how many cards the deck has.
 * @param copies how many of them are of the kind: a card's copies, or every land.
 * @param seen how many cards are looked at: seven for an opening hand, and one more for each draw. More than the deck has is all of it.
 */
export const spread = (
  size: number,
  copies: number,
  seen: number
): number[] => {
  const looked = Math.min(seen, size);
  const all = ways(size, looked);
  return Array.from(
    { length: Math.min(copies, looked) + 1 },
    (_, count) =>
      (ways(copies, count) * ways(size - copies, looked - count)) / all
  );
};

/** How likely at least one of a kind of card is among the first `seen` cards of a shuffled deck. */
export const atLeastOne = (
  size: number,
  copies: number,
  seen: number
): number => 1 - (spread(size, copies, seen)[0] ?? 0);

/** How many cards an opening hand is. */
export const HAND = 7;

/** A deck dealt from: its cards by number, in the order they came to after the shuffle, the top first; how many have been drawn off the top; how many times the hand was taken again; and which cards of the hand were put on the bottom for that. */
export interface Sample {
  order: readonly number[];
  drawn: number;
  mulligans: number;
  bottom: readonly number[];
}

/**
 * A deck of `size` cards shuffled, and an opening hand drawn off its top.
 * @param random the next random number, from 0 up to but not 1, as `Math.random` says it.
 * @param mulligans how many hands were taken before this one.
 */
export const dealt = (
  size: number,
  random: () => number,
  mulligans = 0
): Sample => {
  const order = Array.from({ length: size }, (_, card) => card);
  // Each place in turn takes a card from among those not placed yet, so every order is as likely as any other.
  for (let place = size - 1; place > 0; place -= 1) {
    const from = Math.floor(random() * (place + 1));
    [order[place], order[from]] = [order[from] ?? 0, order[place] ?? 0];
  }
  return { order, drawn: Math.min(HAND, size), mulligans, bottom: [] };
};

/** How many cards of the hand have still to be put on the bottom: one for each time the hand was taken again, which is the rule (the London mulligan). */
export const owed = ({ mulligans, bottom, drawn }: Sample): number =>
  Math.max(0, Math.min(mulligans, drawn) - bottom.length);

/** The cards in hand, in the order they were drawn. */
export const handOf = ({ order, drawn, bottom }: Sample): number[] =>
  order.slice(0, drawn).filter((card) => !bottom.includes(card));

/** Whether another hand can be taken: not once the next would be no cards at all. */
export const canMulligan = ({ mulligans, order }: Sample): boolean =>
  mulligans + 1 < Math.min(HAND, order.length);

/** The hand taken again: the deck shuffled, seven drawn, and one more card owed to the bottom than the last time. */
export const mulliganed = (sample: Sample, random: () => number): Sample =>
  canMulligan(sample)
    ? dealt(sample.order.length, random, sample.mulligans + 1)
    : sample;

/** A card of the hand put on the bottom of the deck, while one is owed there. It is not drawn again: the draws are off the top. */
export const bottomed = (sample: Sample, card: number): Sample =>
  owed(sample) > 0 && handOf(sample).includes(card)
    ? { ...sample, bottom: [...sample.bottom, card] }
    : sample;

/** Whether the next card can be drawn: not while cards are owed to the bottom, which a hand is not kept until, and not from a deck with none left. */
export const canDraw = (sample: Sample): boolean =>
  owed(sample) === 0 && sample.drawn < sample.order.length;

/** The next card drawn off the top. */
export const drew = (sample: Sample): Sample =>
  canDraw(sample) ? { ...sample, drawn: sample.drawn + 1 } : sample;
