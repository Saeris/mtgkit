// A deck's owner is shown one more deck at such an address than anyone else is: a private deck of theirs, which is in a space only they read (src/private.ts) and is looked for there when the repository has no deck of that key. Nothing here reads it for anyone else, to whom it is a deck that is not there.
// A deck at its public address, `/at/<handle or DID>/<record key>`, as anyone may read it: for its page, and for the picture its link unfurls with (routes/at/[repo]/[rkey]/preview.jpg.ts), which read it the same way so that the picture is of the deck the page shows. And the deck as it was at one of its versions, which is as public as the deck is, and what a deck says it was copied from.
import { isActorIdentifier, isDid } from "@atcute/lexicons/syntax";
import {
  contentOf,
  originOf,
  PdsError,
  placeOf,
  query,
  readDeck,
  readDeckVersion,
  reader,
  readVersion,
  recordAt,
  viewDeck,
  type Card,
  type DeckView,
  type Handler,
  type Session,
  type StrongRef
} from "@mtgkit/decklist-tile/decks";
import type { SetCode } from "@mtgkit/arena/deck";
import { TILE } from "@mtgkit/decklist-tile/tile";
import { DECK, DECK_VERSION, type Deck } from "@mtgkit/lexicons";
import * as v from "valibot";
import { declaredFirst, legalityOf, type Legality } from "./legality.ts";
import { actorResolver } from "./oauth.ts";
import { ourCopy } from "./pictures.ts";
import { absent, personal } from "./private.ts";
import { previewOf, versionOf, type Preview } from "./preview.ts";
import { cardsOf, sets, unanswered } from "./scryfall.ts";

// How long another account's server is waited on for what a deck was copied from: the deck's page is shown without it sooner than it is held up for it.
const WAIT = 3000;

export interface Found {
  did: string;
  /** The account's handle, unless it has none that leads back to it. */
  handle?: string;
  rkey: string;
  /** The account's own server, as whoever reads the deck reads it: as anyone, for a deck in its repository, and as its owner, for a private one. */
  read: Handler;
  /** The space the deck is in, where it is a private one, which only its owner is ever handed. */
  space?: string;
  deck: Deck;
  /** The version of the deck's record that was read, which a rating of the deck names. None, for the deck as it was at one of its versions: what is rated is the deck. */
  cid?: string;
  /** What a copy of what was found says it was copied from: the version asked for, or the version the deck is at, or the deck's own record where it has no versions. */
  origin: StrongRef;
  /** When the deck was as it was found, where what was asked for is one of its versions and not the deck as it is now. */
  asOf?: string;
}

// The deck of `did` at `rkey`, or the version of it at `at`, read with `read` from the account's repository, or from `space`.
const foundIn = async (
  { did, handle }: { did: string; handle?: string },
  rkey: string,
  at: string | undefined,
  read: Handler,
  space?: string
): Promise<Found | undefined> => {
  const who = {
    did,
    ...(handle === undefined ? {} : { handle }),
    rkey,
    read,
    ...(space === undefined ? {} : { space })
  };
  if (at === undefined) {
    const uri = recordAt(did, DECK, rkey, space);
    const found = await readDeckVersion(read, uri);
    return {
      ...who,
      deck: found.deck,
      cid: found.cid,
      origin: originOf(uri, found)
    };
  }
  const { uri, cid, version } = await readVersion(
    read,
    recordAt(did, DECK_VERSION, at, space)
  );
  // A version of another of the account's decks is no version of this one.
  if (version.deck !== rkey) {
    return undefined;
  }
  return {
    ...who,
    deck: {
      $type: DECK,
      ...contentOf(version),
      createdAt: version.createdAt
    },
    origin: { uri, cid },
    asOf: version.createdAt
  };
};

/**
 * The deck at `repo` and `rkey`, as its record has it, or as it was at the version whose record key is `at`. Nothing, when there is no such deck or version to whoever followed the link; an error, when the account's server is failing.
 *
 * `viewer` is whoever is looking, where they keep private decks (src/session.ts, `privateReader`). When the deck would be theirs and their repository has none at that key, their space is read, as them. The repository comes first: the address is a public deck's to everyone else, and is the same deck to its owner.
 */
