import type { Board, Row } from "@mtgkit/decklist-tile/decks";
import { describe, expect, it } from "vitest";
import type { Legality } from "../legality.ts";
import { bandOf, reportOf, type Check, type Report } from "../report.ts";

// A row of a deck's view, with what the checks read of it.
const row = (
  name: string,
  quantity: number,
  group: string,
  more: Partial<Row> & { type?: string } = {}
): Row => {
  const { type = group === "Lands" ? "Land" : "Sorcery", ...rest } = more;
  return {
    quantity,
    name,
    group,
    manaValue: 0,
    costs: [],
    rarity: "rare",
    card: {
      url: "https://scryfall.com",
      faces: [{ name, cost: [], type, text: "", stats: "" }]
    },
    ...rest
  };
};
const islands = (quantity: number): Row =>
  row("Island", quantity, "Lands", {
    makes: ["U"],
    type: "Basic Land — Island"
  });
// Lands that make no colour, to have a deck's lands right and a colour's sources short.
const wastes = (quantity: number): Row =>
  row("Wastes", quantity, "Lands", { type: "Basic Land" });
// Spells that ask for no colour, to make a deck up to its size at a mana value.
const filler = (quantity: number, value = 3): Row =>
  row(`Filler of ${value}`, quantity, "Sorceries", {
    manaValue: value,
    costs: [[`{${value}}`]]
  });
const opt = row("Opt", 1, "Sorceries", { manaValue: 1, costs: [["{U}"]] });
const boards = (main: Row[], others: Record<string, Row[]> = {}): Board[] => [
  { key: "mainboard", title: "Main deck", rows: main },
  ...Object.entries(others).map(([key, rows]) => ({ key, title: key, rows }))
];

const says = (
  format: string,
  name: string,
  faults: Legality["faults"] = [],
  shape: string[] = []
): Legality => ({
  format,
  name,
  legal: faults.length + shape.length === 0,
  count: faults.length + shape.length,
  shape,
  faults
});
const modern = says("modern", "Modern");
const legacy = says("legacy", "Legacy");
const banned = says("modern", "Modern", [
  { code: "banned", cards: ["Treasure Cruise"], more: 0 },
  { code: "not-legal", cards: ["Brainstorm", "Ponder"], more: 3 }
]);

// Sixty cards of spells of three mana want about 25 lands, by the lands formula (mana.spec.ts).
const sixty = (lands: number, cards = 60): Board[] =>
  boards([islands(lands), filler(cards - lands)]);
const part = (report: Report | undefined, which: string) =>
  report?.parts.find((one) => one.part === which);
const check = (
  report: Report | undefined,
  which: string,
  id: string
): Check | undefined =>
  part(report, which)?.checks.find((one) => one.id === id);

// The check a sixty-card deck of so many lands gets for them, the one a deck of so many cards gets for its size, and the report of a deck with so many cards beside it.
const landsOf = (count: number): Check | undefined =>
  check(reportOf(sixty(count), [modern]), "mana", "lands");
const sizeOf = (cards: number): Check | undefined =>
  check(reportOf(sixty(25, cards), [modern]), "format", "size");
const sided = (cards: number): Report | undefined =>
  reportOf(
    boards(
      [islands(25), filler(35)],
      cards === 0 ? {} : { sideboard: [filler(cards, 2)] }
    ),
    [modern]
  );

// A score is read as a colour and a word before it is read as a number, so where the words change is what a deck's builder is told: Lighthouse's own lines, which people know.
describe("how a score reads", () => {
  it("is good from 90, needs work from 50, and is poor under that", () => {
    expect([100, 90, 89, 50, 49, 0].map(bandOf)).toEqual([
      "good",
      "good",
      "fair",
      "fair",
      "poor",
      "poor"
    ]);
  });
});

// The report tells a deck's builder what to change. A check that is short without a way to put it right says only that something is wrong, and one that passed with advice under it tells them to change what is right.
describe("a deck's report", () => {
  it("is whole marks, with nothing to put right, for a deck whose mana is as asked and that is legal at its format's fewest cards", () => {
    const report = reportOf(sixty(25), [modern]);
    expect(report).toMatchObject({ score: 100, band: "good" });
    expect(report?.parts.map(({ part: name, score }) => [name, score])).toEqual(
      [
        ["mana", 100],
        ["format", 100]
      ]
    );
    expect(
      report?.parts.flatMap(({ checks }) => checks).filter(({ fix }) => fix)
    ).toEqual([]);
  });

  it("is nothing for a deck barely begun, of which every figure would be wrong", () => {
    expect(reportOf(boards([islands(39)]), [modern])).toBeUndefined();
    expect(reportOf(boards([islands(40)]), [modern])).toBeDefined();
  });

  it("says nothing of the mana of a deck with a card that is not known, and still says whether it can be played", () => {
    const { card: _, ...unknown } = filler(1);
    const report = reportOf(boards([islands(25), filler(34), unknown]), [
      modern
    ]);
    expect(report?.parts.map(({ part: name }) => name)).toEqual(["format"]);
    // With no format to say anything of it either, there is nothing to report.
    expect(
      reportOf(boards([islands(25), filler(34), unknown]), [])
    ).toBeUndefined();
  });
});

