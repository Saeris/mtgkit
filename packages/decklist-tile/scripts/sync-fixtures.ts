// Refreshes the Arena package's src/__fixtures__/catalogue.json, the Scryfall data its tests and this package's read, by looking up every card of the fixture decklists with the same code an import uses. The only script here that needs the network; run it with `vp run sync-fixtures` after adding a decklist.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parseArena } from "@mtgkit/arena";
import { createScryfall } from "@mtgkit/scrykit";
import { fetchCatalogue, fetchSets, fromScryfall } from "../src/catalogue.ts";

const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const decks = readdirSync(fixtures)
  .filter((file) => file.endsWith(".txt"))
  .map((file) => parseArena(readFileSync(join(fixtures, file), "utf8")));
// Scryfall asks every client to name itself.
const scryfall = createScryfall({ userAgent: "mtgkit-decklist-tile/0.0" });
const { sets, cards } = await fetchCatalogue(
  { blocks: decks.flatMap(({ blocks }) => blocks) },
  await fetchSets(scryfall),
  fromScryfall(scryfall)
);
// Only the sets whose Arena code differs, which is all the codec needs from them.
const catalogue = {
  sets: sets.filter((set) => set.arena_code !== undefined),
  cards: cards.toSorted((a, b) => a.name.localeCompare(b.name))
};

writeFileSync(
  join(fixtures, "catalogue.json"),
  `${JSON.stringify(catalogue, null, 2)}\n`
);
