// A tile built in Node, where the files every tile carries can be read from disk: this package's own (src/tile) and those of the packages it depends on. Anywhere else, `drawTile` (tile.ts) is handed them.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { Deck } from "@mtgkit/lexicons";
import type { Catalogue } from "./catalogue.ts";
import type { StrongRef } from "./pds.ts";
import {
  drawTile,
  type Tile,
  type TileAssets,
  type TileOptions
} from "./tile.ts";

const require = createRequire(import.meta.url);
const text = (path: string): string => readFileSync(path, "utf8");
// The tile's stylesheet and script are published as they are, in src/tile, which is one folder up and over from this module and from the built one (dist) alike.
const own = (name: string): string =>
  text(join(import.meta.dirname, "..", "src", "tile", name));

/** The files every tile carries, read from disk: for `drawTile`, in Node. */
export const tileAssets = (): TileAssets => ({
  css: own("tile.css"),
  script: own("tile.js"),
  mana: text(require.resolve("@mtgkit/mana/css")),
  sprite: text(require.resolve("@mtgkit/mana/sprite.svg")),
  face: new Uint8Array(
    readFileSync(
      require.resolve("@mtgkit/beleren/files/beleren-latin-700-normal.woff2")
    )
  ),
  marks: Object.fromEntries(
    ["w", "u", "b", "r", "g", "c"].map((mark) => [
      mark,
      text(require.resolve(`@mtgkit/mana/svg/${mark}.svg`))
    ])
  )
});

/** Builds the tile for `deck`, in Node: `drawTile` with the tile's files read from disk. `saved` and `shown` are `drawTile`'s. */
export const buildTile = (
  deck: Deck,
  catalogue: Catalogue,
  saved?: string | StrongRef,
  shown?: TileOptions
): Tile => drawTile(deck, catalogue, tileAssets(), saved, shown);
