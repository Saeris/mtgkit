import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallSet, type ScryfallSet } from "./set.ts";

/**
 * ### [All sets](https://scryfall.com/docs/api/sets/all)
 *
 * **GET** `/sets`
 *
 * Every set Scryfall has, in one list.
 */
export const listSets = async (
  scryfall: Scryfall
): Promise<ScryfallList<ScryfallSet>> =>
  scryfall.request({ path: "/sets", schema: scryfallList(scryfallSet) });
