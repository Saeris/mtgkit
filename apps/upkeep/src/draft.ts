// A deck as its owner changes it on its editing page, before it is saved: its name and its slots, and every state it was in before, to go back to. Nothing here is written anywhere but the browser, which keeps the draft (`stored`) so that a page closed, reloaded or left has not lost it.
import { card, type Card } from "@mtgkit/scrykit/dataset";
import { slot, type Slot } from "@mtgkit/lexicons";
import * as v from "valibot";
import { cardOf } from "@mtgkit/decklist-tile/view";
import { cardKey } from "./edit.ts";

/** What of a deck its editing page changes. */
export interface Draft {
  name: string;
  slots: Slot[];
}

/** Where the slot is that a page shows as the `nth` row of a board: a board's rows are its slots, in order (@mtgkit/decklist-tile's viewDeck). */
const indexOf = ({ slots }: Draft, section: string, nth: number): number =>
  slots.findIndex(
    (candidate, at) =>
      candidate.section === section &&
      slots.slice(0, at).filter((before) => before.section === section)
        .length === nth
  );

/** The draft with the `nth` card of a board at `quantity`, or taken out of the deck at none. */
export const withQuantity = (
  draft: Draft,
  section: string,
  nth: number,
  quantity: number
): Draft => {
  const at = indexOf(draft, section, nth);
  if (at === -1) {
    return draft;
  }
  return {
    ...draft,
    slots:
      quantity > 0
        ? draft.slots.with(at, { ...draft.slots[at]!, quantity })
        : draft.slots.toSpliced(at, 1)
  };
};

/** The draft with the `nth` card of a board moved to the board `to`. A board that has the card already has the copies added to it, which keeps what was said of it there; one that has not gets the slot itself, with its finish and tags. */
export const moved = (
  draft: Draft,
  section: string,
  nth: number,
  to: string
): Draft => {
  const at = indexOf(draft, section, nth);
  const from = draft.slots[at];
  if (from === undefined || section === to) {
    return draft;
  }
  const there = draft.slots.findIndex(
    (candidate) =>
      candidate.section === to && cardKey(candidate) === cardKey(from)
  );
  if (there === -1) {
    return { ...draft, slots: draft.slots.with(at, { ...from, section: to }) };
  }
  const joined = draft.slots[there]!;
  return {
    ...draft,
    slots: draft.slots
      .with(there, { ...joined, quantity: joined.quantity + from.quantity })
      .toSpliced(at, 1)
  };
};

/** A value as text that is the same for the same value, whatever order its fields were written in: a draft read back from the browser has its fields in the order its schema lists them, and one from the record in the order the record has them. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, part: unknown) =>
    part !== null && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(
          Object.entries(part).toSorted(([one], [other]) =>
            one < other ? -1 : one > other ? 1 : 0
          )
        )
      : part
  );

/** Whether two drafts are the same deck. */
export const same = (one: Draft, other: Draft): boolean =>
  canonical({ name: one.name, slots: one.slots }) ===
  canonical({ name: other.name, slots: other.slots });

/** A draft and the states it was in, to undo and redo. */
export interface History {
  past: Draft[];
  present: Draft;
  future: Draft[];
  /** What the last change was, when it was typed: a name typed a letter at a time is one change to undo, and not one a letter. */
  typing?: string;
}

/** How many changes are kept to undo. */
const KEPT = 100;

export const begin = (present: Draft): History => ({
  past: [],
  present,
  future: []
});

/** The history with `next` as the draft. A change typed into the same field as the last one is part of it. */
export const changed = (
  history: History,
  next: Draft,
  typing?: string
): History => {
  if (same(next, history.present)) {
    return history;
  }
  if (typing !== undefined && typing === history.typing) {
    return { ...history, present: next, future: [] };
  }
  return {
    past: [...history.past, history.present].slice(-KEPT),
    present: next,
    future: [],
    ...(typing === undefined ? {} : { typing })
  };
};

export const undone = ({ past, present, future }: History): History => {
  const before = past.at(-1);
  return before === undefined
    ? { past, present, future }
    : {
        past: past.slice(0, -1),
        present: before,
        future: [present, ...future]
      };
};

export const redone = ({ past, present, future }: History): History => {
  const [after, ...rest] = future;
  return after === undefined
    ? { past, present, future }
    : { past: [...past, present], present: after, future: rest };
};

/** A draft as the browser keeps it: the version of the deck it was made from, when, and the cards it names, so that it can be shown again with nothing asked of the server. */
const kept = v.object({
  cid: v.string(),
  at: v.string(),
  name: v.string(),
  slots: v.array(slot),
  cards: v.array(card)
});

export type Kept = v.InferOutput<typeof kept>;

/** Where the browser keeps the draft of one deck. */
export const keyOf = (did: string, rkey: string): string =>
  `upkeep:draft:${did}/${rkey}`;

/** What the browser kept, when it is a draft this page can read. Anything else, written by an older page or not at all, is no draft. */
export const readKept = (text: string | null): Kept | undefined => {
  if (text === null) {
    return undefined;
  }
  try {
    const read = v.safeParse(kept, JSON.parse(text));
    return read.success ? read.output : undefined;
  } catch {
    return undefined;
  }
};

/** The draft to keep, with only the cards it names. */
export const toKeep = (
  { name, slots }: Draft,
  cards: readonly Card[],
  cid: string,
  at: Date
): Kept => {
  const catalogue = { sets: [], cards: [...cards] };
  return {
    cid,
    at: at.toISOString(),
    name,
    slots,
    cards: [...new Set(slots.flatMap((one) => cardOf(one, catalogue) ?? []))]
  };
};
