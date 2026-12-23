import { describe, expect, it } from "vitest";
import { normalizeName } from "../names.ts";
import { parseQuery, type Query } from "../query.ts";

const formats = ["commander", "standard", "vintage"];

const read = (text: string): { query: Query; problems: string[] } =>
  parseQuery(text, formats, normalizeName);

describe("reading a search", () => {
  it("asks for every word of a name, each as a name is compared, so that the words can be typed in any order and without the name's accents", () => {
    expect(read("Dûl lim").query).toEqual({
      kind: "and",
      of: [
        { kind: "name", text: "dul", exact: false },
        { kind: "name", text: "lim", exact: false }
      ]
    });
  });

  it("keeps words in quotation marks together, and takes `!` to mean the whole name", () => {
    expect(read('"lightning bolt"').query).toEqual({
      kind: "name",
      text: "lightning bolt",
      exact: false
    });
    expect(read('!"Fire // Ice"').query).toEqual({
      kind: "name",
      text: "fire ice",
      exact: true
    });
  });

  it("finds nothing to ask in an empty search, which is every card", () => {
    expect(read("   ")).toEqual({ query: { kind: "all" }, problems: [] });
  });

  it("reads a keyword's short and long spellings as one, in any case", () => {
    expect(read("T:Goblin").query).toEqual(read("type:goblin").query);
    expect(read("cmc>=3").query).toEqual({
      kind: "mv",
      operator: ">=",
      value: 3
    });
    expect(read("r:mythic").query).toEqual(read("rarity:m").query);
  });

  it("reads colours by their letters or names as bits, none at all as colourless, and more than one as its own question", () => {
    // Red is the fourth of WUBRG and green the fifth.
    expect(read("c:rg").query).toEqual({
      kind: "colors",
      operator: ":",
      bits: 0b1_1000
    });
    expect(read("id<=blue").query).toEqual({
      kind: "identity",
      operator: "<=",
      bits: 0b10
    });
    expect(read("c:colorless").query).toEqual({
      kind: "colors",
      operator: ":",
      bits: 0
    });
    expect(read("c:m").query).toEqual({ kind: "many", of: "colors" });
  });

  it("asks where a card is legal, a restricted card being legal there, or where it is banned or restricted", () => {
    expect(read("f:vintage").query).toEqual({
      kind: "legal",
      format: "vintage",
      standings: "lr"
    });
    expect(read("banned:commander").query).toEqual({
      kind: "legal",
      format: "commander",
      standings: "b"
    });
  });

  it("binds terms side by side tighter than `or`, and a group tighter than either", () => {
    expect(read("t:elf mv:1 or t:goblin").query).toEqual({
      kind: "or",
      of: [
        {
          kind: "and",
          of: [
            { kind: "type", text: "elf" },
            { kind: "mv", operator: ":", value: 1 }
          ]
        },
        { kind: "type", text: "goblin" }
      ]
    });
    expect(read("(t:elf or t:goblin) mv:1").query).toEqual({
      kind: "and",
      of: [
        {
          kind: "or",
          of: [
            { kind: "type", text: "elf" },
            { kind: "type", text: "goblin" }
          ]
        },
        { kind: "mv", operator: ":", value: 1 }
      ]
    });
  });

  it("turns a term round with `-`, and does not take a card called Or for the word between alternatives", () => {
    expect(read("-t:land").query).toEqual({
      kind: "not",
      of: { kind: "type", text: "land" }
    });
    expect(read('"or"').query).toEqual({
      kind: "name",
      text: "or",
      exact: false
    });
  });

  it("says what it cannot search by and searches for the rest, so that a search is never silently narrower or wider than it was written", () => {
    const { query, problems } = read("pow>3 t:dragon");

    expect(query).toEqual({ kind: "type", text: "dragon" });
    expect(problems).toEqual(["`pow>` is not something this search reads."]);
  });

  it("drops an alternative that could not be read, rather than let it find every card", () => {
    // Read as "every card, or elves", this would be every card.
    expect(read("pow>3 or t:elf").query).toEqual({ kind: "type", text: "elf" });
  });

  it("says how to write what it could not read: a colour, a number, a rarity, and a format, by the formats the file has", () => {
    expect(read("c:purple").problems[0]).toContain("`c:rg`");
    expect(read("mv:big").problems[0]).toContain("not a number");
    expect(read("r:shiny").problems[0]).toContain("common, uncommon");
    expect(read("f:tiny").problems).toEqual([
      "`tiny` is not a format: commander, standard, vintage."
    ]);
    expect(read("t:").problems).toEqual(["`t:` has nothing after it."]);
  });

  it("reads a search that is still being typed, with a quotation mark or a parenthesis not yet closed", () => {
    expect(read('t:creature "light').query).toEqual({
      kind: "and",
      of: [
        { kind: "type", text: "creature" },
        { kind: "name", text: "light", exact: false }
      ]
    });
    expect(read("(t:elf or t:goblin").query).toEqual(
      read("(t:elf or t:goblin)").query
    );
    expect(read("t:elf )").query).toEqual({ kind: "type", text: "elf" });
  });
});
