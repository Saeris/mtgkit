// dev.mtgkit.test.deckVersion: a deck as it was at one save, kept so that what it was is not lost when it changes. A repository keeps each record as it is now and nothing of what it was, so a deck's history is records of its own: one per change, each naming the versions it was made from, as a commit names its parents in git. A version is never changed once written.
// A version is the whole deck, and not what changed in it: any one of them can be read, shown and gone back to by itself, where a change alone would need every change before it, each a request to someone's server. What changed between two versions is worked out by whoever shows it.
// A fork is a deck whose first version names, as its parent, a version in another repository. Followed parent to parent, the versions of every deck copied from another are one graph across the network.
import { datetime, record, recordKey, toLexicon } from "@saeris/valicon";
import * as v from "valibot";
import { content } from "./deck.ts";
import { strongRef } from "./defs.ts";

export const deckVersion = v.pipe(
  record(
    "dev.mtgkit.test.deckVersion",
    {
      deck: v.pipe(
        v.string(),
        recordKey(),
        v.description(
          "The record key of the dev.mtgkit.test.deck this is a version of, in the same repository."
        )
      ),
      parents: v.pipe(
        v.array(strongRef),
        v.maxLength(8),
        v.description(
          "What this version was made from. None for a deck's first version. For a change, the version before it. For the first version of a fork, what was forked, in whichever repository that is: a version of another deck, or that deck's own record where it had no versions."
        )
      ),
      ...content,
      message: v.optional(
        v.pipe(
          v.string(),
          v.maxBytes(3000),
          v.maxGraphemes(300),
          v.description("What changed, in the words of whoever changed it.")
        )
      ),
      createdAt: v.pipe(v.string(), datetime())
    },
    { key: "tid" }
  ),
  v.description(
    "A Magic: The Gathering decklist as it was at one save: the whole deck, and the versions it was made from."
  )
);

export const document = toLexicon(deckVersion);
