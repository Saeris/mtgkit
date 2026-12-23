import { describe, expect, it } from "vitest";
import { normalizeName } from "../names.ts";
import {
  completeQuery,
  describeQuery,
  mendQuery,
  parseQuery,
  type Parsed
} from "../query.ts";

const formats = ["commander", "standard", "vintage"];

const read = (text: string): Parsed => parseQuery(text, formats, normalizeName);

const said = (text: string): string => describeQuery(read(text).query);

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
    expect(read("-(t:elf or t:goblin)").query).toEqual({
      kind: "not",
      of: read("t:elf or t:goblin").query
    });
  });

  it("says what it cannot search by and searches for the rest, so that a search is never silently narrower or wider than it was written", () => {
    const { query, problems } = read("usd>3 t:dragon");

    expect(query).toEqual({ kind: "type", text: "dragon" });
    expect(problems).toEqual(["`usd>` is not something this search reads."]);
  });

  // What this search has no word for is not thereby wrong: Scryfall reads far more than a file of cards in a browser can answer (prices, artists, its tags), and whoever wrote such a term most likely learnt it there. A page can only send them on to Scryfall if it is told that this is that case, and not a slip in a word this search does read, which is to be put right here.
  it("says when what it could not read is something it has no word for, which Scryfall's own search may answer, and not when the slip is in a word of its own", () => {
    expect(read("usd>3 t:dragon").foreign).toBe(true);
    expect(read("is:foil").foreign).toBe(true);
    expect(read("bolt o:/draw (a|two)/").foreign).toBe(true);
    expect(read("t:dragon (a:guay or t:angel)").foreign).toBe(true);
    // An order is one of Scryfall's too where it is none of these and begins none of them: by price, by artist.
    expect(read("t:dragon order:usd").foreign).toBe(true);
    expect(read("order:rel").foreign).toBeUndefined();
    expect(read("order:name").foreign).toBeUndefined();
    // Its own words, written with a slip or with a value they do not take.
    expect(read("is:fetc").foreign).toBeUndefined();
    expect(read("mv:evens").foreign).toBeUndefined();
    expect(read("f:").foreign).toBeUndefined();
    expect(read("t:dragon").foreign).toBeUndefined();
  });

  // The tables a search is read by are looked up by what a person typed, and a plain object answers `constructor` and `toString` with functions of its own: read as a keyword or a colour, they once made a query that broke the search it was given to.
  it("reads a word every object has as one more word this search does not know", () => {
    expect(read("constructor:modern t:dragon")).toEqual({
      query: { kind: "type", text: "dragon" },
      problems: ["`constructor:` is not something this search reads."],
      foreign: true
    });
    const words = [
      "c:constructor",
      "id:tostring",
      "r:constructor",
      "r>=constructor",
      "order:constructor",
      "pow>constructor",
      "f:constructor"
    ];
    expect(
      words.map((written) => {
        const { query, problems } = read(`${written} t:dragon`);
        return { written, query, problems: problems.length };
      })
    ).toEqual(
      words.map((written) => ({
        written,
        query: { kind: "type", text: "dragon" },
        problems: 1
      }))
    );
    expect(describeQuery(read("f:constructor").query)).not.toContain("native");
  });

  it("drops an alternative that could not be read, rather than let it find every card", () => {
    // Read as "every card, or elves", this would be every card.
    expect(read("usd>3 or t:elf").query).toEqual({ kind: "type", text: "elf" });
  });

  it("says how to write what it could not read: a colour, a number, a rarity, and a format, by the formats the file has", () => {
    expect(read("c:purple").problems[0]).toContain("`c:rg`");
    expect(read("mv:big").problems[0]).toContain("not a number");
    expect(read("r:shiny").problems[0]).toContain("common, uncommon");
    expect(read("f:tiny").problems).toEqual([
      "`tiny` is not a format: commander, standard, vintage."
    ]);
    // A format half typed or misspelt is told the ones it points at, and not all of them: the file's own formats are over twenty, which is three lines of them under the search at every letter typed on the way to one.
    expect(read("f:vin").problems).toEqual([
      "`vin` is not a format, but is how these begin: vintage."
    ]);
    expect(read("f:comander").problems).toEqual([
      "`comander` is not a format, but is near to: commander."
    ]);
    expect(read("banned:standrad").problems).toEqual([
      "`standrad` is not a format, but is near to: standard."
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

  it("compares a face's power, toughness or loyalty with a number, or with another of the three, which is how a card that hits harder than it blocks is asked for", () => {
    expect(read("pow>=4").query).toEqual({
      kind: "stat",
      of: "power",
      operator: ">=",
      value: 4
    });
    expect(read("power>tou").query).toEqual({
      kind: "stat",
      of: "power",
      operator: ">",
      value: "toughness"
    });
    expect(read("loy:big").problems[0]).toContain("`pow>tou`");
  });

  it("reads a mana cost as its symbols, written with their braces or run together, with the generic mana as one number", () => {
    expect(read("m:2WW").query).toEqual({
      kind: "cost",
      operator: ":",
      cost: { generic: 2, symbols: ["W", "W"] }
    });
    // A symbol that is two takes its braces, which is what tells `{g/u}` from a green and a blue.
    expect(read("mana={1}{g/u}{G/U}").query).toEqual({
      kind: "cost",
      operator: "=",
      cost: { generic: 1, symbols: ["G/U", "G/U"] }
    });
    expect(read("m:!!").problems[0]).toContain("not a mana cost");
  });

  it("asks where a card has been printed: a game, a set by its code, and with `in:` whichever of those or a rarity the word is", () => {
    expect(read("game:arena").query).toEqual({ kind: "game", game: 1 });
    expect(read("in:arena").query).toEqual(read("game:arena").query);
    expect(read("e:DMU").query).toEqual({ kind: "set", code: "dmu" });
    expect(read("in:dmu").query).toEqual(read("set:dmu").query);
    expect(read("in:rare").query).toEqual({
      kind: "rarity",
      operator: "=",
      value: 2
    });
    expect(read("game:xbox").problems).toEqual([
      "`xbox` is not a game: paper, arena, mtgo."
    ]);
  });

  it("reads `not:` as `is:` turned round, and says which of Scryfall's many `is:` it can answer", () => {
    expect(read("is:Commander").query).toEqual({
      kind: "is",
      what: "commander"
    });
    expect(read("not:spell").query).toEqual(read("-is:spell").query);
    // A printing's finish is not in the search file, which is of cards: said, and not answered with the forty and more it does read, which nobody reads through in the line under a search.
    expect(read("is:foil").problems).toEqual([
      "`is:foil` is not something this search reads."
    ]);
    // Half typed, it is told what it could be, however many those are.
    expect(read("is:fetc").problems).toEqual([
      "`is:fetc` is not something this search reads, but is how these begin: fetchland."
    ]);
    expect(read("is:sh").problems).toEqual([
      "`is:sh` is not something this search reads, but is how these begin: shockland, shadowland."
    ]);
    expect(read("is:b").problems[0]).toContain(
      "how these begin: bear, bounceland, bikeland, bondland, bicycleland, battleland."
    );
    // Misspelt, it is told what it is near, as a card's name is: a letter swapped, left out or added, and one slip more in a long word.
    expect(read("is:fetchlnad").problems).toEqual([
      "`is:fetchlnad` is not something this search reads, but is near to: fetchland."
    ]);
    expect(read("not:Vanila").problems).toEqual([
      "`not:Vanila` is not something this search reads, but is near to: vanilla."
    ]);
    expect(read("is:comander").problems[0]).toContain("near to: commander.");
    expect(read("is:tdfc").problems[0]).toContain("near to: dfc, mdfc.");
    // And a short word is near nothing longer than itself by more than a slip, which two letters would otherwise be to half the lands.
    expect(read("is:ub").problems).toEqual([
      "`is:ub` is not something this search reads."
    ]);
    expect(read("not:tri").problems[0]).toContain(
      "how these begin: tricycleland, triland, triome, trikeland."
    );
    // A cycle of lands by another name it goes by is the one cycle.
    expect(read("is:Triome").query).toEqual(read("is:tricycleland").query);
    expect(read("not:manland").query).toEqual(read("-is:creatureland").query);
  });

  it("takes `order:` and `direction:` as how the search is shown, and asks nothing of a card with them", () => {
    expect(read("t:elf order:cmc direction:desc")).toEqual({
      query: { kind: "type", text: "elf" },
      problems: [],
      sort: "mv",
      descending: true
    });
    expect(read("order:edhrec").sort).toBe("rank");
    expect(read("order:usd").problems[0]).toContain(
      "edhrec, name, cmc, mv, color, colour"
    );
    // An order alone is still a search of every card.
    expect(read("order:name").query).toEqual({ kind: "all" });
    // Half typed, as each is on its way to being written, it is told what it could be and not everything there is, and one with nothing after it yet is told only that.
    expect(read("order:rel").problems).toEqual([
      "`order:rel` is not an order this search has, but is how these begin: released."
    ]);
    expect(read("order:").problems).toEqual(["`order:` has nothing after it."]);
    expect(read("direction:").problems).toEqual([
      "`direction:` has nothing after it."
    ]);
    expect(read("include:").problems).toEqual([
      "`include:` has nothing after it."
    ]);
  });
});

describe("saying a search back", () => {
  it("says each term as what a card it finds is, so that a person sees how the search was read before they read its results", () => {
    expect(said("bolt t:instant mv<=2")).toBe(
      "the name includes “bolt” and the type includes “instant” and the mana value is at most 2"
    );
    expect(said("f:vintage r>=rare kw:flying game:arena")).toBe(
      "it is legal in Vintage and it was once printed at rare or above and it has flying and it is on Arena"
    );
    expect(said("")).toBe("");
    // A format by its name, which is not always its key with a capital.
    expect(
      describeQuery({
        kind: "legal",
        format: "paupercommander",
        standings: "b"
      })
    ).toBe("it is banned in Pauper Commander");
  });

  it("says several words of a name, a type or a text once, with the words after: a card's name typed as its words is three terms, and read back as three sentences it is longer than what was typed", () => {
    expect(said("sol ring")).toBe("the name includes “sol” and “ring”");
    expect(said("atraxa praetors voice mv=4")).toBe(
      "the name includes “atraxa”, “praetors” and “voice” and the mana value is 4"
    );
    expect(said("t:legendary t:creature o:draw o:card")).toBe(
      "the type includes “legendary” and “creature” and the text includes “draw” and “card”"
    );
    // Only those that come one after another, and ask the same way: a word turned round, a whole name, and a word after another kind of term are each said apart.
    expect(said("sol -ring")).toBe(
      "the name includes “sol” and the name does not include “ring”"
    );
    expect(said("sol t:artifact ring")).toBe(
      "the name includes “sol” and the type includes “artifact” and the name includes “ring”"
    );
    expect(said("sol or ring")).toBe(
      "the name includes “sol” or the name includes “ring”"
    );
  });

  it("reads colours by the names players call them together: a guild, a shard, a wedge, a college, and four colours by the one they are without, which is how a Commander deck's colours are said", () => {
    expect(said("id:esper")).toBe(
      "the colour identity is within white, blue and black"
    );
    expect(said("c:boros")).toBe("the colours include white and red");
    expect(said("id<=temur")).toBe(
      "the colour identity is within blue, red and green"
    );
    expect(said("c=quandrix")).toBe("the colours are exactly blue and green");
    // Four colours are named for what they are without: chaos has no white.
    expect(said("id:chaos")).toBe(
      "the colour identity is within blue, black, red and green"
    );
    expect(said("produces:golgari")).toBe(
      "the mana it makes includes black and green"
    );
    expect(read("id:esperr").problems).toEqual([
      "`esperr` is not a colour: write colours by their letters (w, u, b, r, g), as in `id:rg`, or `c` for colourless."
    ]);
  });

  it("reads a mana value asked for as even or odd, and says a regular expression is not read where it would otherwise be searched for as words and find nothing", () => {
    expect(said("mv:even")).toBe("the mana value is even");
    expect(said("-cmc=odd")).toBe("the mana value is not odd");
    expect(read("mv:evens").problems).toEqual([
      "`evens` is not a number, which a mana value is compared with, nor `even` or `odd`."
    ]);
    expect(read("bolt o:/draw (a|two)/").problems).toEqual([
      "`o:/draw (a|two)/` is a regular expression, which this search does not read: write the words it should find."
    ]);
    expect(read("name:/^a/").query).toEqual({ kind: "all" });
    // Not even is odd, and a mana value is not more or less than either.
    expect(said("mv!=even")).toBe("the mana value is odd");
    expect(said("mv!=odd")).toBe("the mana value is even");
    expect(read("mv>even").problems).toEqual([
      "`mv>even` asks for more or less than even or odd, which a mana value only is or is not: write `mv:even`."
    ]);
    // A slash that opens nothing does not take the terms after it with it, up to the next slash anywhere: a hybrid cost and a counter have one each.
    expect(said("o:/ t:creature m:{g/u}")).toContain(
      "the type includes “creature”"
    );
    expect(
      read("o:/draw t:creature o:+1/+1").problems.filter((problem) =>
        problem.includes("regular expression")
      )
    ).toEqual([]);
    // One with letters after it, as they are written to say how it is read, is still one.
    expect(read("o:/draw/i t:instant").problems).toEqual([
      "`o:/draw/i` is a regular expression, which this search does not read: write the words it should find."
    ]);
    expect(said("o:/draw/i t:instant")).toBe("the type includes “instant”");
    // A search longer than any a person types is read as far as Scryfall would take it, and says so: one of thousands of brackets is not followed to the bottom.
    const long = read(`${"(".repeat(20_000)}bolt`);
    expect(long.problems).toEqual([
      "The search is longer than 1,000 characters, and was read no further than that."
    ]);
    // A slash in what is searched for is not one: a split card is named with two.
    expect(read('o:"+1/+1"').problems).toEqual([]);
  });

  it("says a bare `:` as it is searched: a colour as at least those, and a colour identity as no more than them", () => {
    expect(said("c:rg")).toBe("the colours include red and green");
    expect(said("id:rg")).toBe("the colour identity is within red and green");
    expect(said("c=wub")).toBe("the colours are exactly white, blue and black");
    expect(said("c:c")).toBe("it is colourless");
    expect(said("produces:c")).toBe("the mana it makes includes colourless");
  });

  it("says a term turned round in words of its own where it has them, and not as the term with a `not` before it", () => {
    expect(said("-t:land")).toBe("the type does not include “land”");
    // Not "at most 3" is "more than 3".
    expect(said("-mv<=3")).toBe("the mana value is more than 3");
    expect(said("-f:standard")).toBe("it is not legal in Standard");
    expect(said("not:permanent")).toBe("it is not a permanent");
    expect(said("-set:lea")).toBe("it was never printed in LEA");
    expect(said("-c<rg")).toBe(
      "it is not so that the colours are within, and fewer than, red and green"
    );
  });

  it("says a type asked for by its whole word apart from one asked for by its letters, since they do not find the same cards", () => {
    expect(read("t=orc").query).toEqual({
      kind: "type",
      text: "orc",
      whole: true
    });
    expect(read("t:orc").query).toEqual({ kind: "type", text: "orc" });
    expect(said("t=orc")).toBe("the type has the word “orc”");
    expect(said("-t=orc")).toBe("the type does not have the word “orc”");
    expect(said("t:elf t:druid t=orc")).toBe(
      "the type includes “elf” and “druid” and the type has the word “orc”"
    );
  });

  it("keeps alternatives apart from what stands beside them, so that `and` and `or` are never one run of words", () => {
    expect(said("(t:elf or t:goblin) pow>tou")).toBe(
      "(the type includes “elf” or the type includes “goblin”) and the power is more than the toughness"
    );
    expect(said("-(t:elf or t:goblin)")).toBe(
      "not (the type includes “elf” or the type includes “goblin”)"
    );
  });
});

describe("finishing a search being typed", () => {
  // The words of the cards' type lines, as the search file gives them: the most used first.
  const types = ["creature", "instant", "artifact", "elf", "elk", "redcap"];
  const terms = (written: string, most?: number): string[] =>
    completeQuery(written, { formats, types }, most).map(({ term }) => term);
  const mend = (written: string): string =>
    mendQuery(written, { formats, types });

  it("offers the value a misspelt one is a slip from, since a search that finds nothing for it reads as there being no such cards", () => {
    expect(terms("bolt t:creatrue")).toEqual(["t:creature"]);
    expect(terms("-is:fetchlnad")).toEqual(["-is:fetchland"]);
    expect(terms("f:vintgae")).toEqual(["f:vintage"]);
    expect(completeQuery("bolt r:comon", { formats, types })[0]).toEqual({
      text: "bolt r:common",
      term: "r:common",
      says: "it was once printed at common"
    });
    // The nearest first, where it is near several: a long word may be two slips from one and one from another.
    expect(terms("t:elv")).toEqual(["t:elf", "t:elk"]);
    expect(
      completeQuery("t:enchantmenn", {
        formats,
        types: ["enchantments", "enchantment"]
      }).map(({ term }) => term)
    ).toEqual(["t:enchantment", "t:enchantments"]);
    // What begins a value is finished and not put right; a value is left alone, however near another; and two letters are near too much to say.
    expect(terms("t:el")).toEqual(["t:elf", "t:elk"]);
    expect(terms("is:dual")).toEqual([]);
    expect(terms("is:meld")).toEqual([]);
    expect(terms("t:ef")).toEqual([]);
    // A colour's name is put right as any value is, and its letters together are left alone: each is a colour, and no slip from the name of one.
    expect(terms("c:rde")).toEqual(["c:red"]);
    expect(terms("id:azorious")).toEqual(["id:azorius"]);
    expect(terms("id:wubr")).toEqual([]);
    expect(terms("c:gruu")).toEqual([]);
  });

  it("puts right the slips in the values of a search's terms wherever they are in it, since only the last is finished as it is typed", () => {
    expect(mend("t:creatrue c:r")).toBe("t:creature c:r");
    expect(mend("(T:Creatrue or -is:fetchlnad) bolt f:vintgae")).toBe(
      "(T:creature or -is:fetchland) bolt f:vintage"
    );
    // What is in quotation marks is taken as it is written, closed or still open, and a value in them is not one word.
    expect(mend('o:"t:creatrue" t:instnat')).toBe('o:"t:creatrue" t:instant');
    expect(mend('t:instnat "t:creatrue')).toBe('t:instant "t:creatrue');
    expect(mend('t:"creatrue"')).toBe('t:"creatrue"');
    // Nothing to put right: a value, the start of one, a number, a word of a name, and a keyword the search does not have.
    for (const whole of [
      "t:creature t:cre mv>=3 creatrue frob:creatrue",
      "c:gruu is:foil",
      ""
    ]) {
      expect(mend(whole)).toBe(whole);
    }
  });

  it("leaves a value alone that is read as it is written, however near it is to one of the list: a search that was understood is not one to put right, or to ask after", () => {
    // Colourless as most of the world spells it is read, and is a letter from the spelling the list has.
    const colourless = "c:colourless id:colourless produces:colourless";
    expect(mend(colourless)).toBe(colourless);
    expect(terms("c:colourless")).toEqual([]);
    // A type is found by any part of it: `zard` is the wizards and the lizards, and a slip from a bard.
    const kinds = { formats, types: ["wizard", "lizard", "bard"] };
    expect(mendQuery("t:zard", kinds)).toBe("t:zard");
    expect(completeQuery("t:zard", kinds)).toEqual([]);
    expect(mendQuery("t:wizrad", kinds)).toBe("t:wizard");
    // A set's code is asked of the cards, which a list of games does not have, and is as short as a game's name.
    expect(mend("in:paer")).toBe("in:paer");
    expect(mend("game:paer")).toBe("game:paper");
  });

  it("finishes a keyword's value from the list it is one of, the most used first, and leaves what was typed before it, its sign and its spelling as they were", () => {
    expect(completeQuery("bolt t:cre", { formats, types })).toEqual([
      {
        text: "bolt t:creature",
        term: "t:creature",
        says: "the type includes “creature”"
      }
    ]);
    expect(terms("t:el")).toEqual(["t:elf", "t:elk"]);
    expect(terms("f:")).toEqual(["f:commander", "f:standard", "f:vintage"]);
    // The formats most decks are built for come before the rest, whatever order the file has them in.
    expect(
      completeQuery("f:", {
        formats: ["alchemy", "brawl", "modern", "standard"],
        types
      }).map(({ term }) => term)
    ).toEqual(["f:standard", "f:modern", "f:alchemy", "f:brawl"]);
    expect(terms("r:m")).toEqual(["r:mythic"]);
    // A colour's letter is the colour, and letters together are those colours together: `id:b` is black and `c:gr` green and red, each a whole term, and to offer blue or green for it would be to offer another search.
    expect(terms("id:b")).toEqual([]);
    expect(terms("c:gr")).toEqual([]);
    expect(terms("id:bl")).toEqual(["id:blue", "id:black"]);
    expect(terms("c:gre")).toEqual(["c:green"]);
    expect(terms("not:perm")).toEqual(["not:permanent"]);
    // A term turned round, written the long way, inside a group that is still open.
    expect(completeQuery("(t:elf or -type=in", { formats, types })).toEqual([
      {
        text: "(t:elf or -type=instant",
        term: "-type=instant",
        says: "the type does not have the word “instant”"
      }
    ]);
  });

  it("offers a word typed by itself as the term it may have been meant as, so that a person who does not know the syntax is shown it, with the word itself before the words it only begins", () => {
    // `m` is a whole value by itself, the cards of more than one colour, and is not the start of a name of colours.
    expect(completeQuery("c:m", { formats, types })).toEqual([]);
    expect(
      completeQuery("id:ma", { formats, types }).map(({ term }) => term)
    ).toEqual(["id:mardu"]);
    expect(completeQuery("vintage", { formats, types })).toEqual([
      { text: "f:vintage", term: "f:vintage", says: "it is legal in Vintage" }
    ]);
    // The colour red before the creature type that begins with it.
    expect(terms("red")).toEqual(["c:red", "t:redcap"]);
    expect(terms("stan")).toEqual(["f:standard"]);
    expect(terms("bolt rare")).toEqual(["r:rare"]);
    expect(terms("-arena")).toEqual(["-game:arena"]);
  });

  it("offers nothing where nothing is being finished: a value already whole, a search that ends in a space, a word too short to mean anything, and words inside quotation marks, which are a name's or a rule's", () => {
    expect(terms("t:creature")).toEqual([]);
    expect(terms("t:cre ")).toEqual([]);
    expect(terms("el")).toEqual([]);
    expect(terms('o:"destroy target cre')).toEqual([]);
    expect(terms("")).toEqual([]);
    // A value that is not one of a list has nothing to be finished with.
    expect(terms("o:fly")).toEqual([]);
    expect(terms("mv>=")).toEqual([]);
  });

  it("finishes a keyword ability from the ones the cards have, where they are known, in quotation marks where it is two words, which is how a search reads it as one", () => {
    const known = {
      formats,
      types,
      keywords: ["flying", "first strike", "flash", "flanking"]
    };
    const finished = (written: string): string[] =>
      completeQuery(written, known).map(({ term }) => term);
    expect(finished("kw:fl")).toEqual(["kw:flying", "kw:flash", "kw:flanking"]);
    expect(completeQuery("t:angel keyword:fi", known)).toEqual([
      {
        text: 't:angel keyword:"first strike"',
        term: 'keyword:"first strike"',
        says: "it has first strike"
      }
    ]);
    expect(finished("-kw:flyi")).toEqual(["-kw:flying"]);
    expect(finished("kw:flying")).toEqual([]);
    // They are in a part of the file read only once a search asks for it: with none known, none are offered.
    expect(terms("kw:fl")).toEqual([]);
  });

  it("finishes a colour by the name of several together after its keyword, and never offers one for a word typed by itself, which is as often a word of a card's name: Boros Charm, Rampant Growth", () => {
    expect(terms("id:es")).toEqual(["id:esper"]);
    expect(terms("c:gri")).toEqual(["c:grixis"]);
    // Letters are the colours themselves, and whole.
    expect(terms("id:gr")).toEqual([]);
    expect(terms("boros")).toEqual([]);
    expect(terms("growth")).toEqual([]);
    // The five colours first, as before.
    expect(terms("c:")).toEqual([
      "c:white",
      "c:blue",
      "c:black",
      "c:red",
      "c:green"
    ]);
  });

  it("offers no more than it is asked for, since they are shown in the one line under the search", () => {
    expect(terms("t:", 2)).toEqual(["t:creature", "t:instant"]);
  });

  it("finishes how a search is shown as it finishes what it asks, and says each in words of its own, since a term that asks nothing of a card has no question to be said by", () => {
    expect(completeQuery("t:elf order:rel", { formats, types })).toEqual([
      {
        text: "t:elf order:released",
        term: "order:released",
        says: "the newest come first"
      }
    ]);
    // Every order there is, each once: `cmc` and `colour` are read, and are offered only to a person who began to write them.
    expect(terms("order:", 9)).toEqual([
      "order:edhrec",
      "order:name",
      "order:mv",
      "order:color",
      "order:released",
      "order:power",
      "order:toughness"
    ]);
    expect(terms("order:cm")).toEqual(["order:cmc"]);
    expect(terms("order:colou")).toEqual(["order:colour"]);
    expect(terms("order:c")).toEqual(["order:color", "order:cmc"]);
    expect(
      completeQuery("direction:", { formats, types }).map(({ says }) => says)
    ).toEqual(["the least comes first", "the most comes first"]);
    expect(terms("include:e")).toEqual(["include:extras"]);
    // A name players have for a kind of land is finished as the kind's own name is, after those: the search says such a name is how it begins, and what it says can be finished.
    expect(
      completeQuery("is:trio", { formats, types }).map(({ term, says }) => [
        term,
        says
      ])
    ).toEqual([["is:triome", "it is a land of three types with cycling"]]);
    expect(terms("is:tri")).toEqual([
      "is:tricycleland",
      "is:triland",
      "is:triome",
      "is:trikeland"
    ]);
    expect(terms("not:man")).toEqual(["not:manland"]);
    // Whole already, and turned round, which an order cannot be.
    expect(terms("order:name")).toEqual([]);
    expect(terms("-order:na")).toEqual([]);
  });
});
