// The whole path, to look at: a Terrarium sandbox on local ports, an Arena decklist saved to an account's PDS there, its tile published and posted, and a page that plays the tile from the post. `vp run demo` uses the fixture deck; `vp run demo path/to/deck.txt` takes an Arena export of your own and looks its cards up on Scryfall. Ctrl+C ends it, and nothing is kept.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parseArena } from "@mtgkit/arena";
import { importArena } from "@mtgkit/arena/deck";
import { documents } from "@mtgkit/lexicons";
import { createScryfall } from "@mtgkit/scrykit";
import { startServer } from "@saeris/terrarium";
import { startStage } from "../e2e/stage.ts";
import {
  fetchCatalogue,
  fetchSets,
  fromScryfall,
  type Catalogue
} from "../src/catalogue.ts";
import { publishTile, saveDeck, shareTile, signIn } from "../src/pds.ts";
import { buildTile } from "../src/build.ts";
import type { TileOptions } from "../src/tile.ts";
import { viewDeck } from "../src/view.ts";

const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const [, , file] = process.argv;
const arena = readFileSync(file ?? join(fixtures, "izzet-phoenix.txt"), "utf8");
// Scryfall asks every client to name itself.
const scryfall = createScryfall({ userAgent: "mtgkit-decklist-tile/0.0" });
const catalogue: Catalogue =
  file === undefined
    ? JSON.parse(readFileSync(join(fixtures, "catalogue.json"), "utf8"))
    : await fetchCatalogue(
        parseArena(arena),
        await fetchSets(scryfall),
        fromScryfall(scryfall)
      );

const { terrarium, plcUrl } = await startServer();
// The lexicons, published in the sandbox as they would be on the network: by the account that holds mtgkit.dev.
await terrarium.createAccount({ name: "mtgkit" });
await terrarium.publishLexicons("mtgkit", documents);
const alice = await terrarium.createAccount({ name: "alice" });
if (alice.local === undefined) {
  throw new Error("The sandbox is not listening on local ports");
}

const now = new Date().toISOString();
const session = await signIn(alice.local, alice.handle, alice.password);
const record = importArena(arena, catalogue, now);
const deck = await saveDeck(session, record);
// The art of the card that stands for the deck, from Scryfall's image host: a tile loads nothing itself, so it is fetched here and travels in the tile. Without it (offline, or a deck with no card the catalogue knows), the tile has none.
const cover = viewDeck(record, catalogue).cover;
let art: TileOptions["art"];
if (cover !== undefined) {
  try {
    const response = await fetch(cover.url, {
      headers: { "user-agent": "mtgkit-decklist-tile/0.0" }
    });
    if (response.ok) {
      art = {
        bytes: new Uint8Array(await response.arrayBuffer()),
        contentType: response.headers.get("content-type") ?? "image/webp"
      };
    }
  } catch {
    // No network: the tile is the deck without its art.
  }
}
const tile = buildTile(record, catalogue, deck, {
  ...(art === undefined ? {} : { art }),
  by: `@${alice.handle}`
});
const published = await publishTile(session, tile, now);
const post = await shareTile(
  session,
  {
    text: `${tile.name}, from MTG Arena.`,
    tile: published,
    title: tile.name,
    description: tile.description,
    link: `https://pdsls.dev/${deck.uri}`
  },
  now
);

const stage = await startStage();
const page = new URL(stage.host);
// The page is told where the sandbox's PLC directory and alice's PDS are on this machine: a browser nothing intercepts cannot reach them at the addresses the network uses.
page.search = String(
  new URLSearchParams({
    post: post.uri,
    plc: plcUrl,
    load: stage.load,
    pds: alice.local
  })
);

process.stdout.write(`
deck   ${deck.uri}
tile   ${published.uri}
post   ${post.uri}
PDS    ${alice.local} (${alice.handle}, password "${alice.password}")

Open ${page.href}
`);
