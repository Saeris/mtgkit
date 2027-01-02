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
  power: 2,
  toughness: 2,
  ...more
});

const sorcery = (
  id: number,
  effects: unknown[],
  more: Record<string, unknown> = {}
): Record<string, unknown> => ({
  id,
  name: "Spell",
  owner: 1,
  zone: "hand",
  types: ["sorcery"],
  effects,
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
  },
  {
    name: "a player leaves, and the spells they cast with them",
    state: {
      players: [{ id: 1, life: 0 }, { id: 2 }, { id: 3 }],
      objects: [
        {
          id: 1,
          name: "Bolt",
          owner: 1,
          zone: "stack",
          types: ["instant"],
          effects: [{ does: "damage", amount: 3 }],
          targets: [{ player: 2 }]
        },
        creature(2, "Bear", { owner: 2, zone: "stack" })
      ]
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
    objects(creature(1, "Bear", { boosts: [{ toughness: 1 }] })),
    objects(creature(1, "Bear", { types: ["Creature"] })),
    objects(creature(1, "Bear", { damage: -1 })),
    objects(creature(1, "Bear"), creature(1, "Bear")),
    objects(creature(1, "Bear", { owner: 3 })),
    objects(creature(1, "Bear", { zone: "hand", controller: 2 })),
    objects(creature(1, "Bear", { attached: { object: 2 } })),
    objects(
      creature(1, "Bear"),
      creature(2, "Bear", { zone: "hand", attached: { object: 1 } })
    ),
    objects(creature(1, "Bear", { effects: [{ does: "destroy" }] })),
    objects(sorcery(1, [{ does: "return" }])),
    objects(sorcery(1, [{ does: "damage" }])),
    objects(sorcery(1, [{ does: "destroy", amount: 1 }])),
    objects(sorcery(1, [], { targets: [{ player: 1 }] })),
    objects(sorcery(1, [{ does: "destroy" }], { zone: "stack" })),
    objects({ id: 1, name: "Land", owner: 1, zone: "stack", types: ["land"] })
  ]
});

// play

const passes = (...ids: number[]): unknown[] =>
  ids.map((player) => ({ player, does: "pass" }));

const cards = (
  zone: string,
  owner: number,
  ...ids: number[]
): Array<Record<string, unknown>> =>
  ids.map((id) => creature(id, `Card ${id}`, { owner, zone }));

