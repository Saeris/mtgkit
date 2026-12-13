import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCardSymbol, type ScryfallCardSymbol } from "./card-symbol.ts";

/**
 * ### [All card symbols](https://scryfall.com/docs/api/card-symbols/all)
 *
 * **GET** `/symbology`
 *
 * Every symbol that can appear in a mana cost or a card's text. (`@mtgkit/mana` draws them.)
 */
export const listCardSymbols = async (
  scryfall: Scryfall
): Promise<ScryfallList<ScryfallCardSymbol>> =>
  scryfall.request({
    path: "/symbology",
    schema: scryfallList(scryfallCardSymbol)
  });
