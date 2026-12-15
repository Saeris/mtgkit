// A 100-card Commander deck and the card data its view needs, for the Discord embed's tests (discord-embed.spec.ts) and its test page (scripts/discord-embed-page.ts): too long for Discord's 3,000 bytes, with every kind of cost a line can have, a hybrid, a Phyrexian, a Phyrexian hybrid, `{X}`, `{2/W}`, a card of two sides and a split card. The costs are the real cards'; the ids and printings are made up, and only what a view reads of a card is filled in.
import { importArena } from "@mtgkit/arena/deck";
import type { Catalogue, Card } from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";

// A cost's mana value: a number is that much, `{X}` nothing, `{2/W}` two, and any other symbol one.
const manaValue = (cost: string): number =>
  (cost.match(/\{[^}]+\}/gu) ?? []).reduce((total, symbol) => {
    const inner = symbol.slice(1, -1);
    if (/^\d+$/u.test(inner)) {
      return total + Number(inner);
    }
    if (inner === "X") {
      return total;
    }
    return total + (inner.startsWith("2/") ? 2 : 1);
  }, 0);

let made = 0;
const printing = (): Pick<Card, "id" | "set" | "collector_number" | "lang"> => {
  made += 1;
  return {
    id: `00000000-0000-4000-8000-${String(made).padStart(12, "0")}`,
    set: "cmd",
    collector_number: String(made),
    lang: "en"
  };
};

const card = (
  name: string,
  cost: string,
  type: string,
  identity: string[]
): Card => ({
  ...printing(),
  name,
  layout: "normal",
  ...(cost === "" ? {} : { mana_cost: cost }),
  cmc: manaValue(cost),
  type_line: type,
  color_identity: identity
});

const land = (name: string): Card => card(name, "", "Land", []);

