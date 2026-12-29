// dev.mtgkit.test.deckbox: the kind of space decks are kept in when they are not for everyone (SPEC.md, D9). A space is permissioned data: its records are on their writer's own server, as a repository's are, and are read only by whoever the space's policy lets in, where a repository's are read by anyone. The space keyed `self` is an account's personal one, which nobody else reads.
// A deck is written to a space as the record it is in a repository, with the same key and so the same CID: neither dev.mtgkit.test.deck nor dev.mtgkit.test.deckVersion says where it is.
// Decks have a kind of space of their own, apart from whatever else a player keeps privately, because whoever may read a space reads all of it: an app let in to show a private deck is let in to nothing but decks.
import { space, toLexicon } from "@saeris/valicon";

export const deckbox = space("dev.mtgkit.test.deckbox", {
  key: "any",
  title: "Magic decks",
  description:
    "Magic: The Gathering decklists that are not public, with the versions of each. The space keyed 'self' is the personal one, which only its account reads.",
  collections: ["dev.mtgkit.test.deck", "dev.mtgkit.test.deckVersion"]
});

export const document = toLexicon(deckbox);
