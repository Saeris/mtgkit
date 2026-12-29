// Who may see a deck, and an account's decks of both kinds as one list. Nothing here asks a server anything (src/private.ts does).
import type { ListedDeck } from "@mtgkit/decklist-tile/decks";

/** Who may see a deck: anyone, or its owner alone. */
export type Visibility = "public" | "private";

/** A deck's record key, which is the last part of its address wherever it is. */
export const keyOf = (uri: string): string =>
  uri.slice(uri.lastIndexOf("/") + 1);

/**
 * An account's public decks and its private ones as one list, the newest first, each with which it is. A deck's key is the moment it was made, wherever it is, so the two are in one order.
 *
 * A key in both is listed once, as the public deck: that is the deck the address shows to everyone, its owner included, and a deck can be in both for as long as a move from one to the other that failed halfway is not finished.
 */
export const together = (
  open: readonly ListedDeck[],
  hidden: readonly ListedDeck[]
): Array<ListedDeck & { visibility: Visibility }> => {
  const shown = new Set(open.map(({ uri }) => keyOf(uri)));
  return [
    ...open.map((each) => ({ ...each, visibility: "public" as const })),
    ...hidden
      .filter(({ uri }) => !shown.has(keyOf(uri)))
      .map((each) => ({ ...each, visibility: "private" as const }))
  ].toSorted((a, b) => (keyOf(a.uri) < keyOf(b.uri) ? 1 : -1));
};
