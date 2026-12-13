import { readFile } from "node:fs/promises";
import { join } from "node:path";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import { scryfallCard } from "../cards/card.ts";
import { scryfallSet } from "../sets/set.ts";
import card from "../__fixtures__/card.json" with { type: "json" };
import set from "../__fixtures__/set.json" with { type: "json" };

// Eleven real lines of Scryfall's default_cards bulk file, which the dataset's tests build an index from: a card of each kind a deck meets, a split card, a double-sided one, a token, an art card and a card of two whole sides among them.
const bulkLines = async (): Promise<unknown[]> =>
  (
    await readFile(
      join(
        import.meta.dirname,
        "..",
        "..",
        "dataset",
        "__fixtures__",
        "default-cards.jsonl"
      ),
      "utf8"
    )
  )
    .split("\n")
    .filter((line) => line !== "")
    .map((line): unknown => JSON.parse(line));

describe("reading Scryfall's Card object", () => {
  it("reads cards of every kind in Scryfall's bulk data, the ones whose faces carry what the card does not among them, and keeps every field of each", async () => {
    for (const line of await bulkLines()) {
      const read = v.parse(scryfallCard, line);

      expect(Object.keys(read).toSorted()).toEqual(
        Object.keys(line as object).toSorted()
      );
    }
  });

  it("keeps a field Scryfall has added since the schema was written, so that it reaches whoever asked, since Scryfall adds fields without notice", () => {
    const read = v.parse(scryfallCard, {
      ...card,
      added_later: { what: "anything" }
    });

    expect(read["added_later"]).toEqual({ what: "anything" });
  });

  it("reads a layout, frame effect, game, finish, rarity, set type or legality Scryfall has added since like any other, rather than fail the page of cards it came in", () => {
    const read = v.safeParse(scryfallCard, {
      ...card,
      layout: "a_layout_of_2027",
      frame: "2027",
      frame_effects: ["holographic"],
      games: ["paper", "a_new_game"],
      finishes: ["galaxy"],
      rarity: "ultra",
      set_type: "a_new_kind_of_set",
      border_color: "rainbow",
      image_status: "ai_upscaled",
      legalities: { ...card.legalities, a_new_format: "suspended" }
    });

    expect(read.success).toBe(true);
    expect(v.parse(scryfallSet, { ...set, set_type: "a_new_kind" })).toEqual({
      ...set,
      set_type: "a_new_kind"
    });
  });

  it("reads a card whose pictures are only the sizes Scryfall keeps after 1 January 2027, when its JPEGs but one stop", () => {
    const {
      small: _small,
      normal: _normal,
      large: _large,
      border_crop: _borderCrop,
      art_crop: _artCrop,
      ...kept
    } = card.image_uris;
    const read = v.parse(scryfallCard, { ...card, image_uris: kept });

    expect(read.image_uris?.grid).toBe(card.image_uris.grid);
    expect(read.image_uris?.art).toBe(card.image_uris.art);
  });

  it("refuses a card without what every card has, rather than hand on a card with no name or no id", () => {
    const { name: _name, ...nameless } = card;
    const { id: _id, ...idless } = card;

    expect(v.safeParse(scryfallCard, nameless).success).toBe(false);
    expect(v.safeParse(scryfallCard, idless).success).toBe(false);
    expect(v.safeParse(scryfallCard, { ...card, cmc: "6" }).success).toBe(
      false
    );
  });
});
