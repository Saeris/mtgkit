// Writes lean/generated: what each of this project's programs is given and what it answers, its refusals among them. The theorems are about what a program computes and not about the JSON it reads and writes, so this is what shows a change there, as a diff, and it is a sample of the format for whoever would read one. Run it after `lake build`: `node lean/scripts/programs.ts`. The same source always writes the same files.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");

/** Gives a program each input alone, since one that refuses a part of what it is given answers none of it, and writes what came of it, a line to an input: `{ "given", "answered" }` or `{ "given", "refused" }`. */
const write = (
  program: string,
  inputs: { answered: unknown[]; refused: unknown[] }
): void => {
  const lines = Object.entries(inputs).flatMap(([expected, all]) =>
    all.map((given) => {
      const run = spawnSync(join(root, ".lake", "build", "bin", program), {
        input: JSON.stringify(given),
        encoding: "utf8"
      });
      if (run.error) {
        throw new Error(
          "Lean could not be asked: has `lake build` been run in lean/?",
          { cause: run.error }
        );
      }
      const became = run.status === 0 ? "answered" : "refused";
      if (became !== expected) {
        throw new Error(
          `${program} ${became} what should be ${expected}: ${JSON.stringify(given)} ${run.stderr}`
        );
      }
      return JSON.stringify({
        given,
        [became]:
          run.status === 0
            ? (JSON.parse(run.stdout) as unknown)
            : run.stderr.trim()
      });
    })
  );
  mkdirSync(join(root, "generated"), { recursive: true });
  writeFileSync(
    join(root, "generated", `${program}.jsonl`),
    `${lines.join("\n")}\n`
  );
};

// settle

const players = [{ id: 1 }, { id: 2 }];

const creature = (
  id: number,
  name: string,
  more: Record<string, unknown> = {}
): Record<string, unknown> => ({
  id,
  name,
  owner: 1,
  types: ["creature"],
  toughness: 2,
  ...more
});

const queen = { supertypes: ["legendary"] };
const queens = [creature(1, "Queen", queen), creature(2, "Queen", queen)];

const situations = [
  {
    name: "one death causes another",
    state: {
      players,
      objects: [
        creature(1, "Captain", {
          damage: 2,
          boosts: [{ toughness: 1, reach: "yourOthers" }]
        }),
        creature(2, "Bear", { damage: 2 })
      ]
    }
  },
  { name: "a choice is needed", state: { players, objects: queens } },
  { name: "and is given", keep: [2], state: { players, objects: queens } },
  {
    name: "every rule that is not about losing",
    state: {
      players,
      objects: [
        creature(1, "Token", { kind: "token", zone: "hand" }),
        creature(2, "Copied spell", { kind: "copyOfSpell", zone: "exile" }),
        creature(3, "Copied card", { kind: "copyOfCard", zone: "graveyard" }),
        creature(4, "Shrunken", { minusOne: 2 }),
        creature(5, "Hurt", { damage: 3 }),
        creature(6, "Poisoned", { damage: 1, deathtouched: true }),
        creature(7, "Statue", {
          damage: 9,
          deathtouched: true,
          indestructible: true
        }),
        { id: 8, name: "Walker", owner: 2, types: ["planeswalker"] },
        {
          id: 9,
          name: "Loose aura",
          owner: 2,
          types: ["enchantment"],
          subtypes: ["Aura"],
          enchant: ["creature"]
        },
        {
          id: 10,
          name: "Curse",
          owner: 2,
          types: ["enchantment"],
          subtypes: ["Aura"],
          enchant: ["player", "land"],
          attached: { player: 1 }
        },
        {
          id: 11,
          name: "Sword",
          owner: 1,
          types: ["artifact"],
          subtypes: ["Equipment"],
          attached: { object: 8 }
        },
        creature(12, "Clinging", { attached: { player: 2 } }),
        creature(13, "Torn", { toughness: 5, plusOne: 3, minusOne: 1 })
      ]
    }
  },
  {
    name: "three players, and two of them lose",
    state: {
      players: [
        { id: 1, life: 0, poison: 10 },
        { id: 2, life: 7 },
        { id: 3, drewFromEmpty: true }
      ],
      objects: [
        creature(1, "Borrowed", { owner: 2, controller: 1 }),
        creature(2, "Kept", { owner: 2 }),
        creature(3, "Own", { owner: 1 })
      ],
      next: 20
    }
  }
];

/** A state that is fine but for its objects. */
const objects = (...given: unknown[]): unknown => ({
  situations: [{ name: "refused", state: { players, objects: given } }]
});

write("settle", {
  answered: situations.map((situation) => ({ situations: [situation] })),
  refused: [
    {},
    { situations: [{ state: { players, objects: [] } }] },
    { situations: [{ name: "no state" }] },
    {
      situations: [
        { name: "unknown", kept: [], state: { players, objects: [] } }
      ]
    },
    {
      situations: [
        {
          name: "unknown",
          state: { players: [{ id: 1, live: 3 }], objects: [] }
        }
      ]
    },
    {
      situations: [
        {
          name: "twice",
          state: { players: [...players, { id: 1 }], objects: [] }
        }
      ]
    },
    {
      situations: [
        {
          name: "next",
          state: { players, objects: [creature(5, "Bear")], next: 5 }
        }
      ]
    },
    objects(creature(1, "Bear", { toughnes: 3 })),
    objects({ id: 1, name: "Bear", owner: 1, types: ["creature"] }),
    objects(creature(1, "Bear", { types: ["Creature"] })),
    objects(creature(1, "Bear", { damage: -1 })),
    objects(creature(1, "Bear"), creature(1, "Bear")),
    objects(creature(1, "Bear", { owner: 3 })),
    objects(creature(1, "Bear", { zone: "hand", controller: 2 })),
    objects(creature(1, "Bear", { attached: { object: 2 } })),
    objects(
      creature(1, "Bear"),
      creature(2, "Bear", { zone: "hand", attached: { object: 1 } })
    )
  ]
});

// verdicts, whose answers packages/formats is tested with: only what it refuses is here

const cards = [
  { name: "Bear", type_line: "Creature — Bear", color_identity: ["G"] }
];
const deck = { name: "deck", format: "modern", mainboard: [[60, "Bear"]] };

/** Cards that cannot be read, or a deck that cannot be judged with the card that can. */
const card = (more: Record<string, unknown>): unknown => ({
  cards: [{ ...cards[0], ...more }],
  decks: [deck]
});
const judged = (more: Record<string, unknown>): unknown => ({
  cards,
  decks: [{ ...deck, ...more }]
});

write("verdicts", {
  answered: [],
  refused: [
    { cards },
    card({ type_line: undefined }),
    card({ color_identity: ["C"] }),
    card({ oracle_text: "A deck can have up to many cards named Bear." }),
    judged({ format: "chess" }),
    judged({ mainboard: [[60, "Bare"]] }),
    judged({ mainboard: [[-1, "Bear"]] }),
    judged({ commander: [[1, "Bear"]] }),
    judged({ format: "commander", companion: [[1, "Bear"]] })
  ]
});
