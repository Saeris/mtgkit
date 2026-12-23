import { describe, expect, it } from "vitest";
import {
  atLeastOne,
  bottomed,
  canDraw,
  canMulligan,
  dealt,
  drew,
  handOf,
  mulliganed,
  owed,
  spread
} from "../hands.ts";

/** Random numbers that are the same every run, so that a hand that fails a test is the hand the next run deals. */
const seeded = (seed: number): (() => number) => {
  let state = seed;
  return (): number => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
};

describe("the odds of drawing a card", () => {
  // The numbers a player knows by heart are what the page has to say: four copies in sixty are in four opening hands of ten.
  it("says what a player expects of four copies in a deck of sixty", () => {
    expect(atLeastOne(60, 4, 7)).toBeCloseTo(0.3995, 4);
    // One card of a Commander deck's ninety-nine is in seven hands of ninety-nine.
    expect(atLeastOne(99, 1, 7)).toBeCloseTo(7 / 99, 10);
  });

  // The chart of lands in an opening hand is one bar for each count, and together they are every hand there is.
  it("spreads every hand over the counts of a kind, none of them left out", () => {
    const lands = spread(60, 24, 7);
    expect(lands).toHaveLength(8);
    expect(lands.reduce((sum, chance) => sum + chance, 0)).toBeCloseTo(1, 10);
    // No land at all, which is the hand a deck of twenty-four lands is built not to have.
    expect(lands[0]).toBeCloseTo(0.0216, 4);
  });

  // A deck being built is often smaller than a hand, and what it has is then certain to be drawn, not more likely than certain.
  it("is certain of every card of a deck smaller than what is drawn", () => {
    expect(atLeastOne(5, 1, 7)).toBe(1);
    expect(spread(5, 2, 7)).toEqual([0, 0, 1]);
    // And a kind the deck has none of is never drawn.
    expect(atLeastOne(60, 0, 7)).toBe(0);
  });

  // Each draw can only make a card more likely to have been seen.
  it("grows with every card drawn", () => {
    const byTurn = [7, 8, 9, 10, 11].map((seen) => atLeastOne(60, 4, seen));
    expect(byTurn).toEqual(byTurn.toSorted((one, other) => one - other));
    expect(new Set(byTurn).size).toBe(5);
  });
});

describe("a sample hand", () => {
  // A hand that had the same copy of a card twice, or a card the deck has not, would be a hand the deck cannot deal.
  it("deals seven different cards of the deck, and every card of the deck somewhere", () => {
    const sample = dealt(60, seeded(1));
    expect(handOf(sample)).toHaveLength(7);
    expect(new Set(handOf(sample)).size).toBe(7);
    expect(sample.order.toSorted((one, other) => one - other)).toEqual(
      Array.from({ length: 60 }, (_, card) => card)
    );
  });

  // A shuffle that left the deck as it was listed would deal the deck's first seven lines every time.
  it("shuffles: two deals are two orders", () => {
    const random = seeded(7);
    expect(dealt(60, random).order).not.toEqual(dealt(60, random).order);
  });

  // The London mulligan, which is the rule: seven cards again, and one put on the bottom for each time the hand was taken again. The hand is not kept, and nothing is drawn, until they are.
  it("takes a hand again as seven cards with one more owed to the bottom each time", () => {
    const random = seeded(3);
    let sample = mulliganed(mulliganed(dealt(60, random), random), random);
    expect(handOf(sample)).toHaveLength(7);
    expect(owed(sample)).toBe(2);
    expect(canDraw(sample)).toBe(false);
    expect(drew(sample)).toBe(sample);

    const [first, second, third] = handOf(sample);
    sample = bottomed(bottomed(sample, first ?? -1), second ?? -1);
    expect(owed(sample)).toBe(0);
    expect(handOf(sample)).toHaveLength(5);
    // No more than are owed go to the bottom.
    expect(bottomed(sample, third ?? -1)).toBe(sample);
    expect(canDraw(sample)).toBe(true);
  });

  // A card put on the bottom is under every other card of the deck: drawing the whole deck never brings it back, and never draws a card twice.
  it("never draws again a card that was put on the bottom", () => {
    const random = seeded(5);
    let sample = mulliganed(dealt(20, random), random);
    const [under] = handOf(sample);
    sample = bottomed(sample, under ?? -1);
    while (canDraw(sample)) {
      sample = drew(sample);
    }
    expect(handOf(sample)).toHaveLength(19);
    expect(handOf(sample)).not.toContain(under);
    expect(new Set(handOf(sample)).size).toBe(19);
  });

  // The seventh mulligan would be a hand of no cards, which nobody takes.
  it("stops taking hands again before the hand would be nothing", () => {
    const random = seeded(9);
    let sample = dealt(60, random);
    for (let times = 0; times < 10; times += 1) {
      sample = mulliganed(sample, random);
    }
    expect(sample.mulligans).toBe(6);
    expect(canMulligan(sample)).toBe(false);
  });

  // A deck that is being started has fewer cards than a hand: the hand is all of it, and there is nothing to draw.
  it("deals all of a deck smaller than a hand", () => {
    const sample = dealt(3, seeded(2));
    expect(handOf(sample)).toHaveLength(3);
    expect(canDraw(sample)).toBe(false);
  });
});
