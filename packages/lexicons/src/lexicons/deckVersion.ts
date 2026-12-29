// dev.mtgkit.test.deckVersion: a deck as it was at one save, kept so that what it was is not lost when it changes. A repository keeps each record as it is now and nothing of what it was, so a deck's history is records of its own: one per change, each naming the versions it was made from, as a commit names its parents in git. A version is never changed once written.
// A version is the whole deck, and not what changed in it: any one of them can be read, shown and gone back to by itself, where a change alone would need every change before it, each a request to someone's server. What changed between two versions is worked out by whoever shows it.
// A version names the versions it was made from by their keys, and not by their addresses: they are wherever it is, and a deck with its versions can then be moved between its owner's repository and a space with every record as it was (defs.ts, `versionRef`). What a copy was copied from is somewhere else, and is said once, by the deck's own record (`forkedFrom`): followed from version to version, and from a deck's first version to what the deck was copied from, the versions of every deck copied from another are one graph across the network.
import { datetime, record, recordKey, toLexicon } from "@saeris/valicon";
import * as v from "valibot";
import { content } from "./deck.ts";
import { versionRef } from "./defs.ts";

export const deckVersion = v.pipe(
  record(
    "dev.mtgkit.test.deckVersion",
    {
      deck: v.pipe(
        v.string(),
        recordKey(),
        v.description(
          "The record key of the dev.mtgkit.test.deck this is a version of, in the same repository or space."
        )
      ),
      parents: v.pipe(
        v.array(versionRef),
        v.maxLength(8),
        v.description(
          "The versions of the same deck this one was made from. None for a deck's first version, whose deck says what it was copied from if it is a copy. For a change, the version before it."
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