const games = [
  {
    name: "a turn in which nobody attacks and everyone passes, and the next as far as its draw",
    active: 1,
    state: {
      players,
      objects: [
        creature(1, "Bear", { tapped: true, damage: 1 }),
        ...cards("library", 2, 2, 3)
      ]
    },
    events: [
      ...passes(1, 2, 1, 2, 1, 2),
      { player: 1, does: "attack", attackers: [] },
      ...passes(1, 2, 1, 2, 1, 2, 1, 2, 2, 1)
    ]
  },
  {
    name: "a player with an empty library loses at their draw",
    active: 1,
    turn: 2,
    phase: { beginning: "upkeep" },
    state: { players, objects: [] },
    events: passes(1, 2, 1)
  },
  {
    name: "a legend is chosen before anyone has priority",
    active: 1,
    phase: "precombatMain",
    state: { players, objects: queens },
    events: [
      ...passes(1),
      { player: 2, does: "keep", object: 1 },
      { player: 1, does: "keep", object: 3 },
      { player: 1, does: "keep", object: 2 },
      ...passes(2, 1)
    ]
  },
  {
    name: "two cards too many at the end of the turn",
    active: 1,
    phase: { ending: "endStep" },
    state: { players, objects: cards("hand", 1, 1, 2, 3, 4, 5, 6, 7, 8, 9) },
    events: [
      { player: 1, does: "discard", object: 4 },
      ...passes(1, 2),
      { player: 1, does: "discard", object: 4 },
      { player: 1, does: "discard", object: 4 },
      { player: 1, does: "discard", object: 1 }
    ]
  },
  {
    name: "two creatures attack, and two block one of them",
    active: 1,
    phase: { combat: "declareAttackers" },
    state: {
      players,
      objects: [
        creature(1, "Ogre", { power: 3, toughness: 3 }),
        creature(2, "Bear"),
        creature(3, "New Bear", { sick: true }),
        creature(4, "Guard", { owner: 2 }),
        creature(5, "Guard", { owner: 2 })
      ]
    },
    events: [
      ...passes(1),
      {
        player: 1,
        does: "attack",
        attackers: [{ creature: 3, attacks: 2 }]
      },
      {
        player: 1,
        does: "attack",
        attackers: [
          { creature: 1, attacks: 2 },
          { creature: 2, attacks: 2 }
        ]
      },
      ...passes(1, 2),
      {
        player: 2,
        does: "block",
        blockers: [
          { creature: 4, blocks: 1 },
          { creature: 4, blocks: 2 }
        ]
      },
      {
        player: 2,
        does: "block",
        blockers: [
          { creature: 4, blocks: 1 },
          { creature: 5, blocks: 1 }
        ]
      },
      ...passes(1, 2),
      {
        player: 1,
        does: "assign",
        shares: [{ attacker: 1, blocker: 4, amount: 2 }]
      },
      {
        player: 1,
        does: "assign",
        shares: [
          { attacker: 1, blocker: 4, amount: 2 },
          { attacker: 1, blocker: 5, amount: 1 }
        ]
      },
      ...passes(1, 2)
    ]
  },
  {
    name: "players leave, and the turn goes on without the one whose it was",
    active: 1,
    phase: { combat: "beginningOfCombat" },
    state: {
      players: [...players, { id: 3 }],
      objects: [
        creature(1, "Banner", {
          owner: 1,
          boosts: [{ toughness: 1, reach: "others" }]
        }),
        creature(2, "Bear", { owner: 2, minusOne: 2 })
      ]
    },
    events: [
      ...passes(1),
      { player: 1, does: "concede" },
      ...passes(1, 2, 3),
      { player: 3, does: "concede" },
      ...passes(2)
    ]
  },
  {
    name: "a land is played and a second is not, and a creature is cast that does not attack this turn",
    active: 1,
    phase: "precombatMain",
    state: {
      players,
      objects: [
        { id: 1, name: "Land", owner: 1, zone: "hand", types: ["land"] },
        { id: 2, name: "Land", owner: 1, zone: "hand", types: ["land"] },
        creature(3, "Bear", { zone: "hand" })
      ]
    },
    events: [
      { player: 1, does: "play", object: 1 },
      { player: 1, does: "play", object: 2 },
      { player: 1, does: "cast", object: 3 },
      ...passes(1),
      { player: 1, does: "pay" },
      ...passes(1, 2, 1, 2, 1, 2)
    ]
  },
  {
    name: "a spell is answered, and has one target left of two",
    active: 1,
    phase: "precombatMain",
    state: {
      players,
      objects: [
        creature(1, "Bear", { owner: 2 }),
        sorcery(2, [
          { does: "destroy" },
          { does: "damage", amount: 3 },
          { does: "draw", amount: 1 },
          { does: "lose", amount: 1 }
        ]),
        sorcery(3, [{ does: "gain", amount: 1 }], { owner: 2 }),
        sorcery(
          4,
          [
            { does: "damage", amount: 2 },
            { does: "gain", amount: 2 }
          ],
          { owner: 2, types: ["instant"] }
        ),
        ...cards("library", 1, 5)
      ]
    },
    events: [
      { player: 1, does: "cast", object: 2 },
      { player: 1, does: "target", targets: [{ player: 2 }, { object: 1 }] },
      { player: 1, does: "target", targets: [{ object: 1 }, { player: 2 }] },
      { player: 1, does: "pay" },
      ...passes(1),
      { player: 2, does: "cast", object: 3 },
      { player: 2, does: "cast", object: 4 },
      { player: 2, does: "target", targets: [{ object: 1 }] },
      { player: 2, does: "pay" },
      ...passes(2, 1, 1, 2)
    ]
  },
  {
    name: "an Aura is cast, and its target is gone before it resolves",
    active: 1,
    phase: "precombatMain",
    state: {
      players,
      objects: [
        creature(1, "Bear", { owner: 2 }),
        {
          id: 2,
          name: "Shackles",
          owner: 1,
          zone: "hand",
          types: ["enchantment"],
          subtypes: ["Aura"],
          enchant: ["creature"]
        },
        sorcery(3, [{ does: "destroy" }], { types: ["instant"] })
      ]
    },
    events: [
      { player: 1, does: "cast", object: 2 },
      { player: 1, does: "target", targets: [{ object: 1 }] },
      { player: 1, does: "pay" },
      { player: 1, does: "cast", object: 3 },
      { player: 1, does: "target", targets: [{ object: 1 }] },
      { player: 1, does: "pay" },
      ...passes(1, 2, 1, 2)
    ]
  },
  {
    name: "a player leaves with the only creature a spell could target, and its casting is undone",
    active: 1,
    phase: "precombatMain",
    state: {
      players: [...players, { id: 3 }],
      objects: [
        creature(1, "Bear", { owner: 3 }),
        sorcery(2, [{ does: "destroy" }])
      ]
    },
    events: [
      { player: 1, does: "cast", object: 2 },
      { player: 3, does: "concede" },
      { player: 1, does: "cast", object: 2 },
      ...passes(1, 2)
    ]
  }
];

