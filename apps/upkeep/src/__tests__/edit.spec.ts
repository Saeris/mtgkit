import type { Deck, Slot } from "@mtgkit/lexicons";
import { describe, expect, it } from "vitest";
import { edited, unlisted } from "../edit.ts";

const opt = (
  quantity: number,
  section: string,
  more: Partial<Slot> = {}
): Slot => ({
  card: {
    $type: "dev.mtgkit.test.defs#printingRef",
    scryfallId: "2a7e3e5c-0000-4000-8000-000000000001",
    set: "xln",
    collectorNumber: "65",
    lang: "en",
    name: "Opt"
  },
  quantity,
  section,
  ...more
});

const island = (quantity: number): Slot => ({
  card: { $type: "dev.mtgkit.test.defs#cardRef", name: "Island" },
  quantity,
  section: "mainboard"
});

const before: Deck = {
  $type: "dev.mtgkit.test.deck",
  name: "Izzet Phoenix",
  format: "pioneer",
  description: "Written by another app.",
  tags: ["tempo"],
  slots: [
    opt(4, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
    { ...island(5), tags: ["Lands"] }
  ],
  source: { tool: "mtga", importedAt: "2026-12-01T00:00:00.000Z" },
  createdAt: "2026-12-01T00:00:00.000Z"
};

describe("a deck whose list was edited as text", () => {
  it("keeps what an Arena line cannot say of a card the edit kept where it was", () => {
    // Another app wrote the finish and the tags. The list as text has neither, so without this every edit would wipe them from every card.
    expect(
      edited(before, [opt(3, "mainboard"), island(6)], "Izzet Phoenix").slots
    ).toEqual([
      opt(3, "mainboard", { finish: "foil", tags: ["Cantrips"] }),
      { ...island(6), tags: ["Lands"] }
    ]);
  });

  it("gives a card's finish and tags to no other card, and not to the same card in another board", () => {
    // Opt moved to the sideboard is another slot: its main deck category says nothing of it there.
    expect(
      edited(before, [opt(4, "sideboard")], "Izzet Phoenix").slots
    ).toEqual([opt(4, "sideboard")]);
  });

  it("keeps the boards an Arena list has no block for, which the person never saw to take away", () => {
    // Another app wrote a maybeboard. The list as text shows only Arena's four blocks, so a save that kept only the list would delete cards the person was never shown.
    const considering = { ...island(2), section: "maybeboard" };
    const wider = { ...before, slots: [...before.slots, considering] };

    expect(unlisted(wider)).toEqual([{ section: "maybeboard", count: 2 }]);
    expect(edited(wider, [island(6)], "Izzet Phoenix").slots).toEqual([
      { ...island(6), tags: ["Lands"] },
      considering
    ]);
  });

  it("is the same deck, called what the form says, with the cards of the list", () => {
    const after = edited(before, [island(20)], "Mono Island");

    // The record keeps everything the list does not speak for: what it is for, what was written of it, where it came from and when it was made.
    expect(after).toEqual({
      ...before,
      name: "Mono Island",
      slots: [{ ...island(20), tags: ["Lands"] }]
    });
  });
});
