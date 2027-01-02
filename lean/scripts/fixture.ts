// Writes packages/formats/src/generated/deck-verdicts.json: decks on both sides of every rule of deck construction the Lean project states, a few hundred random ones, and what Lean says of each. packages/formats tests its own check against it, which is how the two are compared where there is no Lean. Run it after `lake build`: `node lean/scripts/fixture.ts`. The same source always writes the same file.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

/** A card as Scryfall has it, kept to the fields either side reads, and of its text only the lines about building a deck. */
interface Card {
  name: string;
  /** The name on this printing, where it is not the card's own but one interchangeable with it. */
  printed_name?: string;
  type_line: string;
  color_identity: string[];
  power?: string;
  oracle_text?: string;
}

/** How many, and which card, by the name on it. */
type Entry = [quantity: number, name: string];

interface Deck {
  name: string;
  format: string;
  commander?: Entry[];
  mainboard: Entry[];
  sideboard?: Entry[];
  companion?: Entry[];
}

const partner = "Partner (You can have two commanders if both have partner.)";
const friends =
  "Partner—Friends forever (You can have two commanders if both have this ability.)";
const companion =
  "Doctor's companion (You can have two commanders if the other is the Doctor.)";

/** Real cards, as Scryfall describes them, so that what the two sides disagree about is something a player could do. */
const cards: Card[] = (
  [
    // No colour and no basic land type, and any number in a deck: what fills every deck here up to its size.
    ["Wastes", "Basic Land", ""],
    ["Island", "Basic Land — Island", "U"],
    ["Forest", "Basic Land — Forest", "G"],
    ["Snow-Covered Island", "Basic Snow Land — Island", "U"],
    ["Tundra", "Land — Plains Island", "WU"],
    ["Dryad Arbor", "Land Creature — Forest Dryad", "G", "", "1"],
    ["Opt", "Instant", "U"],
    ["Llanowar Elves", "Creature — Elf Druid", "G", "", "1"],
    ["Grizzly Bears", "Creature — Bear", "G", "", "2"],
    [
      "Relentless Rats",
      "Creature — Rat",
      "B",
      "A deck can have any number of cards named Relentless Rats.",
      "2"
    ],
    [
      "Seven Dwarves",
      "Creature — Dwarf",
      "R",
      "A deck can have up to seven cards named Seven Dwarves.",
      "2"
    ],
    [
      "Nazgûl",
      "Creature — Wraith Knight",
      "B",
      "A deck can have up to nine cards named Nazgûl.",
      "1"
    ],
    [
      "Lurrus of the Dream-Den",
      "Legendary Creature — Cat Nightmare",
      "WB",
      "Companion — Each permanent card in your starting deck has mana value 2 or less. (If this card is your chosen companion, you may put it into your hand from outside the game for {3} as a sorcery.)",
      "3"
    ],
    ["Niv-Mizzet, Parun", "Legendary Creature — Dragon Wizard", "UR", "", "5"],
    ["Kozilek, Butcher of Truth", "Legendary Creature — Eldrazi", "", "", "12"],
    ["Parhelion II", "Legendary Artifact — Vehicle", "W", "", "5"],
    ["The Seriema", "Legendary Artifact — Spacecraft", "W", "", "5"],
    ["The Eternity Elevator", "Legendary Artifact — Spacecraft", ""],
    ["The Great Henge", "Legendary Artifact", "G"],
    ["Jace, the Mind Sculptor", "Legendary Planeswalker — Jace", "U"],
    [
      "Teferi, Temporal Archmage",
      "Legendary Planeswalker — Teferi",
      "U",
      "Teferi, Temporal Archmage can be your commander."
    ],
    [
      "Invasion of Fiora // Marchesa, Resolute Monarch",
      "Battle — Siege // Legendary Creature — Human Noble",
      "B"
    ],
    [
      "Thrasios, Triton Hero",
      "Legendary Creature — Merfolk Wizard",
      "UG",
      partner,
      "1"
    ],
    [
      "Tymna the Weaver",
      "Legendary Creature — Human Cleric",
      "WB",
      partner,
      "2"
    ],
    [
      "Pir, Imaginative Rascal",
      "Legendary Creature — Human",
      "G",
      "Partner with Toothy, Imaginary Friend (When this creature enters, target player may put Toothy into their hand from their library, then shuffle.)",
      "1"
    ],
    [
      "Toothy, Imaginary Friend",
      "Legendary Creature — Illusion",
      "U",
      "Partner with Pir, Imaginative Rascal (When this creature enters, target player may put Pir into their hand from their library, then shuffle.)",
      "1"
    ],
    [
      "Cecily, Haunted Mage",
      "Legendary Creature — Human Wizard",
      "UBR",
      friends,
      "3"
    ],
    [
      "Othelm, Sigardian Outcast",
      "Legendary Creature — Human",
      "WG",
      friends,
      "2"
    ],
    [
      "Wilson, Refined Grizzly",
      "Legendary Creature — Bear Warrior",
      "G",
      "Choose a Background (You can have a Background as a second commander.)",
      "2"
    ],
    ["Raised by Giants", "Legendary Enchantment — Background", "G"],
    [
      "The Tenth Doctor",
      "Legendary Creature — Time Lord Doctor",
      "UR",
      "",
      "3"
    ],
    ["Rose Tyler", "Legendary Creature — Human", "W", companion, "2"],
    [
      "Romana II",
      "Legendary Creature — Time Lord Scientist",
      "W",
      companion,
      "3"
    ],
    [
      "Greymond, Avacyn's Stalwart",
      "Legendary Creature — Human Soldier",
      "W",
      "",
      "3"
    ]
  ] as Array<
    [
      name: string,
      type: string,
      identity: string,
      text?: string,
      power?: string
    ]
  >
).map(([name, type, identity, text, power]) => ({
  name,
  type_line: type,
  color_identity: identity.split(""),
  ...(text && { oracle_text: text }),
  ...(power && { power })
}));

