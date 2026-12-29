// A deck's history as a page shows it. A version is the whole deck as it was at one save (packages/lexicons, deckVersion.ts), and says which version it was made from; what changed between the two is worked out here, from the two decks, for whoever reads the history.
import {
  contentOf,
  sameDeck,
  type Content,
  type ListedVersion
} from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";
import { keyOf } from "./visibility.ts";

/** So many copies of a card, in a part of a deck. */
export interface Line {
  name: string;
  quantity: number;
  section: string;
}

export interface Changes {
  /** What the deck was called and is called, where that changed. */
  renamed?: { from: string; to: string };
  /** The copies there are more of, and fewer of: a card is in one or the other by how many its section gained or lost, whichever of its printings they were. */
  added: Line[];
  removed: Line[];
  /** Something changed that none of the above says: the order of the cards, a card's printing, finish or tags, or the deck's format, description or tags. */
  other: boolean;
}

// How many copies of each card each section has, by the card's name: a line of a history says a card, and its printing is not what most changes are about.
const counted = ({ slots }: Content): Map<string, Line> => {
  const lines = new Map<string, Line>();
  for (const { card, quantity, section } of slots) {
    const name = String(card["name"]);
    const key = `${section}\n${name.toLowerCase()}`;
    const had = lines.get(key);
    lines.set(key, {
      name: had?.name ?? name,
      section,
      quantity: (had?.quantity ?? 0) + quantity
    });
  }
  return lines;
};

// The lines `one` has more copies of than `other`, each with how many more.
const more = (one: Map<string, Line>, other: Map<string, Line>): Line[] =>
  [...one].flatMap(([key, line]) => {
    const quantity = line.quantity - (other.get(key)?.quantity ?? 0);
    return quantity > 0 ? [{ ...line, quantity }] : [];
  });

/** What changed from one deck to another, as a history says it. */
export const changesBetween = (before: Content, after: Content): Changes => {
  const was = counted(before);
  const is = counted(after);
  const added = more(is, was);
  const removed = more(was, is);
  return {
    ...(before.name === after.name
      ? {}
      : { renamed: { from: before.name ?? "", to: after.name ?? "" } }),
    added,
    removed,
    other:
      // What is said of the deck, apart from its name and its cards.
      !sameDeck(
        { ...before, name: "", slots: [] },
        { ...after, name: "", slots: [] }
      ) ||
      // The same copies of the same cards, and yet not the same list.
      (added.length === 0 &&
        removed.length === 0 &&
        !sameDeck({ slots: before.slots }, { slots: after.slots }))
  };
};

/** `deck` gone back to what it was at `version`: all that says what the deck is, is the version's, what the deck has since been given that the version had not is gone with the rest, and everything else of the record (when it was made, where it came from, what it was copied from) is as it was. Saved, it is a new version of the deck, made from the one it is at: going back is a change like any other, and can itself be gone back on. */
export const restored = (deck: Deck, version: Content): Deck => {
  const { name, format, description, tags, slots, ...rest } = deck;
  return { ...rest, ...contentOf(version) };
};

export interface Entry {
  /** The version's record key, which its address on the deck's page carries. */
  key: string;
  at: string;
  message?: string;
  name: string;
  /** How many cards the deck had, every section counted. */
  cards: number;
  /** What the version was made from: nothing, where it is the deck's first; another version of the deck, and then `changes` says what changed; something elsewhere, where the deck is a copy and this its first version; a version of the deck that was not read, where its repository has more versions than were asked for; or one that is gone, where every version was read and it is not among them. */
  from: "nothing" | "version" | "elsewhere" | "unread" | "gone";
  changes?: Changes;
  /** Whether the deck is at this version now. */
  current: boolean;
}

/**
 * A deck's versions as its history lists them, in the order given, which is the last saved first. `head` is the record key of the version the deck names as the one it is at, `copied` whether the deck says it was copied from another (a version does not say: what a deck was copied from is the deck's own to say, `forkedFrom`), and `whole` whether every version of the deck was read (`listVersions`).
 *
 * Each version is compared with the one it says it was made from, wherever in the list that is, and not with the one listed after it: a version made from an older one, as by a second browser, is then said to have changed what it did change.
 */
export const historyOf = (
  versions: readonly ListedVersion[],
  {
    head,
    copied,
    whole
  }: { head: string | undefined; copied: boolean; whole: boolean }
): Entry[] => {
  const byKey = new Map(
    versions.map((each) => [keyOf(each.uri), each.version])
  );
  return versions.map(({ uri, version }) => {
    const [parent] = version.parents;
    const before = parent && byKey.get(parent.rkey);
    // A version that is not among those read. Read to the end, a copy's is what the copy was made from, as a copy's first version once said; any other deck's is a version that is no longer there.
    const missing = whole
      ? copied
        ? ("elsewhere" as const)
        : ("gone" as const)
      : ("unread" as const);
    const key = keyOf(uri);
    return {
      key,
      at: version.createdAt,
      ...(version.message === undefined ? {} : { message: version.message }),
      name: version.name ?? "",
      cards: version.slots.reduce((count, { quantity }) => count + quantity, 0),
      ...(parent === undefined
        ? { from: copied ? ("elsewhere" as const) : ("nothing" as const) }
        : before === undefined
          ? { from: missing }
          : {
              from: "version" as const,
              changes: changesBetween(before, version)
            }),
      current: key === head
    };
  });
};
