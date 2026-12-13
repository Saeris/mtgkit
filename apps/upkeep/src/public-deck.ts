// A deck at its public address, `/at/<handle or DID>/<record key>`, as anyone may read it: for its page, and for the picture its link unfurls with (routes/at/[repo]/[rkey]/preview.jpg.ts), which read it the same way so that the picture is of the deck the page shows.
import { isActorIdentifier } from "@atcute/lexicons/syntax";
import {
  PdsError,
  readDeck,
  reader,
  viewDeck,
  type Card,
  type DeckView
} from "@mtgkit/decklist-tile/decks";
import type { SetCode } from "@mtgkit/arena/deck";
import { DECK, type Deck } from "@mtgkit/lexicons";
import { legalityOf, type Legality } from "./legality.ts";
import { actorResolver } from "./oauth.ts";
import { ourCopy } from "./pictures.ts";
import { previewOf, versionOf, type Preview } from "./preview.ts";
import { cardsOf, sets, unanswered } from "./scryfall.ts";

export interface PublicDeck {
  did: string;
  /** The account's handle, unless it has none that leads back to it. */
  handle?: string;
  rkey: string;
  deck: Deck;
  codes: SetCode[];
  view: DeckView;
  formats: Legality[];
  preview: Preview;
  /** The version of the preview, which the picture's address carries. */
  version: string;
}

/** The deck at `repo` and `rkey`. Nothing, when there is no deck there to whoever followed the link; an error, when the account's server is failing. */
export const readPublicDeck = async (
  repo: string,
  rkey: string
): Promise<PublicDeck | undefined> => {
  if (!isActorIdentifier(repo) || rkey === "") {
    return undefined;
  }
  let actor;
  let deck;
  try {
    actor = await actorResolver().resolve(repo);
    deck = await readDeck(
      reader(actor.pds.replace(/\/$/u, "")),
      `at://${actor.did}/${DECK}/${rkey}`
    );
  } catch (error) {
    // An account's server that is failing is not a deck that is not there.
    if (error instanceof PdsError && error.status >= 500) {
      throw error;
    }
    // No such account, no such record, or a record this app cannot read as a deck: to whoever followed the link, there is no deck here.
    console.error("no deck could be read", repo, rkey, error);
    return undefined;
  }
  const codes = await sets();
  // The record names its cards; what they cost and say is Scryfall's. Without Scryfall the deck is still shown, by its cards' names alone.
  let cards: Card[] = [];
  try {
    cards = await cardsOf(deck);
  } catch (error) {
    unanswered(error);
  }
  // An account whose handle does not lead back to it has none to show.
  const handle = actor.handle === "handle.invalid" ? undefined : actor.handle;
  const view = viewDeck(deck, { sets: codes, cards }, ourCopy);
  const formats = legalityOf(deck, cards);
  const preview = previewOf(view, formats, handle);
  return {
    did: actor.did,
    ...(handle === undefined ? {} : { handle }),
    rkey,
    deck,
    codes,
    view,
    formats,
    preview,
    version: await versionOf(preview)
  };
};