// Scryfall has one name for a card printed under two interchangeable ones, and keeps the other as the printing's own.
cards.push({
  name: "Greymond, Avacyn's Stalwart",
  printed_name: "Rick, Steadfast Leader",
  type_line: "Legendary Creature — Human Soldier",
  color_identity: ["W"],
  power: "3"
});

const count = (entries: Entry[] = []): number =>
  entries.reduce((sum, [quantity]) => sum + quantity, 0);

/** The entries, and as many Wastes as bring them to `size` cards. */
const filled = (size: number, ...entries: Entry[]): Entry[] => {
  const missing = size - count(entries);
  return missing > 0 ? [...entries, [missing, "Wastes"]] : entries;
};

// The formats are named here and not read from the package, so that a format it gains is missed by its test until it is added to Magic/Deck/Formats.lean too.
const constructed = [
  "standard",
  "alchemy",
  "pioneer",
  "historic",
  "modern",
  "timeless",
  "legacy",
  "vintage",
  "pauper"
];
const led = { standardbrawl: 60, brawl: 100, commander: 100 };

const sixty = (format: string): Deck[] =>
  (
    [
      // 100.2a, 100.5: at least sixty, and no most.
      ["59 cards", filled(59)],
      ["60 cards", filled(60)],
      ["61 cards", filled(61)],
      ["250 cards", filled(250)],
      ["59 cards and one beside them", filled(59), filled(1)],
      // 100.4a: at most fifteen beside them.
      ["15 in the sideboard", filled(60), filled(15)],
      ["16 in the sideboard", filled(60), filled(16)],
      [
        "14 in the sideboard and a companion",
        filled(60),
        filled(14),
        [[1, "Lurrus of the Dream-Den"]]
      ],
      [
        "15 in the sideboard and a companion",
        filled(60),
        filled(15),
        [[1, "Lurrus of the Dream-Den"]]
      ],
      // 100.2a, 100.4a: at most four of a card, between the two.
      ["4 of a card", filled(60, [4, "Opt"])],
      ["5 of a card", filled(60, [5, "Opt"])],
      ["4 of a card on two lines", filled(60, [2, "Opt"], [2, "Opt"])],
      ["5 of a card on two lines", filled(60, [3, "Opt"], [2, "Opt"])],
      ["4 of a card with its sideboard", filled(60, [3, "Opt"]), [[1, "Opt"]]],
      ["5 of a card with its sideboard", filled(60, [4, "Opt"]), [[1, "Opt"]]],
      ["5 of a card in its sideboard", filled(60), [[5, "Opt"]]],
      // 205.4c: a basic land is one by its supertype, and not by a basic land type.
      ["5 of a basic land", filled(60, [5, "Island"])],
      ["60 of a basic land", [[60, "Island"]]],
      [
        "5 of a snow-covered basic land",
        filled(60, [5, "Snow-Covered Island"])
      ],
      ["4 of a land with basic land types", filled(60, [4, "Tundra"])],
      ["5 of a land with basic land types", filled(60, [5, "Tundra"])],
      // 101.1, 113.6n: the card's own word goes before the format's.
      ["30 of any number", filled(60, [30, "Relentless Rats"])],
      ["7 of up to seven", filled(60, [7, "Seven Dwarves"])],
      ["8 of up to seven", filled(60, [8, "Seven Dwarves"])],
      [
        "8 of up to seven with its sideboard",
        filled(60, [4, "Seven Dwarves"]),
        [[4, "Seven Dwarves"]]
      ],
      ["9 of up to nine", filled(60, [9, "Nazgûl"])],
      ["10 of up to nine", filled(60, [10, "Nazgûl"])],
      // 201.3b: interchangeable names are one name.
      [
        "4 of a card under interchangeable names",
        filled(
          60,
          [2, "Greymond, Avacyn's Stalwart"],
          [2, "Rick, Steadfast Leader"]
        )
      ],
      [
        "5 of a card under interchangeable names",
        filled(
          60,
          [3, "Greymond, Avacyn's Stalwart"],
          [2, "Rick, Steadfast Leader"]
        )
      ],
      ["every rule broken", filled(59, [5, "Opt"]), filled(16)]
    ] as Array<
      [name: string, main: Entry[], sideboard?: Entry[], companion?: Entry[]]
    >
  ).map(([name, mainboard, sideboard, beside]) => ({
    name: `${format}: ${name}`,
    format,
    mainboard,
    ...(sideboard && { sideboard }),
    ...(beside && { companion: beside })
  }));

