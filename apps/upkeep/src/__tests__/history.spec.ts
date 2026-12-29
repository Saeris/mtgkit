import type { ListedVersion } from "@mtgkit/decklist-tile/decks";
import { DECK_VERSION, type DeckVersion, type Slot } from "@mtgkit/lexicons";
import { describe, expect, it } from "vitest";
import { changesBetween, historyOf, restored } from "../history.ts";

const card = (
  name: string,
  quantity: number,
  section = "mainboard",
  more: Partial<Slot> = {}
): Slot => ({
  section,
  quantity,
  card: { $type: "dev.mtgkit.test.defs#cardRef", name },
  ...more
});

const printing = (name: string, scryfallId: string): Slot["card"] => ({
  $type: "dev.mtgkit.test.defs#printingRef",
  scryfallId,
  set: "grn",
  collectorNumber: "91",
  lang: "en",
  name
});

const phoenix = {
  name: "Izzet Phoenix",
  slots: [
    card("Arclight Phoenix", 4),
    card("Opt", 4),
    card("Blood Moon", 2, "sideboard")
  ]
};

describe("what changed between two versions of a deck", () => {
  // A card is the same card however its name is capitalised, as another tool or a list typed by hand may have it: said to have gone and come, four copies of a card that never left would head the history of a save that touched none.
  it("takes a card's name written in another case for the same card", () => {
    expect(
      changesBetween(phoenix, {
        ...phoenix,
        slots: [
          card("Arclight Phoenix", 4),
          card("opt", 4),
          card("Blood Moon", 2, "sideboard")
        ]
      })
    ).toMatchObject({ added: [], removed: [] });
  });

  // A history is read for what was put in and what was taken out. A card whose count changed is said by how many copies came or went, in the part of the deck they did.
  it("says the copies that came and the copies that went, each in its part of the deck", () => {
    expect(
      changesBetween(phoenix, {
        name: "Izzet Phoenix",
        slots: [
          card("Arclight Phoenix", 4),
          card("Opt", 1),
          card("Consider", 4),
          card("Blood Moon", 3, "sideboard"),
          card("Opt", 2, "sideboard")
        ]
      })
    ).toEqual({
      added: [
        { name: "Consider", quantity: 4, section: "mainboard" },
        { name: "Blood Moon", quantity: 1, section: "sideboard" },
        { name: "Opt", quantity: 2, section: "sideboard" }
      ],
      removed: [{ name: "Opt", quantity: 3, section: "mainboard" }],
      other: false
    });
  });

  it("says what a deck was called and is called now", () => {
    expect(changesBetween(phoenix, { ...phoenix, name: "Phoenix" })).toEqual({
      renamed: { from: "Izzet Phoenix", to: "Phoenix" },
      added: [],
      removed: [],
      other: false
    });
  });

  // A card is counted by its name, however many lines and printings its copies are spread over: two lines of two are four copies, and trading one printing for another takes no card out of the deck.
  it("counts a card's copies together, whichever lines and printings they are", () => {
    const split = {
      name: "Izzet Phoenix",
      slots: [
        {
          ...card("Arclight Phoenix", 2),
          card: printing("Arclight Phoenix", "a".repeat(36))
        },
        {
          ...card("arclight phoenix", 2),
          card: printing("Arclight Phoenix", "b".repeat(36))
        },
        card("Opt", 4),
        card("Blood Moon", 2, "sideboard")
      ]
    };

    // And yet the list is not the list it was, which is said without saying a card came or went.
    expect(changesBetween(phoenix, split)).toEqual({
      added: [],
      removed: [],
      other: true
    });
  });

  // The cards are the same and the deck is not: left unsaid, the version would be one in which nothing happened.
  it.each([
    ["the order of its cards", { slots: phoenix.slots.toReversed() }],
    [
      "a card's finish",
      {
        slots: [
          card("Arclight Phoenix", 4, "mainboard", { finish: "foil" }),
          ...phoenix.slots.slice(1)
        ]
      }
    ],
    ["its format", { format: "modern" }],
    ["what is said of it", { description: "Graveyard tempo." }]
  ])("says that something else changed when it was %s", (_what, change) => {
    expect(changesBetween(phoenix, { ...phoenix, ...change })).toEqual({
      added: [],
      removed: [],
      other: true
    });
  });
});

describe("a deck gone back to a version", () => {
  // Going back is to the deck as it was: what it has been given since, which the version had not, goes too. Kept, a description written last week would sit over a list from last month as if it had been there.
  it("is the version in all that says what the deck is, and the deck in everything else", () => {
    const source = { tool: "mtga", importedAt: "2026-12-01T09:00:00.000Z" };
    const forkedFrom = {
      uri: "at://did:plc:z72i7hdynmk6r22z27h6tvur/dev.mtgkit.test.deck/3mc",
      cid: "bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a"
    };

    expect(
      restored(
        {
          $type: "dev.mtgkit.test.deck",
          name: "Phoenix, rebuilt",
          format: "modern",
          description: "Now with Consider.",
          tags: ["tempo"],
          slots: [card("Consider", 4)],
          source,
          forkedFrom,
          createdAt: "2026-12-01T09:00:00.000Z",
          updatedAt: "2026-12-20T09:00:00.000Z"
        },
        { ...phoenix, format: "pioneer" }
      )
    ).toEqual({
      $type: "dev.mtgkit.test.deck",
      ...phoenix,
      format: "pioneer",
      source,
      forkedFrom,
      createdAt: "2026-12-01T09:00:00.000Z",
      updatedAt: "2026-12-20T09:00:00.000Z"
    });
  });
});

