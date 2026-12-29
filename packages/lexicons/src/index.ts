// The lexicons as Valibot schemas (for validating and typing records) and as Lexicon documents (for publishing). The JSON under src/generated/lexicons is written from the same documents by scripts/generate.ts.
import type * as v from "valibot";
import {
  document as deckDocument,
  type deck,
  type slot
} from "./lexicons/deck.ts";
import { document as deckboxDocument } from "./lexicons/deckbox.ts";
import {
  document as deckVersionDocument,
  type deckVersion
} from "./lexicons/deckVersion.ts";
import {
  document as defsDocument,
  type cardRef,
  type printingRef,
  type strongRef,
  type versionRef
} from "./lexicons/defs.ts";

export { deck, slot } from "./lexicons/deck.ts";
export { deckbox } from "./lexicons/deckbox.ts";
export { deckVersion } from "./lexicons/deckVersion.ts";
export {
  cardRef,
  finish,
  finishes,
  format,
  formats,
  language,
  languages,
  printingRef,
  provenance,
  section,
  sections,
  strongRef,
  tool,
  tools,
  versionRef
} from "./lexicons/defs.ts";

export type Deck = v.InferOutput<typeof deck>;
export type DeckVersion = v.InferOutput<typeof deckVersion>;
export type StrongRef = v.InferOutput<typeof strongRef>;
export type VersionRef = v.InferOutput<typeof versionRef>;
export type Slot = v.InferOutput<typeof slot>;
export type PrintingRef = v.InferOutput<typeof printingRef>;
export type CardRef = v.InferOutput<typeof cardRef>;

/** The collection decks are written to. Every NSID of the package is under `dev.mtgkit.test` while the shapes are being tried in a real app, and moves to `dev.mtgkit` when they settle (SPEC.md, D12). */
export const DECK = "dev.mtgkit.test.deck";

/** The collection a deck's versions are written to, one record per save (lexicons/deckVersion.ts). */
export const DECK_VERSION = "dev.mtgkit.test.deckVersion";

/** The kind of space decks that are not public are kept in (lexicons/deckbox.ts): what an app asks an account for by name, and what a space of decks is made as. */
export const DECKBOX = "dev.mtgkit.test.deckbox";

/** The key of an account's personal space of a kind, which only the account reads. */
export const PERSONAL = "self";

/** Every Lexicon document of the package, as it would be published. */
export const documents = [
  defsDocument,
  deckDocument,
  deckVersionDocument,
  deckboxDocument
];
