// Pages for trying a deck's Discord embed in Discord itself, and a card's, which no test here can do: each a static page whose head has the embed of a deck, as a deck's page has it (src/discord-embed.ts), or of a card, as a card's page has it (src/discord-card-embed.ts), and an Open Graph card that says so when Discord shows it instead. Written to dist/discord-embed and served from there, on port 4319, logging each request's path and user agent, so that Discord's crawler (`Discordbot/2.0`) can be seen to fetch them. Not run by CI or the end-to-end run: it needs a tunnel and a person in Discord.
//
//     cloudflared tunnel --url http://localhost:4319          # in one terminal: note its https://<name>.trycloudflare.com
//     vp run discord-embed-page https://<name>.trycloudflare.com
//
// Then paste https://<name>.trycloudflare.com/phoenix.html, /commander.html and /escaped.html, and for a card /uro.html, /delver.html and /fireice.html, into a Discord channel, or into the Embed Debugger (https://discord.com/developers/embeds). Discord keeps a preview for about 30 minutes: to see a change sooner, add a query (`?v=2`). Stop the server and the tunnel when done.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { importArena } from "@mtgkit/arena/deck";
import { viewDeck, type Catalogue } from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";
import { createCardIndex } from "@mtgkit/scrykit/dataset";
import { buildIndex, objectsOf } from "../src/__tests__/card-index.ts";
import {
  catalogue as commanderCards,
  commanderDeck
} from "../src/__tests__/commander-deck.ts";
import { pageOf } from "../src/card.ts";
import { cardEmbed } from "../src/discord-card-embed.ts";
import { discordEmbed, MOST_BYTES } from "../src/discord-embed.ts";

const PORT = 4319;

const [base] = process.argv.slice(2);
if (
  base === undefined ||
  !URL.canParse(base) ||
  new URL(base).protocol !== "https:"
) {
  process.stderr.write(
    "Give the tunnel's address, over HTTPS: vp run discord-embed-page https://<name>.trycloudflare.com\n"
  );
  process.exit(1);
}
const origin = new URL(base).origin;

// The 60-card deck is the Arena package's fixture, with its real card data.
const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const catalogue: Catalogue = JSON.parse(
  readFileSync(join(fixtures, "catalogue.json"), "utf8")
);
const phoenix: Deck = {
  ...importArena(
    readFileSync(join(fixtures, "izzet-phoenix.txt"), "utf8"),
    catalogue,
    "2026-12-14T12:00:00.000Z"
  ),
  format: "pioneer"
};

const pages: Array<{ slug: string; deck: Deck; cards: Catalogue }> = [
  { slug: "phoenix", deck: phoenix, cards: catalogue },
  { slug: "commander", deck: commanderDeck, cards: commanderCards },
  // A name that would mention everyone, embolden and link, if it were not escaped: it should read as typed.
  {
    slug: "escaped",
    deck: {
      ...phoenix,
      name: "**@everyone** [x](https://evil.example) <@1> :pwned:"
    },
    cards: catalogue
  }
];

const escapeHtml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const folder = join(import.meta.dirname, "../dist/discord-embed");
mkdirSync(folder, { recursive: true });

/** Writes the test page of `slug`, whose head has `embed`. */
const write = (slug: string, titled: string, embed: string): void => {
  const url = `${origin}/${slug}.html`;
  const name = escapeHtml(titled);
  writeFileSync(
    join(folder, `${slug}.html`),
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${name}</title>
<meta name="robots" content="noindex">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Upkeep">
<meta property="og:title" content="${name} (the Open Graph card)">
<meta property="og:description" content="Discord showed the Open Graph card, not the component embed.">
<meta property="og:url" content="${url}">
<script id="discord:component-embed" type="application/json">${embed}</script>
</head>
<body><h1>${name}</h1><p>A test page for how Discord draws an embed of Upkeep's.</p></body>
</html>
`
  );
};

for (const { slug, deck, cards } of pages) {
  const url = `${origin}/${slug}.html`;
  const view = viewDeck(deck, cards);
  const embed = discordEmbed({
    view,
    format: deck.format,
    handle: "alice.test",
    url
  });
  if (embed === undefined) {
    throw new Error(`${slug}: the deck has no embed.`);
  }
  write(slug, view.name, embed);
  const lines = (embed.match(/\d+× /gu) ?? []).length;
  const more =
    /…and (?<left>\d+) more cards?/u.exec(embed)?.groups?.["left"] ?? "0";
  process.stdout.write(
    `${url}: ${Buffer.byteLength(embed)} of ${MOST_BYTES} bytes, ${lines} lines, ${more} cards left out\n`
  );
}

// A card of one face, one that turns over, which is two pictures, and a split card, from the small index the app's tests read (real cards, as Scryfall gives them). Their pictures are Scryfall's own, which Discord fetches.
const objects = await objectsOf(await buildIndex());
const index = createCardIndex({
  // oxlint-disable-next-line typescript/require-await -- a store answers with a promise.
  get: async (key) => objects.get(key) ?? null
});
for (const [slug, oracle] of [
  ["uro", "ee302659-59ed-4eef-babe-451b9ccf7f14"],
  ["delver", "edd531b9-f615-4399-8c8c-1c5e18c4acbf"],
  ["fireice", "ae92942b-919c-4ea9-b693-85fcef765d5a"]
] as const) {
  const url = `${origin}/${slug}.html`;
  const {
    found: [card]
    // oxlint-disable-next-line no-await-in-loop -- three cards, one after another.
  } = await index.lookup([{ oracle_id: oracle }]);
  if (card === undefined) {
    throw new Error(`${slug}: the index has no such card.`);
  }
  const page = pageOf({ card });
  const embed = cardEmbed({ page, url });
  if (embed === undefined) {
    throw new Error(`${slug}: the card has no embed.`);
  }
  write(slug, page.name, embed);
  process.stdout.write(
    `${url}: ${Buffer.byteLength(embed)} of ${MOST_BYTES} bytes\n`
  );
}

createServer((request, response) => {
  const path = new URL(request.url ?? "/", origin).pathname;
  process.stdout.write(
    `${new Date().toISOString()} ${request.method} ${path} ${JSON.stringify(request.headers["user-agent"] ?? "")}\n`
  );
  const slug = /^\/(?<slug>[a-z]+)\.html$/u.exec(path)?.groups?.["slug"];
  const file = slug === undefined ? undefined : join(folder, `${slug}.html`);
  if (file === undefined || !existsSync(file)) {
    response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  response
    .writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store"
    })
    .end(readFileSync(file));
}).listen(PORT, "127.0.0.1", () => {
  process.stdout.write(
    `Serving ${folder} at http://localhost:${PORT}; stop with Ctrl+C.\n`
  );
});