/** A game that is fine but for this. */
const game = (more: Record<string, unknown>): unknown => ({
  games: [
    {
      name: "refused",
      active: 1,
      state: { players, objects: [] },
      events: [],
      ...more
    }
  ]
});

write("play", {
  answered: games.map((given) => ({ games: [given] })),
  refused: [
    {},
    game({ active: undefined }),
    game({ active: 3 }),
    game({ step: "upkeep" }),
    game({ phase: "upkeep" }),
    game({ phase: { combat: "combatDamage" } }),
    game({
      state: { players, objects: [creature(1, "Bear", { zone: "stack" })] }
    }),
    game({ events: [{ player: 1, does: "cast" }] }),
    game({ events: [{ player: 1, does: "target", targets: [{ card: 1 }] }] }),
    game({ events: [{ player: 1, does: "activate", object: 1 }] }),
    game({ events: [{ player: 1, does: "attack" }] }),
    game({
      events: [
        { player: 1, does: "attack", attackers: [{ creature: 1, blocks: 2 }] }
      ]
    }),
    game({
      events: [
        {
          player: 1,
          does: "assign",
          shares: [{ attacker: 1, blocker: 2, amount: -1 }]
        }
      ]
    }),
    game({ events: [{ player: 1, does: "pass", object: 1 }] }),
    game({ events: [{ player: 1, does: "keep" }] })
  ]
});

const chart = spawnSync(
  join(root, ".lake", "build", "bin", "play"),
  ["chart"],
  {
    encoding: "utf8"
  }
);
if (chart.status !== 0) {
  throw new Error(`play chart failed: ${chart.stderr}`, { cause: chart.error });
}
writeFileSync(join(root, "generated", "chart.jsonl"), chart.stdout);

// verdicts, whose answers packages/formats is tested with: only what it refuses is here

const pool = [
  { name: "Bear", type_line: "Creature — Bear", color_identity: ["G"] }
];
const deck = { name: "deck", format: "modern", mainboard: [[60, "Bear"]] };

/** Cards that cannot be read, or a deck that cannot be judged with the card that can. */
const card = (more: Record<string, unknown>): unknown => ({
  cards: [{ ...pool[0], ...more }],
  decks: [deck]
});
const judged = (more: Record<string, unknown>): unknown => ({
  cards: pool,
  decks: [{ ...deck, ...more }]
});

write("verdicts", {
  answered: [],
  refused: [
    { cards: pool },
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