// Each card with its type and colour identity, as Scryfall has them.
const cards: Card[] = [
  card(
    "Atraxa, Praetors' Voice",
    "{G}{W}{U}{B}",
    "Legendary Creature — Phyrexian Angel Horror",
    ["W", "U", "B", "G"]
  ),
  card("Birds of Paradise", "{G}", "Creature — Bird", ["G"]),
  card("Esper Sentinel", "{W}", "Artifact Creature — Human Soldier", ["W"]),
  card("Grateful Apparition", "{1}{W}", "Artifact Creature — Spirit", ["W"]),
  card("Thrummingbird", "{1}{U}", "Creature — Phyrexian Bird Horror", ["U"]),
  card("Sakura-Tribe Elder", "{1}{G}", "Creature — Snake Shaman", ["G"]),
  card("Flux Channeler", "{2}{U}", "Creature — Human Wizard", ["U"]),
  card("Evolution Sage", "{2}{G}", "Creature — Elf Druid", ["G"]),
  card("Kitchen Finks", "{1}{G/W}{G/W}", "Creature — Ouphe", ["W", "G"]),
  card("Eternal Witness", "{1}{G}{G}", "Creature — Human Shaman", ["G"]),
  card("Wood Elves", "{2}{G}", "Creature — Elf Scout", ["G"]),
  card(
    "Tekuthal, Inquiry Dominus",
    "{2}{U}{U}",
    "Legendary Creature — Phyrexian Horror",
    ["U"]
  ),
  card("Deepglow Skate", "{4}{U}", "Creature — Fish", ["U"]),
  card(
    "Vorinclex, Monstrous Raider",
    "{4}{G}{G}",
    "Legendary Creature — Phyrexian Praetor",
    ["G"]
  ),
  card("Hydroid Krasis", "{X}{G}{U}", "Creature — Jellyfish Hydra Beast", [
    "U",
    "G"
  ]),
  card(
    "Teferi, Master of Time",
    "{2}{U}{U}",
    "Legendary Planeswalker — Teferi",
    ["U"]
  ),
  card(
    "Vraska, Golgari Queen",
    "{2}{B}{G}",
    "Legendary Planeswalker — Vraska",
    ["B", "G"]
  ),
  card(
    "Tamiyo, Field Researcher",
    "{1}{G}{W}{U}",
    "Legendary Planeswalker — Tamiyo",
    ["W", "U", "G"]
  ),
  card(
    "Ajani, Sleeper Agent",
    "{1}{G}{G/W/P}{W}",
    "Legendary Planeswalker — Ajani",
    ["W", "G"]
  ),
  card(
    "Nissa, Who Shakes the World",
    "{3}{G}{G}",
    "Legendary Planeswalker — Nissa",
    ["G"]
  ),
  card(
    "Elspeth, Sun's Champion",
    "{4}{W}{W}",
    "Legendary Planeswalker — Elspeth",
    ["W"]
  ),
  card(
    "Teferi, Temporal Archmage",
    "{4}{U}{U}",
    "Legendary Planeswalker — Teferi",
    ["U"]
  ),
  card("Swords to Plowshares", "{W}", "Instant", ["W"]),
  card("Path to Exile", "{W}", "Instant", ["W"]),
  card("Vampiric Tutor", "{B}", "Instant", ["B"]),
  card("Counterspell", "{U}{U}", "Instant", ["U"]),
  card("Mana Drain", "{U}{U}", "Instant", ["U"]),
  card("Cyclonic Rift", "{1}{U}", "Instant", ["U"]),
  card("Assassin's Trophy", "{B}{G}", "Instant", ["B", "G"]),
  card("Anguished Unmaking", "{1}{W}{B}", "Instant", ["W", "B"]),
  card("Dismember", "{1}{B/P}{B/P}", "Instant", ["B"]),
  card("Ghostly Flicker", "{2}{U}", "Instant", ["U"]),
  card("Beast Within", "{2}{G}", "Instant", ["G"]),
  card("Generous Gift", "{2}{W}", "Instant", ["W"]),
  {
    ...printing(),
    name: "Commit // Memory",
    layout: "split",
    mana_cost: "{3}{U} // {4}{U}{U}",
    cmc: 10,
    type_line: "Instant // Sorcery — Aftermath",
    color_identity: ["U"],
    card_faces: [
      { name: "Commit", mana_cost: "{3}{U}", type_line: "Instant" },
      {
        name: "Memory",
        mana_cost: "{4}{U}{U}",
        type_line: "Sorcery — Aftermath"
      }
    ]
  },
  card("Gitaxian Probe", "{U/P}", "Sorcery", ["U"]),
  card("Demonic Tutor", "{1}{B}", "Sorcery", ["B"]),
  card("Farseek", "{1}{G}", "Sorcery", ["G"]),
  card("Nature's Lore", "{1}{G}", "Sorcery", ["G"]),
  card("Contentious Plan", "{1}{U}", "Sorcery", ["U"]),
  card("Cultivate", "{2}{G}", "Sorcery", ["G"]),
  card("Kodama's Reach", "{2}{G}", "Sorcery — Arcane", ["G"]),
  card("Toxic Deluge", "{2}{B}", "Sorcery", ["B"]),
  card("Damnation", "{2}{B}{B}", "Sorcery", ["B"]),
  card("Supreme Verdict", "{1}{W}{W}{U}", "Sorcery", ["W", "U"]),
  card("Tezzeret's Gambit", "{3}{U/P}", "Sorcery", ["U"]),
  card("Finale of Devastation", "{X}{G}{G}", "Sorcery", ["G"]),
  {
    ...printing(),
    name: "Agadeem's Awakening // Agadeem, the Undersea",
    layout: "modal_dfc",
    cmc: 3,
    type_line: "Sorcery // Land",
    color_identity: ["B"],
    card_faces: [
      {
        name: "Agadeem's Awakening",
        mana_cost: "{X}{B}{B}{B}",
        type_line: "Sorcery"
      },
      { name: "Agadeem, the Undersea", mana_cost: "", type_line: "Land" }
    ]
  },
  card("Spectral Procession", "{2/W}{2/W}{2/W}", "Sorcery", ["W"]),
  card("Sol Ring", "{1}", "Artifact", []),
  card("Arcane Signet", "{2}", "Artifact", []),
  card("Fellwar Stone", "{2}", "Artifact", []),
  card("Talisman of Dominance", "{2}", "Artifact", []),
  card("Chromatic Lantern", "{3}", "Artifact", []),
  card("The Chain Veil", "{4}", "Legendary Artifact", []),
  card("Kaya's Ghostform", "{B}", "Enchantment — Aura", ["B"]),
  card("Sylvan Library", "{1}{G}", "Enchantment", ["G"]),
  {
    ...printing(),
    name: "Search for Azcanta // Azcanta, the Sunken Ruin",
    layout: "transform",
    cmc: 2,
    type_line: "Legendary Enchantment // Legendary Land",
    color_identity: ["U"],
    card_faces: [
      {
        name: "Search for Azcanta",
        mana_cost: "{1}{U}",
        type_line: "Legendary Enchantment"
      },
      {
        name: "Azcanta, the Sunken Ruin",
        mana_cost: "",
        type_line: "Legendary Land"
      }
    ]
  },
  card("Rhystic Study", "{2}{U}", "Enchantment", ["U"]),
  card("Smothering Tithe", "{3}{W}", "Enchantment", ["W"]),
  card("Oath of Teferi", "{3}{W}{U}", "Legendary Enchantment", ["W", "U"]),
  card("Doubling Season", "{4}{G}", "Enchantment", ["G"]),
  card("Inexorable Tide", "{3}{U}{U}", "Enchantment", ["U"]),
  ...[
    "Command Tower",
    "Karn's Bastion",
    "Breeding Pool",
    "Hallowed Fountain",
    "Watery Grave",
    "Overgrown Tomb",
    "Godless Shrine",
    "Temple Garden",
    "Misty Rainforest",
    "Polluted Delta",
    "Flooded Strand",
    "Verdant Catacombs",
    "Marsh Flats",
    "Windswept Heath",
    "Reflecting Pool",
    "Exotic Orchard",
    "City of Brass",
    "Mana Confluence"
  ].map((name) => land(name)),
  card("Forest", "", "Basic Land — Forest", ["G"]),
  card("Island", "", "Basic Land — Island", ["U"]),
  card("Plains", "", "Basic Land — Plains", ["W"]),
  card("Swamp", "", "Basic Land — Swamp", ["B"])
];

const basics: Record<string, number> = {
  Forest: 5,
  Island: 5,
  Plains: 5,
  Swamp: 4
};

const [commander, ...rest] = cards;

/** The deck as MTG Arena exports it, without set codes, as a deck builder that is not Arena writes it: its commander, then one of each card. Arena names a split card by both its halves, and a card of two sides by its front. */
export const arena = [
  "About",
  "Name Atraxa Superfriends",
  "",
  "Commander",
  `1 ${commander?.name ?? ""}`,
  "",
  "Deck",
  ...rest.map(
    ({ name, layout }) =>
      `${basics[name] ?? 1} ${layout === "split" ? name : (name.split(" // ")[0] ?? name)}`
  )
].join("\n");

/** Its card data, as a lookup gives it. */
export const catalogue: Catalogue = { sets: [], cards };

/** The deck's record, as an import writes it. */
export const commanderDeck: Deck = {
  ...importArena(arena, catalogue, "2026-12-14T12:00:00.000Z"),
  format: "commander"
};
