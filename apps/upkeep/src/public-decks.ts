// Where the list of everyone's decks is read from (src/listing.ts): a relay for who has a deck record, each account's own server for its records, and the card index for how each deck looks.
import {
  ActorResolutionError,
  DocumentNotFoundError
} from "@atcute/identity-resolver";
import { isDid } from "@atcute/lexicons/syntax";
import { PdsError, reader } from "@mtgkit/decklist-tile/decks";
import type { SetCode } from "@mtgkit/arena/deck";
import { DECK } from "@mtgkit/lexicons";
import * as v from "valibot";
import { PER_ACCOUNT, type Sources } from "./listing.ts";
import { indexFrom } from "./indexed.ts";
import { actorResolver } from "./oauth.ts";
import { holders } from "./relay.ts";
import { cardsOf, indexLookups, sets } from "./scryfall.ts";

// How long any one server is waited on: the list is read behind a page, and an account whose server does not answer is read the next time its turn comes.
const WAIT = 5000;

const listed = v.object({
  records: v.array(
    v.object({ uri: v.string(), cid: v.string(), value: v.unknown() })
  )
});

/** The network, as one reading of the list asks it: one set of card lookups and one copy of the set codes for every deck read. */
export const network = (): Sources => {
  const resolver = actorResolver();
  const lookUp = indexLookups();
  let codes: Promise<SetCode[]> | undefined;
  return {
    accounts: async (cursor) => holders(DECK, cursor),
    records: async (did) => {
      // What a relay names is taken for nothing more than a name to look up.
      if (!isDid(did)) {
        return { records: [] };
      }
      let actor;
      try {
        actor = await resolver.resolve(did, {
          signal: AbortSignal.timeout(WAIT)
        });
      } catch (error) {
        // An account that is no longer there has no decks; a directory that did not answer says nothing of the account.
        if (
          error instanceof ActorResolutionError &&
          error.cause instanceof DocumentNotFoundError
        ) {
          return { records: [] };
        }
        throw error;
      }
      const response = await reader(
        actor.pds.replace(/\/$/u, ""),
        async (input) => fetch(input, { signal: AbortSignal.timeout(WAIT) })
      )(
        `/xrpc/com.atproto.repo.listRecords?${new URLSearchParams({
          repo: did,
          collection: DECK,
          limit: String(PER_ACCOUNT)
        }).toString()}`
      );
      if (!response.ok) {
        throw new PdsError(
          "com.atproto.repo.listRecords",
          response.status,
          await response.text()
        );
      }
      const { records } = v.parse(listed, await response.json());
      return {
        // An account whose handle does not lead back to it has none to show.
        ...(actor.handle === "handle.invalid" ? {} : { handle: actor.handle }),
        records: records.map(({ uri, cid, value }) => ({
          rkey: uri.slice(uri.lastIndexOf("/") + 1),
          cid,
          value
        }))
      };
    },
    // From the cards kept for the deck, where a page of it has been shown lately, or else the index. An error, where neither has them.
    look: async (deck) => {
      codes ??= sets();
      return indexFrom(deck, await codes, await cardsOf(deck, lookUp));
    }
  };
};
