// The rules of deck construction are written twice: in this package, and in the Lean project in `lean/` at the root of the repository, which states them from the Comprehensive Rules, each with the rule it cites, and proves that its checker accepts exactly the decks they describe. Here the two are given the same decks. Lean is not run: its verdicts are in src/generated/deck-verdicts.json, which `node lean/scripts/fixture.ts` writes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  check,
  formats,
  type Card,
  type Entry,
  type Problem
} from "../index.ts";

type Listed = readonly [quantity: number, name: string][];

interface Judged {
  name: string;
  format: string;
  commander?: Listed;
  mainboard: Listed;
  sideboard?: Listed;
  companion?: Listed;
  /** What Lean says. */
  legal: boolean;
  broken: readonly { rule: string; asks: string }[];
}

const {
  cards,
  decks
}: {
  cards: readonly (Card & { printed_name?: string })[];
  decks: readonly Judged[];
} = JSON.parse(
  readFileSync(
    join(import.meta.dirname, "../generated/deck-verdicts.json"),
    "utf8"
  )
);

// Which cards a format takes is not a rule of construction and Lean says nothing of it, so every card is legal everywhere here.
const legalities = Object.fromEntries(formats.map(({ key }) => [key, "legal"]));
const byName = new Map(
  cards.map((card) => [card.printed_name ?? card.name, { ...card, legalities }])
);
const entries = (listed: Listed = []): Entry[] =>
  listed.map(([quantity, name]) => ({
    quantity,
    name,
    card: byName.get(name)
  }));

// What each problem is called by the Lean rule that asks for the same thing. The codes that are left out are about a card's legality in the format, or about a card or a commander that no deck here has.
const asks: Partial<Record<Problem["code"], string>> = {
  "deck-size": "deck size",
  "sideboard-size": "sideboard size",
  "too-many-copies": "copies",
  "no-commander": "commander",
  "not-a-commander": "commander",
  "too-many-commanders": "commanders together",
  "colour-identity": "colour identity"
};

/** What this package finds wrong with the deck, in Lean's words. */
const found = (deck: Judged): string[] => {
  const format = formats.find(({ key }) => key === deck.format);
  if (!format) {
    throw new Error(`${deck.format} is not a format this package knows`);
  }
  const { problems } = check(
    {
      commander: entries(deck.commander),
      mainboard: entries(deck.mainboard),
      sideboard: entries(deck.sideboard),
      companion: entries(deck.companion)
    },
    format.key
  );
  return [
    ...new Set(problems.map(({ code }) => asks[code] ?? code))
  ].toSorted();
};

/** What Lean finds wrong with it. Scryfall counts a basic land type's colour in a card's colour identity, so this package has one problem for what the rules say twice (903.5c and 903.5d). */
const proved = (deck: Judged): string[] =>
  [
    ...new Set(
      deck.broken.map((rule) =>
        rule.asks === "basic land types" ? "colour identity" : rule.asks
      )
    )
  ].toSorted();

/** Where this package and Lean find different things wrong with the deck. */
const differs = (deck: Judged): boolean =>
  found(deck).join(", ") !== proved(deck).join(", ");

const led = formats.filter(({ commander }) => commander).map(({ key }) => key);
const constructed = formats
  .filter(({ commander }) => !commander)
  .map(({ key }) => key);

// The decks the two are known to disagree about, by the rule that settles it. In each of them lean/README.md reads the rule and finds this package wrong. Neither side is bent to the other: a deck leaves this list when `check` is corrected, and the test that expects its failure says so by failing then.
const disagreements = [
  {
    rule: "201.3b",
    wrong: "counts two interchangeable names of one card as two cards",
    decks: ["5 of a card under interchangeable names"],
    formats: constructed
  },
  {
    rule: "201.3b",
    wrong: "counts two interchangeable names of one card as two cards",
    decks: ["2 of a card under interchangeable names"],
    formats: led
  },
  {
    rule: "903.3",
    wrong: "takes any legendary card for a commander",
    decks: [
      "a Spacecraft with no power for a commander",
      "a legendary artifact for a commander"
    ],
    formats: led
  },
  {
    rule: "903.3",
    wrong: "takes a planeswalker for a commander outside Brawl",
    decks: ["a planeswalker for a commander"],
    formats: ["commander"]
  },
  {
    rule: "712.6a",
    wrong: "reads the back of a double-faced card for its commander",
    decks: ["a battle with a legendary creature on its back for a commander"],
    formats: led
  },
  {
    rule: "702.124k",
    wrong: "takes a Background no commander chose",
    decks: ["a Background alone", "a Background nobody chose"],
    formats: led
  },
  {
    rule: "702.124a",
    wrong: "takes any two commanders together",
    decks: [
      "two with no partner ability",
      "two of which one has partner",
      "two with different partner abilities",
      "two companions and no Doctor",
      "the same commander twice"
    ],
    formats: led
  },
  {
    rule: "903.12e",
    wrong: "keeps basic lands from a colourless commander in Brawl",
    decks: [
      "a colourless commander and Islands",
      "a colourless commander and Islands, some snow-covered"
    ],
    formats: ["standardbrawl", "brawl"]
  }
].flatMap(({ rule, wrong, decks: names, formats: where }) =>
  where.flatMap((format) =>
    names.map((name) => ({ name: `${format}: ${name}`, rule, wrong }))
  )
);

describe("the package's check beside the rules proved in Lean", () => {
  // Without this, a format added to the package, or a fixture written by half, would be compared with nothing and pass.
  it("is given decks of every format, some legal and some not, and one at least that breaks each rule", () => {
    const judged = (legal: boolean): Set<string> =>
      new Set(
        decks.filter((deck) => deck.legal === legal).map((deck) => deck.format)
      );
    const keys = new Set<string>(formats.map(({ key }) => key));
    expect(judged(true)).toEqual(keys);
    expect(judged(false)).toEqual(keys);
    expect(
      [
        ...new Set(
          decks.flatMap(({ broken }) =>
            broken.map((rule) => `${rule.rule} ${rule.asks}`)
          )
        )
      ].toSorted()
    ).toEqual([
      "100.2a copies",
      "100.2a deck size",
      "100.4a sideboard size",
      "702.124a commanders together",
      "903.12c commander",
      "903.12d deck size",
      "903.3 commander",
      "903.5a deck size",
      "903.5b copies",
      "903.5c colour identity",
      "903.5d basic land types"
    ]);
  });

  it("finds the same rules broken in every deck but the ones listed as disagreements", () => {
    const listed = new Set(disagreements.map(({ name }) => name));

    expect(
      decks
        .filter((deck) => !listed.has(deck.name) && differs(deck))
        .map((deck) => ({
          deck: deck.name,
          package: found(deck),
          lean: proved(deck)
        }))
    ).toEqual([]);
  });

  // Each is counted in the run's summary as an expected failure, so that the list is seen and not only kept.
  it.fails.each(disagreements)(
    "disagrees on $name: this package $wrong (CR $rule)",
    ({ name }) => {
      const deck = decks.find((judged) => judged.name === name);

      expect(deck && found(deck)).toEqual(deck && proved(deck));
    }
  );
});
