import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import { decklist, lint, parseArena, readArena } from "../text.ts";

const fixture = (name: string): string =>
  readFileSync(join(import.meta.dirname, "../__fixtures__", name), "utf8");

describe("linting a decklist", () => {
  // A linter that objects to what the game itself writes teaches people to ignore it.
  it.each(["grixis-gyruda.txt", "izzet-phoenix.txt"])(
    "finds nothing wrong with %s, which Arena wrote",
    (name) => {
      expect(lint(fixture(name))).toEqual([]);
    }
  );

  // Text copied on Windows arrives with CRLF line ends, which are not part of any card's collector number.
  it("reads Windows line ends as line ends", () => {
    const text = fixture("izzet-phoenix.txt");

    expect(readArena(text.replaceAll("\n", "\r\n"))).toEqual(readArena(text));
  });

  // Whoever is fixing a pasted list wants every problem at once, each with the line to go to, not one per attempt.
  it("reports every line it cannot read, by number, and reads the rest", () => {
    const { deck, problems } = readArena(
      "Deck\nfour Islands\n4 Opt (XLN) 65\n0 Shock (M21) 159"
    );

    expect(
      problems.map(({ line, severity, code }) => ({ line, severity, code }))
    ).toEqual([
      { line: 2, severity: "error", code: "not-a-card" },
      { line: 4, severity: "error", code: "invalid-card" }
    ]);
    expect(deck.blocks).toEqual([
      {
        header: "Deck",
        lines: [
          {
            quantity: 4,
            name: "Opt",
            set: "XLN",
            collectorNumber: "65",
            raw: "4 Opt (XLN) 65"
          }
        ]
      }
    ]);
  });

  // The message is shown in places that have no line number beside it: a form's error, a thrown error.
  it("names the line in the message itself", () => {
    expect(lint("Deck\nfour Islands")[0]?.message).toMatch(/^Line 2 /u);
  });

  // "(XLN)" alone still reads as a card, named "Opt (XLN)", which no catalogue has: the deck would save with a card nobody can find.
  it("warns of a set code with no collector number, and keeps it in the name", () => {
    const { deck, problems } = readArena("Deck\n4 Opt (XLN)");

    expect(problems).toMatchObject([
      { line: 2, severity: "warning", code: "set-without-number" }
    ]);
    expect(deck.blocks[0]?.lines[0]).toMatchObject({ name: "Opt (XLN)" });
  });

  // What this reader takes and Arena's own importer does not, by its developer's account: the deck saves here, and the person should know it will not paste back into the game as written.
  it("warns of what Arena's importer refuses: an x after the quantity, and sections with no empty line between them", () => {
    const { deck, problems } = readArena("Deck\n4x Opt\nSideboard\n2 Shock");

    expect(
      problems.map(({ line, severity, code }) => [line, severity, code])
    ).toEqual([
      [2, "warning", "quantity-x"],
      [3, "warning", "section-without-blank-line"]
    ]);
    // The line is kept without its x, so that the deck is exported as something Arena takes.
    expect(
      deck.blocks.map(({ header, lines }) => [header, lines[0]?.raw])
    ).toEqual([
      ["Deck", "4 Opt"],
      ["Sideboard", "2 Shock"]
    ]);
  });

  // Lists typed by hand, or passed through other tools, write "deck" and "SIDEBOARD". Reading those as cards would refuse a list whose meaning is plain.
  it("reads a section written in another case, and says how Arena writes it", () => {
    const { deck, problems } = readArena("deck\n4 Opt\n\nSIDEBOARD\n2 Shock");

    expect(deck.blocks.map(({ header }) => header)).toEqual([
      "Deck",
      "Sideboard"
    ]);
    expect(problems.map(({ line, code }) => ({ line, code }))).toEqual([
      { line: 1, code: "section-case" },
      { line: 4, code: "section-case" }
    ]);
  });

  // Two lists pasted one after the other is the usual way to get this, and it doubles the deck.
  it("warns of a section that appears twice", () => {
    expect(lint("Deck\n4 Opt\n\nDeck\n4 Shock")).toMatchObject([
      { line: 4, severity: "warning", code: "repeated-section" }
    ]);
  });

  it("warns of the same line twice in one section", () => {
    expect(lint("Deck\n4 Opt (XLN) 65\n4 Opt (XLN) 65")).toMatchObject([
      { line: 3, severity: "warning", code: "repeated-card" }
    ]);
  });

  // "Name" is only a deck's name under About. Anywhere else it is a line that was meant to be something, and dropping it in silence would hide that.
  it("refuses a Name line that is not under About", () => {
    expect(lint("Deck\nName My deck\n4 Opt")).toMatchObject([
      { line: 2, severity: "error", code: "name-outside-about" }
    ]);
  });
});

describe("reading a decklist strictly", () => {
  // A warning is advice. Only a line that cannot be read keeps the text from being a deck.
  it("reads a deck that has warnings, and refuses one that has errors", () => {
    expect(parseArena("deck\n4 Opt").blocks).toHaveLength(1);
    expect(() => parseArena("Deck\n4 Opt\nfour Islands")).toThrow(/^Line 3 /u);
  });
});

describe("the decklist schema", () => {
  it("turns Arena's text into the deck parseArena reads", () => {
    const text = fixture("grixis-gyruda.txt");

    expect(v.parse(decklist, text)).toEqual(parseArena(text));
  });

  // A form that validates with the schema can put each message at its line: the path is the line's index in the text.
  it("raises one issue for each unreadable line, at that line's index", () => {
    const result = v.safeParse(decklist, "Deck\nfour Islands\n4 Opt\n? Shock");

    expect(result.success).toBe(false);
    expect(
      result.issues?.map(({ path, message }) => [path?.[0]?.key, message])
    ).toEqual([
      [1, expect.stringMatching(/^Line 2 is not a card/u)],
      [3, expect.stringMatching(/^Line 4 is not a card/u)]
    ]);
  });

  it("lets warnings through", () => {
    expect(v.is(decklist, "deck\n4 Opt (XLN)")).toBe(true);
  });
});
