// The decks people have saved, whoever they are, as the app lists them to anyone (pages/decks/index.tsx, and the front page of whoever is not signed in). A deck record is public the moment it is saved, in its owner's own repository, and nothing gathers them: a relay says which accounts have one, and each account's own server says what they are. So the list is kept, by the Durable Object named `listing` (durable-objects/account.ts), and read again a few accounts at a time: a request to a Worker on Cloudflare's free plan may ask 50 things of the network, which is no more than a handful of accounts.
import { deck as deckSchema, type Deck } from "@mtgkit/lexicons";
import * as v from "valibot";
import type { Indexed } from "./indexed.ts";
import type { Look } from "./look.ts";

// How long the list is shown as it was before it is read again, by a visit that finds it older: ten minutes. A deck saved with this app is read at once (`seen`), so this is how long one written by another tool waits, at the least.
export const EVERY = 10 * 60_000;
// How many accounts are read each time: each is up to five requests (its DID document, its handle by DNS and by HTTPS, its records), and the relay is one, which leaves room in the 50 for the cards the index does not have.
export const AT_ONCE = 8;
// How many of an account's decks are read, its newest: one page of its records, and so one request.
export const PER_ACCOUNT = 20;
// How much of the list is kept under one key, as the length of its JSON: a value a Durable Object keeps may be 2 MiB, and what is kept is no smaller than its JSON is long.
export const KEPT_AT_ONCE = 512 * 1024;

/** One deck of the list. */
export interface Listed extends Look {
  did: string;
  /** The account's handle, unless it has none that leads back to it. */
  handle?: string;
  rkey: string;
  /** The version of the record that was read: one that has not changed is not looked up again. */
  cid: string;
  name: string;
  /** How many cards its main deck has. */
  cards: number;
  /** When it was last saved, in milliseconds, as the record says, and never later than when it was first read here. */
  at: number;
  /** The formats it is played in (src/legality.ts), by their keys: the one it says it is for, or else every one it is legal in, the narrowest card pool first (`format` is the name of the first). */
  formats?: string[];
  /** The names of the cards it plays, each once, which a search by a card's name is asked of (src/browse.ts). A deck kept before searches were, which has none, is looked up again the next time its account is read. */
  plays?: string[];
  /** How it stands with those who rated it, where anyone has (src/ratings.ts): how many, and what their ratings add up to in steps of the scale. Put with the list as it is shown, and not kept with its account's decks. */
  rated?: { count: number; sum: number };
  /** Its cards could not be looked up when it was read, so nothing says whether it can be played: it is kept by its name and size alone, not shown (`shownOf`), and looked up again the next time its account is read. */
  unseen?: true;
}

/** An account as it is kept: its decks as they were last read, and when that was. Never, for one only heard of. */
export interface Kept {
  did: string;
  read: number;
  decks: Listed[];
}

/** Where the list comes from. */
export interface Sources {
  /** Some of the accounts that have a deck record, as a relay lists them, and where the next of them start. */
  accounts: (cursor?: string) => Promise<{ dids: string[]; cursor?: string }>;
  /** An account's handle and its newest deck records. No records, for an account that is no longer there; an error, when it cannot be asked just now. */
  records: (did: string) => Promise<{
    handle?: string;
    records: Array<{ rkey: string; cid: string; value: unknown }>;
  }>;
  /** How a deck looks, where it is legal and what it plays. An error, when its cards cannot be looked up just now. */
  look: (deck: Deck) => Promise<Indexed>;
}

/** Whether the list, read at `at`, is to be read again behind the answer to a visit: once it is ten minutes old, or sooner while the relay has named accounts that no reading has reached yet, so that a list new to a great many accounts is whole after a few visits and not a few hours. */
export const stale = (at: number, now: number, unread: boolean): boolean =>
  unread || now - at > EVERY;

/** The accounts to read this time: those never read first, then those read longest ago. */
export const dueOf = (
  kept: ReadonlyArray<Pick<Kept, "did" | "read">>,
  most: number
): string[] =>
  kept
    .toSorted((a, b) => a.read - b.read)
    .slice(0, most)
    .map(({ did }) => did);

/**
 * The list: every account's decks that can be played, the last saved first.
 *
 * A deck is shown once it is legal in at least one format (`format`, the first of them): a few cards saved to try the app out are a deck record like any other, and a list of everyone's decks that showed them would be a list of whatever anyone has typed. One that is legal nowhere, or whose cards could not be looked up to say, is kept all the same, so that it is not looked up again until it changes, and has its own page as every deck has.
 */
export const shownOf = (kept: readonly Kept[]): Listed[] =>
  kept
    .flatMap(({ decks }) => decks)
    .filter(({ format }) => format !== undefined)
    .toSorted((a, b) => b.at - a.at);

