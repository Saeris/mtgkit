// The relay, asked which accounts have a record of a collection: the app gathers what is in everyone's own repositories (their decks, src/public-decks.ts; their ratings of decks, src/rating-sources.ts), and a relay knows who has any from every repository it follows.
import * as v from "valibot";
import { env } from "void/env";

// How long the relay is waited on: it is asked behind a page, and asked again the next time.
const WAIT = 5000;

const named = v.object({
  cursor: v.optional(v.string()),
  repos: v.array(v.object({ did: v.string() }))
});

/** Some of the accounts whose repository has a record of `collection`, from `cursor` on, and where the next of them start: `com.atproto.sync.listReposByCollection`, 500 accounts at a time, the relay's own default. An error, when the relay does not answer. */
export const holders = async (
  collection: string,
  cursor?: string
): Promise<{ dids: string[]; cursor?: string }> => {
  const address = new URL(
    "/xrpc/com.atproto.sync.listReposByCollection",
    env.RELAY_ORIGIN
  );
  address.searchParams.set("collection", collection);
  if (cursor !== undefined) {
    address.searchParams.set("cursor", cursor);
  }
  const response = await fetch(address, {
    signal: AbortSignal.timeout(WAIT)
  });
  if (!response.ok) {
    throw new Error(`the relay answered ${response.status}`);
  }
  const { repos, cursor: next } = v.parse(named, await response.json());
  return {
    dids: repos.map(({ did }) => did),
    ...(next === undefined ? {} : { cursor: next })
  };
};
