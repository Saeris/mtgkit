// Decks that are not for everyone. A deck is public because of where it is: a record in its owner's repository, which anyone reads. A private deck is the same record, with the same key, written instead to a space of the account's own that only the account reads: atproto's permissioned data, on the account's own server, which this app reaches as the account and never as itself. The space is the personal one of the kind decks are kept in (`dev.mtgkit.test.deckbox`, keyed `self`).
// So a deck's address here, `/at/<did>/<key>`, says nothing of which it is, and stays the deck's own wherever the deck is: its page looks in the repository, and then, for the deck's owner alone, in the space (src/public-deck.ts). To anyone else a private deck is a deck that is not there.
import {
  clientOf,
  deleteDeck,
  inSpace,
  listDecks,
  PdsError,
  readDeck,
  recordAt,
  spaceAt,
  type ListedDeck,
  type Session
} from "@mtgkit/decklist-tile/decks";
import { DECK, DECKBOX, PERSONAL } from "@mtgkit/lexicons";
import { env } from "void/env";

/** Whether this instance keeps private decks at all (env.ts, `PRIVATE_DECKS`). */
export const keepsPrivately = (): boolean => env.PRIVATE_DECKS;

/** The address of an account's personal space of decks. */
export const personal = (did: string): string =>
  spaceAt(did, DECKBOX, PERSONAL);

/** The account, with its decks the private ones: what the deck functions then read and write is in its personal space. */
export const privateOf = (account: Session): Session =>
  inSpace(account, personal(account.did));

/** Whether a PDS refused because what was asked for is not there: no such record, or no such space, which is how an account that has never kept a private deck answers for one. Anything else is a failure, and is not taken for an empty space. */
export const absent = (error: unknown): boolean =>
  error instanceof PdsError &&
  (error.code === "RecordNotFound" ||
    error.code === "SpaceNotFound" ||
    error.code === "RepoNotFound");

/** The account's private decks, newest first. None, for an account whose space was never made. */
export const listPrivate = async (account: Session): Promise<ListedDeck[]> => {
  try {
    return await listDecks(account.handle, account.did, personal(account.did));
  } catch (error) {
    if (absent(error)) {
      return [];
    }
    throw error;
  }
};

/**
 * Deletes the deck at `rkey` from the account's space, where one is there. A deck is moved by being written where it is going and then deleted where it was (`moveDeck`), and where the second failed it is in both: shown as the public one, with the other behind it. Deleted from the repository alone, the one behind would then be the deck at that address, to its owner: a deck they deleted, back again.
 */
export const deleteHidden = async (
  account: Session,
  rkey: string
): Promise<void> => {
  const hidden = privateOf(account);
  try {
    await readDeck(
      hidden.handle,
      recordAt(account.did, DECK, rkey, hidden.space)
    );
  } catch (error) {
    if (absent(error)) {
      return;
    }
    throw error;
  }
  await deleteDeck(hidden, rkey);
};

/**
 * The account as what changes its deck at `rkey`, wherever the deck is: as it is, for a deck in its repository, and with its decks the private ones (`privateOf`) for a deck that is not there. The repository is asked, since nothing a page sends says where a deck is in a way to be relied on, and a change made in the wrong place would be made to nothing, or to another deck of the same key.
 *
 * The repository first: a deck in both, as one that was being moved when something failed would be, is the public one to everyone, and so to its owner.
 */
export const placed = async (
  account: Session,
  rkey: string
): Promise<Session> => {
  // Whether it is there is all that is asked: the record itself is not read.
  const found = await clientOf(account.handle).get(
    "com.atproto.repo.getRecord",
    { as: null, params: { repo: account.did, collection: DECK, rkey } }
  );
  return found.ok ? account : privateOf(account);
};
