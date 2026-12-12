import * as v from "valibot";

// What the lexicon lets a deck be called.
const LONG = "A deck's name can be 128 characters at most.";

/** A deck's name as a form sends it: trimmed, and no longer than a record may hold. It may still be empty, which is for the form that asks to allow or refuse. */
export const deckName = v.pipe(
  v.string(),
  v.trim(),
  v.maxGraphemes(128, LONG),
  v.maxBytes(1280, LONG)
);
