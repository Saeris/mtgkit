// The part of the package that runs anywhere, a Worker included: the shape a card is kept in, and the reader of an index. Building and publishing one is Node's (`@mtgkit/scrykit/node`).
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
