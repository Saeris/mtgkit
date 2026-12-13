import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  getCardCollection,
  type CardIdentifier
} from "../cards/get-card-collection.ts";
import { searchCards } from "../cards/search-cards.ts";
import { pages } from "../list.ts";
import card from "../__fixtures__/card.json" with { type: "json" };
import search from "../__fixtures__/search-cards.json" with { type: "json" };
import { fake, json } from "./fake.ts";

/** `count` printings, each by set and collector number, as a deck's cards are asked for. */
const printings = (count: number): CardIdentifier[] =>
  Array.from({ length: count }, (_, at) => ({
    set: "tst",
    collector_number: String(at + 1)
  }));

/** Scryfall's /cards/collection as a test has it: a card for each identifier whose collector number is even, and the odd ones not found. */
const collectionAnswers = (body: unknown): Response => {
  const { identifiers } = body as { identifiers: CardIdentifier[] };
  const found = identifiers.filter(
    (identifier) =>
      "collector_number" in identifier &&
      Number(identifier.collector_number) % 2 === 0
  );
  return json({
    object: "list",
    not_found: identifiers.filter((identifier) => !found.includes(identifier)),
    data: found.map((identifier) => ({ ...card, ...identifier }))
  });
};

describe("a collection of more cards than Scryfall takes at once", () => {
  it("is sent 75 identifiers at a time, one request after another at the collection's pace, and its answers made one, since Scryfall refuses more than 75 and a client that asks faster than twice a second", async () => {
    const { scryfall, sent, settle } = fake(({ body }) =>
      collectionAnswers(body)
    );
    const result = await settle(
      getCardCollection(scryfall, { identifiers: printings(160) })
    );

    expect(
      sent.map(({ at, body }) => [
        at,
        (body as { identifiers: unknown[] }).identifiers.length
      ])
    ).toEqual([
      [0, 75],
      [500, 75],
      [1000, 10]
    ]);
    const { data, not_found: notFound } =
      result.status === "fulfilled"
        ? result.value
        : { data: [], not_found: [] };
    // Every card found and every identifier not found, in the order asked for, across the three answers.
    expect(data.map(({ collector_number }) => collector_number)).toEqual(
      Array.from({ length: 80 }, (_, at) => String((at + 1) * 2))
    );
    expect(notFound).toEqual(
      printings(160).filter((_, at) => (at + 1) % 2 === 1)
    );
  });

  // A program that keeps a few of a card's fields need not spend the time reading all of them, nor have a card refused for one it never reads.
  it("reads each card of every answer with the schema it is given, in place of the whole card's", async () => {
    const { scryfall, settle } = fake(({ body }) => {
      const { identifiers } = body as { identifiers: CardIdentifier[] };
      return json({
        object: "list",
        // Nothing of a card but what it is asked for by, which the whole card's schema refuses.
        data: identifiers.filter(
          (identifier) =>
            "collector_number" in identifier &&
            Number(identifier.collector_number) % 2 === 0
        )
      });
    });
    const result = await settle(
      getCardCollection(
        scryfall,
        { identifiers: printings(160) },
        v.object({ collector_number: v.string() })
      )
    );

    expect(result).toEqual({
      status: "fulfilled",
      value: {
        object: "list",
        data: Array.from({ length: 80 }, (_, at) => ({
          collector_number: String((at + 1) * 2)
        })),
        not_found: []
      }
    });
  });

  it("asks nothing for no identifiers", async () => {
    const { scryfall, sent, settle } = fake(({ body }) =>
      collectionAnswers(body)
    );
    const result = await settle(
      getCardCollection(scryfall, { identifiers: [] })
    );

    expect(result).toEqual({
      status: "fulfilled",
      value: { object: "list", data: [], not_found: [] }
    });
    expect(sent).toHaveLength(0);
  });

  it("refuses a name and a collector number together before anything is sent, since Scryfall takes no such identifier and answers 400 for the whole request", async () => {
    const { scryfall, sent, settle } = fake(({ body }) =>
      collectionAnswers(body)
    );
    const result = await settle(
      getCardCollection(scryfall, {
        identifiers: [
          ...printings(3),
          // Each key is one an identifier can have, so the types let it through.
          { name: "Fire // Ice", collector_number: "1" }
        ]
      })
    );

    expect(result.status).toBe("rejected");
    expect(sent).toHaveLength(0);
  });
});

/** A search of three pages, the last without a next one. */
const searchAnswers = ({ url }: { url: URL }): Response => {
  const page = Number(url.searchParams.get("page") ?? "1");
  return json({ ...search, has_more: page < 3, data: [search.data[0]] });
};

describe("reading every page of a list", () => {
  it("asks for each page in turn, at the pace of the endpoint it reads, until Scryfall says there are no more", async () => {
    const { scryfall, sent, settle } = fake(searchAnswers);
    const read = async (): Promise<number> => {
      let count = 0;
      for await (const { data } of pages(async (page) =>
        searchCards(scryfall, { q: "t:goblin", page })
      )) {
        count += data.length;
      }
      return count;
    };
    const result = await settle(read());

    expect(result).toEqual({ status: "fulfilled", value: 3 });
    expect(
      sent.map(({ at, url }) => [at, url.searchParams.get("page")])
    ).toEqual([
      [0, "1"],
      [500, "2"],
      [1000, "3"]
    ]);
  });

  it("asks for no page before it is wanted, so that a reader who stops early spends no more requests", async () => {
    const { scryfall, sent, settle } = fake(searchAnswers);
    const reader = pages(async (page) =>
      searchCards(scryfall, { q: "t:goblin", page })
    );
    await settle(reader.next());
    await settle(reader.return());

    expect(sent).toHaveLength(1);
  });
});