const niv: Entry = [1, "Niv-Mizzet, Parun"];
const tymna: Entry = [1, "Tymna the Weaver"];
const thrasios: Entry = [1, "Thrasios, Triton Hero"];
const kozilek: Entry = [1, "Kozilek, Butcher of Truth"];

const commanded = (format: string, size: number): Deck[] =>
  (
    [
      // 903.5a, 903.12d: exactly so many, the commander among them.
      ["one card short", [niv], filled(size - 2)],
      ["exactly enough cards", [niv], filled(size - 1)],
      ["one card over", [niv], filled(size)],
      ["60 cards", [niv], filled(59)],
      ["100 cards", [niv], filled(99)],
      ["two commanders, one card over", [thrasios, tymna], filled(size - 1)],
      // 903.5f: what a list keeps in a sideboard is not in the deck.
      [
        "anything in a sideboard",
        [niv],
        filled(size - 1),
        [
          [20, "Llanowar Elves"],
          [1, "Niv-Mizzet, Parun"]
        ]
      ],
      // 903.5b: one of each, whatever the commander is counted.
      ["2 of a card", [niv], filled(size - 1, [2, "Opt"])],
      [
        "2 of a card on two lines",
        [niv],
        filled(size - 1, [1, "Opt"], [1, "Opt"])
      ],
      ["the commander in the deck again", [niv], filled(size - 1, niv)],
      ["20 of a basic land", [niv], filled(size - 1, [20, "Island"])],
      ["30 of any number", [tymna], filled(size - 1, [30, "Relentless Rats"])],
      ["7 of up to seven", [niv], filled(size - 1, [7, "Seven Dwarves"])],
      ["8 of up to seven", [niv], filled(size - 1, [8, "Seven Dwarves"])],
      ["9 of up to nine", [tymna], filled(size - 1, [9, "Nazgûl"])],
      ["10 of up to nine", [tymna], filled(size - 1, [10, "Nazgûl"])],
      [
        "2 of a card under interchangeable names",
        [tymna],
        filled(
          size - 1,
          [1, "Greymond, Avacyn's Stalwart"],
          [1, "Rick, Steadfast Leader"]
        )
      ],
      // 903.5c: no colour the commander has not.
      [
        "a card in the commander's colours",
        [niv],
        filled(size - 1, [1, "Opt"])
      ],
      [
        "a card outside the commander's colours",
        [niv],
        filled(size - 1, [1, "Llanowar Elves"])
      ],
      [
        "a card in the second commander's colours",
        [tymna, thrasios],
        filled(size - 2, [1, "Llanowar Elves"])
      ],
      [
        "a card outside both commanders' colours",
        [tymna, thrasios],
        filled(size - 2, [1, "Seven Dwarves"])
      ],
      // 903.5d: nor a basic land type that would make one.
      [
        "a basic land outside the commander's colours",
        [niv],
        filled(size - 1, [1, "Forest"])
      ],
      [
        "a land with one basic land type of two outside the commander's colours",
        [niv],
        filled(size - 1, [1, "Tundra"])
      ],
      [
        "a creature land outside the commander's colours",
        [niv],
        filled(size - 1, [1, "Dryad Arbor"])
      ],
      // 903.12e: in Brawl, one basic land type beside a commander with no colours.
      ["a colourless commander", [kozilek], filled(size - 1)],
      [
        "a colourless commander and Islands",
        [kozilek],
        filled(size - 1, [20, "Island"])
      ],
      [
        "a colourless commander and Islands, some snow-covered",
        [kozilek],
        filled(size - 1, [20, "Island"], [5, "Snow-Covered Island"])
      ],
      [
        "a colourless commander, Islands and Forests",
        [kozilek],
        filled(size - 1, [20, "Island"], [1, "Forest"])
      ],
      [
        "a colourless commander, Islands and a blue card",
        [kozilek],
        filled(size - 1, [20, "Island"], [1, "Opt"])
      ],
      [
        "a colourless commander and a land with basic land types",
        [kozilek],
        filled(size - 1, [1, "Tundra"])
      ],
      // 903.3, 903.12c: what a commander can be.
      ["no commander", [], filled(size)],
      [
        "a commander that is not legendary",
        [[1, "Grizzly Bears"]],
        filled(size - 1)
      ],
      ["a Vehicle for a commander", [[1, "Parhelion II"]], filled(size - 1)],
      ["a Spacecraft for a commander", [[1, "The Seriema"]], filled(size - 1)],
      [
        "a Spacecraft with no power for a commander",
        [[1, "The Eternity Elevator"]],
        filled(size - 1)
      ],
      [
        "a legendary artifact for a commander",
        [[1, "The Great Henge"]],
        filled(size - 1)
      ],
      [
        "a planeswalker for a commander",
        [[1, "Jace, the Mind Sculptor"]],
        filled(size - 1)
      ],
      // 903.3a: a card that says it can.
      [
        "a planeswalker that can be a commander",
        [[1, "Teferi, Temporal Archmage"]],
        filled(size - 1)
      ],
      // 712.6a: in a deck, a double-faced card is its front face.
      [
        "a battle with a legendary creature on its back for a commander",
        [[1, "Invasion of Fiora // Marchesa, Resolute Monarch"]],
        filled(size - 1)
      ],
      // 702.124: two commanders, by one partner ability.
      ["partners", [thrasios, tymna], filled(size - 2)],
      [
        "two that partner with each other",
        [
          [1, "Pir, Imaginative Rascal"],
          [1, "Toothy, Imaginary Friend"]
        ],
        filled(size - 2)
      ],
      [
        "friends forever",
        [
          [1, "Cecily, Haunted Mage"],
          [1, "Othelm, Sigardian Outcast"]
        ],
        filled(size - 2)
      ],
      [
        "a commander and its Background",
        [
          [1, "Wilson, Refined Grizzly"],
          [1, "Raised by Giants"]
        ],
        filled(size - 2)
      ],
      [
        "the Doctor and a companion",
        [
          [1, "The Tenth Doctor"],
          [1, "Rose Tyler"]
        ],
        filled(size - 2)
      ],
      ["a Background alone", [[1, "Raised by Giants"]], filled(size - 1)],
      [
        "a Background nobody chose",
        [niv, [1, "Raised by Giants"]],
        filled(size - 2)
      ],
      ["two with no partner ability", [niv, kozilek], filled(size - 2)],
      ["two of which one has partner", [niv, tymna], filled(size - 2)],
      [
        "two with different partner abilities",
        [thrasios, [1, "Pir, Imaginative Rascal"]],
        filled(size - 2)
      ],
      [
        "two companions and no Doctor",
        [
          [1, "Romana II"],
          [1, "Rose Tyler"]
        ],
        filled(size - 2)
      ],
      [
        "the same commander twice",
        [[2, "Niv-Mizzet, Parun"]],
        filled(size - 2)
      ],
      ["three commanders", [thrasios, tymna, niv], filled(size - 3)],
      [
        "every rule broken",
        [thrasios, tymna, [1, "Grizzly Bears"]],
        filled(size, [2, "Seven Dwarves"], [2, "Tundra"], [3, "Opt"])
      ]
    ] as Array<
      [name: string, commander: Entry[], main: Entry[], sideboard?: Entry[]]
    >
  ).map(([name, commander, mainboard, sideboard]) => ({
    name: `${format}: ${name}`,
    format,
    commander,
    mainboard,
    ...(sideboard && { sideboard })
  }));

