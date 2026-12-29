import { DECK, DECK_VERSION, DECKBOX } from "@mtgkit/lexicons";
import { describe, expect, it } from "vitest";
import { TILE } from "@mtgkit/decklist-tile/tile";
import {
  keepsPrivate,
  keepsVersions,
  publishesTiles,
  ratesDecks
} from "../scope.ts";

describe("whether a grant lets the app keep a deck's versions", () => {
  // Someone who signed in before versions were kept granted the deck's collection alone. Their next save would write a version first, and their server would refuse it: they are asked to sign in again instead, before anything is tried.
  it("does not, where it names the deck's collection alone", () => {
    expect(keepsVersions(`atproto repo?collection=${DECK}`)).toBe(false);
    expect(keepsVersions(`atproto repo:${DECK}`)).toBe(false);
    expect(keepsVersions("atproto")).toBe(false);
    // Nor where the collection is named by a scope that lets nothing be written to a repository.
    expect(keepsVersions(`atproto rpc:${DECK_VERSION}?aud=*`)).toBe(false);
  });

  // A server writes a grant its own way. One that covers the versions is not to be read as one that does not, however it is written: that account would be signed out at every visit, with no way in.
  it.each([
    `atproto repo?collection=${DECK}&collection=${DECK_VERSION}`,
    `atproto repo?collection=${DECK_VERSION}&collection=${DECK}`,
    `repo:${DECK_VERSION} repo:${DECK} atproto`,
    `atproto repo:${DECK_VERSION}?action=create&action=update&action=delete repo:${DECK}`,
    "atproto repo:*",
    "atproto repo?collection=*",
    "atproto transition:generic"
  ])("does, written as %s", (granted) => {
    expect(keepsVersions(granted)).toBe(true);
  });
});

describe("whether a grant lets the app keep a deck's tile", () => {
  // A tile is a record and the files it lists. Someone who signed in before the app published tiles granted neither the record's collection nor any upload: every save of theirs would be a deck without its tile, with nothing to tell them, so they are asked to sign in again.
  it("does not, without both the tile's collection and the upload of its files", () => {
    const decks = `repo?collection=${DECK}&collection=${DECK_VERSION}`;
    expect(publishesTiles(`atproto ${decks}`)).toBe(false);
    // The record alone: its files could not be uploaded.
    expect(publishesTiles(`atproto ${decks}&collection=${TILE}`)).toBe(false);
    // The files alone.
    expect(publishesTiles(`atproto ${decks} blob:*/*`)).toBe(false);
    // Or files of some types and not others: a tile's are a page, a face, a picture and more, and a server that goes by what it recognises in a file refuses the ones the grant does not name.
    expect(
      publishesTiles(`atproto ${decks}&collection=${TILE} blob:image/*`)
    ).toBe(false);
    expect(
      publishesTiles(
        `atproto ${decks}&collection=${TILE} blob?accept=application/octet-stream`
      )
    ).toBe(false);
  });

  // As for a deck's versions: a server writes a grant its own way, and one that covers tiles read as one that does not would sign its account out at every visit.
  it.each([
    `atproto repo?collection=${DECK}&collection=${DECK_VERSION}&collection=${TILE} blob?accept=*/*`,
    `atproto repo?collection=${TILE} blob?accept=*%2F*`,
    `atproto blob:*/* repo:${TILE}`,
    `atproto repo:${TILE}?action=create&action=update&action=delete blob:*/*`,
    "atproto repo:* blob:*/*",
    "atproto transition:generic"
  ])("does, written as %s", (granted) => {
    expect(publishesTiles(granted)).toBe(true);
  });
});

describe("whether a grant lets the app write ratings of decks", () => {
  const RATE = "garden.lexicon.avid-antelope-359377.rate";
  const decks = `repo?collection=${DECK}&collection=${DECK_VERSION}&collection=${TILE}`;

  // Someone who signed in before the instance rated decks did not grant the collection ratings are records of. Their first rating would be refused by their server: they are asked to sign in again, and for this too.
  it("does not, where it does not name the collection ratings are records of", () => {
    expect(ratesDecks(`atproto ${decks} blob:*/*`, RATE)).toBe(false);
    // The collections of the same family are not the one written to.
    expect(
      ratesDecks(
        `atproto ${decks}&collection=garden.lexicon.avid-antelope-359377.prompt`,
        RATE
      )
    ).toBe(false);
    // Nor where it is named by a scope that lets nothing be written to a repository.
    expect(ratesDecks(`atproto ${decks} rpc:${RATE}?aud=*`, RATE)).toBe(false);
  });

  it.each([
    `atproto ${decks}&collection=${RATE} blob?accept=*/*`,
    `atproto repo:${RATE} repo:${DECK}`,
    "atproto repo:*",
    "atproto transition:generic"
  ])("does, written as %s", (granted) => {
    expect(ratesDecks(granted, RATE)).toBe(true);
  });
});

describe("whether a grant lets the app keep private decks", () => {
  const decks = `repo?collection=${DECK}&collection=${DECK_VERSION}&collection=${TILE}`;

  // Nobody is asked for a space of decks until they want a deck kept from everyone, so most grants have none, and are whole grants all the same. One read as having it would offer a switch whose every save the account's server refuses.
  it("does not, where it names no space of decks", () => {
    expect(keepsPrivate(`atproto ${decks} blob?accept=*/*`)).toBe(false);
    // Leave to write everything in a repository is leave for nothing outside it.
    expect(keepsPrivate("atproto repo:* transition:generic")).toBe(false);
    // A space of another kind is not the one decks are kept in.
    expect(
      keepsPrivate(
        `atproto ${decks} space?spaceType=com.example.notes&skey=self`
      )
    ).toBe(false);
    // Nor is the kind's name in a scope that is not a space's: a repository's collection of that name is one anyone reads.
    expect(keepsPrivate(`atproto repo?collection=${DECKBOX}`)).toBe(false);
  });

  // A server writes a grant back its own way, with what it worked out filled in. One that has the space is not to be read as one that has not: that account would be sent to give leave it has given, every time.
  it.each([
    `atproto ${decks} blob?accept=*/* space?spaceType=${DECKBOX}&skey=self&manage=create`,
    `atproto space:${DECKBOX}?skey=self`,
    `space:${DECKBOX}?authority=did:plc:abc&skey=self&collection=${DECK}&collection=${DECK_VERSION} atproto`,
    `atproto space?spaceType=${encodeURIComponent(DECKBOX)}&authority=${encodeURIComponent("did:plc:abc")}`
  ])("does, written as %s", (granted) => {
    expect(keepsPrivate(granted)).toBe(true);
  });
});
