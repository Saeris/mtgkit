import { describe, expect, it } from "vitest";
import { backTo } from "../back.ts";

describe("where someone is sent back to after being asked for more", () => {
  // Whoever left a half-written deck to give leave for private ones comes back to it, and to the deck they were on, with what its address said.
  it.each([
    "/decks/new",
    "/",
    "/at/did:plc:abc/3kaaa/edit",
    "/at/alice.test/3kaaa?at=3kbbb"
  ])("is the page of this app they left, %s", (next) => {
    expect(backTo(next)).toBe(next);
  });

  // The address comes from a link, which anyone can write and send to anyone. Followed to another site, it would land the person there just signed in, from an address that began as this app's: the page there need only look like this one to be believed.
  it.each([
    "https://elsewhere.example/decks/new",
    "//elsewhere.example/decks/new",
    // A browser takes a backslash for a slash.
    "/\\elsewhere.example/decks/new",
    "\\\\elsewhere.example",
    // And drops a tab or a line end before it reads the rest.
    "/\t/elsewhere.example",
    "/\n/elsewhere.example",
    "/\r\n/elsewhere.example",
    "decks/new",
    "",
    "//["
  ])("is the front page for anything else, %j", (next) => {
    expect(backTo(next)).toBe("/");
  });

  it("is the front page where nothing, or something that is not an address, was sent", () => {
    expect(backTo(undefined)).toBe("/");
    expect(backTo(null)).toBe("/");
    expect(backTo(["/decks/new"])).toBe("/");
    expect(backTo({ next: "/decks/new" })).toBe("/");
  });
});
