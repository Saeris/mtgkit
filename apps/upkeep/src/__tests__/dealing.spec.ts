import { describe, expect, it } from "vitest";
import { createActor, type ActorRefFrom } from "xstate";
import { dealingOf } from "../dealing.ts";
import { handOf, owed } from "../hands.ts";

/** Random numbers that are the same every run, so that a hand that fails a test is the hand the next run deals. */
const seeded = (seed: number): (() => number) => {
  let state = seed;
  return (): number => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
};

const dealing = dealingOf<string>();
// A deck of sixty, a card a copy.
const deck = Array.from({ length: 60 }, (_, card) => `card ${card}`);

const table = (seed = 1): ActorRefFrom<typeof dealing> =>
  createActor(dealing, { input: { random: seeded(seed) } }).start();

describe("a sample hand, dealt", () => {
  it("deals seven cards of the deck as it was when the hand was asked for", () => {
    const hand = table();

    hand.send({ type: "deal", pile: deck });

    const { value, context } = hand.getSnapshot();
    expect(value).toEqual({ dealt: "kept" });
    expect(context.pile).toBe(deck);
    expect(handOf(context.sample)).toHaveLength(7);
  });

  it("deals nothing of a deck with nothing in it", () => {
    // A hand of no cards, over the page, would be a dialog that says nothing.
    const hand = table();

    hand.send({ type: "deal", pile: [] });

    expect(hand.getSnapshot().value).toBe("away");
  });

  it("keeps the hand it has while another is asked for by what dealt it", () => {
    // The key that deals a hand is the page's, and is still there under a hand that is open: the buttons in the hand are what deal another.
    const hand = table();
    hand.send({ type: "deal", pile: deck });
    const { sample } = hand.getSnapshot().context;

    hand.send({ type: "deal", pile: deck.slice(0, 40) });

    expect(hand.getSnapshot().context.sample).toBe(sample);
    expect(hand.getSnapshot().context.pile).toBe(deck);
  });

  it("owes a card to the bottom for a hand taken again, and draws nothing until it is there", () => {
    // The London mulligan, which is the rule: the hand is not kept until what it owes is on the bottom.
    const hand = table();
    hand.send({ type: "deal", pile: deck });

    hand.send({ type: "mulligan" });

    expect(hand.getSnapshot().value).toEqual({ dealt: "owing" });
    const owing = hand.getSnapshot().context.sample;
    expect(owed(owing)).toBe(1);
    hand.send({ type: "draw" });
    expect(hand.getSnapshot().context.sample).toBe(owing);

    const [first] = handOf(owing);
    hand.send({ type: "bottom", card: first ?? -1 });

    expect(hand.getSnapshot().value).toEqual({ dealt: "kept" });
    expect(handOf(hand.getSnapshot().context.sample)).toHaveLength(6);
    hand.send({ type: "draw" });
    expect(handOf(hand.getSnapshot().context.sample)).toHaveLength(7);
  });

  it("puts no card on the bottom of a hand that owes none", () => {
    // A card of a kept hand, pressed, stays in the hand: the press is nothing.
    const hand = table();
    hand.send({ type: "deal", pile: deck });
    const { sample } = hand.getSnapshot().context;

    hand.send({ type: "bottom", card: handOf(sample)[0] ?? -1 });

    expect(hand.getSnapshot().context.sample).toBe(sample);
  });

  it("deals a new hand that owes nothing, whatever the one before it owed", () => {
    const hand = table();
    hand.send({ type: "deal", pile: deck });
    hand.send({ type: "mulligan" });
    hand.send({ type: "mulligan" });
    expect(hand.getSnapshot().value).toEqual({ dealt: "owing" });

    hand.send({ type: "again" });

    expect(hand.getSnapshot().value).toEqual({ dealt: "kept" });
    expect(owed(hand.getSnapshot().context.sample)).toBe(0);
    expect(handOf(hand.getSnapshot().context.sample)).toHaveLength(7);
  });

  it("stops taking hands again before the hand would be nothing", () => {
    const hand = table();
    hand.send({ type: "deal", pile: deck });
    for (let taken = 0; taken < 6; taken += 1) {
      hand.send({ type: "mulligan" });
    }
    const last = hand.getSnapshot().context.sample;
    expect(last.mulligans).toBe(6);

    hand.send({ type: "mulligan" });

    expect(hand.getSnapshot().context.sample).toBe(last);
  });

  it("has no hand once it is shut, and deals the deck as it then is the next time", () => {
    const hand = table();
    hand.send({ type: "deal", pile: deck });
    hand.send({ type: "mulligan" });

    hand.send({ type: "shut" });
    expect(hand.getSnapshot().value).toBe("away");

    const smaller = deck.slice(0, 40);
    hand.send({ type: "deal", pile: smaller });
    expect(hand.getSnapshot().value).toEqual({ dealt: "kept" });
    expect(hand.getSnapshot().context.pile).toBe(smaller);
    expect(hand.getSnapshot().context.sample.order).toHaveLength(40);
  });
});
