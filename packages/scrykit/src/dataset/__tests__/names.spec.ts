import { describe, expect, it } from "vitest";
import { createNameMatcher, normalizeName } from "../names.ts";

// Real cards' names, as Scryfall writes them, chosen for what each tells apart.
const names = [
  "Æther Vial",
  "Delver of Secrets // Insectile Aberration",
  "Fire // Ice",
  "Lightning Bolt",
  "Lim-Dûl's Vault",
  "Our Market Research Shows That Players Like Really Long Card Names So We Made This Card to Have the Absolute Longest Card Name Ever Elemental",
  "Opt",
  "Plains",
  "Plains // Plains",
  "Ponder",
  "Uro, Titan of Nature's Wrath",
  "Wonder"
];
const matcher = createNameMatcher(names);

describe("matching a name as a person wrote it", () => {
  it("takes a name written as Scryfall writes it as that card's", () => {
    expect(matcher.match("Lightning Bolt")).toEqual({
      kind: "clear",
      name: "Lightning Bolt"
    });
  });

  it.each([
    ["in another case", "lightning BOLT", "Lightning Bolt"],
    ["without its accents", "Lim-Dul's Vault", "Lim-Dûl's Vault"],
    ["with ae for Æ", "Aether Vial", "Æther Vial"],
    [
      "with a curly apostrophe",
      "Uro, Titan of Nature’s Wrath",
      "Uro, Titan of Nature's Wrath"
    ],
    [
      "without its apostrophe",
      "Uro, Titan of Natures Wrath",
      "Uro, Titan of Nature's Wrath"
    ],
    [
      "without its comma, and with spaces to spare",
      "Uro   Titan of Nature's Wrath ",
      "Uro, Titan of Nature's Wrath"
    ],
    [
      "by the front alone of a card of two faces",
      "delver of secrets",
      "Delver of Secrets"
    ],
    ["by both faces in another case", "fire // ice", "Fire // Ice"],
    ["by both faces with one slash", "Fire/Ice", "Fire // Ice"]
  ])(
    "takes a name written %s as the one card's it is, as Scryfall writes it, for nothing is in doubt",
    (_, written, name) => {
      expect(matcher.match(written)).toEqual({ kind: "clear", name });
    }
  );

  it("takes a name that is a card's and the front of another card of the same name as the one name it is, so that a basic land is not in doubt for its printing of two whole sides", () => {
    expect(matcher.match("plains")).toEqual({ kind: "clear", name: "Plains" });
  });

  it("offers every card a name is written as but for case and punctuation, as it cannot say which is meant", () => {
    expect(
      createNameMatcher([
        'Kongming, "Sleeping Dragon"',
        "Kongming, Sleeping Dragon"
      ]).match("kongming sleeping dragon")
    ).toEqual({
      kind: "ambiguous",
      candidates: ['Kongming, "Sleeping Dragon"', "Kongming, Sleeping Dragon"]
    });
  });

  it("offers the card a typing slip away, for the person to choose, rather than take it for them, which would hide the slip", () => {
    expect(matcher.match("Lightning Bolf")).toEqual({
      kind: "ambiguous",
      candidates: ["Lightning Bolt"]
    });
    // Two letters swapped are one slip.
    expect(matcher.match("Lightnign Bolt")).toEqual({
      kind: "ambiguous",
      candidates: ["Lightning Bolt"]
    });
  });

  it("offers every card a name is as near to, nearest first, when it could be any of them", () => {
    expect(matcher.match("Bonder")).toEqual({
      kind: "ambiguous",
      candidates: ["Ponder", "Wonder"]
    });
    // One slip from Ponder, and two from Wonder, more than a name of seven letters may be.
    expect(matcher.match("Ponderr")).toEqual({
      kind: "ambiguous",
      candidates: ["Ponder"]
    });
  });

  it("allows more slips in a longer name, and only one in a short one, so that a short word is not near every short name", () => {
    // Two slips in a name of thirteen letters leave it that name.
    expect(matcher.match("Lightnin Blot")).toEqual({
      kind: "ambiguous",
      candidates: ["Lightning Bolt"]
    });
    // Two slips in Opt make it another word.
    expect(matcher.match("Ape")).toEqual({ kind: "none" });
  });

  it("takes a name like no card's as no card's, so that it is refused rather than saved as a card no app can show", () => {
    expect(matcher.match("Xyzzy Plugh")).toEqual({ kind: "none" });
    expect(matcher.match("!!!")).toEqual({ kind: "none" });
    expect(matcher.match("")).toEqual({ kind: "none" });
  });

  // Part of a name could be any of the cards that have it: Jace is many planeswalkers, and only the person knows which they meant, so it is not taken for the one a slip away (Jolt), nor for the nearest. The cards with its every word come first, shortest first, then the cards it is a slip from.
  it("takes a name written as part of longer names as part of one, though it is a slip from another card", () => {
    expect(
      createNameMatcher(["Lightning Bolt", "Jolt", "Opt"]).match("bolt")
    ).toEqual({
      kind: "partial",
      candidates: ["Lightning Bolt", "Jolt"],
      more: 0
    });
    // A card of two faces is offered as Arena writes it, by its front, and once.
    expect(matcher.match("Delver")).toEqual({
      kind: "partial",
      candidates: ["Delver of Secrets"],
      more: 0
    });
  });

  it("offers five of the cards a part of a name could be, and says how many more there are", () => {
    const jaces = createNameMatcher([
      "Jace Beleren",
      "Jace, the Mind Sculptor",
      "Jace, Vryn's Prodigy // Jace, Telepath Unbound",
      "Jace, Architect of Thought",
      "Jace, Memory Adept",
      "Jace, Cunning Castaway",
      "Jace, the Living Guildpact",
      "Jace's Ingenuity"
    ]);

    // Jace's is not Jace: the word is jaces.
    expect(jaces.match("Jace")).toEqual({
      kind: "partial",
      candidates: [
        "Jace Beleren",
        "Jace, Memory Adept",
        "Jace, Vryn's Prodigy",
        "Jace, Cunning Castaway",
        "Jace, the Mind Sculptor"
      ],
      more: 2
    });
  });

  // Only a name that could be part of a card's is: a name written as a card's is that card, though other names have it as a word; a name with a word no longer name has is a slip; and the words must all be one card's.
  it("takes a name as part of a card's only when one card has its every word", () => {
    const some = createNameMatcher([
      "Shock",
      "Shock Troops",
      "Llanowar Elves",
      "Llanowar Envoy",
      "Llanowar Behemoth",
      "Lightning Bolt"
    ]);

    expect(some.match("shock")).toEqual({ kind: "clear", name: "Shock" });
    expect(some.match("Llanowar Elfs")).toEqual({
      kind: "ambiguous",
      candidates: ["Llanowar Elves"]
    });
    // Llanowar Behemoth has every letter of it, and Lightning Bolt its last word, but no card both words.
    expect(some.match("Llanowar Bolt")).toEqual({ kind: "none" });
    expect(some.match("llanowar")).toMatchObject({ kind: "partial" });
  });

  // Scryfall has two cards named with underscores alone, which have no letters to be matched by: written as they are, they are those cards, and not refused as no card's.
  it("takes a name of nothing but punctuation as the card's it is only when it is written as that card's", () => {
    const blanks = createNameMatcher(["_____", "______", "Opt"]);

    expect(blanks.match("_____")).toEqual({ kind: "clear", name: "_____" });
    expect(blanks.match("____")).toEqual({ kind: "none" });
  });

  it("matches the longest name any card has, written as it is, in lower case, and with a slip", () => {
    const longest = names.find((name) => name.length === 141) ?? "";

    expect(matcher.match(longest)).toEqual({ kind: "clear", name: longest });
    expect(matcher.match(longest.toLowerCase())).toEqual({
      kind: "clear",
      name: longest
    });
    expect(matcher.match(longest.replace("Elemental", "Elementals"))).toEqual({
      kind: "ambiguous",
      candidates: [longest]
    });
  });

  it("reads names as its list has them, one a line, an empty last line among them", () => {
    expect(
      createNameMatcher("Fire // Ice\nOpt\n".split("\n")).match("opt")
    ).toEqual({ kind: "clear", name: "Opt" });
  });
});

