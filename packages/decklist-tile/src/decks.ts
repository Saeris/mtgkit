// The part of the package that runs anywhere, a Worker or a browser included: the card lookups, what a view of a deck shows, and decks on a PDS. The whole of it (index.ts) also builds tiles, which reads the tile's own files from disk, as only Node can.
export {
  fetchCards,
  fetchCatalogue,
  fetchSets,
  fromScryfall
} from "./catalogue.ts";
export type { Card, Catalogue, Identifier, LookUp } from "./catalogue.ts";
export {
  asMarkdown,
  asText,
  band,
  byImpact,
  byManaValue,
  byType,
  cardOf,
  colourName,
  keyCards,
  ledByCommander,
  sum,
  viewDeck
} from "./view.ts";
export type { Art, Board, DeckView, Face, Group, Row } from "./view.ts";
export {
  contentOf,
  clientOf,
  deleteDeck,
  listDecks,
  listVersions,
  MoveError,
  moveDeck,
  originOf,
  inSpace,
  openSpace,
  PdsError,
  placeOf,
  procedure,
  query,
  readDeck,
  readDeckVersion,
  reader,
  readVersion,
  recordAt,
  sameDeck,
  saveDeck,
  signIn,
  spaceAt,
  updateDeck
} from "./pds.ts";
export type {
  Call,
  Content,
  Handler,
  ListedDeck,
  ListedVersion,
  Request,
  Session,
  StrongRef,
  Xrpc
} from "./pds.ts";
