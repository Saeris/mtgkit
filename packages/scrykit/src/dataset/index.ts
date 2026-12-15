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
export type { IndexedSet, Manifest, Pointer } from "./layout.ts";
export { createNameMatcher, normalizeName } from "./names.ts";
export type { NameMatch, NameMatcher } from "./names.ts";
