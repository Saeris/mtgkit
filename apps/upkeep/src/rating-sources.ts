// Where the ratings of decks are read from (src/ratings.ts): a relay for who has a rating record, and each account's own server for its records.
import {
  ActorResolutionError,
  DocumentNotFoundError
} from "@atcute/identity-resolver";
import { isDid } from "@atcute/lexicons/syntax";
import { PdsError, reader } from "@mtgkit/decklist-tile/decks";
import * as v from "valibot";
import { actorResolver } from "./oauth.ts";
import { collectionsOf, type Prompt } from "./rating.ts";
import { PER_RATER, type RatingSources } from "./ratings.ts";
import { holders } from "./relay.ts";

// How long any one server is waited on: ratings are read behind a page, and an account whose server does not answer is read the next time its turn comes.
const WAIT = 5000;

const listed = v.object({
  records: v.array(v.object({ uri: v.string(), value: v.unknown() }))
});

/** The network, as one reading of the ratings asks it, for the question decks are rated by here. */
export const raters = (prompt: Prompt): RatingSources => {
  const { rate } = collectionsOf(prompt);
  const resolver = actorResolver();
  return {
    accounts: async (cursor) => holders(rate, cursor),
    records: async (did) => {
      // What a relay names is taken for nothing more than a name to look up.
      if (!isDid(did)) {
        return [];
      }
      let actor;
      try {
        actor = await resolver.resolve(did, {
          signal: AbortSignal.timeout(WAIT)
        });
      } catch (error) {
        // An account that is no longer there has no ratings; a directory that did not answer says nothing of the account.
        if (
          error instanceof ActorResolutionError &&
          error.cause instanceof DocumentNotFoundError
        ) {
          return [];
        }
        throw error;
      }
      const response = await reader(
        actor.pds.replace(/\/$/u, ""),
        async (input) => fetch(input, { signal: AbortSignal.timeout(WAIT) })
      )(
        `/xrpc/com.atproto.repo.listRecords?${new URLSearchParams({
          repo: did,
          collection: rate,
          limit: String(PER_RATER)
        }).toString()}`
      );
      if (!response.ok) {
        throw new PdsError(
          "com.atproto.repo.listRecords",
          response.status,
          await response.text()
        );
      }
      return v
        .parse(listed, await response.json())
        .records.map(({ uri, value }) => ({
          rkey: uri.slice(uri.lastIndexOf("/") + 1),
          value
        }));
    }
  };
};
