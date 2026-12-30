import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor, type ActorRefFrom } from "xstate";
import { readingOf, SOON } from "../reading.ts";

interface Found {
  row: number;
  id?: string;
}

const reading = readingOf<Found, string>();
const bolt: Found = { row: 0, id: "bolt" };
const elves: Found = { row: 1, id: "elves" };

const reader = (): ActorRefFrom<typeof reading> => createActor(reading).start();
const open = (
  actor: ActorRefFrom<typeof reading>
): { found: Found; card: string | undefined } | undefined =>
  actor.getSnapshot().context.open;

describe("a card found, opened to be read", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens a card the page already has at once, with its record", () => {
    const actor = reader();

    actor.send({ type: "read", found: bolt, card: "Lightning Bolt" });

    expect(open(actor)).toEqual({ found: bolt, card: "Lightning Bolt" });
  });

  it("opens nothing while a card's record is asked for, and the card whole when it comes", () => {
    // A card that opened empty and then filled would move its buttons from under the press meant for them.
    const actor = reader();

    actor.send({ type: "read", found: bolt, card: undefined });
    expect(open(actor)).toBeUndefined();
    actor.send({ type: "came", row: 0, card: "Lightning Bolt" });

    expect(open(actor)).toEqual({ found: bolt, card: "Lightning Bolt" });
  });

  it("opens the card without its record where that is slow to come, and gives it the record when it does", () => {
    // A press that shows nothing until the server answers seems not to have been made.
    const actor = reader();
    actor.send({ type: "read", found: bolt, card: undefined });

    vi.advanceTimersByTime(SOON - 1);
    expect(open(actor)).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(open(actor)).toEqual({ found: bolt, card: undefined });

    actor.send({ type: "came", row: 0, card: "Lightning Bolt" });
    expect(open(actor)).toEqual({ found: bolt, card: "Lightning Bolt" });
  });

  it("never opens a card that has no id without its record", () => {
    // One found before the ids of the search file were read has no picture to show.
    const actor = reader();

    actor.send({ type: "read", found: { row: 3 }, card: undefined });
    vi.advanceTimersByTime(SOON * 2);

    expect(open(actor)).toBeUndefined();
  });

  it("opens only the card last asked for, whichever record comes first", () => {
    const actor = reader();
    actor.send({ type: "read", found: bolt, card: undefined });
    vi.advanceTimersByTime(SOON - 100);
    actor.send({ type: "read", found: elves, card: undefined });

    // The first card's wait is over, and is not the second's.
    vi.advanceTimersByTime(100);
    expect(open(actor)).toBeUndefined();
    actor.send({ type: "came", row: 0, card: "Lightning Bolt" });
    expect(open(actor)).toBeUndefined();

    actor.send({ type: "came", row: 1, card: "Llanowar Elves" });
    expect(open(actor)).toEqual({ found: elves, card: "Llanowar Elves" });
  });

  it("keeps the card that is open until the next one can take its place", () => {
    const actor = reader();
    actor.send({ type: "read", found: bolt, card: "Lightning Bolt" });

    actor.send({ type: "read", found: elves, card: undefined });

    expect(open(actor)).toEqual({ found: bolt, card: "Lightning Bolt" });
  });

  it("opens nothing for a record that comes after its card was shut", () => {
    const actor = reader();
    actor.send({ type: "read", found: bolt, card: undefined });

    actor.send({ type: "shut" });
    actor.send({ type: "came", row: 0, card: "Lightning Bolt" });
    vi.advanceTimersByTime(SOON * 2);

    expect(open(actor)).toBeUndefined();
  });

  it("stops waiting for a record there is none of, and leaves open what was", () => {
    const actor = reader();
    actor.send({ type: "read", found: bolt, card: "Lightning Bolt" });
    actor.send({ type: "read", found: elves, card: undefined });

    actor.send({ type: "missed", row: 1 });
    vi.advanceTimersByTime(SOON * 2);

    expect(open(actor)).toEqual({ found: bolt, card: "Lightning Bolt" });
  });

  it("shuts the card that is open", () => {
    const actor = reader();
    actor.send({ type: "read", found: bolt, card: "Lightning Bolt" });

    actor.send({ type: "shut" });

    expect(open(actor)).toBeUndefined();
  });
});
