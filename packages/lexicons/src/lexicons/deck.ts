// dev.mtgkit.test.deck: one record per decklist, with its slots embedded (SPEC.md §4.2). A decklist is small and atomic, and a decklist file is naturally one document.
// Nothing here says whether the record is public: that is decided by where it is written, the account's repository or a space.
import { datetime, object, record, toLexicon, union } from "@saeris/valicon";
import * as v from "valibot";
import {
  cardRef,
  finish,
  format,
  printingRef,
  provenance,
  section
} from "./defs.ts";

// oxlint-disable-next-line typescript/explicit-function-return-type -- a Valibot schema's type is what Valibot infers for it
const tags = (max: number, description: string) =>
  v.optional(
    v.pipe(
      v.array(v.pipe(v.string(), v.maxBytes(640), v.maxGraphemes(64))),
      v.maxLength(max),
      v.description(description)
    )
  );

export const slot = v.pipe(
  object("dev.mtgkit.test.deck#slot", {
    card: v.pipe(
      union([cardRef, printingRef]),
      v.description(
        "The card: a printing when the source named one, otherwise the card."
      )
    ),
    quantity: v.pipe(
      v.number(),
      v.integer(),
      v.minValue(1),
      v.description("Copies.")
    ),
    section,
    finish: v.optional(finish),
    tags: tags(
      128,
      "Ordered tags or categories; the first is the primary category."
    ),
    sourceLine: v.optional(
      v.pipe(
        v.string(),
        v.maxBytes(3000),
        v.maxGraphemes(300),
        v.description(
          "The line as the source tool wrote it, kept only when the other fields cannot reproduce it. Valid only while it still parses to this slot."
        )
      )
    )
  }),
  v.description("One card in a deck, with how many and where.")
);

export const deck = v.pipe(
  record(
    "dev.mtgkit.test.deck",
    {
      name: v.optional(
        v.pipe(
          v.string(),
          v.maxBytes(1280),
          v.maxGraphemes(128),
          v.description("Deck name.")
        )
      ),
      format: v.optional(format),
      description: v.optional(
        v.pipe(
          v.string(),
          v.maxBytes(30_000),
          v.maxGraphemes(3000),
          v.description("Plain text.")
        )
      ),
      tags: tags(32, "Deck-level tags."),
      slots: v.pipe(
        v.array(slot),
        v.maxLength(2000),
        v.description(
          "The cards, in source order. Array order is meaningful, and an empty deck is valid."
        )
      ),
      source: v.optional(provenance),
      createdAt: v.pipe(v.string(), datetime()),
      updatedAt: v.optional(v.pipe(v.string(), datetime()))
    },
    { key: "tid" }
  ),
  v.description("A Magic: The Gathering decklist.")
);

export const document = toLexicon(deck);
