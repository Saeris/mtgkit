import { describe, expect, it } from "vitest";
import { listBulkData } from "../bulk-data/list-bulk-data.ts";
import { getBulkDataById } from "../bulk-data/get-bulk-data-by-id.ts";
import { getBulkDataByType } from "../bulk-data/get-bulk-data-by-type.ts";
import { listCardSymbols } from "../card-symbols/list-card-symbols.ts";
import { parseMana } from "../card-symbols/parse-mana.ts";
import { autocompleteCardName } from "../cards/autocomplete-card-name.ts";
import { getCardByArenaId } from "../cards/get-card-by-arena-id.ts";
import { getCardByCardmarketId } from "../cards/get-card-by-cardmarket-id.ts";
import { getCardByCollectorNumber } from "../cards/get-card-by-collector-number.ts";
import { getCardById } from "../cards/get-card-by-id.ts";
import { getCardByMtgoId } from "../cards/get-card-by-mtgo-id.ts";
import { getCardByMultiverseId } from "../cards/get-card-by-multiverse-id.ts";
import { getCardByName } from "../cards/get-card-by-name.ts";
import { getCardByTcgplayerId } from "../cards/get-card-by-tcgplayer-id.ts";
import { getCardCollection } from "../cards/get-card-collection.ts";
import { getCardManifest } from "../cards/get-card-manifest.ts";
import { getRandomCard } from "../cards/get-random-card.ts";
import { searchCards } from "../cards/search-cards.ts";
import { getCatalog } from "../catalogs/get-catalog.ts";
import { getMigration } from "../migrations/get-migration.ts";
import { listMigrations } from "../migrations/list-migrations.ts";
import { getRulingsByArenaId } from "../rulings/get-rulings-by-arena-id.ts";
import { getRulingsByCardId } from "../rulings/get-rulings-by-card-id.ts";
import { getRulingsByCollectorNumber } from "../rulings/get-rulings-by-collector-number.ts";
import { getRulingsByMtgoId } from "../rulings/get-rulings-by-mtgo-id.ts";
import { getRulingsByMultiverseId } from "../rulings/get-rulings-by-multiverse-id.ts";
import type { Scryfall } from "../scryfall.ts";
import { getSetByCode } from "../sets/get-set-by-code.ts";
import { getSetById } from "../sets/get-set-by-id.ts";
import { getSetByTcgplayerId } from "../sets/get-set-by-tcgplayer-id.ts";
import { listSets } from "../sets/list-sets.ts";
import autocomplete from "../__fixtures__/autocomplete.json" with { type: "json" };
import bulkData from "../__fixtures__/bulk-data.json" with { type: "json" };
import bulkDataList from "../__fixtures__/bulk-data-list.json" with { type: "json" };
import card from "../__fixtures__/card.json" with { type: "json" };
import collection from "../__fixtures__/card-collection.json" with { type: "json" };
import manifest from "../__fixtures__/card-manifest.json" with { type: "json" };
import symbols from "../__fixtures__/card-symbols.json" with { type: "json" };
import catalog from "../__fixtures__/catalog.json" with { type: "json" };
import manaCost from "../__fixtures__/mana-cost.json" with { type: "json" };
import migration from "../__fixtures__/migration.json" with { type: "json" };
import migrations from "../__fixtures__/migrations.json" with { type: "json" };
import rulings from "../__fixtures__/rulings.json" with { type: "json" };
import search from "../__fixtures__/search-cards.json" with { type: "json" };
import set from "../__fixtures__/set.json" with { type: "json" };
import { fake } from "./fake.ts";

// /sets answers with every set; one, from a real answer, stands for them.
const sets = { object: "list", has_more: false, data: [set] };

interface Endpoint {
  /** The request, as a caller makes it. */
  ask: (scryfall: Scryfall) => Promise<unknown>;
  /** What Scryfall's documentation says to send for it: the method, the path, its query, and the body of a POST. */
  sends: {
    method?: "GET" | "POST";
    path: string;
    query?: Record<string, string>;
    body?: unknown;
  };
  /** A real answer of Scryfall's to it, which the endpoint reads whole. */
  answer: unknown;
}

