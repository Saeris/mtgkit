// What the app's forms hold, each as one Valibot shape that the page's form is checked against before it is sent (react-hook-form, through its Valibot resolver) and the server's action is checked against when it arrives: a field is refused for the same reason, in the same words, on both sides.
import { getValidationErrors } from "@void/react";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import * as v from "valibot";
import { bodyOf, sending } from "./asking.ts";
import { deckName } from "./name.ts";

/** A deck's name where a deck must have one: a form that saves a deck. */
export const named = v.pipe(deckName, v.nonEmpty("Give the deck a name."));

/** A list as Arena writes it. What is wrong with it is the server's to say, which looks its cards up. */
export const listFields = v.object({ arena: v.string() });

/** The import's form: the deck's name, its list, and who may see it. */
export const importFields = v.object({
  ...listFields.entries,
  // The deck is called what the form's field says, and nothing else: an export that names itself has filled that field in, where the person could change it.
  name: named,
  // Who may see the deck: anyone, or its owner alone (src/private.ts).
  visibility: v.picklist(["public", "private"])
});

/** What its owner says changed in a save, kept with the version the save makes. */
export const noteFields = v.object({
  note: v.pipe(
    v.string(),
    v.trim(),
    v.maxGraphemes(300, "Keep the note to 300 characters.")
  )
});

/** A form's `onSubmit` from what react-hook-form's `handleSubmit` makes, which answers with a promise where a handler answers with nothing. Whatever went wrong in it is the form's or the request's to say, and nothing is thrown from here. */
export const submitting =
  (send: (event: React.BaseSyntheticEvent) => Promise<unknown>) =>
  (event: React.SubmitEvent<HTMLFormElement>): void => {
    void sending(async () => send(event))();
  };

/**
 * Puts what the server refused a form for where the form says it: under each of `fields` it named, and over the form (`root.server`) where it named none, which is also where it is said that the server did not answer. A field's is forgotten when the field is next changed, as the form's own are, and the form's when it is next sent.
 */
export const refuse = <Fields extends FieldValues>(
  error: Error,
  fields: ReadonlyArray<Path<Fields>>,
  setError: UseFormSetError<Fields>
): void => {
  const errors = getValidationErrors(bodyOf(error)) ?? {};
  for (const field of fields) {
    const message = errors[field];
    if (message !== undefined) {
      setError(field, { type: "server", message });
    }
  }
  if (Object.keys(errors).length === 0) {
    setError("root.server", { type: "server", message: error.message });
  }
};
