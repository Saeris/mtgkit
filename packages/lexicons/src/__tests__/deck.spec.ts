import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  DECK,
  DECK_VERSION,
  DECKBOX,
  deck,
  deckVersion,
  documents
} from "../index.ts";

const printing = {
  $type: "dev.mtgkit.test.defs#printingRef",
  scryfallId: "116ce944-6871-4f51-a889-d9c4a5d7cff2",
  set: "dom",
  collectorNumber: "81",
  lang: "en",
  name: "Cast Down",
  oracleId: "cdaab6b0-1a2d-4809-8e6b-56013acd8f78"
};

const record = (slots: unknown[]): unknown => ({
  $type: "dev.mtgkit.test.deck",
  slots,
  createdAt: "2026-12-09T20:14:03Z"
});

describe("dev.mtgkit.test.deck", () => {
  it("accepts the deck SPEC.md §4.2 gives as its example", () => {
    const example = {
      $type: "dev.mtgkit.test.deck",
      name: "Grixis Gyruda",
      slots: [
        { section: "mainboard", quantity: 4, card: printing },
        {
          section: "companion",
          quantity: 1,
          card: {
            $type: "dev.mtgkit.test.defs#printingRef",
            scryfallId: "97eb1804-6fd8-4917-af36-87fdfce39d3a",
            set: "iko",
            collectorNumber: "221",
            lang: "en",
            name: "Gyruda, Doom of Depths",
            oracleId: "25eaa977-ca85-4f8d-8be5-9297a3edb14f"
          }
        }
      ],
      source: { tool: "mtga", importedAt: "2026-12-09T20:14:03Z" },
      createdAt: "2026-12-09T20:14:03Z"
    };

    expect(v.parse(deck, example)).toEqual(example);
  });

  // An Arena export without an About block has no name, and a round trip must not invent one.
  it("accepts a deck with no name and no cards", () => {
    expect(v.is(deck, record([]))).toBe(true);
  });

  // A line without a set and number names a card, not a printing.
  it("accepts a card known only by name", () => {
    const slot = {
      section: "mainboard",
      quantity: 4,
      card: { $type: "dev.mtgkit.test.defs#cardRef", name: "Lightning Bolt" }
    };

    expect(v.is(deck, record([slot]))).toBe(true);
  });

  // The vocabularies are open so that a section Wizards adds later does not make every deck that uses it invalid.
  it("accepts a section outside the known values", () => {
    const slot = { section: "dungeons", quantity: 1, card: printing };

    expect(v.is(deck, record([slot]))).toBe(true);
  });

  // The card union is open: a custom-card reference from a later version must survive in a reader that does not know it.
  it("keeps a card of a type it does not know", () => {
    const card = {
      $type: "dev.mtgkit.test.defs#customCardRef",
      rkey: "3n4ddh66f3222"
    };
    const parsed = v.parse(
      deck,
      record([{ section: "mainboard", quantity: 1, card }])
    );

    expect(parsed.slots[0]?.card).toEqual(card);
  });

  it("refuses a slot with no copies", () => {
    const slot = { section: "mainboard", quantity: 0, card: printing };

    expect(v.is(deck, record([slot]))).toBe(false);
  });

  // 36 bytes exactly: a truncated id would resolve to nothing, silently.
  it("refuses a Scryfall id of the wrong length", () => {
    const card = { ...printing, scryfallId: printing.scryfallId.slice(1) };

    expect(
      v.is(deck, record([{ section: "mainboard", quantity: 1, card }]))
    ).toBe(false);
  });
});

// A record as it was at one moment, in someone's repository: its address and the hash of what was there.
const ref = (collection: string, rkey: string): unknown => ({
  uri: `at://did:plc:ewvi7nxzyoun6zhxrhs64oiz/${collection}/${rkey}`,
  cid: "bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a"
});

// One of a deck's own versions as it was, named from the deck's records: its key, and the hash of what was there.
const own = (rkey: string): unknown => ({
  rkey,
  cid: "bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a"
});

