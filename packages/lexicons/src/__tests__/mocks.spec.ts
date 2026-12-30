import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cardRef,
  deck,
  deckVersion,
  printingRef,
  slot,
  strongRef,
  versionRef
} from "../index.ts";
import { mocks } from "../mocks.ts";

describe("records made up for tests", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // A fixture that its own schema refuses tests nothing a real record would meet. Fifty runs of random numbers, because one may happen to leave out the field that would have been wrong.
  it("are records their schemas take, whatever the run of random numbers", () => {
    for (let seed = 0; seed < 50; seed++) {
      const made = mocks(seed);
      expect(v.parse(deck, made.deck())).toBeDefined();
      expect(v.parse(deckVersion, made.deckVersion())).toBeDefined();
      expect(v.parse(slot, made.slot())).toBeDefined();
      expect(v.parse(cardRef, made.cardRef())).toBeDefined();
      expect(v.parse(printingRef, made.printingRef())).toBeDefined();
      expect(v.parse(strongRef, made.strongRef())).toBeDefined();
      expect(v.parse(versionRef, made.versionRef())).toBeDefined();
    }
  });

  // A test that fails has to fail the same way when it is run again, or what it found cannot be looked at.
  it("are the same records in the same order for the same seed, and others for another", () => {
    vi.useFakeTimers({ now: new Date("2026-12-29T00:00:00Z") });
    const one = mocks(7);
    const first = [one.deck(), one.slot()];
    // Another day: a date or a record key counted from the present would be another one.
    vi.setSystemTime(new Date("2027-03-01T00:00:00Z"));
    const again = mocks(7);
    expect([again.deck(), again.slot()]).toEqual(first);
    expect(mocks(8).deck()).not.toEqual(mocks(7).deck());
  });

  // Two cards of a deck have to be two cards, or a test of what changed between them is of nothing.
  it("are not the same record twice", () => {
    const made = mocks();
    expect(made.printingRef()).not.toEqual(made.printingRef());
  });

  // A deck may hold two thousand slots, and a fixture that does is half a megabyte to read past when a test fails.
  it("hold a few of what they may hold thousands of", () => {
    for (let seed = 0; seed < 50; seed++) {
      const { slots, tags = [] } = mocks(seed).deck();
      expect(slots.length).toBeLessThanOrEqual(3);
      expect(tags.length).toBeLessThanOrEqual(3);
    }
  });

  it("say what the test said of them, and leave out what it said is absent", () => {
    const made = mocks();
    const island = made.slot({
      card: made.cardRef({ name: "Island" }),
      quantity: 24,
      section: "mainboard"
    });
    expect(island).toMatchObject({
      card: { name: "Island" },
      quantity: 24,
      section: "mainboard"
    });
    const named = made.deck({ name: "Izzet Phoenix", slots: [island] });
    expect(named).toMatchObject({ name: "Izzet Phoenix", slots: [island] });
    expect(v.is(deck, named)).toBe(true);
    // An export without a name has no `name`, which is not the same as one that is `undefined` to a server that stores what it is sent.
    expect(Object.keys(made.deck({ name: undefined }))).not.toContain("name");
  });
});