/** The list in parts, each no longer as JSON than `most`, in the order it is in: it is kept whole so that it is had again in a few reads, and no one value may be as large as the whole list can come to be. A deck longer than `most` by itself is a part by itself. The accounts that hold ratings are kept the same way (src/ratings.ts). */
export const inParts = <One>(decks: readonly One[], most: number): One[][] => {
  const parts: One[][] = [];
  let room = 0;
  for (const deck of decks) {
    const size = JSON.stringify(deck).length;
    const part = parts.at(-1);
    if (part === undefined || size > room) {
      parts.push([deck]);
      room = most - size;
    } else {
      part.push(deck);
      room -= size;
    }
  }
  return parts;
};

/**
 * An account, read again. A record that has not changed since it was last read is kept as it was, and nothing is looked up for it. One this app cannot read as a deck is not kept, and neither is a deck with no cards: a deck is saved the moment it is started (pages/index.server.ts), and a list of everyone's is no place for the ones nobody has put a card in.
 */
export const readOf = async (
  did: string,
  before: Kept | undefined,
  now: number,
  { records: recordsOf, look }: Pick<Sources, "records" | "look">
): Promise<Kept> => {
  const { handle, records } = await recordsOf(did);
  const whose = { did, ...(handle === undefined ? {} : { handle }) };
  const known = new Map(
    before?.decks.map((deck) => [`${deck.rkey} ${deck.cid}`, deck])
  );
  const decks = await Promise.all(
    records.map(async ({ rkey, cid, value }): Promise<Listed[]> => {
      const same = known.get(`${rkey} ${cid}`);
      if (same && !same.unseen && same.plays !== undefined) {
        // Whose it is may be called something else since.
        const { handle: _, ...rest } = same;
        return [{ ...rest, ...whose }];
      }
      const parsed = v.safeParse(deckSchema, value);
      if (!parsed.success) {
        return [];
      }
      const deck = parsed.output;
      const cards = deck.slots
        .filter(({ section }) => section === "mainboard")
        .reduce((count, { quantity }) => count + quantity, 0);
      if (cards === 0) {
        return [];
      }
      // The record's own word for when it was saved, which its writer may set to anything: a date still to come would keep a deck first in the list until it came.
      const said = Date.parse(deck.updatedAt ?? deck.createdAt);
      // Why its cards could not be looked up is said where they are looked up (src/cards.ts), once for them all.
      const looked = await look(deck).catch(
        (): Look & Pick<Listed, "unseen"> => ({ colours: [], unseen: true })
      );
      return [
        {
          ...whose,
          rkey,
          cid,
          name: deck.name ?? "Untitled deck",
          cards,
          // A deck looked up again keeps its place: it has not been saved again.
          at: same?.at ?? (Number.isNaN(said) ? now : Math.min(said, now)),
          ...looked
        }
      ];
    })
  );
  return { did, read: now, decks: decks.flat() };
};

/** Why something of the list could not be read, for the log, as text: the log Cloudflare keeps has an error's stack and not its message. */
const said = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * The accounts kept, with what the relay names next and the accounts due read again: all of them as they now are, those of them that changed, to be kept, and where the relay's list goes on.
 *
 * Nothing here fails the whole: a relay that does not answer leaves the accounts already known to be read, and an account that cannot be asked keeps the decks it had, and waits its turn again.
 *
 * `first` is an account that has just saved or deleted a deck with this app: it is read this time, however lately it was read and whether or not it was known of.
 */
export const refreshed = async (
  had: readonly Kept[],
  cursor: string | undefined,
  now: number,
  sources: Sources,
  first?: string
): Promise<{ all: Kept[]; changed: Kept[]; cursor?: string }> => {
  const kept =
    first === undefined || had.some(({ did }) => did === first)
      ? had
      : [...had, { did: first, read: 0, decks: [] }];
  let named: Awaited<ReturnType<Sources["accounts"]>> = { dids: [] };
  let next = cursor;
  try {
    named = await sources.accounts(cursor);
    // The end of the relay's list is the start of it, the next time.
    next = named.cursor;
  } catch (error) {
    console.error("the relay did not say who has decks:", said(error));
  }
  const known = new Map(kept.map((account) => [account.did, account]));
  const heard = [...new Set(named.dids)]
    .filter((did) => !known.has(did))
    .map((did): Kept => ({ did, read: 0, decks: [] }));
  const due = dueOf(
    [...kept, ...heard].map(({ did, read }) => ({
      did,
      read: did === first ? -1 : read
    })),
    AT_ONCE
  );
  const read = new Map(
    await Promise.all(
      due.map(async (did): Promise<[string, Kept]> => {
        const before = known.get(did);
        try {
          return [did, await readOf(did, before, now, sources)];
        } catch (error) {
          console.error("an account's decks were not read:", did, said(error));
          return [did, { did, read: now, decks: before?.decks ?? [] }];
        }
      })
    )
  );
  const all = [...kept, ...heard].map(
    (account) => read.get(account.did) ?? account
  );
  return {
    all,
    changed: [...read.values(), ...heard.filter(({ did }) => !read.has(did))],
    ...(next === undefined ? {} : { cursor: next })
  };
};
