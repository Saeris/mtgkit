// The relay, asked which accounts have a record of a collection: the app gathers what is in everyone's own repositories (their decks, src/public-decks.ts; their ratings of decks, src/rating-sources.ts), and a relay knows who has any from every repository it follows.
import { query, reader } from "@mtgkit/decklist-tile/decks";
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
  const { repos, cursor: next } = v.parse(
    named,
    await query(
      reader(env.RELAY_ORIGIN.replace(/\/$/u, ""), async (input) =>
        fetch(input, { signal: AbortSignal.timeout(WAIT) })
      ),
      "com.atproto.sync.listReposByCollection",
      { collection, ...(cursor === undefined ? {} : { cursor }) }
    )
  );
  return {
    dids: repos.map(({ did }) => did),
    ...(next === undefined ? {} : { cursor: next })
  };
};