describe("a deck's history", () => {
  // A deck says which of its versions it is now, and which deck it was copied from. Without the first its history cannot be found from it; without the second a copy is a deck that came from nowhere.
  it("accepts a deck that names the version it is now and what it was forked from", () => {
    const forked = {
      $type: "dev.mtgkit.test.deck",
      slots: [],
      head: own("3mcs2xgkq5k2a"),
      forkedFrom: ref("dev.mtgkit.test.deckVersion", "3mcrzzzzzzz2a"),
      createdAt: "2026-12-24T08:00:00Z"
    };

    expect(v.parse(deck, forked)).toEqual(forked);
  });

  // The reference is to a record as it was, and a key alone names whatever is there now: a head that could come to mean a later version is no head.
  it("refuses a head that does not say which content it names", () => {
    expect(
      v.is(deck, {
        $type: "dev.mtgkit.test.deck",
        slots: [],
        createdAt: "2026-12-09T20:14:03Z",
        head: { rkey: "3mcs2xgkq5k2a" }
      })
    ).toBe(false);
  });

  // A deck is moved between its owner's repository and a space, where its address is another. Were its records to name one another by address, each would be a different record after the move, with a different CID, and the history that says what was made from what would name CIDs that are nowhere: so what is in the same place is named by its key alone, and a record that says where is refused.
  it("refuses a deck's own version named by where it is, in the deck and in a version", () => {
    expect(
      v.is(deck, {
        $type: "dev.mtgkit.test.deck",
        slots: [],
        createdAt: "2026-12-09T20:14:03Z",
        head: ref("dev.mtgkit.test.deckVersion", "3mcs2xgkq5k2a")
      })
    ).toBe(false);
    expect(
      v.is(deckVersion, {
        $type: "dev.mtgkit.test.deckVersion",
        deck: "3mcs2xgkq5j2a",
        parents: [ref("dev.mtgkit.test.deckVersion", "3mcs2xgkq5k2a")],
        slots: [],
        createdAt: "2026-12-24T08:00:00Z"
      })
    ).toBe(false);
  });

  it("accepts a deck's first version, which was made from nothing", () => {
    const first = {
      $type: "dev.mtgkit.test.deckVersion",
      deck: "3mcs2xgkq5j2a",
      parents: [],
      name: "Grixis Gyruda",
      slots: [{ section: "mainboard", quantity: 4, card: printing }],
      createdAt: "2026-12-24T08:00:00Z"
    };

    expect(v.parse(deckVersion, first)).toEqual(first);
  });

  it("accepts a version made from another of the deck's, and says what changed", () => {
    const made = {
      $type: "dev.mtgkit.test.deckVersion",
      deck: "3mcs2xgkq5j2a",
      parents: [own("3mcs2xgkq5k2a")],
      slots: [],
      message: "Cut the Opts for more removal",
      createdAt: "2026-12-24T08:00:00Z"
    };

    expect(v.parse(deckVersion, made)).toEqual(made);
  });

  // A version that names no deck is a list of cards that belongs to nothing, and one with no word on what it was made from cannot be told from a first version.
  it.each(["deck", "parents"])("refuses a version without its %s", (field) => {
    const whole: Record<string, unknown> = {
      $type: "dev.mtgkit.test.deckVersion",
      deck: "3mcs2xgkq5j2a",
      parents: [],
      slots: [],
      createdAt: "2026-12-24T08:00:00Z"
    };

    expect(v.is(deckVersion, whole)).toBe(true);
    expect(
      v.is(
        deckVersion,
        Object.fromEntries(
          Object.entries(whole).filter(([key]) => key !== field)
        )
      )
    ).toBe(false);
  });
});

// The fields a record's document gives it.
const properties = (document: unknown): Record<string, unknown> =>
  v.parse(
    v.object({
      defs: v.object({
        main: v.object({
          record: v.object({
            properties: v.record(v.string(), v.unknown())
          })
        })
      })
    }),
    document
  ).defs.main.record.properties;