export const findDeck = async (
  repo: string,
  rkey: string,
  at?: string,
  viewer?: Session
): Promise<Found | undefined> => {
  if (!isActorIdentifier(repo) || rkey === "" || at === "") {
    return undefined;
  }
  try {
    const actor = await actorResolver().resolve(repo);
    const who = {
      did: actor.did,
      // An account whose handle does not lead back to it has none to show.
      ...(actor.handle === "handle.invalid" ? {} : { handle: actor.handle })
    };
    const read = reader(actor.pds.replace(/\/$/u, ""));
    if (viewer?.did !== actor.did) {
      return await foundIn(who, rkey, at, read);
    }
    try {
      const found = await foundIn(who, rkey, at, read);
      if (found) {
        return found;
      }
    } catch (error) {
      if (!absent(error)) {
        throw error;
      }
    }
    return await foundIn(who, rkey, at, viewer.handle, personal(actor.did));
  } catch (error) {
    // An account's server that is failing is not a deck that is not there.
    if (error instanceof PdsError && error.status >= 500) {
      throw error;
    }
    // No such account, no such record, or a record this app cannot read as a deck: to whoever followed the link, there is no deck here.
    console.error("no deck could be read", repo, rkey, at, error);
    return undefined;
  }
};

/** A deck another was copied from, as a page names it: whose it is, where its page is, and what it was called when it was copied. */
export interface Source {
  did: string;
  handle?: string;
  rkey: string;
  name: string;
}

/**
 * What a deck says it was copied from (`forkedFrom`), read from the repository it is in: a version of a deck, which says which deck, or a deck's own record. Nothing, when it cannot be read in a few seconds: the account or the record is gone, or its server is not answering, and the copy's page is shown all the same.
 *
 * A copy of a private deck names a record in a space, which is read only for `viewer`, and only where the space is their own personal one: a private deck's copy is its owner's, and to anyone else what it was copied from is not there.
 *
 * A deck of the viewer's own that is no longer where the copy says is looked for where it may have been moved to, their repository or their space: the copy names the address it was copied from, for good, and its owner has since made the deck public, or private. To anyone else it is where it is said to be or it is not there.
 */
export const sourceOf = async (
  ref: StrongRef,
  viewer?: Session
): Promise<Source | undefined> => {
  const { did, collection, rkey: key, space } = placeOf(ref.uri);
  // What a record names is taken for nothing more than a name to look up.
  if (
    !isDid(did) ||
    (collection !== DECK && collection !== DECK_VERSION) ||
    (space !== undefined && (viewer?.did !== did || space !== personal(did)))
  ) {
    return undefined;
  }
  try {
    const actor = await actorResolver().resolve(did, {
      signal: AbortSignal.timeout(WAIT)
    });
    const read =
      space !== undefined && viewer
        ? viewer.handle
        : reader(actor.pds.replace(/\/$/u, ""), async (input) =>
            fetch(input, { signal: AbortSignal.timeout(WAIT) })
          );
    const who = {
      did,
      ...(actor.handle === "handle.invalid" ? {} : { handle: actor.handle })
    };
    const named = async (
      from: Handler,
      uri: string
    ): Promise<{ rkey: string; name: string }> => {
      if (collection === DECK) {
        return { rkey: key, name: (await readDeck(from, uri)).name ?? "" };
      }
      const { version } = await readVersion(from, uri);
      return { rkey: version.deck, name: version.name ?? "" };
    };
    try {
      return { ...who, ...(await named(read, ref.uri)) };
    } catch (error) {
      if (viewer?.did !== did || !absent(error)) {
        throw error;
      }
      return {
        ...who,
        ...(await named(
          viewer.handle,
          recordAt(
            did,
            collection,
            key,
            space === undefined ? personal(did) : undefined
          )
        ))
      };
    }
  } catch (error) {
    console.error(
      "what a deck was copied from could not be read",
      ref.uri,
      error instanceof Error ? error.message : String(error)
    );
    return undefined;
  }
};

