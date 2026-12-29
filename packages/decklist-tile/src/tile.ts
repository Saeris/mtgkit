// A deck record as a Web Tile (https://dasl.ing/tiles.html): the manifest and every file the tile is made of. A tile runs with no network, so the page is written out in full here, with the deck's cards, the symbols of their mana costs and the Arena export inside it, and it reads without its script.
// It is the picture a link to the deck unfurls with (apps/upkeep, src/preview-picture.tsx), whole and to be used: the deck's name over the art of the card that stands for it, its colours, size and formats, its commanders, its mana curve by card type, and its list by type beside each type's colour. Where the picture has room for some of a list, the tile has all of it, and each card opens to what it says.
// Card names, costs, types and text come from the catalogue: the tile is a view of the record, made when it is shared, and the record itself travels in the tile as /deck.json. The cards' pictures are not in it: a tile's frame loads nothing from outside the tile, and a picture for every card makes a tile slow to start. The one piece of art it has is given to it as bytes (`art`). Each card links to its printing on Scryfall, which the tile's host opens if it chooses to.
// Nothing here reads a file: the tile's own files are handed to `drawTile` (`TileAssets`), so that it draws wherever it is run, a Worker included. `buildTile` (build.ts) is the same with the files read from disk, for Node.
import { exportArena } from "@mtgkit/arena/deck";
import type { Deck } from "@mtgkit/lexicons";
import { renderToString, resolveSymbol } from "@mtgkit/mana";
import type { Catalogue } from "./catalogue.ts";
import type { StrongRef } from "./pds.ts";
import {
  band as bandOf,
  byType,
  sum,
  tint,
  viewDeck,
  type Board,
  type Row
} from "./view.ts";

