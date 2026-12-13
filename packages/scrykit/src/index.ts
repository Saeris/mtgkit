// `@mtgkit/scrykit`, the client layer: a client of Scryfall's API that runs wherever `fetch` does, a Worker and a browser included. One function per endpoint, each with the Valibot schema of what it takes, which every request is checked against before it is sent, and the schema of what it answers with, which every answer is read with. The dataset layer is `@mtgkit/scrykit/dataset`, and nothing here imports it.
export { createScryfall, SCRYFALL_API } from "./client/scryfall.ts";
export type {
  Identity,
  Scryfall,
  ScryfallOptions,
  ScryfallRequest
} from "./client/scryfall.ts";
export {
  RateLimitError,
  ScryfallError,
  scryfallError,
  UnexpectedResponseError
} from "./client/errors.ts";
export { pages, scryfallList } from "./client/list.ts";
export type { ScryfallList } from "./client/list.ts";

// Cards.
export {
  imageUris,
  scryfallCard,
  scryfallCardFace,
  scryfallRelatedCard
} from "./client/cards/card.ts";
export type {
  BorderColor,
  Color,
  Finish,
  Frame,
  FrameEffect,
  Game,
  ImageStatus,
  ImageUris,
  Layout,
  Legality,
  Rarity,
  ScryfallCard,
  ScryfallCardFace,
  ScryfallRelatedCard,
  SecurityStamp
} from "./client/cards/card.ts";
export {
  autocompleteCardName,
  autocompleteCardNameSchema
} from "./client/cards/autocomplete-card-name.ts";
export {
  getCardByArenaId,
  getCardByArenaIdSchema
} from "./client/cards/get-card-by-arena-id.ts";
export {
  getCardByCardmarketId,
  getCardByCardmarketIdSchema
} from "./client/cards/get-card-by-cardmarket-id.ts";
export {
  getCardByCollectorNumber,
  getCardByCollectorNumberSchema
} from "./client/cards/get-card-by-collector-number.ts";
export {
  getCardById,
  getCardByIdSchema
} from "./client/cards/get-card-by-id.ts";
export {
  getCardByMtgoId,
  getCardByMtgoIdSchema
} from "./client/cards/get-card-by-mtgo-id.ts";
export {
  getCardByMultiverseId,
  getCardByMultiverseIdSchema
} from "./client/cards/get-card-by-multiverse-id.ts";
export {
  getCardByName,
  getCardByNameSchema
} from "./client/cards/get-card-by-name.ts";
export {
  getCardByTcgplayerId,
  getCardByTcgplayerIdSchema
} from "./client/cards/get-card-by-tcgplayer-id.ts";
export {
  cardIdentifier,
  getCardCollection,
  getCardCollectionSchema,
  scryfallCardCollection
} from "./client/cards/get-card-collection.ts";
export type {
  CardIdentifier,
  ScryfallCardCollection
} from "./client/cards/get-card-collection.ts";
export {
  getCardManifest,
  getCardManifestSchema,
  scryfallManifestEntry
} from "./client/cards/get-card-manifest.ts";
export type { ScryfallManifestEntry } from "./client/cards/get-card-manifest.ts";
export {
  getRandomCard,
  getRandomCardSchema
} from "./client/cards/get-random-card.ts";
export { searchCards, searchCardsSchema } from "./client/cards/search-cards.ts";

// Sets.
export { scryfallSet } from "./client/sets/set.ts";
export type { ScryfallSet, SetType } from "./client/sets/set.ts";
export {
  getSetByCode,
  getSetByCodeSchema
} from "./client/sets/get-set-by-code.ts";
export { getSetById, getSetByIdSchema } from "./client/sets/get-set-by-id.ts";
export {
  getSetByTcgplayerId,
  getSetByTcgplayerIdSchema
} from "./client/sets/get-set-by-tcgplayer-id.ts";
export { listSets } from "./client/sets/list-sets.ts";

// Rulings.
export { scryfallRuling } from "./client/rulings/ruling.ts";
export type { ScryfallRuling } from "./client/rulings/ruling.ts";
export {
  getRulingsByArenaId,
  getRulingsByArenaIdSchema
} from "./client/rulings/get-rulings-by-arena-id.ts";
export {
  getRulingsByCardId,
  getRulingsByCardIdSchema
} from "./client/rulings/get-rulings-by-card-id.ts";
export {
  getRulingsByCollectorNumber,
  getRulingsByCollectorNumberSchema
} from "./client/rulings/get-rulings-by-collector-number.ts";
export {
  getRulingsByMtgoId,
  getRulingsByMtgoIdSchema
} from "./client/rulings/get-rulings-by-mtgo-id.ts";
export {
  getRulingsByMultiverseId,
  getRulingsByMultiverseIdSchema
} from "./client/rulings/get-rulings-by-multiverse-id.ts";

// Card symbols.
export { scryfallCardSymbol } from "./client/card-symbols/card-symbol.ts";
export type { ScryfallCardSymbol } from "./client/card-symbols/card-symbol.ts";
export { scryfallManaCost } from "./client/card-symbols/mana-cost.ts";
export type { ScryfallManaCost } from "./client/card-symbols/mana-cost.ts";
export { listCardSymbols } from "./client/card-symbols/list-card-symbols.ts";
export {
  parseMana,
  parseManaSchema
} from "./client/card-symbols/parse-mana.ts";

// Catalogs.
export { scryfallCatalog } from "./client/catalogs/catalog.ts";
export type { ScryfallCatalog } from "./client/catalogs/catalog.ts";
export { getCatalog, getCatalogSchema } from "./client/catalogs/get-catalog.ts";
export type { CatalogName } from "./client/catalogs/get-catalog.ts";

// Bulk data.
export { scryfallBulkData } from "./client/bulk-data/bulk-data.ts";
export type {
  BulkDataType,
  ScryfallBulkData
} from "./client/bulk-data/bulk-data.ts";
export {
  getBulkDataById,
  getBulkDataByIdSchema
} from "./client/bulk-data/get-bulk-data-by-id.ts";
export {
  getBulkDataByType,
  getBulkDataByTypeSchema
} from "./client/bulk-data/get-bulk-data-by-type.ts";
export { listBulkData } from "./client/bulk-data/list-bulk-data.ts";

// Migrations.
export { scryfallMigration } from "./client/migrations/migration.ts";
export type { ScryfallMigration } from "./client/migrations/migration.ts";
export {
  getMigration,
  getMigrationSchema
} from "./client/migrations/get-migration.ts";
export {
  listMigrations,
  listMigrationsSchema
} from "./client/migrations/list-migrations.ts";
