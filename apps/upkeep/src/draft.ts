// A deck as its owner changes it on its editing page, before it is saved: its name, its slots and the format it is for, and every state it was in before, to go back to. Nothing here is written anywhere but the browser, which keeps the draft (`stored`) so that a page closed, reloaded or left has not lost it.
import { card, type Card } from "@mtgkit/scrykit/dataset";
import { slot, type Slot } from "@mtgkit/lexicons";
import * as v from "valibot";
import { cardOf } from "@mtgkit/decklist-tile/view";
import { cardKey } from "./edit.ts";

/** What of a deck its editing page changes. */
export interface Draft {
  name: string;
  slots: Slot[];
  /** The format the deck is for, by Scryfall's key. None, or empty, for a deck that does not say. */
  format?: string;
}

/** The draft as a deck for `format`, or as one that does not say where that is empty. */
export const withFormat = (
  { format: _, ...rest }: Draft,
  format: string
): Draft => (format === "" ? rest : { ...rest, format });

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

/** What a slot's card is called, which both ways of naming a card say. */
const nameOf = ({ card: named }: Slot): string => String(named["name"]);

/** The name of the `nth` card of a board, for what is said of a change to it. */
export const nameAt = (
  draft: Draft,
  section: string,
  nth: number
): string | undefined => {
  const one = draft.slots[indexOf(draft, section, nth)];
  return one && nameOf(one);
};

/** How many copies the draft has of each card on each board, by the card's name: a search finds cards, and a deck may have any printing of one. */
export const copies = ({ slots }: Draft): Map<string, Map<string, number>> => {
  const counted = new Map<string, Map<string, number>>();
  for (const one of slots) {
    const boards = counted.get(nameOf(one)) ?? new Map<string, number>();
    boards.set(one.section, (boards.get(one.section) ?? 0) + one.quantity);
    counted.set(nameOf(one), boards);
  }
  return counted;
};

/** A card as a slot names one printing of it. */
export const printingOf = (found: Card): Slot["card"] => ({
  $type: "dev.mtgkit.test.defs#printingRef",
  scryfallId: found.id,
  set: found.set,
  collectorNumber: found.collector_number,
  lang: found.lang,
  name: found.name,
  ...(found.oracle_id === undefined ? {} : { oracleId: found.oracle_id })
});

/**
 * The draft with one more copy of the card called `name` on a board. A board that has the card gets the copy on its own slot, whichever printing that is, so that a deck is not given a second printing of a card by a search that shows another. A board that has not gets a slot of the printing another board has, or failing that of `printing`. Nothing when the deck has the card nowhere and no printing was given: the card has to be looked up first.
 */
export const added = (
  draft: Draft,
  section: string,
  name: string,
  printing?: Slot["card"]
): Draft | undefined => {
  const at = draft.slots.findIndex(
    (one) => one.section === section && nameOf(one) === name
  );
  if (at !== -1) {
    const there = draft.slots[at]!;
    return {
      ...draft,
      slots: draft.slots.with(at, { ...there, quantity: there.quantity + 1 })
    };
  }
  const named =
    draft.slots.find((one) => nameOf(one) === name)?.card ?? printing;
  return named === undefined
    ? undefined
    : {
        ...draft,
        slots: [...draft.slots, { card: named, quantity: 1, section }]
      };
};

/**
 * The draft with `count` copies of the card called `name` on a board, however many it had and in however many printings, and without it there at none: what a number pressed on a card asks, which is a playset in one press. Nothing when the deck has the card nowhere and no printing was given, as `added`.
 */
export const numbered = (
  draft: Draft,
  section: string,
  name: string,
  count: number,
  printing?: Slot["card"]
): Draft | undefined => {
  const held = (one: Slot): boolean =>
    one.section === section && nameOf(one) === name;
  const has = draft.slots
    .filter(held)
    .reduce((sum, { quantity }) => sum + quantity, 0);
  if (has > 0) {
    // A board can have a card in more than one printing, and the number is of them all, as the count on the card's picture is: copies wanting go to the first printing, and copies over come off the last.
    let more = Math.max(0, count - has);
    let left = count;
    const slots: Slot[] = [];
    for (const one of draft.slots) {
      if (held(one)) {
        const quantity = Math.min(one.quantity + more, left);
        more = 0;
        left -= quantity;
        if (quantity > 0) {
          slots.push({ ...one, quantity });
        }
      } else {
        slots.push(one);
      }
    }
    return { ...draft, slots };
  }
  if (count <= 0) {
    return draft;
  }
  const one = added(draft, section, name, printing);
  return one && numbered(one, section, name, count);
};

