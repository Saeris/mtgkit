import type { Slot } from "@mtgkit/lexicons";
import type { Card } from "@mtgkit/scrykit/dataset";
import { describe, expect, it } from "vitest";
import {
  begin,
  changed,
  moved,
  readKept,
  redone,
  same,
  toKeep,
  undone,
  withQuantity,
  type Draft
} from "../draft.ts";

const printing = (
  name: string,
  scryfallId: string,
  quantity: number,
  section: string,
  more: Partial<Slot> = {}
): Slot => ({
  card: {
    $type: "dev.mtgkit.test.defs#printingRef",
    scryfallId,
    set: "xln",
    collectorNumber: "65",
    lang: "en",
    name
  },
  quantity,
  section,
  ...more
});

const OPT = "2a7e3e5c-0000-4000-8000-000000000001";
const BOLT = "2a7e3e5c-0000-4000-8000-000000000002";

const opt = (quantity: number, section: string, more?: Partial<Slot>): Slot =>
  printing("Opt", OPT, quantity, section, more);
const bolt = (quantity: number, section: string): Slot =>
  printing("Lightning Bolt", BOLT, quantity, section);

const draft: Draft = {
  name: "Izzet Phoenix",
  slots: [
    bolt(4, "mainboard"),
    opt(4, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
    opt(1, "sideboard")
  ]
};

describe("a deck's draft", () => {
  it("changes the card of the row that was pressed, and no copy of it on another board", () => {
    // The second row of the deck is Opt; the sideboard's Opt is a row of its own.
    expect(withQuantity(draft, "mainboard", 1, 3).slots).toEqual([
      bolt(4, "mainboard"),
      opt(3, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
      opt(1, "sideboard")
    ]);
    expect(withQuantity(draft, "sideboard", 0, 2).slots).toEqual([
      bolt(4, "mainboard"),
      opt(4, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
      opt(2, "sideboard")
    ]);
  });

  it("takes a card out of the deck at none, which a record has no slot of", () => {
    expect(withQuantity(draft, "mainboard", 0, 0).slots).toEqual([
      opt(4, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
      opt(1, "sideboard")
    ]);
  });

  it("moves a card to a board without it with what was said of it, the cards being the same ones", () => {
    expect(moved(draft, "mainboard", 0, "sideboard").slots).toEqual([
      bolt(4, "sideboard"),
      opt(4, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
      opt(1, "sideboard")
    ]);
  });

  it("adds a card moved to a board that has it to that board's row, so that no board lists a card twice", () => {
    // Twice on a board, the card would be two lines of an Arena export, which Arena never writes and other tools count oddly.
    expect(moved(draft, "sideboard", 0, "mainboard").slots).toEqual([
      bolt(4, "mainboard"),
      opt(5, "mainboard", { finish: "foil", tags: ["Cantrips"] })
    ]);
  });
});

describe("whether two drafts are the same deck", () => {
  it("is so whatever order their fields were written in, which a draft read back from the browser has its own of", () => {
    const [first, ...rest] = draft.slots;
    const reordered = Object.fromEntries(
      Object.entries(first!).toReversed()
    ) as Slot;

    expect(same({ ...draft, slots: [reordered, ...rest] }, draft)).toBe(true);
    // A draft kept with what else the browser keeps of it is the deck it holds.
    expect(same({ ...draft, cid: "bafyrei", at: "now" } as Draft, draft)).toBe(
      true
    );
    expect(same(withQuantity(draft, "mainboard", 0, 3), draft)).toBe(false);
  });
});

describe("a draft's history", () => {
  const less = withQuantity(draft, "mainboard", 0, 3);
  const fewer = withQuantity(less, "mainboard", 0, 2);

  it("goes back a change at a time, and forward again", () => {
    const history = changed(changed(begin(draft), less), fewer);

    expect(undone(history).present).toEqual(less);
    expect(undone(undone(history)).present).toEqual(draft);
    // Nothing before the page opened the deck.
    expect(undone(undone(undone(history))).present).toEqual(draft);
    expect(redone(undone(undone(history))).present).toEqual(less);
  });

  it("forgets what was undone once something else is changed", () => {
    const history = changed(undone(changed(begin(draft), less)), fewer);

    expect(redone(history).present).toEqual(fewer);
    expect(undone(history).present).toEqual(draft);
  });

  it("undoes a name typed a letter at a time as one change", () => {
    const typed = ["I", "Iz", "Izz"].reduce(
      (history, name) => changed(history, { ...draft, name }, "name"),
      begin(draft)
    );

    expect(typed.present.name).toBe("Izz");
    expect(undone(typed).present).toEqual(draft);
    // A change of another kind ends the typing: the next name typed is another change.
    const after = changed(changed(typed, less), { ...less, name: "I" }, "name");
    expect(undone(after).present).toEqual(less);
  });

  it("is not changed by a change that changes nothing, which would be an undo that does nothing", () => {
    const history = changed(
      begin(draft),
      withQuantity(draft, "mainboard", 9, 1)
    );

    expect(history.past).toEqual([]);
  });
});

const card = (id: string, name: string): Card => ({
  id,
  name,
  set: "xln",
  collector_number: "65",
  lang: "en",
  layout: "normal",
  cmc: 1,
  type_line: "Instant",
  color_identity: ["U"]
});

describe("a draft the browser keeps", () => {
  const cards = [card(OPT, "Opt"), card(BOLT, "Lightning Bolt")];

  it("comes back as it was kept, with the cards it names and no others", () => {
    const kept = toKeep(
      withQuantity(draft, "mainboard", 0, 0),
      cards,
      "bafyrei-version",
      new Date("2026-12-17T10:00:00.000Z")
    );

    expect(readKept(JSON.stringify(kept))).toEqual({
      cid: "bafyrei-version",
      at: "2026-12-17T10:00:00.000Z",
      name: "Izzet Phoenix",
      slots: [
        opt(4, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
        opt(1, "sideboard")
      ],
      cards: [card(OPT, "Opt")]
    });
  });

  it("is no draft when what is kept is not one, so that a page never shows a deck it cannot read", () => {
    expect(readKept(null)).toBeUndefined();
    expect(readKept("not json")).toBeUndefined();
    // As an older page might have kept it.
    expect(readKept(JSON.stringify({ name: "Izzet Phoenix" }))).toBeUndefined();
  });
});
