import type { Slot } from "@mtgkit/lexicons";
import { mocks } from "@mtgkit/lexicons/mocks";
import type { Card } from "@mtgkit/scrykit/dataset";
import { describe, expect, it } from "vitest";
import { createActor, type ActorRefFrom } from "xstate";
import { toKeep, withQuantity, type Draft } from "../draft.ts";
import { drafting } from "../drafting.ts";

const made = mocks();

const OPT = "2a7e3e5c-0000-4000-8000-000000000001";
const BOLT = "2a7e3e5c-0000-4000-8000-000000000002";

const slot = (name: string, scryfallId: string, quantity: number): Slot => ({
  card: made.printingRef({ name, scryfallId }),
  quantity,
  section: "mainboard"
});

const card = (id: string, name: string): Card => ({
  id,
  name,
  set: "xln",
  collector_number: "65",
  lang: "en",
  layout: "normal",
  cmc: 1,
  type_line: "Instant",
  color_identity: ["U"]
});

// The deck as the page is given it, at the version the page was opened at.
const base: Draft = {
  name: "Izzet Phoenix",
  slots: [slot("Lightning Bolt", BOLT, 4), slot("Opt", OPT, 4)]
};
const OPENED = "bafyrei-opened";
const bolt = card(BOLT, "Lightning Bolt");
const opt = card(OPT, "Opt");
// The same deck with a Bolt fewer: a draft that differs from it.
const fewer = withQuantity(base, "mainboard", 0, 3);
const at = new Date("2026-12-29T10:00:00.000Z");

/** One copy fewer of the first card of a draft, whatever the draft is when it is asked. */
const oneFewer = (now: Draft): Draft => {
  const [first, ...rest] = now.slots;
  return first === undefined
    ? now
    : {
        ...now,
        slots: [{ ...first, quantity: first.quantity - 1 }, ...rest]
      };
};

const editing = (cards: Card[] = [bolt]): ActorRefFrom<typeof drafting> =>
  createActor(drafting, { input: { cid: OPENED, base, cards } }).start();

describe("the draft an editing page holds", () => {
  it("keeps nothing and brings nothing back until the browser has been asked what it kept", () => {
    // The page keeps each change once asked: kept before, the deck as saved would be written over the draft the browser has.
    const page = editing();

    expect(page.getSnapshot().value).toBe("unasked");
    expect(page.getSnapshot().context).toEqual({
      from: OPENED,
      history: { past: [], present: base, future: [] },
      cards: [bolt],
      brought: undefined
    });
  });

  it("brings back a draft the browser kept that differs from the deck, with its cards, and can undo it to the deck", () => {
    const page = editing();
    const kept = toKeep(fewer, [bolt, opt], OPENED, at);

    page.send({ type: "asked", base, kept });

    const { value, context } = page.getSnapshot();
    expect(value).toBe("brought");
    expect(context.history.present).toEqual(fewer);
    // The person is told the draft was brought back, and of which version it was made.
    expect(context.brought).toEqual(kept);
    // The cards the draft names are shown with nothing asked of the server, and none twice.
    expect(context.cards).toEqual([bolt, opt]);
    // Bringing it back is a change as any other: undone, the page has the deck.
    page.send({ type: "undo" });
    expect(page.getSnapshot().context.history.present).toEqual(base);
  });

  it("brings nothing back where what the browser kept is the deck as it is", () => {
    const page = editing();

    page.send({ type: "asked", base, kept: toKeep(base, [bolt], OPENED, at) });

    const { value, context } = page.getSnapshot();
    expect(value).toBe("open");
    expect(context.brought).toBeUndefined();
    expect(context.history).toEqual({ past: [], present: base, future: [] });
  });

  it("says a kept draft is made from the page's version when the save it was made during went through", () => {
    // A change made while a save was on its way is kept with the version before that save. Once the deck is what was sent, the draft is of the deck as it is, and a save of it is not to be refused as one of an older deck.
    const page = editing();
    const kept = toKeep(
      fewer,
      [bolt, opt],
      "bafyrei-before-the-save",
      at,
      base
    );

    page.send({ type: "asked", base, kept });

    expect(page.getSnapshot().context.brought?.cid).toBe(OPENED);
  });

  it("takes a name typed before the page's script came as the first change, one with what is typed after it", () => {
    const page = editing();

    page.send({ type: "asked", base, typed: "Izzet Ph" });
    // The field has what was typed, and the draft is to have it too, or the next thing drawn would put the deck's name back in the field.
    expect(page.getSnapshot().context.history.present.name).toBe("Izzet Ph");
    page.send({
      type: "change",
      next: (now) => ({ ...now, name: "Izzet P" }),
      typing: "name"
    });

    const { value, context } = page.getSnapshot();
    expect(value).toBe("open");
    expect(context.history.present.name).toBe("Izzet P");
    // One change to undo, and not one a letter: the deck's own name is one step back.
    expect(context.history.past).toEqual([base]);
  });

  it("asks the browser once: what it is told a second time changes nothing", () => {
    const page = editing();
    page.send({ type: "asked", base });
    page.send({ type: "change", next: () => fewer });

    // A page read again (after a refused save, say) has a new deck to tell of, and the draft is still the person's.
    page.send({
      type: "asked",
      base,
      kept: toKeep({ ...base, name: "Another" }, [bolt], OPENED, at)
    });

    const { value, context } = page.getSnapshot();
    expect(value).toBe("open");
    expect(context.history.present).toEqual(fewer);
    expect(context.brought).toBeUndefined();
  });

  it("stops saying a draft was brought back once it is dismissed, and leaves the draft", () => {
    const page = editing();
    page.send({
      type: "asked",
      base,
      kept: toKeep(fewer, [bolt, opt], OPENED, at)
    });

    page.send({ type: "dismiss" });

    const { value, context } = page.getSnapshot();
    expect(value).toBe("open");
    expect(context.brought).toBeUndefined();
    expect(context.history.present).toEqual(fewer);
  });

  it("undoes and redoes a change, from the draft as it is and not as it was when the change was asked for", () => {
    const page = editing();

    page.send({ type: "change", next: oneFewer });
    page.send({ type: "change", next: oneFewer });
    expect(page.getSnapshot().context.history.present.slots[0]?.quantity).toBe(
      2
    );

    page.send({ type: "undo" });
    expect(page.getSnapshot().context.history.present.slots[0]?.quantity).toBe(
      3
    );
    page.send({ type: "redo" });
    expect(page.getSnapshot().context.history.present.slots[0]?.quantity).toBe(
      2
    );
  });

  it("makes the draft one of the version a move left, and leaves a draft of any other version to be refused", () => {
    // Moving a deck to where only its owner sees it changes its record's version and nothing of the deck: a draft made from the version moved saves over the new one. A draft made from some other version is of a deck changed elsewhere, and its save is still to be refused.
    const page = editing();

    page.send({ type: "moved", was: "bafyrei-another", cid: "bafyrei-moved" });
    expect(page.getSnapshot().context.from).toBe(OPENED);

    page.send({ type: "moved", was: OPENED, cid: "bafyrei-moved" });
    expect(page.getSnapshot().context.from).toBe("bafyrei-moved");
  });

  it("shows a card it is told of once, however often it is told", () => {
    const page = editing();

    page.send({ type: "cards", more: [opt, bolt] });
    page.send({ type: "cards", more: [opt] });

    expect(page.getSnapshot().context.cards).toEqual([bolt, opt]);
  });
});
