// `@mtgkit/scrykit/dataset`, the part of the dataset layer that runs anywhere, a Worker included: the shape a card is kept in, the reader of an index, and the matcher of a name as a person wrote it against its list of names. Building and publishing one is Node's (`@mtgkit/scrykit/dataset/node`).
export { card } from "./card.ts";
export type { Card } from "./card.ts";
export { createCardIndex } from "./client.ts";
export type {
  CardIndex,
  Identifier,
  Lookup,
  Options,
  SetCode,
  Storage
} from "./client.ts";
export type {
  About,
  IndexedSet,
  Manifest,
  Pointer,
  Printing,
  Ruling
} from "./layout.ts";
export { SEARCH_PARTS } from "./layout.ts";
export type { SearchObject, SearchObjects, SearchPart } from "./layout.ts";
export { createNameMatcher, normalizeName } from "./names.ts";
export {
  completeQuery,
  mendQuery,
  describeQuery,
  FALLING,
  formatName,
  GAMES,
  IS,
  parseQuery
} from "./query.ts";
export type {
  Completion,
  Operator,
  Parsed,
  Query,
  Sort,
  Vocabulary
} from "./query.ts";
export { createCardSearch } from "./search.ts";
export type { CardSearch, Found, Searched } from "./search.ts";
export type { NameMatch, NameMatcher } from "./names.ts";