/** Numbers from 0 up to 1, the same ones each time (mulberry32). */
let state = 2026;
const random = (): number => {
  state = (state + 0x6d_2b_79_f5) | 0;
  let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
};
const below = (limit: number): number => Math.floor(random() * limit);
const pick = <T>(from: readonly T[]): T => {
  const picked = from[below(from.length)];
  if (picked === undefined) {
    throw new Error("Nothing to pick from");
  }
  return picked;
};

// What random decks are made of. The shapes the package is known to judge otherwise (packages/formats/src/__tests__/lean.spec.ts) are left to the decks above, so that a random deck the two disagree about is always news.
const pool = [
  "Island",
  "Forest",
  "Snow-Covered Island",
  "Tundra",
  "Dryad Arbor",
  "Opt",
  "Llanowar Elves",
  "Grizzly Bears",
  "Relentless Rats",
  "Seven Dwarves",
  "Nazgûl",
  "Greymond, Avacyn's Stalwart"
];
const leaders: Entry[][] = [
  [],
  [niv],
  [tymna],
  [[1, "Teferi, Temporal Archmage"]],
  [[1, "The Seriema"]],
  [[1, "Grizzly Bears"]],
  [thrasios, tymna],
  [
    [1, "Cecily, Haunted Mage"],
    [1, "Othelm, Sigardian Outcast"]
  ],
  [
    [1, "Wilson, Refined Grizzly"],
    [1, "Raised by Giants"]
  ],
  [
    [1, "The Tenth Doctor"],
    [1, "Rose Tyler"]
  ],
  [thrasios, tymna, niv]
];
const some = (lines: number, most: number): Entry[] =>
  Array.from({ length: below(lines + 1) }, () => [1 + below(most), pick(pool)]);