export interface TileFile {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

/**
 * The way this package makes a tile, as a number that is raised whenever a tile made now of some deck would not be the tile made of it before: its page, its styles, its script, its icon.
 *
 * A tile is a snapshot, and one already published stays as it was made. Whoever keeps a tile for a deck, as an app that publishes one to each does, says with each which way made it (`TileOptions.generator`), and makes again the tiles that say another.
 */
export const VERSION = 2;

/** A tile before it is published: the manifest's own fields, and its resources by path. */
export interface Tile {
  name: string;
  description: string;
  /** The size the tile asks its host for, in CSS pixels; `fit` has the host follow the content's height. */
  sizing: { width: number; height: number; minHeight: number; fit: "height" };
  icons: Array<{ src: string }>;
  /** The deck as a picture, for a host that shows a tile where it cannot run one, such as the card of a link to it: the manifest's `screenshots`, which name files of the tile. Only a tile handed a picture has one; a host then has the tile's icon to go by, which is no picture of a deck. */
  screenshots?: Array<{ src: string; sizes: string; label: string }>;
  /** What the tile asks of a host that speaks the proposed `atproto` tiles protocol (https://tangled.org/ngerakines.me/tp-atproto): to read the deck's record as it is now, and nothing else. Only a tile that knows the version of the record it shows has it. */
  protocols?: { atproto: { signIn: "optional"; scopes: string[] } };
  /** What made the tile, as whoever made it says it (`TileOptions.generator`): written beside the tile in its record, for that same maker to read back. */
  generator?: string;
  files: Map<string, TileFile>;
}

/** What a tile shows that the record and the catalogue do not say. */
export interface TileOptions {
  /** The art of the card that stands for the deck, the one `viewDeck(deck, catalogue).cover` names, as bytes: a tile loads nothing from outside itself, so its art travels in it. The tile credits it to the artist the catalogue names, as Scryfall asks of art shown without its card. Without it, or where the deck has no such card, the tile has no art and no credit. */
  art?: TileFile;
  /** The deck as a picture, with its size in pixels: what a host shows of the tile where it shows a picture and runs nothing, as [appmosphe.re](https://appmosphe.re) does in the card of a link to a tile's page. The picture a link to the deck itself unfurls with is the one to give: 1200 × 630 is the size platforms show large, and a JPEG or a PNG is what they all read. Without it the tile names no picture, and such a host falls back on the tile's icon. */
  picture?: TileFile & { width: number; height: number };
  /** Whose deck it is, as it is to be said: a handle, `@alice.example`. */
  by?: string;
  /** What made the tile, in the maker's own words, such as its name and {@link VERSION}: kept with the published tile as its record's `generator`, where the maker reads it back to tell a tile it would make differently now from one it would make the same. A maker with more of its own in a tile than this package puts there, a picture it draws, says that too. */
  generator?: string;
  /** The formats the deck is legal in, by their names, as whoever builds the tile worked them out (`@mtgkit/formats` says which). */
  legal?: readonly string[];
}

/** The files every tile carries, which are the same whatever the deck: `drawTile` is handed them, as text and bytes, by whoever can read them where it runs. `tileAssets()` reads them from disk, in Node; a bundler imports them (`…/tile.css?raw` in Vite, and so on). */
export interface TileAssets {
  /** The tile's stylesheet: this package's `@mtgkit/decklist-tile/files/tile.css`. */
  css: string;
  /** The tile's script: this package's `@mtgkit/decklist-tile/files/tile.js`. */
  script: string;
  /** The stylesheet of the mana symbols: `@mtgkit/mana/css`. */
  mana: string;
  /** The mana symbols' sprite, `@mtgkit/mana/sprite.svg`, whole: a tile carries only the glyphs it draws, cut from it. */
  sprite: string;
  /** The face the deck's name is set in, a WOFF2: `@mtgkit/beleren/files/beleren-latin-700-normal.woff2`. */
  face: Uint8Array<ArrayBuffer>;
  /** The marks a tile's icon is drawn from, as SVG, by the letter of the colour each stands for: `@mtgkit/mana/svg/w.svg`, and so on for `u`, `b`, `r`, `g` and `c`, which is the mark of a deck with no colour. */
  marks: Readonly<Record<string, string>>;
}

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

// The mark of a format the deck is legal in.
const check =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const round = (value: number): number => Math.round(value * 100) / 100;

// How far apart the middles of two discs of an icon are, in a disc's radius: near enough that they read as one thing, and far enough that the next disc stops short of a disc's mark.
const APART = 1.55;

// A tile's icon: the mark of each of the deck's colours on that colour's disc, as a colour is drawn in a card's cost. A mark alone is black on nothing, which is a shape on a light page and next to nothing on a dark one, and says "Magic" to nobody at the size a host shows it. One colour is one disc, the whole of the icon. More are a ring of them, each over the edge of the one before, in the order Magic gives its colours and the way round it draws them on the back of a card: two side by side, three a triangle, five the wheel. A mark is a whole SVG of whatever size it says, so it is set inside this one, in the middle of its disc, and its own size is left out.
const icon = (drawn: ReadonlyArray<{ mark: string; disc: string }>): string => {
  const reach =
    drawn.length < 2 ? 0 : APART / (2 * Math.sin(Math.PI / drawn.length));
  const radius = 50 / (1 + reach);
  // Two begin at the left, four at the upper left, and three or five at the top, so that each ring stands as its shape is drawn: a row, a square, a triangle on its base.
  const first =
    drawn.length === 2
      ? Math.PI
      : drawn.length === 4
        ? -0.75 * Math.PI
        : -0.5 * Math.PI;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${drawn
    .map(({ mark, disc }, at) => {
      const angle = first + (at * 2 * Math.PI) / drawn.length;
      const x = 50 + radius * reach * Math.cos(angle);
      const y = 50 + radius * reach * Math.sin(angle);
      return `<circle cx="${round(x)}" cy="${round(y)}" r="${round(radius)}" fill="${disc}"/>${mark.replace(
        /^<svg\b[^>]*>/,
        (open) =>
          `${open
            .slice(0, -1)
            .replaceAll(
              /\s(?:x|y|width|height|color)="[^"]*"/g,
              ""
            )} x="${round(x - radius * 0.66)}" y="${round(y - radius * 0.66)}" width="${round(radius * 1.32)}" height="${round(radius * 1.32)}" color="#111">`
      )}`;
    })
    .join("")}</svg>`;
};

// The symbol of each card type, by the name its cards are grouped under in the list (view.ts): what a card in hand is told by, where no heading over it says.
const kinds: Record<string, string> = {
  Creatures: "creature",
  Planeswalkers: "planeswalker",
  Battles: "battle",
  Instants: "instant",
  Sorceries: "sorcery",
  Artifacts: "artifact",
  Enchantments: "enchantment",
  Lands: "land"
};

// The tabs a tile's boards are shown under, where its script runs: the deck as it is played first, which is its commander, its companion and its main deck, and then each other board by itself.
const played = new Set(["commander", "companion", "mainboard"]);

/** Draws the tile for `deck`, from the files every tile carries (`assets`). `saved` is where the deck record is, once it has been saved: its `uri`, or the `{ uri, cid }` that saveDeck(), updateDeck() and listDecks() give, whose CID names the version of the record the tile shows. With the CID, the tile checks the record on a host that speaks the proposed `atproto` tiles protocol, and says when it has changed or gone since. `shown` is what the tile shows besides: the deck's art, whose it is, and the formats it is legal in. */
export const drawTile = (
  deck: Deck,
  catalogue: Catalogue,
  assets: TileAssets,
  saved?: string | StrongRef,
  { art, picture, by, generator, legal = [] }: TileOptions = {}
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
  const board = ({ key, title, rows }: Board): string =>
    `<section data-section="${key}"><h2>${title} <span>${sum(rows)}</span></h2><div class="groups">${byType(
      rows
    )
      .map(
        (group) =>
          `<section class="group" data-type="${group.title}"><h3>${group.title} <span>${sum(group.rows)}</span></h3><ul class="cards">${group.rows
            .map((row) => entry(row))
            .join("")}</ul></section>`
      )
      .join("")}</div></section>`;
  // The boards, a panel to each tab: one under the other where no script runs, which is the whole list and as long as it is, and one at a time under their tabs where one does (tile.js), so that a sideboard is a press away and not a deck's length down. A panel's count is its cards as the deck's size counts them: a companion is among the deck's cards to be read with them, and is one of the sideboard's fifteen.
  const panels = [
    {
      id: "deck",
      label: "Deck",
      boards: view.boards.filter(({ key }) => played.has(key))
    },
    ...view.boards
      .filter(({ key }) => !played.has(key))
      .map((other) => ({ id: other.key, label: other.title, boards: [other] }))
  ]
    .filter(({ boards }) => boards.length > 0)
    .map(({ id, label, boards }) => ({
      id,
      label,
      count: sum(
        boards
          .filter(({ key }) => key !== "companion")
          .flatMap(({ rows }) => rows)
      ),
      drawn: boards.map((shown) => board(shown)).join("\n")
    }));
  // A hand is dealt from the main deck, by the script: a deck with no main deck has none to deal, and a tile whose script does not run never shows the tab.
  const dealt = view.boards.some(({ key }) => key === "mainboard");
  // The last tab is the deck as MTG Arena imports it, to be copied or kept as a file: it is not a board, and is not looked for among them.
  const tabs: Array<{ id: string; label: string; count?: number }> = [
    ...panels,
    ...(dealt ? [{ id: "hand", label: "Hand" }] : []),
    { id: "arena", label: "Arena" }
  ];
  const tablist =
    tabs.length < 2
      ? ""
      : `<div class="tabs" role="tablist" aria-label="The deck, a board at a time" hidden>${tabs
          .map(
            ({ id, label, count }, at) =>
              `<button type="button" role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${at === 0}"${at === 0 ? "" : ' tabindex="-1"'}>${label}${count === undefined ? "" : ` <span>${count}</span>`}</button>`
          )
          .join("")}</div>`;
  // In the list, a card's type is the heading over its group. A hand has no groups, so each card in it has its type's symbol before its name, which the script copies from here: the symbols of the types the main deck has, drawn from the tile's own sprite as its costs are, and named for whoever has the hand read to them.
  const symbols = byType(
    view.boards.find(({ key }) => key === "mainboard")?.rows ?? []
  )
    .flatMap(({ title }) => {
      const kind = kinds[title];
      return kind === undefined
        ? []
        : [
            `<span data-kind="${title}">${renderToString({ symbol: kind, fixed: true, title: `${kind.charAt(0).toUpperCase()}${kind.slice(1)}` })}</span>`
          ];
    })
    .join("");
  const hand = dealt
    ? `\n<div class="panel" id="panel-hand" hidden>
<div class="kinds" hidden>${symbols}</div>
<p class="dealt" role="status"></p>
<ul class="cards hand" aria-label="The hand, in the order it was drawn"></ul>
<p class="actions"><button type="button" data-hand="deal">New hand</button><button type="button" data-hand="mulligan">Mulligan</button><button type="button" data-hand="draw">Draw a card</button></p>
</div>`
    : "";
  const { name, summary, colours, curve: values, curveByType } = view;
  const band = bandOf(colours);
  // The art is the cover's, and is credited to whoever the catalogue says made it: art for a deck with no cover is art of nothing the tile can name.
  const cover = art === undefined ? undefined : view.cover;

  // A bar for each mana value, each bar its spells by type, the first type at the foot, as the deck's picture draws it. What a bar is made of is said in words too, for whoever cannot tell its colours apart or has it read to them.
  const tallest = Math.max(1, ...values);
  const curve = `<ol class="curve" aria-label="Mana curve of the deck's spells, by card type">${values
    .map((count, value) => {
      const parts = curveByType.flatMap(({ type, counts }) => {
        const of = counts[value] ?? 0;
        return of > 0 ? [{ type, of }] : [];
      });
      const said = parts.map(({ type, of }) => `${of} ${type}`).join(", ");
      return `<li title="${count} at mana value ${value}${value === 7 ? " or more" : ""}${said ? `: ${said}` : ""}"><span class="bar">${parts
        .map(
          ({ type, of }) =>
            `<i data-type="${type}" style="height:${Math.round((of / tallest) * 1000) / 10}%"></i>`
        )
        .join("")}</span>${value}${value === 7 ? "+" : ""}</li>`;
    })
    .join("")}</ol>`;

  const commanders =
    view.boards.find(({ key }) => key === "commander")?.rows ?? [];
  const led =
    commanders.length === 0
      ? ""
      : `<p class="commanders"><span class="label">${commanders.length > 1 ? "Commanders" : "Commander"}</span>${commanders
          .map(
            (row) =>
              `<span class="commander" data-type="${row.group}">${escape(row.name)}<span class="cost">${cost(row.costs)}</span></span>`
          )
          .join("")}</p>`;
  const formats =
    legal.length === 0
      ? ""
      : `<p class="formats"><span class="label">Legal in</span>${legal
          .map(
            (format) => `<span class="legal">${check}${escape(format)}</span>`
          )
          .join("")}</p>`;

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
<header${cover ? ' class="has-art"' : ""}>${cover ? `\n<img class="art"${cover.framed ? " data-framed" : ""} src="/art" alt="">` : ""}
<div class="title">
<h1>${escape(name)}</h1>
<p class="meta"><span class="pips">${colours.map((colour) => symbol(`{${colour}}`)).join("")}</span>${summary}</p>${formats ? `\n${formats}` : ""}${led ? `\n${led}` : ""}
</div>
${curve}
</header>
<div class="views">${tablist}<fieldset class="controls" hidden><legend>Group by</legend><label><input type="radio" name="group" value="type" checked>Type</label><label><input type="radio" name="group" value="mv">Mana value</label></fieldset></div>
${panels.map(({ id, drawn }) => `<div class="panel" id="panel-${id}">\n${drawn}\n</div>`).join("\n")}${hand}
<div class="panel" id="panel-arena">
<section><h2>Arena export</h2>
<textarea readonly rows="10" aria-label="The deck as MTG Arena imports it">${escape(arena)}</textarea>
<p class="actions"><button type="button" data-copy hidden>Copy</button><a download="${file}" href="data:text/plain;charset=utf-8,${encodeURIComponent(arena)}">Download</a></p>
</section>
</div>
<footer>${by === undefined ? "" : `<p class="by">Deck by ${escape(by)}</p>`}<p>A <code>dev.mtgkit.test.deck</code> record${uri ? ` at <code>${escape(uri)}</code>` : ""}</p>${
    cover
      ? `<p class="credit">Art of ${escape(cover.name)} by ${escape(cover.artist)} © Wizards of the Coast</p>`
      : ""
  }</footer>
</main>
<script type="module" src="/tile.js"></script>
</body>
</html>
`;