describe("the generated Lexicon documents", () => {
  // The JSON is what other apps and a PDS read. If it drifts from the schemas, records this package accepts could be refused elsewhere.
  it("are what the schemas convert to now", () => {
    for (const document of documents) {
      const file = join(
        import.meta.dirname,
        "../generated/lexicons",
        `${document.id.replaceAll(".", "/")}.json`
      );

      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(document);
    }
  });

  it("declare the deck as a record keyed by TID whose slots refer to the shared definitions", () => {
    const [, deckDocument] = documents;

    expect(deckDocument).toMatchObject({
      id: "dev.mtgkit.test.deck",
      defs: {
        main: { type: "record", key: "tid" },
        slot: {
          properties: {
            card: {
              type: "union",
              refs: [
                "dev.mtgkit.test.defs#cardRef",
                "dev.mtgkit.test.defs#printingRef"
              ]
            },
            section: { type: "ref", ref: "dev.mtgkit.test.defs#section" }
          }
        }
      }
    });
  });

  // A version is the deck as it was: what a deck can say of itself, a version of it can keep, in the same words, or going back to a version would lose whatever the version had no field for.
  it("give a version every field that says what a deck is, as the deck has it", () => {
    const [, deckDocument, versionDocument] = documents;
    const { source, head, forkedFrom, createdAt, updatedAt, ...is } =
      properties(deckDocument);

    expect(Object.keys(is)).toEqual([
      "name",
      "format",
      "description",
      "tags",
      "slots"
    ]);
    // The deck's document names its own definitions by `#`, and another document names them in full.
    expect(properties(versionDocument)).toMatchObject(
      JSON.parse(JSON.stringify(is).replaceAll('"#', '"dev.mtgkit.test.deck#'))
    );
    // And says what it was made from as the deck's own versions as they were, by their keys.
    expect(versionDocument).toMatchObject({
      id: "dev.mtgkit.test.deckVersion",
      defs: {
        main: {
          type: "record",
          key: "tid",
          record: {
            required: ["deck", "parents", "slots", "createdAt"],
            properties: {
              parents: {
                type: "array",
                items: { type: "ref", ref: "dev.mtgkit.test.defs#versionRef" }
              }
            }
          }
        }
      }
    });
  });
});

describe("dev.mtgkit.test.deckbox", () => {
  // An app asks an account for a kind of space by its name alone, and is then let write the collections the kind declares. A deck is two kinds of record, the deck and each of its versions: were either missing here, a private deck could be saved and its history refused, or the other way about.
  it("declares every record a deck is written as, so that leave for the space is leave to keep a whole deck in it", () => {
    const records = documents.flatMap(({ id, defs }) =>
      "main" in defs && defs.main.type === "record" ? [id] : []
    );
    const declared = documents.find(({ id }) => id === DECKBOX);

    expect(records).toEqual([DECK, DECK_VERSION]);
    expect(declared).toMatchObject({
      defs: { main: { type: "space", key: "any", collections: records } }
    });
  });

  // What a private deck was copied from may be private too, and its address is then one in a space, which is not an `at://` one. Were a reference only ever an address in a repository, a copy of a private deck could not say what it is a copy of.
  it("lets a deck name what it was copied from where that is in a space", () => {
    const space = `at:space/did:plc:ewvi7nxzyoun6zhxrhs64oiz/${DECKBOX}/self/did:plc:ewvi7nxzyoun6zhxrhs64oiz`;
    const cid = "bafyreib2rxk3rh6kzwq5uyhtxgfvhcbjmsxqz7sozhwbjgm4ifxspvczvi";

    expect(
      v.safeParse(deck, {
        $type: DECK,
        slots: [],
        head: { rkey: "3n5s2udjnzs24", cid },
        forkedFrom: { uri: `${space}/${DECK_VERSION}/3n5s2udjnzs23`, cid },
        createdAt: "2026-12-28T20:14:03Z"
      }).success
    ).toBe(true);
  });
});
