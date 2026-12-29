import type { Slot } from "@mtgkit/lexicons";
import { mocks } from "@mtgkit/lexicons/mocks";
import type { Card } from "@mtgkit/scrykit/dataset";
import { describe, expect, it } from "vitest";
import {
  added,
  anyKept,
  begin,
  changed,
  copies,
  keyOf,
  moved,
  nameAt,
  numbered,
  printingOf,
  keeping,
  madeFrom,
  readKept,
  redone,
  same,
  deletedAt,
  savedAt,
  taken,
  toKeep,
  undone,
  draftOf,
  withFormat,
  withQuantity,
  type Draft
} from "../draft.ts";

const made = mocks();

// One printing of a card, the same wherever a test names it: a draft tells its rows apart by the printing each holds.
const printings = new Map<string, Slot["card"]>();
const printing = (
  name: string,
  scryfallId: string,
  quantity: number,
  section: string,
  more: Partial<Slot> = {}
): Slot => {
  const card =
    printings.get(scryfallId) ?? made.printingRef({ name, scryfallId });
  printings.set(scryfallId, card);
  return { card, quantity, section, ...more };
};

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

  it("is not so once the format the deck is for is another, which is a change to save as a card is", () => {
    // A deck says what it is for, and where it is listed follows from it: a format chosen and never saved would be a deck listed as it was.
    const pioneer = withFormat(draft, "pioneer");
    expect(pioneer.format).toBe("pioneer");
    expect(same(pioneer, draft)).toBe(false);
    expect(same(pioneer, withFormat(draft, "modern"))).toBe(false);
    expect(same(pioneer, { ...draft, format: "pioneer" })).toBe(true);
    // Taken away, it is the deck that never said: no format and an empty one are the same nothing.
    const none = withFormat(pioneer, "");
    expect(none).not.toHaveProperty("format");
    expect(same(none, draft)).toBe(true);
    expect(same({ ...draft, format: "" }, draft)).toBe(true);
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
      // Said even when it is none, so that it is told from a draft kept before drafts had one.
      format: "",
      cards: [card(OPT, "Opt")]
    });
  });

  it("comes back as a deck of the format it was kept with, and of the deck's own where it was kept before drafts had one", () => {
    const base = withFormat(draft, "pioneer");
    const keptAs = (format: string): ReturnType<typeof readKept> =>
      readKept(
        JSON.stringify(
          toKeep(
            withFormat(draft, format),
            cards,
            "bafyrei-version",
            new Date("2026-12-28T10:00:00.000Z")
          )
        )
      );
    const modern = keptAs("modern");
    expect(modern && draftOf(modern, base).format).toBe("modern");
    // A format taken away is a change that was made, and it comes back as one.
    const none = keptAs("");
    expect(none && draftOf(none, base)).not.toHaveProperty("format");
    // A draft an older page kept says nothing of the format: it changed cards, and the deck's format is not undone by it.
    const { format: _, ...older } = toKeep(
      draft,
      cards,
      "bafyrei-version",
      new Date("2026-12-17T10:00:00.000Z")
    );
    const read = readKept(JSON.stringify(older));
    expect(read && draftOf(read, base).format).toBe("pioneer");
    expect(read && same(draftOf(read, base), base)).toBe(true);
  });

  it("counts as made from the deck as it is when the draft that was being saved while it was made is that deck, and from the older version when the deck is another", () => {
    // A change made while a save was on its way is made to a version the save then replaces: kept with what was sent, it can be told from a draft the deck was changed under somewhere else, which is the one a person is warned about.
    const sent = withQuantity(draft, "mainboard", 0, 0);
    const kept = readKept(
      JSON.stringify(
        toKeep(
          draft,
          cards,
          "bafyrei-before",
          new Date("2026-12-22T10:00:00.000Z"),
          sent
        )
      )
    );
    expect(kept?.sent).toEqual({
      name: sent.name,
      slots: sent.slots,
      format: ""
    });

    expect(kept && madeFrom(kept, sent, "bafyrei-saved")).toBe("bafyrei-saved");
    // The deck is neither what was sent nor what the draft was made from: it was changed somewhere else since.
    expect(
      kept && madeFrom(kept, { ...sent, name: "Renamed" }, "bafyrei-other")
    ).toBe("bafyrei-before");
    // A draft kept with no save on its way is of the version it says.
    const plain = toKeep(draft, cards, "bafyrei-before", new Date());
    expect(plain).not.toHaveProperty("sent");
    expect(madeFrom(plain, sent, "bafyrei-saved")).toBe("bafyrei-before");
  });

  it("keeps a draft that differs from the deck, which is the draft last saved once there is one and not the deck the page began with", () => {
    const at = new Date("2026-12-22T10:00:00.000Z");
    const more = withQuantity(draft, "mainboard", 0, 0);
    // Before any save, the deck is the one the page was given.
    expect(keeping(draft, cards, "bafyrei-before", at, draft)).toBeUndefined();
    expect(keeping(more, cards, "bafyrei-before", at, draft)).toEqual(
      toKeep(more, cards, "bafyrei-before", at)
    );
    // After `more` was saved, the draft the page began with is a change to it, though nothing on the page differs from where it began: dropped, it would be lost with nothing said.
    expect(keeping(draft, cards, "bafyrei-before", at, draft, more)).toEqual(
      toKeep(draft, cards, "bafyrei-before", at, more)
    );
    expect(
      keeping(more, cards, "bafyrei-before", at, draft, more)
    ).toBeUndefined();
  });

  it("counts a save as gone through only where its answer is the deck's own page, since the draft is dropped on the strength of it", () => {
    const did = "did:plc:alice";
    expect(savedAt(`/at/${did}/3kabc`, did, "3kabc")).toBe(true);
    // The same address, as a browser may write it.
    expect(
      savedAt("https://upkeep.example/at/did%3Aplc%3Aalice/3kabc", did, "3kabc")
    ).toBe(true);
    // Someone whose sign-in ended is sent to the front page to sign in: nothing was saved, and the draft is all there is of their changes.
    expect(savedAt("/", did, "3kabc")).toBe(false);
    expect(savedAt("/?problem=ended", did, "3kabc")).toBe(false);
    // Nor is the editor's own page, another deck's, or no page at all.
    expect(savedAt(`/at/${did}/3kabc/edit`, did, "3kabc")).toBe(false);
    expect(savedAt(`/at/${did}/3kxyz`, did, "3kabc")).toBe(false);
    expect(savedAt(undefined, did, "3kabc")).toBe(false);
    expect(savedAt("/at/%E0%A4%A/3kabc", did, "3kabc")).toBe(false);
  });

  it("takes a delete for done only where its answer is the page a delete ends at, so that a deck still there keeps its changes", () => {
    // A delete that went through is answered with the list of decks.
    expect(deletedAt("/")).toBe(true);
    expect(deletedAt("https://upkeep.example/")).toBe(true);
    // Someone whose sign-in ended is sent there too, to sign in, and told why: nothing was deleted, and the changes kept for the deck are still theirs to go on with.
    expect(deletedAt("/?problem=undone")).toBe(false);
    expect(deletedAt("/?problem=ended")).toBe(false);
    // Nor is any other page a delete, or no page at all.
    expect(deletedAt("/at/did:plc:alice/3kabc")).toBe(false);
    expect(deletedAt(undefined)).toBe(false);
    expect(deletedAt("https://[")).toBe(false);
  });

  it("is no draft when what is kept is not one, so that a page never shows a deck it cannot read", () => {
    expect(readKept(null)).toBeUndefined();
    expect(readKept("not json")).toBeUndefined();
    // As an older page might have kept it.
    expect(readKept(JSON.stringify({ name: "Izzet Phoenix" }))).toBeUndefined();
  });

  it("is known to be kept by a page that cannot name whose it is, as the one someone signed out is shown, and only when it can be read", () => {
    // Someone whose save found them signed out is at the front page with nothing saved: that their changes are kept is all the page has to tell them, and it has no account to look by.
    const kept = JSON.stringify(
      toKeep(
        withQuantity(draft, "mainboard", 0, 0),
        cards,
        "bafyrei",
        new Date()
      )
    );
    const browser: Record<string, string> = {
      "upkeep:filters:did:plc:alice/3kabc": JSON.stringify({
        format: "modern"
      }),
      "upkeep:searches": "[]"
    };
    const read = (key: string): string | null => browser[key] ?? null;
    expect(anyKept(Object.keys(browser), read)).toBe(false);

    browser[keyOf("did:plc:alice", "3kabc")] = kept;
    expect(anyKept(Object.keys(browser), read)).toBe(true);

    // What an older page kept there, which no editor would bring back, is nothing to promise anybody.
    browser[keyOf("did:plc:alice", "3kabc")] = JSON.stringify({ name: "Opt" });
    expect(anyKept(Object.keys(browser), read)).toBe(false);
  });
});