describe("the mana part", () => {
  it("scores the lands by how far they are from what the costs ask for, and says which way to go: more where there are too few, fewer where there are too many", () => {
    expect(landsOf(25)).toMatchObject({ status: "pass", score: 1 });
    expect(landsOf(25)?.fix).toBeUndefined();
    expect(landsOf(22)).toMatchObject({ status: "warning" });
    expect(landsOf(22)?.fix).toMatch(/^Add about 3 lands/u);
    expect(landsOf(20)).toMatchObject({ status: "error" });
    expect(landsOf(28)?.fix).toMatch(/^Cut about 3 lands/u);
    expect(landsOf(30)).toMatchObject({ status: "error" });
    // Nearer is always better, and never worse.
    const scores = [20, 22, 25].map((count) => landsOf(count)?.score ?? 0);
    expect(scores).toEqual(scores.toSorted((a, b) => a - b));
  });

  it("scores a colour's sources against the spell that asks the most of it, names the spell and its cost, and says how many more lands are to make the colour", () => {
    // A spell of one blue mana asks for 14 blue sources in sixty cards; twelve of this deck's 25 lands make blue.
    const report = reportOf(
      boards([islands(12), wastes(13), opt, filler(34)]),
      [modern]
    );
    expect(check(report, "mana", "sources-U")).toEqual({
      id: "sources-U",
      title: "Blue sources",
      status: "warning",
      score: 0.5,
      weight: 2,
      finding: "12 of 14 for Opt",
      cost: ["{U}"],
      fix: "Have 2 more lands make blue mana, as a land of two colours does for both, or play fewer spells that ask as much of it as Opt does."
    });
    // The lands are right, and count for three to the sources' two: (3 × 1 + 2 × 0.5) ÷ 5.
    expect(part(report, "mana")).toMatchObject({ score: 80, band: "fair" });
    // The deck's score is the mean of its parts': mana's 80 and the format's 100.
    expect(report).toMatchObject({ score: 90, band: "good" });
  });

  it("says how the first turns go as a note, which is scored nothing: there is no figure they are right or wrong against", () => {
    const report = reportOf(sixty(25), [modern]);
    expect(check(report, "mana", "draws")).toMatchObject({
      status: "note",
      weight: 0
    });
    expect(check(report, "mana", "draws")?.score).toBeUndefined();
  });
});

describe("the format part", () => {
  it("passes a deck that is legal somewhere, and names where", () => {
    expect(
      check(reportOf(sixty(25), [banned, legacy]), "format", "legal")
    ).toMatchObject({ status: "pass", finding: "Legal in Legacy." });
    expect(
      check(
        reportOf(sixty(25), [modern, legacy, says("vintage", "Vintage")]),
        "format",
        "legal"
      )?.finding
    ).toBe("Legal in Modern, Legacy and Vintage.");
  });

  it("holds a deck against the format it is being built for, where a page knows one, and says what keeps it out", () => {
    expect(
      check(reportOf(sixty(25), [banned, legacy], "modern"), "format", "legal")
    ).toMatchObject({
      status: "error",
      score: 0,
      finding: "Not legal in Modern: 2 to put right.",
      fix: "Treasure Cruise: banned. Brainstorm, Ponder, 3 more: not in the format."
    });
  });

  it("holds a deck that is legal nowhere against the format it is nearest to, since that is the one a few changes reach", () => {
    const short = says(
      "legacy",
      "Legacy",
      [],
      ["A Legacy deck has at least 60 cards. This one has 59."]
    );
    expect(
      check(reportOf(sixty(25), [banned, short]), "format", "legal")
    ).toMatchObject({
      status: "error",
      finding:
        "Not legal in any format. Legacy is the nearest: 1 to put right.",
      fix: "A Legacy deck has at least 60 cards. This one has 59."
    });
  });

  it("takes marks off for each card over the fewest a deck can have, and says what the cards over cost", () => {
    expect(sizeOf(60)).toMatchObject({
      status: "pass",
      finding: "60 cards, the fewest it can have."
    });
    expect(sizeOf(62)).toMatchObject({
      status: "warning",
      score: 0.7,
      finding: "62 cards, 2 more than it has to have.",
      fix: "Cut 2 cards: each one over 60 makes every other card a little rarer. A card the deck has four of is in a first seven 40 times in 100 at 60 cards, and 39 at 62."
    });
    expect(sizeOf(64)).toMatchObject({ status: "error" });
    expect(sizeOf(80)?.score).toBe(0);
  });

  it("leaves a deck's size to its format where the format says it exactly, as one with a commander does, and where the deck is short of it", () => {
    const commander = says("commander", "Commander");
    expect(
      check(reportOf(sixty(40, 105), [commander]), "format", "size")
    ).toBeUndefined();
    const short = says(
      "modern",
      "Modern",
      [],
      ["A Modern deck has at least 60 cards. This one has 50."]
    );
    expect(
      check(reportOf(sixty(20, 50), [short]), "format", "size")
    ).toBeUndefined();
  });

  it("notes a deck with no sideboard and scores it nothing, passes a full one, and says how many more a begun one can have", () => {
    expect(check(sided(0), "format", "sideboard")).toMatchObject({
      status: "note",
      weight: 0
    });
    expect(part(sided(0), "format")?.score).toBe(100);
    expect(check(sided(15), "format", "sideboard")).toMatchObject({
      status: "pass",
      finding: "15 cards, all it can have."
    });
    expect(check(sided(9), "format", "sideboard")).toMatchObject({
      status: "warning",
      finding: "9 of the 15 cards it can have.",
      fix: "Add 6 more cards: every one is an answer you could bring in after the first game."
    });
    // Legal counts for three, and size and sideboard for one each: (3 + 1 + 0.7) ÷ 5.
    expect(part(sided(9), "format")?.score).toBe(94);
    // A companion is one of the sideboard's cards.
    expect(
      check(
        reportOf(
          boards([islands(25), filler(35)], {
            sideboard: [filler(14, 2)],
            companion: [filler(1, 4)]
          }),
          [modern]
        ),
        "format",
        "sideboard"
      )
    ).toMatchObject({ status: "pass" });
  });
});
