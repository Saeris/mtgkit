// A deck record as a Web Tile (https://dasl.ing/tiles.html): the manifest and every file the tile is made of. A tile runs with no network, so the page is written out in full here, with the deck's cards, the symbols of their mana costs and the Arena export inside it, and it reads without its script.
// Card names, costs, types and text come from the catalogue: the tile is a view of the record, made when it is shared, and the record itself travels in the tile as /deck.json. A card's picture is not in it: a tile's frame loads nothing from outside the tile, and a picture for every card makes a tile slow to start. Each card links to its printing on Scryfall, which the tile's host opens if it chooses to.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { exportArena } from "@mtgkit/arena/deck";
import type { Deck } from "@mtgkit/lexicons";
import { renderToString, resolveSymbol } from "@mtgkit/mana";
import type { Catalogue } from "./catalogue.ts";
import type { StrongRef } from "./pds.ts";
import { band as bandOf, byType, sum, viewDeck, type Row } from "./view.ts";

export interface TileFile {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

/** A tile before it is published: the manifest's own fields, and its resources by path. */
export interface Tile {
  name: string;
  description: string;
  /** The size the tile asks its host for, in CSS pixels; `fit` has the host follow the content's height. */
  sizing: { width: number; height: number; minHeight: number; fit: "height" };
  icons: Array<{ src: string }>;
  /** What the tile asks of a host that speaks the proposed `atproto` tiles protocol (https://tangled.org/ngerakines.me/tp-atproto): to read the deck's record as it is now, and nothing else. Only a tile that knows the version of the record it shows has it. */
  protocols?: { atproto: { signIn: "optional"; scopes: string[] } };
  files: Map<string, TileFile>;
}

const require = createRequire(import.meta.url);
// The tile's stylesheet and script are published as they are, in src/tile, which is one folder up and over from this module and from the built one (dist) alike.
const asset = (name: string): string =>
  readFileSync(join(import.meta.dirname, "..", "src", "tile", name), "utf8");

const escape = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const symbol = (code: string): string =>
  renderToString({ symbol: code, cost: true });

// A cost's symbols as SVG, face by face.
const cost = (costs: string[][]): string =>
  costs
    .map((face) => face.map((code) => symbol(code)).join(""))
    .join("<b>//</b>");

// A card's text as the card prints it: a paragraph to a line, reminder text in italics, and each symbol drawn, with its name for whoever has the text read to them.
const rulesText = (text: string): string =>
  text
    .split("\n")
    .map(
      (line) =>
        `<p>${escape(line)
          .replaceAll(/\([^)]*\)/g, "<i>$&</i>")
          .replaceAll(/\{[^}]+\}/g, (code) =>
            renderToString({
              symbol: code,
              cost: true,
              title: resolveSymbol(code)?.name ?? code
            })
          )}</p>`
    )
    .join("");

// What a card says, for the popover its name opens: each face's name, cost, type and text, and the printing's page on Scryfall. The link leaves the tile, which a tile cannot do by itself: its host is asked to open it.
const says = ({ faces, url }: NonNullable<Row["card"]>, id: string): string =>
  `<div popover id="${id}" class="oracle">${faces
    .map((face) => {
      const drawn = cost([face.cost]);
      return `<section><h4>${escape(face.name)}${drawn ? `<span class="cost">${drawn}</span>` : ""}</h4>${
        face.type ? `<p class="type">${escape(face.type)}</p>` : ""
      }${face.text ? rulesText(face.text) : ""}${
        face.stats ? `<p class="stats">${escape(face.stats)}</p>` : ""
      }</section>`;
    })
    .join("")}<a href="${url}">View on Scryfall</a></div>`;

const encode = (text: string): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(text);

/** Builds the tile for `deck`. `saved` is where the deck record is, once it has been saved: its `uri`, or the `{ uri, cid }` that saveDeck(), updateDeck() and listDecks() give, whose CID names the version of the record the tile shows. With the CID, the tile checks the record on a host that speaks the proposed `atproto` tiles protocol, and says when it has changed or gone since. */
export const buildTile = (
  deck: Deck,
  catalogue: Catalogue,
  saved?: string | StrongRef
): Tile => {
  const { uri, cid }: Partial<StrongRef> =
    typeof saved === "string" ? { uri: saved } : (saved ?? {});
  let order = 0;
  // One row of a board. The name of a card the catalogue knows is a button that opens what the card says, which needs no script; that is inside the row, so that a pointer on it is still on the row (tile.js).
  const entry = (row: Row): string => {
    const at = order++;
    const name = escape(row.name);
    return `<li data-type="${row.group}" data-mv="${row.manaValue}" data-quantity="${row.quantity}" data-order="${at}"><span class="qty">${row.quantity}</span>${
      row.card
        ? `<button type="button" class="name" popovertarget="card-${at}">${name}</button>`
        : `<span class="name">${name}</span>`
    }<span class="cost">${cost(row.costs)}</span>${
      row.card ? says(row.card, `card-${at}`) : ""
    }</li>`;
  };
  const view = viewDeck(deck, catalogue);
  const boards = view.boards.map(
    ({ key, title, rows }) =>
      `<section data-section="${key}"><h2>${title} <span>${sum(rows)}</span></h2><div class="groups">${byType(
        rows
      )
        .map(
          (group) =>
            `<section class="group"><h3>${group.title} <span>${sum(group.rows)}</span></h3><ul class="cards">${group.rows
              .map((row) => entry(row))
              .join("")}</ul></section>`
        )
        .join("")}</div></section>`
  );
  const { name, summary, colours, curve: values } = view;
  const band = bandOf(colours);

  const tallest = Math.max(1, ...values);
  const curve = `<ol class="curve" aria-label="Mana curve of the deck's spells">${values
    .map(
      (count, value) =>
        `<li title="${count} at mana value ${value}${value === 7 ? " or more" : ""}"><i style="height:${Math.round((count / tallest) * 100)}%"></i>${value}${value === 7 ? "+" : ""}</li>`
    )
    .join("")}</ol>`;

  const arena = exportArena(deck, catalogue);
  const file = `${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}.txt`;
  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(name)}</title>
<link rel="stylesheet" href="/mana.css">
<link rel="stylesheet" href="/tile.css">
</head>
<body>
<main class="deck"${band ? ` style="--identity:${band}"` : ""}>
<header>
<div>
<h1>${escape(name)}</h1>
<p class="meta"><span class="pips">${colours.map((colour) => symbol(`{${colour}}`)).join("")}</span>${summary}</p>
</div>
${curve}
</header>
<fieldset class="controls" hidden><legend>Group by</legend><label><input type="radio" name="group" value="type" checked>Type</label><label><input type="radio" name="group" value="mv">Mana value</label></fieldset>
${boards.join("\n")}
<details>
<summary>Arena export</summary>
<textarea readonly rows="10" aria-label="The deck as MTG Arena imports it">${escape(arena)}</textarea>
<p class="actions"><button type="button" data-copy hidden>Copy</button><a download="${file}" href="data:text/plain;charset=utf-8,${encodeURIComponent(arena)}">Download</a></p>
</details>
<footer>A <code>dev.mtgkit.test.deck</code> record${uri ? ` at <code>${escape(uri)}</code>` : ""}</footer>
</main>
<script type="module" src="/tile.js"></script>
</body>
</html>
`;

  // The tile's sprite holds only the glyphs its page draws (a hybrid cost draws its two colours' glyphs), cut from the package's.
  const sprite = readFileSync(
    require.resolve("@mtgkit/mana/sprite.svg"),
    "utf8"
  );
  const glyphs = [
    ...new Set(
      [...page.matchAll(/href="\/mana\.svg#(?<id>[^"]+)"/g)].flatMap(
        (match) => match.groups?.["id"] ?? []
      )
    )
  ].flatMap(
    (id) =>
      new RegExp(`<symbol id="${id}"[^]*?</symbol>`).exec(sprite)?.[0] ?? []
  );
  const [firstColour = "c"] = colours;
  const mark = resolveSymbol(`{${firstColour}}`)?.icon ?? "c";

  const files = new Map<string, TileFile>([
    ["/", { bytes: encode(page), contentType: "text/html; charset=utf-8" }],
    [
      "/tile.css",
      {
        bytes: encode(asset("tile.css")),
        contentType: "text/css; charset=utf-8"
      }
    ],
    [
      "/tile.js",
      {
        bytes: encode(asset("tile.js")),
        contentType: "text/javascript; charset=utf-8"
      }
    ],
    [
      "/mana.css",
      {
        bytes: encode(
          readFileSync(require.resolve("@mtgkit/mana/css"), "utf8")
        ),
        contentType: "text/css; charset=utf-8"
      }
    ],
    [
      "/mana.svg",
      {
        bytes: encode(
          `<svg xmlns="http://www.w3.org/2000/svg">${glyphs.join("")}</svg>`
        ),
        contentType: "image/svg+xml"
      }
    ],
    [
      "/icon.svg",
      {
        bytes: new Uint8Array(
          readFileSync(require.resolve(`@mtgkit/mana/svg/${mark}.svg`))
        ),
        contentType: "image/svg+xml"
      }
    ],
    // The record the tile was made from, for whoever holds the tile and not the PDS, and the CID of that version of it, by which the tile's script tells whether the record is still the same (tile.js).
    [
      "/deck.json",
      {
        bytes: encode(
          JSON.stringify({
            ...(uri ? { uri } : {}),
            ...(uri && cid ? { cid } : {}),
            record: deck
          })
        ),
        contentType: "application/json"
      }
    ]
  ]);

  // The one record the tile reads, in the repository its URI names. Not `repos=author`: that is whoever published the tile, who need not be the deck's owner, and a tile loaded from a file has no author at all.
  const [repo = "", collection = "", rkey = ""] = (uri ?? "")
    .replace("at://", "")
    .split("/");

  return {
    name,
    description: `${summary}. A Magic: The Gathering decklist, with an export for MTG Arena.`,
    sizing: { width: 560, height: 640, minHeight: 240, fit: "height" },
    icons: [{ src: "/icon.svg" }],
    ...(uri && cid
      ? {
          protocols: {
            atproto: {
              signIn: "optional",
              scopes: [
                `repo:${collection}?action=read&repos=${repo}&rkey=${rkey}`
              ]
            }
          }
        }
      : {}),
    files
  };
};