  // The tile's sprite holds only the glyphs its page draws (a hybrid cost draws its two colours' glyphs), cut from the package's.
  const glyphs = [
    ...new Set(
      [...page.matchAll(/href="\/mana\.svg#(?<id>[^"]+)"/g)].flatMap(
        (match) => match.groups?.["id"] ?? []
      )
    )
  ].flatMap(
    (id) =>
      new RegExp(`<symbol id="${id}"[^]*?</symbol>`).exec(assets.sprite)?.[0] ??
      []
  );
  // The icon is of the deck's colours, each by the mark handed over for it, or of no colour where the deck has none or none of its marks was handed over: a tile with no icon file is refused by a PDS.
  const marked = colours.flatMap((colour) => {
    const mark = assets.marks[resolveSymbol(`{${colour}}`)?.icon ?? ""];
    return mark === undefined ? [] : [{ mark, disc: tint(colour) ?? "" }];
  });

  const files = new Map<string, TileFile>([
    ["/", { bytes: encode(page), contentType: "text/html; charset=utf-8" }],
    [
      "/tile.css",
      {
        bytes: encode(assets.css),
        contentType: "text/css; charset=utf-8"
      }
    ],
    [
      "/tile.js",
      {
        bytes: encode(assets.script),
        contentType: "text/javascript; charset=utf-8"
      }
    ],
    [
      "/mana.css",
      {
        bytes: encode(assets.mana),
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
    // The face the deck's name is set in, as it is in the deck's picture: the Latin letters, which is what the package has.
    [
      "/beleren.woff2",
      {
        bytes: assets.face,
        contentType: "font/woff2"
      }
    ],
    ...(cover && art ? ([["/art", art]] as const) : []),
    ...(picture
      ? ([
          [
            "/picture",
            { bytes: picture.bytes, contentType: picture.contentType }
          ]
        ] as const)
      : []),
    [
      "/icon.svg",
      {
        bytes: encode(
          icon(
            marked.length > 0
              ? marked
              : [{ mark: assets.marks["c"] ?? "", disc: tint("C") ?? "" }]
          )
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
    ...(picture
      ? {
          screenshots: [
            {
              src: "/picture",
              sizes: `${picture.width}x${picture.height}`,
              label: `${name}: ${summary}`
            }
          ]
        }
      : {}),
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
    ...(generator === undefined ? {} : { generator }),
    files
  };
};
