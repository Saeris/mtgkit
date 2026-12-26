import { DECK, DECK_VERSION } from "@mtgkit/lexicons";
import { describe, expect, it } from "vitest";
import { keepsVersions } from "../scope.ts";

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