describe("normalising a name", () => {
  it("keeps only lower-case letters and digits, one space between words, with accents and apostrophes gone", () => {
    expect(normalizeName("Lim-Dûl’s  Vault")).toBe("lim duls vault");
    expect(normalizeName("Æther Vial")).toBe("aether vial");
    expect(normalizeName("Ach! Hans, Run!")).toBe("ach hans run");
    expect(normalizeName("“Ach! Hans, Run!”")).toBe("ach hans run");
    expect(normalizeName("Fire // Ice")).toBe("fire ice");
  });
});

describe("matching against every card's name", () => {
  // About as many names as Scryfall has cards (35,667 in December 2026), made up, with the real ones among them, as a page matches a pasted deck's lines against them.
  const syllables = [
    "ka",
    "lor",
    "ven",
    "dra",
    "mi",
    "the",
    "on",
    "gar",
    "sel",
    "ith",
    "ul",
    "brak",
    "nor",
    "fen",
    "ash",
    "cy",
    "ro",
    "tal",
    "es",
    "quin"
  ];
  let seed = 7;
  const random = (below: number): number => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
    return seed % below;
  };
  const word = (): string => {
    const letters = Array.from(
      { length: 1 + random(3) },
      () => syllables[random(syllables.length)] ?? ""
    ).join("");
    return `${letters.charAt(0).toUpperCase()}${letters.slice(1)}`;
  };
  const many = [
    ...names,
    ...Array.from({ length: 33_000 }, () =>
      Array.from({ length: 1 + random(4) }, word).join(" ")
    )
  ];

  it("matches a hundred lines quickly enough for a page, and gives what a short list gives", () => {
    const started = performance.now();
    const big = createNameMatcher(many);
    const lines = Array.from({ length: 100 }, (_, at) =>
      at % 10 === 0 ? "Lightning Bolf" : (many[random(many.length)] ?? "")
    );
    const matched = lines.map((line) => big.match(line));
    const took = performance.now() - started;

    expect(matched[0]).toEqual({
      kind: "ambiguous",
      candidates: ["Lightning Bolt"]
    });
    expect(big.match("Lim-Dul's Vault")).toEqual({
      kind: "clear",
      name: "Lim-Dûl's Vault"
    });
    // Measured at about 20 ms on a desktop. The bound is far above that, to fail only when matching has come to measure every name against every line, which takes seconds.
    expect(took).toBeLessThan(1000);
  });
});