const alice = "did:plc:ewvi7nxzyoun6zhxrhs64oiz";
const cid = "bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a";
const address = (key: string): string => `at://${alice}/${DECK_VERSION}/${key}`;

const version = (
  key: string,
  parents: string[],
  more: Partial<DeckVersion> = {}
): ListedVersion => ({
  uri: address(key),
  cid,
  version: {
    $type: DECK_VERSION,
    deck: "3mcdeck",
    parents: parents.map((rkey) => ({ rkey, cid })),
    ...phoenix,
    createdAt: `2026-12-2${key}T09:00:00.000Z`,
    ...more
  }
});

describe("a deck's history, as its page lists it", () => {
  it("says of each version when it was saved, what its owner said of it and what it changed, and which the deck is at", () => {
    const history = historyOf(
      [
        version("3", ["2"], {
          message: "Back to four Opt",
          name: "Phoenix"
        }),
        version("2", ["1"], {
          name: "Phoenix",
          slots: [card("Arclight Phoenix", 4)]
        }),
        version("1", [])
      ],
      { head: "3", copied: false, whole: true }
    );

    expect(history).toEqual([
      {
        key: "3",
        at: "2026-12-23T09:00:00.000Z",
        message: "Back to four Opt",
        name: "Phoenix",
        cards: 10,
        from: "version",
        changes: {
          added: [
            { name: "Opt", quantity: 4, section: "mainboard" },
            { name: "Blood Moon", quantity: 2, section: "sideboard" }
          ],
          removed: [],
          other: false
        },
        current: true
      },
      {
        key: "2",
        at: "2026-12-22T09:00:00.000Z",
        name: "Phoenix",
        cards: 4,
        from: "version",
        changes: {
          renamed: { from: "Izzet Phoenix", to: "Phoenix" },
          added: [],
          removed: [
            { name: "Opt", quantity: 4, section: "mainboard" },
            { name: "Blood Moon", quantity: 2, section: "sideboard" }
          ],
          other: false
        },
        current: false
      },
      // The first version changed nothing: it is where the deck began.
      {
        key: "1",
        at: "2026-12-21T09:00:00.000Z",
        name: "Izzet Phoenix",
        cards: 10,
        from: "nothing",
        current: false
      }
    ]);
  });

  // Two browsers each saved over the same version. The later of the two was not made from the earlier, and what it changed is what it changed from the version it was made from: compared with the one listed under it, it would be said to have undone a change it never saw.
  it("compares a version with the one it was made from, and not the one listed after it", () => {
    const [second, first] = historyOf(
      [
        version("3", ["1"], {
          slots: [...phoenix.slots, card("Consider", 4)]
        }),
        version("2", ["1"], { slots: [card("Arclight Phoenix", 4)] }),
        version("1", [])
      ],
      { head: "3", copied: false, whole: true }
    );

    expect(second?.changes).toEqual({
      added: [{ name: "Consider", quantity: 4, section: "mainboard" }],
      removed: [],
      other: false
    });
    expect(first?.changes?.removed).toHaveLength(2);
  });

  // A version names only versions of its own deck, so that it is the same record wherever the deck is kept. That a deck is a copy is the deck's own to say, and its first version is then where it began as a copy, and not a deck first saved from nothing.
  it("says a copy's first version was made from something elsewhere, on the deck's word that it is a copy", () => {
    const copy = historyOf([version("1", [])], {
      head: "1",
      copied: true,
      whole: true
    });
    // A copy of another of its owner's decks, saved when a copy's first version named what it was copied from: read to the end, that is no version of this deck, and is what the copy was made from.
    const ownOtherDeck = historyOf([version("1", ["0"])], {
      head: "1",
      copied: true,
      whole: true
    });

    expect([copy[0]?.from, ownOtherDeck[0]?.from]).toEqual([
      "elsewhere",
      "elsewhere"
    ]);
  });

  // Every version was read, the deck is no copy, and the version one was made from is not among them: another tool deleted it. Said to be further back than was read, it would be looked for; said to be the deck's beginning, the history would begin where it does not.
  it("says the version before is gone, where all were read and it is not there", () => {
    const [oldest] = historyOf([version("2", ["1"])], {
      head: "2",
      copied: false,
      whole: true
    });

    expect(oldest).toMatchObject({ from: "gone" });
    expect(oldest).not.toHaveProperty("changes");
  });

  // The repository has more versions than were read, and the oldest one read was made from one that was not. It is not the deck's beginning, nor a copy of anything: saying either would be saying what is not known.
  it("says the version before was not read, where the history was cut short", () => {
    // A copy's too: what it was copied from is not what was not read.
    const [oldest] = historyOf([version("2", ["1"])], {
      head: "2",
      copied: true,
      whole: false
    });

    expect(oldest).toMatchObject({ from: "unread" });
    expect(oldest).not.toHaveProperty("changes");
  });
});