/** The draft with one copy fewer of the card called `name` on a board, and without it there at none. */
export const taken = (draft: Draft, section: string, name: string): Draft => {
  const at = draft.slots.findIndex(
    (one) => one.section === section && nameOf(one) === name
  );
  const there = draft.slots[at];
  if (there === undefined) {
    return draft;
  }
  return {
    ...draft,
    slots:
      there.quantity > 1
        ? draft.slots.with(at, { ...there, quantity: there.quantity - 1 })
        : draft.slots.toSpliced(at, 1)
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

// What of a draft makes it the deck it is. No format and an empty one are the same: a deck that does not say.
const whatOf = ({ name, slots, format = "" }: Draft): unknown =>
  canonical({ name, slots, format });

/** Whether two drafts are the same deck. */
export const same = (one: Draft, other: Draft): boolean =>
  whatOf(one) === whatOf(other);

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
  // Not in what a page before this one kept, which is still read: such a draft changed nothing of the deck's format (`formatOf`).
  format: v.optional(v.string()),
  cards: v.array(card),
  /** The draft that was on its way to be saved when this one was made, where one was: the version it is kept with is the one before that save, which the save replaced. */
  sent: v.optional(
    v.object({
      name: v.string(),
      slots: v.array(slot),
      format: v.optional(v.string())
    })
  )
});

export type Kept = v.InferOutput<typeof kept>;

/** The draft that was kept, for a page that has the deck as `base`. One kept before drafts had a format says nothing of it, and is of the deck's format as it is. */
export const draftOf = (
  { name, slots, format }: Pick<Kept, "name" | "slots" | "format">,
  base: Draft
): Draft => withFormat({ name, slots }, format ?? base.format ?? "");

const DRAFTS = "upkeep:draft:";

/** Where the browser keeps the draft of one deck. */
export const keyOf = (did: string, rkey: string): string =>
  `${DRAFTS}${did}/${rkey}`;

/** Whether the page a save's answer ended on is the deck's own, which is where the server sends a save that went through. Anywhere else it sent the browser, the front page above all, for someone whose sign-in has ended, is not the deck saved, and neither is an answer that names no page: what is not known to be saved is still a draft. */
export const savedAt = (
  url: string | undefined,
  did: string,
  rkey: string
): boolean => {
  if (url === undefined) {
    return false;
  }
  try {
    // An address is the same with the DID's colons escaped.
    return (
      decodeURIComponent(new URL(url, "https://upkeep.invalid").pathname) ===
      `/at/${did}/${rkey}`
    );
  } catch {
    return false;
  }
};

/** Whether the page a delete's answer ended on is where the server sends a delete that went through: the front page, with nothing to say. The front page with something to say is where it sends someone whose sign-in has ended, with nothing deleted, and an answer that names no page says neither: what is not known to be deleted is still a deck, and what the browser keeps for it is still its owner's. */
export const deletedAt = (url: string | undefined): boolean => {
  if (url === undefined) {
    return false;
  }
  try {
    const { pathname, searchParams } = new URL(url, "https://upkeep.invalid");
    return pathname === "/" && !searchParams.has("problem");
  } catch {
    return false;
  }
};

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
  { name, slots, format = "" }: Draft,
  cards: readonly Card[],
  cid: string,
  at: Date,
  sent?: Draft
): Kept => {
  const catalogue = { sets: [], cards: [...cards] };
  return {
    cid,
    at: at.toISOString(),
    name,
    slots,
    // Always said, and empty for none, so that a draft which took the format away is told from one kept before drafts had a format.
    format,
    cards: [...new Set(slots.flatMap((one) => cardOf(one, catalogue) ?? []))],
    ...(sent === undefined
      ? {}
      : {
          sent: {
            name: sent.name,
            slots: sent.slots,
            format: sent.format ?? ""
          }
        })
  };
};

/** What the browser is to keep of a draft, which is nothing when the draft is the deck: the one the page last had saved (`sent`), while it is still open after a save, or else the one it was given (`base`). A draft that is back where the page began is a change all the same once another has been saved since. */
export const keeping = (
  draft: Draft,
  cards: readonly Card[],
  cid: string,
  at: Date,
  base: Draft,
  sent?: Draft
): Kept | undefined =>
  same(draft, sent ?? base) ? undefined : toKeep(draft, cards, cid, at, sent);

/** The version of the deck a kept draft counts as made from, for a page that has the deck as `base` at the version `cid`. A draft made while another was being saved is kept with the version before that save, and is no draft of an older deck when the deck is what was sent: nothing was changed anywhere else, and a person told otherwise would look for a change nobody made. */
export const madeFrom = (one: Kept, base: Draft, cid: string): string =>
  one.sent !== undefined && same(draftOf(one.sent, base), base) ? cid : one.cid;

/** Whether a browser keeps a draft of any deck, whoever's: `keys` are the keys it keeps things under and `textAt` reads what is under one. For a page that has no account to look by, as the one someone signed out is shown. A draft no editor could read is not one. */
export const anyKept = (
  keys: readonly string[],
  textAt: (key: string) => string | null
): boolean =>
  keys.some(
    (key) => key.startsWith(DRAFTS) && readKept(textAt(key)) !== undefined
  );