// Each of Scryfall's methods (https://scryfall.com/docs/api, read 12 December 2026), with the example its documentation gives where it gives one.
const endpoints: Record<string, Endpoint> = {
  searchCards: {
    ask: async (scryfall) =>
      searchCards(scryfall, {
        q: "t:goblin",
        unique: "prints",
        order: "cmc",
        include_extras: true,
        page: 2
      }),
    sends: {
      path: "/cards/search",
      query: {
        q: "t:goblin",
        unique: "prints",
        order: "cmc",
        include_extras: "true",
        page: "2"
      }
    },
    answer: search
  },
  "getCardByName, fuzzy": {
    ask: async (scryfall) => getCardByName(scryfall, { fuzzy: "aust comm" }),
    sends: { path: "/cards/named", query: { fuzzy: "aust comm" } },
    answer: card
  },
  "getCardByName, exact, in a set": {
    ask: async (scryfall) =>
      getCardByName(scryfall, { exact: "Austere Command", set: "lrw" }),
    sends: {
      path: "/cards/named",
      query: { exact: "Austere Command", set: "lrw" }
    },
    answer: card
  },
  autocompleteCardName: {
    ask: async (scryfall) => autocompleteCardName(scryfall, { q: "thal" }),
    sends: { path: "/cards/autocomplete", query: { q: "thal" } },
    answer: autocomplete
  },
  getRandomCard: {
    ask: async (scryfall) => getRandomCard(scryfall, { q: "is:commander" }),
    sends: { path: "/cards/random", query: { q: "is:commander" } },
    answer: card
  },
  getCardCollection: {
    ask: async (scryfall) =>
      getCardCollection(scryfall, {
        identifiers: [
          { id: "683a5707-cddb-494d-9b41-51b4584ded69" },
          { name: "Ancient Tomb" },
          { set: "mrd", collector_number: "150" },
          { name: "Not A Card Scryfall Has" }
        ]
      }),
    sends: {
      method: "POST",
      path: "/cards/collection",
      body: {
        identifiers: [
          { id: "683a5707-cddb-494d-9b41-51b4584ded69" },
          { name: "Ancient Tomb" },
          { set: "mrd", collector_number: "150" },
          { name: "Not A Card Scryfall Has" }
        ]
      }
    },
    answer: collection
  },
  getCardById: {
    ask: async (scryfall) =>
      getCardById(scryfall, { id: "56ebc372-aabd-4174-a943-c7bf59e5028d" }),
    sends: { path: "/cards/56ebc372-aabd-4174-a943-c7bf59e5028d" },
    answer: card
  },
  "getCardByCollectorNumber, in a language": {
    ask: async (scryfall) =>
      getCardByCollectorNumber(scryfall, {
        set: "dom",
        collector_number: "1",
        lang: "ja"
      }),
    sends: { path: "/cards/dom/1/ja" },
    answer: card
  },
  "getCardByCollectorNumber, of a number that is not a number": {
    ask: async (scryfall) =>
      getCardByCollectorNumber(scryfall, {
        set: "pdom",
        collector_number: "1★"
      }),
    sends: { path: "/cards/pdom/1%E2%98%85" },
    answer: card
  },
  getCardByMultiverseId: {
    ask: async (scryfall) => getCardByMultiverseId(scryfall, { id: 409_574 }),
    sends: { path: "/cards/multiverse/409574" },
    answer: card
  },
  getCardByMtgoId: {
    ask: async (scryfall) => getCardByMtgoId(scryfall, { id: 54_957 }),
    sends: { path: "/cards/mtgo/54957" },
    answer: card
  },
  getCardByArenaId: {
    ask: async (scryfall) => getCardByArenaId(scryfall, { id: 67_330 }),
    sends: { path: "/cards/arena/67330" },
    answer: card
  },
  getCardByTcgplayerId: {
    ask: async (scryfall) => getCardByTcgplayerId(scryfall, { id: 162_145 }),
    sends: { path: "/cards/tcgplayer/162145" },
    answer: card
  },
  getCardByCardmarketId: {
    ask: async (scryfall) => getCardByCardmarketId(scryfall, { id: 379_041 }),
    sends: { path: "/cards/cardmarket/379041" },
    answer: card
  },
  getCardManifest: {
    ask: async (scryfall) =>
      getCardManifest(scryfall, { lang: "en", order: "imageupdated" }),
    sends: {
      path: "/cards/manifest",
      query: { lang: "en", order: "imageupdated" }
    },
    answer: manifest
  },
  listSets: {
    ask: async (scryfall) => listSets(scryfall),
    sends: { path: "/sets" },
    answer: sets
  },
  getSetByCode: {
    ask: async (scryfall) => getSetByCode(scryfall, { code: "aer" }),
    sends: { path: "/sets/aer" },
    answer: set
  },
  getSetById: {
    ask: async (scryfall) =>
      getSetById(scryfall, { id: "2ec77b94-6d47-4891-a480-5d0b4e5c9372" }),
    sends: { path: "/sets/2ec77b94-6d47-4891-a480-5d0b4e5c9372" },
    answer: set
  },
  getSetByTcgplayerId: {
    ask: async (scryfall) => getSetByTcgplayerId(scryfall, { id: 1909 }),
    sends: { path: "/sets/tcgplayer/1909" },
    answer: set
  },
  getRulingsByCardId: {
    ask: async (scryfall) =>
      getRulingsByCardId(scryfall, {
        id: "f2b9983e-20d4-4d12-9e2c-ec6d9a345787"
      }),
    sends: { path: "/cards/f2b9983e-20d4-4d12-9e2c-ec6d9a345787/rulings" },
    answer: rulings
  },
  getRulingsByMultiverseId: {
    ask: async (scryfall) => getRulingsByMultiverseId(scryfall, { id: 3255 }),
    sends: { path: "/cards/multiverse/3255/rulings" },
    answer: rulings
  },
  getRulingsByMtgoId: {
    ask: async (scryfall) => getRulingsByMtgoId(scryfall, { id: 57_934 }),
    sends: { path: "/cards/mtgo/57934/rulings" },
    answer: rulings
  },
  getRulingsByArenaId: {
    ask: async (scryfall) => getRulingsByArenaId(scryfall, { id: 67_462 }),
    sends: { path: "/cards/arena/67462/rulings" },
    answer: rulings
  },
  getRulingsByCollectorNumber: {
    ask: async (scryfall) =>
      getRulingsByCollectorNumber(scryfall, {
        set: "cma",
        collector_number: "176"
      }),
    sends: { path: "/cards/cma/176/rulings" },
    answer: rulings
  },
  listCardSymbols: {
    ask: async (scryfall) => listCardSymbols(scryfall),
    sends: { path: "/symbology" },
    answer: symbols
  },
  parseMana: {
    ask: async (scryfall) => parseMana(scryfall, { cost: "RUx" }),
    sends: { path: "/symbology/parse-mana", query: { cost: "RUx" } },
    answer: manaCost
  },
  getCatalog: {
    ask: async (scryfall) => getCatalog(scryfall, { name: "card-types" }),
    sends: { path: "/catalog/card-types" },
    answer: catalog
  },
  listBulkData: {
    ask: async (scryfall) => listBulkData(scryfall),
    sends: { path: "/bulk-data" },
    answer: bulkDataList
  },
  getBulkDataById: {
    ask: async (scryfall) =>
      getBulkDataById(scryfall, { id: "27bf3214-1271-490b-bdfe-c0be6c23d02e" }),
    sends: { path: "/bulk-data/27bf3214-1271-490b-bdfe-c0be6c23d02e" },
    answer: bulkData
  },
  getBulkDataByType: {
    ask: async (scryfall) =>
      getBulkDataByType(scryfall, { type: "oracle_cards" }),
    sends: { path: "/bulk-data/oracle-cards" },
    answer: bulkData
  },
  listMigrations: {
    ask: async (scryfall) => listMigrations(scryfall, { page: 1 }),
    sends: { path: "/migrations", query: { page: "1" } },
    answer: migrations
  },
  getMigration: {
    ask: async (scryfall) =>
      getMigration(scryfall, { id: "c0793a29-fc56-4af9-b334-ec9b012a9433" }),
    sends: { path: "/migrations/c0793a29-fc56-4af9-b334-ec9b012a9433" },
    answer: migration
  }
};

describe("each of Scryfall's methods", () => {
  it.each(Object.entries(endpoints))(
    "%s asks Scryfall where its documentation says to, and reads the whole of a real answer of its",
    async (_, { ask, sends, answer }) => {
      const { scryfall, sent, settle } = fake(() => Response.json(answer));
      const result = await settle(ask(scryfall));

      expect(sent).toHaveLength(1);
      const [request] = sent;
      expect(request?.method).toBe(sends.method ?? "GET");
      expect(request?.url.origin).toBe("https://api.scryfall.com");
      expect(request?.url.pathname).toBe(sends.path);
      expect(Object.fromEntries(request?.url.searchParams ?? [])).toEqual(
        sends.query ?? {}
      );
      expect(request?.body).toEqual(sends.body);
      // Every field of the answer is handed on: nothing Scryfall said is dropped.
      expect(result).toEqual({ status: "fulfilled", value: answer });
    }
  );
});