describe("adding and taking away the cards a search found", () => {
  // A search finds cards, and shows each by the printing a bare name resolves to. A deck imported from Arena has the printings Arena named, which are rarely those: the same card must not become a second row of another printing.
  it("adds a copy to the slot the board has of the card, whichever printing that is", () => {
    const other = printingOf({
      id: "2a7e3e5c-0000-4000-8000-0000000000ff",
      name: "Opt",
      set: "fdn",
      collector_number: "512",
      lang: "en",
      layout: "normal",
      color_identity: ["U"]
    } as Card);

    expect(added(draft, "mainboard", "Opt", other)?.slots).toEqual([
      bolt(4, "mainboard"),
      opt(5, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
      opt(1, "sideboard")
    ]);
  });

  // A card moved partly to the sideboard is the same printing there: what another app said of the deck's own copies (their finish, their tags) is not said of the new ones.
  it("gives a board that has not got the card the printing another board has of it, as one plain copy", () => {
    expect(added(draft, "sideboard", "Lightning Bolt")?.slots.at(-1)).toEqual(
      bolt(1, "sideboard")
    );
    const side = added(draft, "maybeboard", "Opt")?.slots.at(-1);
    expect(side).toEqual(opt(1, "maybeboard"));
  });

  // A row of a search names a card and one id. A slot says more of a printing (its set, its number, its language), so a card new to the deck has to be looked up before it can be added, and the page is told so by getting nothing back.
  it("adds nothing of a card the deck has nowhere until its printing is known", () => {
    expect(added(draft, "mainboard", "Counterspell")).toBeUndefined();

    const counterspell = {
      id: "2a7e3e5c-0000-4000-8000-000000000003",
      oracle_id: "2a7e3e5c-0000-4000-8000-0000000000aa",
      name: "Counterspell",
      set: "dmr",
      collector_number: "45",
      lang: "en",
      layout: "normal",
      color_identity: ["U"]
    } as Card;
    expect(
      added(
        draft,
        "mainboard",
        "Counterspell",
        printingOf(counterspell)
      )?.slots.at(-1)
    ).toEqual({
      card: {
        $type: "dev.mtgkit.test.defs#printingRef",
        scryfallId: counterspell.id,
        set: "dmr",
        collectorNumber: "45",
        lang: "en",
        name: "Counterspell",
        oracleId: "2a7e3e5c-0000-4000-8000-0000000000aa"
      },
      quantity: 1,
      section: "mainboard"
    });
  });

  // A number pressed on a card is how many of it the board is to have: four presses of "one more" in one, and one step to undo.
  it("leaves a board with the number of copies asked for, of the slot it has or of a new one, and without the card at none", () => {
    expect(numbered(draft, "mainboard", "Opt", 2)?.slots).toEqual([
      bolt(4, "mainboard"),
      opt(2, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
      opt(1, "sideboard")
    ]);
    // A board that has not got the card gets it as `added` gives it: the printing another board has.
    expect(
      numbered(draft, "sideboard", "Lightning Bolt", 3)?.slots.at(-1)
    ).toEqual(bolt(3, "sideboard"));
    expect(numbered(draft, "sideboard", "Opt", 0)?.slots).toEqual([
      bolt(4, "mainboard"),
      opt(4, "mainboard", { finish: "foil", tags: ["Cantrips"] })
    ]);
    // None of a card the board has not is the deck as it was, and some of a card the deck has nowhere waits for its printing.
    expect(numbered(draft, "sideboard", "Lightning Bolt", 0)).toBe(draft);
    expect(numbered(draft, "mainboard", "Counterspell", 4)).toBeUndefined();
  });

  // The number on a card found counts every printing of it a board has, so the number asked for has to as well: with a foil pair and a plain one, "4" that set only the first printing would leave five and say four.
  it("counts every printing of the card a board has toward the number asked for, adding to the first and taking from the last", () => {
    const PLAIN = "2a7e3e5c-0000-4000-8000-000000000003";
    const two: Draft = {
      ...draft,
      slots: [
        opt(2, "mainboard", { finish: "foil" }),
        bolt(4, "mainboard"),
        printing("Opt", PLAIN, 1, "mainboard"),
        opt(1, "sideboard")
      ]
    };
    expect(numbered(two, "mainboard", "Opt", 4)?.slots).toEqual([
      opt(3, "mainboard", { finish: "foil" }),
      bolt(4, "mainboard"),
      printing("Opt", PLAIN, 1, "mainboard"),
      opt(1, "sideboard")
    ]);
    expect(numbered(two, "mainboard", "Opt", 2)?.slots).toEqual([
      opt(2, "mainboard", { finish: "foil" }),
      bolt(4, "mainboard"),
      opt(1, "sideboard")
    ]);
    expect(numbered(two, "mainboard", "Opt", 1)?.slots).toEqual([
      opt(1, "mainboard", { finish: "foil" }),
      bolt(4, "mainboard"),
      opt(1, "sideboard")
    ]);
    expect(numbered(two, "mainboard", "Opt", 0)?.slots).toEqual([
      bolt(4, "mainboard"),
      opt(1, "sideboard")
    ]);
  });

  it("takes one copy from the board named and no other, and the card out of it at none", () => {
    expect(taken(draft, "mainboard", "Opt").slots).toEqual([
      bolt(4, "mainboard"),
      opt(3, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
      opt(1, "sideboard")
    ]);
    expect(taken(draft, "sideboard", "Opt").slots).toEqual([
      bolt(4, "mainboard"),
      opt(4, "mainboard", { finish: "foil", tags: ["Cantrips"] })
    ]);
    // A card the board has not is nothing to take.
    expect(taken(draft, "sideboard", "Lightning Bolt")).toBe(draft);
  });

  // What a card's picture in the search says of the deck: how many it has, and where.
  it("counts the copies of each card on each board by the card's name", () => {
    const counted = copies(draft);
    expect([...(counted.get("Opt") ?? [])]).toEqual([
      ["mainboard", 4],
      ["sideboard", 1]
    ]);
    expect(counted.get("Lightning Bolt")?.get("sideboard")).toBeUndefined();
    expect(counted.has("Counterspell")).toBe(false);
  });

  // What is said of a change to a row names the row's card: a row is counted in its own board, as the page counts it, and not among every slot of the deck.
  it("names the card of a board's row, counted in that board", () => {
    expect(nameAt(draft, "mainboard", 0)).toBe("Lightning Bolt");
    expect(nameAt(draft, "sideboard", 0)).toBe("Opt");
    expect(nameAt(draft, "sideboard", 1)).toBeUndefined();
  });
});
