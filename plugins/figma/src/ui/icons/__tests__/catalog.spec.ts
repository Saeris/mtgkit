/**
 * Names become layer names in the user's document, so they must already be plain text: the catalogue passes the cores' names through unchanged (it used to decode an HTML entity in Mana's metadata, fixed in the core since).
 */

import { describe, expect, it } from "vite-plus/test";
import { entries } from "../catalog.js";

describe("catalog", () => {
  it("names every icon in plain text, with no HTML entity to decode", () => {
    expect(
      entries
        .filter(({ name }) => /&(?:[a-z]+|#\d+);/iu.test(name))
        .map(({ id }) => id)
    ).toEqual([]);
    expect(entries.find(({ id }) => id === "keyrune:xln")?.name).toBe("Ixalan");
  });
});