export interface PublicDeck extends Omit<Found, "read"> {
  /** What the deck was copied from, where it is a copy: `source` is that deck, when it could be read. */
  forked?: { source?: Source };
  codes: SetCode[];
  view: DeckView;
  formats: Legality[];
  preview: Preview;
  /** The version of the preview, which the picture's address carries. */
  version: string;
  /** The deck's Web Tile, where it was asked for and the deck has one: its address (`at://…`), and when it was made and what made it, where its record says. */
  tile?: { uri: string; createdAt?: string; generator?: string };
}

/** A deck's Web Tile, by its address, when it was made and what made it, when its owner's repository has one: the app keeps it at the deck's own key (src/tiles.ts), but only for a deck that can be played, and only since a save made after tiles were kept, so the repository is asked. Nothing, when there is none or the server does not say: a page offers a tile only where one is known to be. */
const tileOf = async ({
  read,
  did,
  rkey
}: Found): Promise<
  { uri: string; createdAt?: string; generator?: string } | undefined
> => {
  try {
    // A repository with no tile at the key refuses, which is caught below as any other failure is: no tile.
    const found = await query(read, "com.atproto.repo.getRecord", {
      repo: did,
      collection: TILE,
      rkey
    });
    // When it was made says whether it is of the deck as it now is, and what made it whether it is a tile as tiles are now made (src/tile-offer.ts). A tile that says neither is still a tile.
    const made = v.safeParse(
      v.object({
        value: v.object({
          createdAt: v.optional(v.string()),
          generator: v.optional(v.string())
        })
      }),
      found
    );
    const { createdAt, generator } = made.success ? made.output.value : {};
    return {
      uri: `at://${did}/${TILE}/${rkey}`,
      ...(createdAt === undefined ? {} : { createdAt }),
      ...(generator === undefined ? {} : { generator })
    };
  } catch {
    return undefined;
  }
};

/** The deck at `repo` and `rkey`, with all a page shows of it, or the deck as it was at the version `at`. Nothing, when there is no deck there to whoever followed the link; an error, when the account's server is failing. With `tiled`, its tile is looked for too, which a page offers and a picture has no use for. With `viewer`, a private deck of theirs is found too (`findDeck`), and `space` says it is one. */
export const readPublicDeck = async (
  repo: string,
  rkey: string,
  at?: string,
  {
    tiled = false,
    viewer
  }: { tiled?: boolean; viewer?: Session | undefined } = {}
): Promise<PublicDeck | undefined> => {
  const found = await findDeck(repo, rkey, at, viewer);
  if (!found) {
    return undefined;
  }
  const { read: _, deck, ...where } = found;
  // The record names its cards; what they cost and say is Scryfall's. Without Scryfall the deck is still shown, by its cards' names alone.
  const lookedUp = async (): Promise<Card[]> => {
    try {
      return await cardsOf(deck);
    } catch (error) {
      unanswered(error);
      return [];
    }
  };
  // What the deck was copied from is in someone else's repository, and is asked for while the cards are: the page waits for the slower of the two, and not for both.
  const [codes, cards, source, tile] = await Promise.all([
    sets(),
    lookedUp(),
    deck.forkedFrom === undefined
      ? undefined
      : sourceOf(deck.forkedFrom, viewer),
    // The tile is of the deck as it is now, and not of the deck as it was. A private deck has none: a tile is a public record.
    tiled && at === undefined && found.space === undefined
      ? tileOf(found)
      : undefined
  ]);
  const view = viewDeck(deck, { sets: codes, cards }, ourCopy);
  // The format the deck says it is for first, for whatever names its formats: its page, its preview and the picture of a link to it.
  const formats = declaredFirst(deck, legalityOf(deck, cards));
  const preview = previewOf(view, formats, where.handle);
  return {
    ...where,
    deck,
    ...(deck.forkedFrom === undefined
      ? {}
      : { forked: source === undefined ? {} : { source } }),
    codes,
    view,
    formats,
    preview,
    version: await versionOf(preview),
    ...(tile === undefined ? {} : { tile })
  };
};