const randomDeck = (_: unknown, index: number): Deck => {
  const name = `random ${index + 1}`;
  if (random() < 0.5) {
    return {
      name,
      format: pick(constructed),
      mainboard: filled(59 + below(3), ...some(4, 5)),
      sideboard: filled(14 + below(3), ...some(3, 3))
    };
  }
  const [format, size] = pick(Object.entries(led));
  const commander = pick(leaders);
  return {
    name,
    format,
    commander,
    mainboard: filled(
      size - count(commander) + pick([-1, 0, 0, 0, 1]),
      ...some(3, pick([1, 1, 2, 9]))
    )
  };
};

const decks = [
  ...constructed.flatMap(sixty),
  ...Object.entries(led).flatMap(([format, size]) => commanded(format, size)),
  ...Array.from({ length: 400 }, randomDeck)
];

const run = spawnSync(
  join(import.meta.dirname, "..", ".lake", "build", "bin", "verdicts"),
  {
    input: JSON.stringify({ cards, decks }),
    encoding: "utf8",
    maxBuffer: Infinity
  }
);
if (run.error) {
  throw new Error(
    "Lean could not be asked: has `lake build` been run in lean/?",
    {
      cause: run.error
    }
  );
}
if (run.status !== 0) {
  throw new Error(run.stderr);
}
const {
  edition,
  verdicts
}: {
  edition: string;
  verdicts: Array<{
    name: string;
    legal: boolean;
    broken: Array<{ rule: string; asks: string }>;
  }>;
} = JSON.parse(run.stdout);

// The words the site and the app have for it. Kept in the file, since it is the file that holds the cards' text.
const notice =
  "Card facts and card text come from Scryfall. mtgkit is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.";

/** One to a line, so that a change to a rule is a diff of the decks it changes. */
const list = (items: unknown[]): string =>
  `[\n${items.map((item) => JSON.stringify(item)).join(",\n")}\n]`;

writeFileSync(
  join(
    import.meta.dirname,
    "../../packages/formats/src/generated/deck-verdicts.json"
  ),
  `{\n"notice": ${JSON.stringify(notice)},\n"edition": ${JSON.stringify(edition)},\n"cards": ${list(cards)},\n"decks": ${list(
    decks.map((deck, index) => {
      const verdict = verdicts[index];
      if (verdict?.name !== deck.name) {
        throw new Error(`Lean gave no verdict on "${deck.name}"`);
      }
      return { ...deck, legal: verdict.legal, broken: verdict.broken };
    })
  )}\n}\n`
);
process.stdout.write(
  `${decks.length} decks, ${verdicts.filter(({ legal }) => legal).length} of them legal\n`
);
